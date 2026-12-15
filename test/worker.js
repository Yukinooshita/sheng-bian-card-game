'use strict';
/**
 * Cloudflare Worker 版的协议测试（不开端口、不连 Cloudflare）。
 * Worker 的房间逻辑全在 room_core.js（与 server.js 共用），这里用假连接直接驱动它：
 * 握手 → 建房 → 加入 → 选卡组 → 开局 → 换牌 → 非法操作 → 断线重连 → 观战
 * → 错码冷却/恢复 → 单机 → 保活 pong → 30 分钟清房。
 * 用法： node test/worker.js
 */
const { createRoomCore } = require('../room_core');

function assert(cond, msg) { if (!cond) throw new Error('断言失败：' + msg); }

let T = 1700000000000;
function makeCore() { return createRoomCore({ now: () => T }); }

class Sock {
  constructor(ip) {
    this.ip = ip || '127.0.0.1';
    this.closed = false;
    this.msgs = [];
    this.room = null;
    this.slot = null;
    this.token = null;
  }
  send(obj) { this.msgs.push(obj); }
  close() { this.closed = true; }
  drop(core) { this.closed = true; core.disconnected(this); }
  say(core, obj) { core.handle(this, JSON.stringify(obj)); }
  take(pred, label) {
    const i = this.msgs.findIndex(pred);
    if (i < 0) throw new Error('没等到：' + label + '；队列里只有：' + JSON.stringify(this.msgs.map((m) => m.t)));
    return this.msgs.splice(i, 1)[0];
  }
}

