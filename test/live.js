'use strict';
/**
 * 线上实例验收（给部署好的公网地址用，例如 https://xxx.workers.dev 或云服务器域名）
 *
 * 用法：
 *   node test/live.js https://sheng-bian-card.sheng-bian-card.workers.dev
 *   node test/live.js https://xxx.workers.dev http://127.0.0.1:7890     # 走本机代理（也可用 HTTPS_PROXY 环境变量）
 *   node test/live.js http://127.0.0.1:8098                             # 本地/内网服务器也能验
 *
 * 做的事：/health → 首页 → app.js 里 /ws 路径 → /r/<码> 302 与脏字符过滤 → 404
 *        → WSS 握手(hello) → 建房 → 第二人加入 → 选卡组准备 → ping 延迟 → 双方换牌进对局
 *        → 断线用 token 重连。零依赖，只用 Node 自带模块。
 */
const tls = require('tls');
const net = require('net');
const crypto = require('crypto');
const { URL } = require('url');

const DEFAULT_TARGET = 'https://sheng-bian-card.sheng-bian-card.workers.dev';
const targetArg = process.argv[2] || DEFAULT_TARGET;
const proxyArg = process.argv[3] || process.env.HTTPS_PROXY || process.env.https_proxy || '';

const T = new URL(targetArg);
const SECURE = T.protocol === 'https:' || T.protocol === 'wss:';
const HOST = T.hostname;
const PORT = Number(T.port) || (SECURE ? 443 : 80);
const HOST_HEADER = T.host;

function parseProxy(s) {
  if (!s) return null;
  const u = new URL(s);
  return { host: u.hostname, port: Number(u.port) || 80 };
}
const PROXY = parseProxy(proxyArg);

let stepNo = 0;
const log = (msg) => console.log('  ' + msg);
function step(name) { stepNo += 1; console.log(`[${stepNo}] ${name}`); }
function assert(cond, msg) { if (!cond) throw new Error(msg); }

/* ---------------- 建连（直连 / 经 HTTP 代理 CONNECT 隧道） ---------------- */

function dial(targetHost, targetPort, proxy) {
  return new Promise((resolve, reject) => {
    if (!proxy) {
      if (!SECURE) {
        const s = net.connect(targetPort, targetHost, () => resolve(s));
        s.on('error', reject);
        return;
      }
      const s = tls.connect({ host: targetHost, port: targetPort, servername: targetHost }, () => resolve(s));
      s.on('error', reject);
      return;
    }
    const ps = net.connect(proxy.port, proxy.host, () => {
      ps.write('CONNECT ' + targetHost + ':' + targetPort + ' HTTP/1.1\r\nHost: ' + targetHost + ':' + targetPort + '\r\n\r\n');
    });
    let buf = Buffer.alloc(0);
    const onData = (d) => {
      buf = Buffer.concat([buf, d]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx < 0) return;
      const head = buf.slice(0, idx).toString('utf8');
      if (!/^HTTP\/1\.[01] 200/.test(head)) {
        ps.destroy();
        reject(new Error('代理 CONNECT 失败：' + head.split('\r\n')[0]));
        return;
      }
      ps.removeListener('data', onData);
      const rest = buf.slice(idx + 4);
      if (rest.length) ps.unshift(rest);
      if (!SECURE) { resolve(ps); return; }
      const t = tls.connect({ socket: ps, servername: targetHost }, () => resolve(t));
      t.on('error', reject);
    };
    ps.on('data', onData);
    ps.on('error', reject);
  });
}

/* ---------------- HTTP 请求（Connection: close，一次一连） ---------------- */

function decodeChunked(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const nl = text.indexOf('\r\n', i);
    if (nl < 0) break;
    const size = parseInt(text.slice(i, nl).trim(), 16);
    if (!size) break;
    out += text.slice(nl + 2, nl + 2 + size);
    i = nl + 2 + size + 2;
  }
  return out;
}

