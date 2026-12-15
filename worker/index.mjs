/**
 * ============================================================
 *  升变卡牌 · Cloudflare Worker 版服务端（免费计划可跑，不用绑卡）
 * ============================================================
 *  为什么有这份：免费托管（Render）要绑卡；Workers 免费账号就能跑，
 *  而且没有“休眠/冷启动”。房间与协议完全复用 room_core.js —— 和
 *  Node 版 server.js 是同一份消息格式，所以 public/app.js 只改了
 *  WebSocket 地址到 /ws，其余一行没动。
 *
 *  结构（一个全局 Durable Object 装所有房间，像一台小服务器）：
 *    Worker fetch ── /health        直接回 ok
 *                ── /r/<房间码>    302 到 /?code=<房间码>（邀请链接）
 *                ── /ws（Upgrade: websocket） 转给 GameRoom DO
 *                ── 其他          交给静态资源（public/：index.html / app.js / style.css）
 *    GameRoom DO  ── 跑 room_core.createRoomCore()：建房、座位、观战、单机、重连…
 *                     WebSocket 用 server.accept()（标准 API，不是 Hibernation：
 *                     对局状态在内存里，hibernation 会被回收丢局）
 *
 *  部署：见 云托管.md / README「Cloudflare Workers」一节（npx wrangler deploy）。
 *  状态说明：房间在 DO 内存里 —— DO 被回收（部署新版本/长时间完全无人）时
 *  正在进行的房间会像“重启服务器”一样清空；双方在线或 25 秒心跳期间常驻。
 * ============================================================
 */
import roomCore from '../room_core.js';

const { createRoomCore } = roomCore;

function seed32() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] >>> 0;
}

function newToken() {
  const b = new Uint8Array(9);
  crypto.getRandomValues(b);
  return Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
}

export class GameRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.core = null;
    this.timer = null;
    this.sockCount = 0;
  }

  coreOf() {
    if (this.core) return this.core;
    this.core = createRoomCore({
      newToken,
      seed: seed32
    });
    // 和 server.js 一样每 25 秒：给在座推保活 pong + 清理过期房。
    // 定时器也让 DO 不因空闲被立刻回收，保留断线重连窗口（30 分钟）。
    if (!this.timer) {
      this.timer = setInterval(() => {
        try {
          this.core.keepalive();
          this.core.sweep();
        } catch (e) { /* 单次抖动不影响连接 */ }
        // 没人连着、房间也清空了：停掉定时器让 DO 休眠，不占免费时长。
        // 下一个连接进来时 coreOf() 会重新起定时器。
        if (this.sockCount === 0 && this.core._rooms.size === 0) {
          clearInterval(this.timer);
          this.timer = null;
        }
      }, 25000);
    }
    return this.core;
  }

  async fetch(request) {
    const upgrade = (request.headers.get('Upgrade') || '').toLowerCase();
    if (upgrade !== 'websocket') {
      return new Response('WebSocket upgrade required', { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    this.sockCount++;
    const core = this.coreOf();
    const ip = request.headers.get('cf-connecting-ip')
      || String(request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
      || 'unknown';

    const sock = {
      closed: false,
      ip,
      send(obj) {
        if (sock.closed) return;
        try { server.send(JSON.stringify(obj)); } catch (e) { /* 对端已断 */ }
      },
      close() {
        try { server.close(1000, 'replaced'); } catch (e) { /* 已关 */ }
        sock.closed = true;
      }
    };

    server.addEventListener('message', (ev) => {
      if (typeof ev.data === 'string') core.handle(sock, ev.data);
    });
    const bye = () => {
      if (sock.closed) return;
      sock.closed = true;
      this.sockCount = Math.max(0, this.sockCount - 1);
      core.disconnected(sock);
    };
    server.addEventListener('close', bye);
    server.addEventListener('error', bye);

    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 健康检查（上线/监控用）
    if (url.pathname === '/health') {
      return new Response('ok', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    // 邀请链接：/r/ABCD -> /?code=ABCD，朋友点开自动填好房间码
    if (url.pathname.indexOf('/r/') === 0) {
      const code = url.pathname.slice(3).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      return new Response(null, {
        status: 302,
        headers: { Location: '/?code=' + code, 'Cache-Control': 'no-store' }
      });
    }

    // WebSocket：所有升级请求都进全局房间 DO（前端固定连 /ws）
    if ((request.headers.get('Upgrade') || '').toLowerCase() === 'websocket') {
      const stub = env.GAME.get(env.GAME.idFromName('global'));
      return stub.fetch(request);
    }

    // 其余是静态文件（index.html / app.js / style.css）
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response('Not Found', { status: 404 });
  }
};