function coreTests() {
  const core = makeCore();

  /* 1. 握手：卡池 / 27 套卡组 / 数值 / 关键词释义都要在 */
  const a = new Sock('1.1.1.1');
  a.say(core, { t: 'hello', token: '' });
  const ha = a.take((m) => m.t === 'hello', 'hello A');
  assert(/^[0-9a-f]{18}$/.test(ha.token), 'token 应是 18 位 hex，实际 ' + ha.token);
  assert(Object.keys(ha.cards).length > 200, '卡池数量不对：' + Object.keys(ha.cards).length);
  assert(ha.decks.length === 27, '应下发 27 套卡组，实际 ' + ha.decks.length);
  assert(ha.config && ha.config.actionPointsPerTurn === 3, '应下发规则数值');
  assert(Object.keys(ha.kwDesc).length > 0, '应下发关键词释义');
  a.take((m) => m.t === 'ready', 'hello 后应有 ready');

  /* 2. 建房 → 加入 */
  a.say(core, { t: 'create', name: '甲玩家' });
  const ja = a.take((m) => m.t === 'joined', 'A joined');
  const code = ja.code;
  assert(/^[A-Z0-9]{4}$/.test(code), '房间码应是 4 位，实际 ' + code);
  assert(ja.you === 'P1', '房主应是 P1');
  const la = a.take((m) => m.t === 'lobby', 'A lobby');
  assert(la.players.filter((p) => p.name).length === 1, '大厅应只有房主');

  const b = new Sock('2.2.2.2');
  b.say(core, { t: 'hello', token: '' });
  const hb = b.take((m) => m.t === 'hello', 'hello B');
  assert(hb.token !== ha.token, '两个人 token 不能一样');
  b.take((m) => m.t === 'ready', 'B ready');
  b.say(core, { t: 'join', code, name: '乙玩家' });
  const jb = b.take((m) => m.t === 'joined', 'B joined');
  assert(jb.you === 'P2', '加入者应是 P2');
  const lb = b.take((m) => m.t === 'lobby', 'B lobby');
  assert(lb.players.filter((p) => p.name).length === 2, 'B 应看到两个座位');

  /* 3. 选卡组 → 准备 → 开局 */
  a.msgs.length = 0; b.msgs.length = 0;
  a.say(core, { t: 'setDeck', deckId: 'yan' });
  b.say(core, { t: 'setDeck', deckId: 'sen' });
  a.take((m) => m.t === 'lobby' && m.players.some((p) => p.deckId === 'yan'), 'A 选好卡组');
  b.take((m) => m.t === 'lobby' && m.players.some((p) => p.deckId === 'sen'), 'B 选好卡组');
  a.say(core, { t: 'ready', ready: true });
  b.say(core, { t: 'ready', ready: true });
  const sa = a.take((m) => m.t === 'state', '开局 state A');
  const sb = b.take((m) => m.t === 'state', '开局 state B');
  assert(sa.view.phase === 'mulligan' && sb.view.phase === 'mulligan', '开局应是换牌阶段');
  assert(sa.view.me.name === '甲玩家' && sb.view.me.name === '乙玩家', '各自视角名字应正确');
  assert(sa.view.foe.hand === null && sb.view.foe.hand === null, '不能看到对手手牌');
  assert(sa.view.slots === sb.view.slots && sa.view.slots >= 1, '应下发场地槽位数');

  /* 4. 换牌 → 对局 → 非法操作被拒 */
  a.msgs.length = 0; b.msgs.length = 0;
  a.say(core, { t: 'action', action: { type: 'mulligan', cards: [] } });
  b.say(core, { t: 'action', action: { type: 'mulligan', cards: [] } });
  const s1a = a.take((m) => m.t === 'state' && m.view.phase === 'play', '进入对局 A');
  const s1b = b.take((m) => m.t === 'state' && m.view.phase === 'play', '进入对局 B');
  assert(s1a.view.active === s1b.view.active, '两边看到的行动方应一致');

  const active = s1a.view.active === 'P1' ? a : b;
  const idle = active === a ? b : a;
  const idleName = active === a ? '乙玩家' : '甲玩家';
  idle.say(core, { t: 'action', action: { type: 'endTurn' } });
  const e1 = idle.take((m) => m.t === 'err', '非行动方被拒');
  assert(e1.msg.indexOf('还没轮到你') >= 0, '应提示还没轮到，实际：' + e1.msg);
  active.say(core, { t: 'action', action: { type: 'deploy', hand: 99, slot: 0 } });
  const e2 = active.take((m) => m.t === 'err', '非法部署被拒');
  assert(e2.msg.indexOf('手牌') >= 0, '应提示手牌不存在，实际：' + e2.msg);

  /* 5. 断线重连：座位标记离线 → 同 token 新连接顶回去 */
  a.msgs.length = 0; b.msgs.length = 0;
  a.drop(core);
  b.take((m) => m.t === 'lobby' && m.players.some((p) => p.slot === 'P1' && p.online === false), 'B 看到 A 离线');
  const a2 = new Sock('1.1.1.1');
  a2.say(core, { t: 'hello', token: ha.token });
  const ha2 = a2.take((m) => m.t === 'hello', 'hello A2');
  assert(ha2.token === ha.token, '重连后 token 不变');
  const resumed = a2.take((m) => m.t === 'joined' && m.resumed === true, 'A 重连 joined');
  assert(resumed.code === code && resumed.you === 'P1', '应回到原座位');
  const stBack = a2.take((m) => m.t === 'state' && m.view.phase === 'play', 'A 重连拿到对局');
  assert(stBack.view.me.name === '甲玩家', '重连视角应是甲');

  /* 6. 观战：不占座、看不到手牌、不能操作 */
  const w = new Sock('3.3.3.3');
  w.say(core, { t: 'hello', token: '' });
  w.take((m) => m.t === 'hello', 'hello W');
  w.take((m) => m.t === 'ready', 'W ready');
  w.say(core, { t: 'join', code, name: '围观', watch: true });
  const wj = w.take((m) => m.t === 'joined', '观战 joined');
  assert(wj.you === 'SPEC' && wj.watch === true, '观战应拿 SPEC');
  const ws1 = w.take((m) => m.t === 'state', '观战 state');
  assert(ws1.view.spectator === true, '观战视角应标 spectator');
  assert(ws1.view.me.hand === null && ws1.view.foe.hand === null, '观战看不到手牌内容');
  w.say(core, { t: 'action', action: { type: 'endTurn' } });
  const we = w.take((m) => m.t === 'err', '观战操作被拒');
  assert(we.msg.indexOf('观战') >= 0, '观战不能操作，实际：' + we.msg);

  /* 7. 错码冷却：同 IP 连错 8 次 → 30 秒冷却 → 时间过去后恢复 */
  const brute = new Sock('9.9.9.9');
  brute.say(core, { t: 'hello', token: '' });
  brute.take((m) => m.t === 'hello', 'hello brute');
  for (let i = 0; i < 8; i++) {
    brute.say(core, { t: 'join', code: 'Z' + i + 'ZZ', name: '猜码' });
    const e = brute.take((m) => m.t === 'err', '错码 ' + i);
    assert(e.msg.indexOf('不存在') >= 0, '错码应提示房间不存在，实际：' + e.msg);
  }
  brute.say(core, { t: 'join', code, name: '猜码' });
  const cool = brute.take((m) => m.t === 'err', '冷却提示');
  assert(cool.msg.indexOf('试错') >= 0, '连错 8 次后应被冷却，实际：' + cool.msg);
  T += 31000;
  brute.say(core, { t: 'join', code: 'ZZZZ', name: '猜码' });
  const again = brute.take((m) => m.t === 'err', '冷却结束后再试');
  assert(again.msg.indexOf('不存在') >= 0, '冷却 30 秒后应恢复，实际：' + again.msg);

  /* 8. 单机（有人在线的 Worker 房间一样支持） */
  const s = new Sock('4.4.4.4');
  s.say(core, { t: 'hello', token: '' });
  s.take((m) => m.t === 'hello', 'hello solo');
  s.take((m) => m.t === 'ready', 'solo ready');
  s.say(core, { t: 'createSolo', name: '单机人', deckA: 'yan', deckB: 'sen' });
  const sj = s.take((m) => m.t === 'joined', 'solo joined');
  assert(sj.solo === true && sj.you === 'P1', '单机应由 P1 掌控');
  const st0 = s.take((m) => m.t === 'state', 'solo 开局');
  assert(st0.solo === true && st0.view.me.name.indexOf('甲') >= 0 && st0.view.foe.name.indexOf('乙') >= 0, '单机名字应是甲/乙');
  assert(st0.view.foe.hand === null, '单机也看不到对面手牌');
  s.say(core, { t: 'action', action: { type: 'mulligan', cards: [] } });
  const st1 = s.take((m) => m.t === 'state' && m.you === 'P2', '单机视角翻到乙');
  assert(st1.view.me.name.indexOf('乙') >= 0, '换牌后视角应是乙');
  s.say(core, { t: 'action', action: { type: 'mulligan', cards: [] } });
  const st2 = s.take((m) => m.t === 'state' && m.view.phase === 'play', '单机进入对局');
  assert(st2.view.yourTurn === true, '行动方应是“你”');
  s.say(core, { t: 'rematch' });
  s.take((m) => m.t === 'state' && m.view.phase === 'mulligan', '单机重开');

  /* 9. 保活 pong 与 30 分钟清房 */
  assert(core._rooms.size >= 2, '此时应有至少两个房间，实际 ' + core._rooms.size);
  a2.msgs.length = 0;
  core.keepalive();
  assert(a2.take((m) => m.t === 'pong', '保活 pong'), '保活应给在座连接发 pong');
  a2.drop(core); b.drop(core); w.drop(core); brute.drop(core); s.drop(core);
  T += 31 * 60 * 1000;
  core.sweep();
  assert(core._rooms.size === 0, '无人在线的房间 30 分钟后应被清掉，剩 ' + core._rooms.size);
  assert(core._tokens.size === 0, '清房后 token 也应回收，剩 ' + core._tokens.size);

}