async function httpGet(path) {
  const sock = await dial(HOST, PORT, PROXY);
  return new Promise((resolve, reject) => {
    const chunks = [];
    const timer = setTimeout(() => { sock.destroy(); reject(new Error('HTTP 超时：' + path)); }, 15000);
    sock.on('data', (d) => chunks.push(d));
    sock.on('error', (e) => { clearTimeout(timer); reject(e); });
    sock.on('close', () => {
      clearTimeout(timer);
      const raw = Buffer.concat(chunks).toString('utf8');
      const idx = raw.indexOf('\r\n\r\n');
      if (idx < 0) { reject(new Error('响应不完整：' + path + '（' + raw.slice(0, 80) + '）')); return; }
      const lines = raw.slice(0, idx).split('\r\n');
      const m = lines[0].match(/^HTTP\/1\.[01] (\d+)/);
      const headers = {};
      lines.slice(1).forEach((l) => {
        const k = l.indexOf(':');
        if (k > 0) headers[l.slice(0, k).trim().toLowerCase()] = l.slice(k + 1).trim();
      });
      let body = raw.slice(idx + 4);
      if ((headers['transfer-encoding'] || '').toLowerCase().indexOf('chunked') >= 0) body = decodeChunked(body);
      resolve({ status: m ? Number(m[1]) : 0, headers, body });
    });
    sock.write('GET ' + path + ' HTTP/1.1\r\nHost: ' + HOST_HEADER + '\r\nAccept: */*\r\nConnection: close\r\nUser-Agent: sheng-bian-live-check\r\n\r\n');
  });
}

/* ---------------- 极简 WebSocket 客户端（文本帧够用） ---------------- */

class TestWS {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.closed = false;
    this.msgs = [];
    this.waiters = [];
    sock.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this.pump(); });
    sock.on('close', () => { this.closed = true; });
    sock.on('error', () => { this.closed = true; });
  }

  static async connect() {
    const sock = await dial(HOST, PORT, PROXY);
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      let buf = Buffer.alloc(0);
      const timer = setTimeout(() => { sock.destroy(); reject(new Error('WebSocket 握手超时')); }, 15000);
      const onData = (d) => {
        buf = Buffer.concat([buf, d]);
        const idx = buf.indexOf('\r\n\r\n');
        if (idx < 0) return;
        clearTimeout(timer);
        sock.removeListener('data', onData);
        const head = buf.slice(0, idx).toString('utf8');
        const status = head.split('\r\n')[0];
        if (status.indexOf(' 101') < 0) { sock.destroy(); reject(new Error('WebSocket 握手被拒：' + status + '\n' + head.slice(0, 300))); return; }
        const ws = new TestWS(sock);
        const rest = buf.slice(idx + 4);
        if (rest.length) { ws.buf = rest; ws.pump(); }
        resolve(ws);
      };
      sock.on('data', onData);
      sock.on('error', (e) => { clearTimeout(timer); reject(e); });
      sock.write(
        'GET /ws HTTP/1.1\r\nHost: ' + HOST_HEADER + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
        'Sec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n'
      );
    });
  }

  frame(opcode, payload) {
    const len = payload.length;
    let head;
    if (len < 126) { head = Buffer.from([0x80 | opcode, 0x80 | len]); }
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 0x80 | 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 0x80 | 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(len, 6); }
    const mask = crypto.randomBytes(4);
    const m = Buffer.alloc(len);
    for (let i = 0; i < len; i++) m[i] = payload[i] ^ mask[i % 4];
    return Buffer.concat([head, mask, m]);
  }

  send(obj) {
    if (this.closed) throw new Error('连接已关闭，发不出去');
    this.sock.write(this.frame(0x1, Buffer.from(JSON.stringify(obj), 'utf8')));
  }

  pump() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      const opcode = b0 & 0x0f;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = this.buf.readUInt32BE(6); off = 10; }
      if (this.buf.length < off + len) return;
      const payload = this.buf.slice(off, off + len);
      this.buf = this.buf.slice(off + len);
      if (opcode === 0x1) {
        let msg;
        try { msg = JSON.parse(payload.toString('utf8')); } catch (e) { continue; }
        const i = this.waiters.findIndex((w) => w.pred(msg));
        if (i >= 0) { const w = this.waiters.splice(i, 1)[0]; clearTimeout(w.timer); w.resolve(msg); }
        else this.msgs.push(msg);
      } else if (opcode === 0x8) {
        this.closed = true; try { this.sock.destroy(); } catch (e) { /* ignore */ }
      } else if (opcode === 0x9) {
        try { this.sock.write(this.frame(0xA, payload)); } catch (e) { /* ignore */ }
      }
    }
  }

  wait(pred, label, timeout = 8000) {
    const hit = this.msgs.findIndex(pred);
    if (hit >= 0) return Promise.resolve(this.msgs.splice(hit, 1)[0]);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      w.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error('等待超时：' + label + '；已收到：' + JSON.stringify(this.msgs.map((m) => m.t || (m.view ? 'state' : '?')))));
      }, timeout);
      this.waiters.push(w);
    });
  }

  close() { try { this.sock.destroy(); } catch (e) { /* ignore */ } this.closed = true; }
}