/* ---------------- Worker 入口路由 + GameRoom 外壳（用假对象在 Node 里跑） ---------------- */

async function routeTests(workerMod) {
  const worker = workerMod.default;
  const seen = [];
  const env = {
    ASSETS: {
      fetch: async (req) => {
        seen.push('ASSET ' + new URL(req.url).pathname);
        const p = new URL(req.url).pathname;
        if (p === '/' || p === '/index.html') return new Response('<html>大厅</html>', { status: 200 });
        return new Response('no', { status: 404 });
      }
    },
    GAME: {
      idFromName: (n) => { seen.push('ID ' + n); return 'id:' + n; },
      get: (id) => ({
        fetch: async (req) => { seen.push('DO.fetch ' + id + ' ' + req.url); return new Response('do', { status: 200 }); }
      })
    }
  };

  // 1. /health 直接 ok，不进 DO、不碰静态
  const h = await worker.fetch(new Request('https://t.test/health'), env);
  assert(h.status === 200 && (await h.text()) === 'ok', '/health 应回 ok');

  // 2. /r/<房间码> 302 到 /?code=<房间码>，脏字符过滤
  const r1 = await worker.fetch(new Request('https://t.test/r/ab3d'), env);
  assert(r1.status === 302 && r1.headers.get('Location') === '/?code=AB3D', '/r/ab3d 应 302 到 /?code=AB3D，实际 ' + r1.status + ' ' + r1.headers.get('Location'));
  const r2 = await worker.fetch(new Request('https://t.test/r/a%3Cb%3E?x=1'), env);
  assert(r2.status === 302 && /^\/\?code=[A-Z0-9]{0,6}$/.test(r2.headers.get('Location')), '/r/ 脏字符应被清掉，实际 ' + r2.headers.get('Location'));

  // 3. 静态页交给 ASSETS（首页、脚本）
  const p1 = await worker.fetch(new Request('https://t.test/'), env);
  assert(p1.status === 200 && (await p1.text()).indexOf('大厅') >= 0, '首页应交给静态资源');
  const p2 = await worker.fetch(new Request('https://t.test/nope.js'), env);
  assert(p2.status === 404, '不存在的静态文件应 404');

  // 4. 升级请求转给全局 DO（idFromName('global')）
  const upReq = { url: 'https://t.test/ws', headers: { get: (k) => (String(k).toLowerCase() === 'upgrade' ? 'websocket' : null) } };
  const u = await worker.fetch(upReq, env);
  assert(u.status === 200 && (await u.text()) === 'do', '升级请求应交给 DO');
  assert(seen.indexOf('ID global') >= 0 && seen.some((x) => x.indexOf('DO.fetch id:global https://t.test/ws') === 0), '升级应路由到 global DO：' + JSON.stringify(seen));
}

async function doTests(GameRoom) {
  // 假 WebSocket：accept / listen / send / close 够 GameRoom 用
  let acceptedServer = null;
  class FakeWS {
    constructor() { this.listeners = {}; this.sent = []; this.accepted = false; this.closed = false; }
    accept() { this.accepted = true; acceptedServer = this; }
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
    send(str) { this.sent.push(str); }
    close() { this.closed = true; this.fire('close', {}); }
    fire(t, ev) { (this.listeners[t] || []).forEach((fn) => fn(ev)); }
    emit(obj) { this.fire('message', { data: JSON.stringify(obj) }); }
    last() { const s = this.sent.pop(); return s ? JSON.parse(s) : null; }
    all() { return this.sent.map((x) => JSON.parse(x)); }
  }

  const RealResponse = globalThis.Response;
  globalThis.WebSocketPair = class { constructor() { this[0] = new FakeWS(); this[1] = new FakeWS(); } };
  globalThis.Response = class { constructor(body, init) { this.body = body; this.status = init && init.status; this.headers = init && init.headers; this.webSocket = init && init.webSocket; } };

  try {
    const room = new GameRoom({}, {});
    const res = await room.fetch({ headers: { get: (k) => (String(k).toLowerCase() === 'upgrade' ? 'websocket' : (String(k).toLowerCase() === 'cf-connecting-ip' ? '7.7.7.7' : null)) } });
    assert(res.status === 101 && res.webSocket, 'DO 应回 101 + webSocket');
    assert(acceptedServer && acceptedServer.accepted, '应调用 server.accept()');
    const server = acceptedServer;

    // 握手 → 建房：DO 外壳把消息原样送进 room_core
    server.emit({ t: 'hello', token: '' });
    const hello = server.all().find((m) => m.t === 'hello');
    assert(hello && /^[0-9a-f]{18}$/.test(hello.token), 'DO 应回 hello + token，实际 ' + JSON.stringify(server.sent.map((x) => JSON.parse(x).t)));
    server.sent.length = 0;
    server.emit({ t: 'create', name: 'DO 房主' });
    const joined = server.all().find((m) => m.t === 'joined');
    assert(joined && /^[A-Z0-9]{4}$/.test(joined.code), 'DO 应建房并回 joined');
    assert(room.sockCount === 1, '连接数应为 1');

    // 断开：sockCount 归零 + 房间标记离线
    server.fire('close', {});
    assert(room.sockCount === 0, '断开后连接数应归零');

    // 非升级请求 → 426
    const bad = await room.fetch({ headers: { get: () => null } });
    assert(bad.status === 426, '非升级请求应回 426');

    if (room.timer) clearInterval(room.timer);
  } finally {
    globalThis.Response = RealResponse;
  }
}

async function main() {
  coreTests();
  const workerMod = await import('../worker/index.mjs');
  await routeTests(workerMod);
  await doTests(workerMod.GameRoom);
  console.log('✅ Worker 测试通过：room_core 协议（建房/加入/开局/非法操作/重连/观战/冷却/单机/保活/清房）+ 路由（/health、/r/、静态、/ws→DO）+ GameRoom 外壳');
}

main().then(() => process.exit(0)).catch((e) => { console.error('❌ 断言失败：' + e.message); process.exit(1); });