/* ---------------- 验收流程 ---------------- */

async function main() {
  console.log('目标：' + targetArg + (PROXY ? ('  （代理 ' + PROXY.host + ':' + PROXY.port + '）') : '  （直连）'));

  step('/health 应返回 ok');
  const h = await httpGet('/health');
  assert(h.status === 200 && h.body.trim().toLowerCase() === 'ok', '/health 期望 200+ok，实际 ' + h.status + ' / ' + JSON.stringify(h.body.slice(0, 80)));
  log('ok');

  step('首页应可打开且含大厅元素');
  const home = await httpGet('/');
  assert(home.status === 200, '首页状态码 ' + home.status);
  assert(/升变/.test(home.body), '首页里没有「升变」');
  assert(home.body.indexOf('id="soloBtn"') >= 0, '首页缺 soloBtn（大厅不完整）');
  assert(home.body.indexOf('app.js') >= 0, '首页没引用 app.js');
  log('200，' + home.body.length + ' 字节');

  step('前端脚本应是带 /ws 的版本');
  const app = await httpGet('/app.js');
  assert(app.status === 200, '/app.js 状态码 ' + app.status);
  assert(app.body.indexOf("location.host + '/ws'") >= 0, '/app.js 不是带 /ws 的新版本（部署的是旧代码？）');
  log('ok');

  step('邀请链接 /r/ab3d 应 302 到 /?code=AB3D');
  const r1 = await httpGet('/r/ab3d');
  assert(r1.status === 302 && r1.headers.location === '/?code=AB3D', '/r/ab3d 期望 302→/?code=AB3D，实际 ' + r1.status + ' ' + r1.headers.location);
  log('302 → ' + r1.headers.location);

  step('/r/ 脏字符应被清掉');
  const r2 = await httpGet('/r/a%3Cb%3E?x=1');
  assert(r2.status === 302 && /^\/\?code=[A-Z0-9]{0,6}$/.test(r2.headers.location || ''), '/r/ 脏字符结果不对：' + r2.status + ' ' + r2.headers.location);
  log('302 → ' + r2.headers.location);

  step('不存在的静态文件应 404');
  const nf = await httpGet('/nope.js');
  assert(nf.status === 404, '/nope.js 期望 404，实际 ' + nf.status);
  log('404');

  step('WebSocket 握手 + hello');
  const a = await TestWS.connect();
  a.send({ t: 'hello', token: '' });
  const ha = await a.wait((m) => m.t === 'hello', 'hello A');
  assert(/^[0-9a-f]{18}$/.test(ha.token || ''), 'token 不对：' + ha.token);
  assert(Object.keys(ha.cards || {}).length > 200, '卡池数量不对');
  assert((ha.decks || []).length === 27, '卡组数量不对：' + (ha.decks || []).length);
  log('token ' + ha.token + ' / 卡 ' + Object.keys(ha.cards).length + ' / 卡组 ' + ha.decks.length);

  step('A 建房');
  a.send({ t: 'create', name: '线上验收A' });
  const ja = await a.wait((m) => m.t === 'joined', 'A joined');
  const code = ja.code;
  assert(/^[A-Z0-9]{4}$/.test(code), '房间码不对：' + code);
  log('房间码 ' + code);

  step('B 加入房间 ' + code);
  const b = await TestWS.connect();
  b.send({ t: 'hello', token: '' });
  const hb = await b.wait((m) => m.t === 'hello', 'hello B');
  assert(hb.token !== ha.token, '两人 token 不应相同');
  b.send({ t: 'join', code, name: '线上验收B' });
  const jb = await b.wait((m) => m.t === 'joined', 'B joined');
  assert(jb.you === 'P2', 'B 应是 P2，实际 ' + jb.you);
  log('B 入座 P2');

  step('选卡组 + 准备 → 双方进入换牌');
  a.send({ t: 'setDeck', deckId: 'yan' });
  b.send({ t: 'setDeck', deckId: 'sen' });
  await a.wait((m) => m.t === 'lobby' && m.players.some((p) => p.deckId === 'yan'), 'A 选卡组');
  await b.wait((m) => m.t === 'lobby' && m.players.some((p) => p.deckId === 'sen'), 'B 选卡组');
  a.send({ t: 'ready', ready: true });
  b.send({ t: 'ready', ready: true });
  const sa = await a.wait((m) => m.t === 'state', 'A 收到对局');
  const sb = await b.wait((m) => m.t === 'state', 'B 收到对局');
  assert(sa.view.phase === 'mulligan' && sb.view.phase === 'mulligan', '应处于换牌阶段');
  assert(sa.view.foe.hand === null && sb.view.foe.hand === null, '不应看到对手手牌');
  log('双方换牌中（手牌 ' + sa.view.me.hand.length + ' / ' + sb.view.me.hand.length + '）');

  step('ping 延迟');
  const t0 = Date.now();
  a.send({ t: 'ping' });
  const pong = await a.wait((m) => m.t === 'pong', 'pong');
  assert(pong, '没有 pong');
  log('往返 ' + (Date.now() - t0) + ' ms');

  step('双方换牌 → 进入对局');
  a.msgs.length = 0; b.msgs.length = 0;
  a.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  b.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  const pa = await a.wait((m) => m.t === 'state' && m.view.phase === 'play', 'A 进入对局');
  const pb = await b.wait((m) => m.t === 'state' && m.view.phase === 'play', 'B 进入对局');
  assert(pa.view.active === pb.view.active, '两边看到的行动方应一致');
  log('第 1 回合，行动方 ' + pa.view.active);

  step('A 断线，用 token 重连应回到原座位');
  const tokenA = ha.token;
  a.close();
  await new Promise((r) => setTimeout(r, 400));
  const a2 = await TestWS.connect();
  a2.send({ t: 'hello', token: tokenA });
  await a2.wait((m) => m.t === 'hello', 'hello A2');
  const back = await a2.wait((m) => m.t === 'joined' && m.resumed === true, 'A 重连');
  assert(back.code === code && back.you === 'P1', '重连没回到原座位：' + JSON.stringify(back));
  const backState = await a2.wait((m) => m.t === 'state', 'A 重连后收到对局');
  assert(backState.view.phase === 'play', '重连后应是 play 阶段');
  log('已回到 房间 ' + code + ' / P1');

  a2.close(); b.close();
  console.log('');
  console.log('✅ 线上验收通过：HTTP 路由 / 邀请链接 / 静态资源 / WebSocket(DO) / 建房加入 / 开局换牌 / 重连 全部正常');
  process.exit(0);
}

main().catch((e) => {
  console.error('');
  console.error('❌ 线上验收失败（第 ' + stepNo + ' 步）：' + e.message);
  if (stepNo === 0) console.error('   连第一步都没走到：多半是网络到不了目标（国内直连 workers.dev 被污染，请挂代理作为第二个参数）。');
  process.exit(1);
});
