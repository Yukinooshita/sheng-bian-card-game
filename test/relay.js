'use strict';
/**
 * 静态页公共中继联机测试（不访问外网）：
 * 用内存里的假 MQTT broker 模拟公共中继，在 vm 沙箱里加载真实前端脚本
 * （mqtt / room-util / room / relay-* / net），端到端验证：
 * 同源无服务器自动走中继、建房、加入、观战、选卡组、准备、换牌、部署、非法操作拒绝、
 * 房间已满、断线重连、刷新自动恢复、房主刷新恢复、房主离开关闭房间、单机与恢复。
 * 用法： node test/relay.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const engine = require('../engine/engine');
const cardsMod = require('../engine/cards');
const config = require('../engine/config');
const MOD = { engine, cards: cardsMod, config };

const SCRIPTS = [
  'public/js/mqtt.js',
  'public/js/room-util.js',
  'public/js/room.js',
  'public/js/relay-ctx.js',
  'public/js/relay-host.js',
  'public/js/relay-guest.js',
  'public/js/relay-solo.js',
  'public/js/relay.js',
  'public/js/net.js'
].map((rel) => ({ name: rel, src: fs.readFileSync(path.join(ROOT, rel), 'utf8') }));

let pass = 0;
function assert(cond, msg) {
  if (!cond) throw new Error('断言失败：' + msg);
  pass++;
}

/* ---------------- 小工具 ---------------- */

function copyBytes(data) {
  if (data == null) return new Uint8Array(0);
  if (typeof data === 'string') return new Uint8Array(Buffer.from(data, 'utf8'));
  if (typeof data.byteLength === 'number' && typeof data.length === 'number') {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) out[i] = data[i];
    return out;
  }
  if (typeof data.byteLength === 'number') return new Uint8Array(data.slice(0));
  return new Uint8Array(0);
}

function concat(parts) {
  let len = 0;
  parts.forEach((p) => { len += p.length; });
  const out = new Uint8Array(len);
  let off = 0;
  parts.forEach((p) => { out.set(p, off); off += p.length; });
  return out;
}

function encVarint(n) {
  const out = [];
  let v = n;
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) b |= 128;
    out.push(b);
  } while (v > 0);
  return Uint8Array.from(out);
}

function encField(s) {
  const b = Buffer.from(String(s), 'utf8');
  const out = new Uint8Array(2 + b.length);
  out[0] = (b.length >>> 8) & 0xff;
  out[1] = b.length & 0xff;
  out.set(b, 2);
  return out;
}

function readField(body, off) {
  const len = (body[off] << 8) | body[off + 1];
  const bytes = body.slice(off + 2, off + 2 + len);
  return { value: Buffer.from(bytes).toString('utf8'), next: off + 2 + len };
}

function parsePackets(bytes) {
  const out = [];
  let off = 0;
  while (off + 2 <= bytes.length) {
    let mult = 1;
    let len = 0;
    let i = off + 1;
    let byte;
    let ok = true;
    do {
      if (i >= bytes.length) { ok = false; break; }
      byte = bytes[i++];
      len += (byte & 127) * mult;
      mult *= 128;
    } while (byte & 128);
    if (!ok) break;
    if (i + len > bytes.length) break;
    out.push({ header: bytes[off], body: bytes.slice(i, i + len) });
    off = i + len;
  }
  return out;
}

/* ---------------- 内存 MQTT broker ---------------- */

class FakeBroker {
  constructor() {
    this.clients = new Set();
    this.retained = new Map();
    this.published = [];
  }

  fromClient(sock, bytes) {
    const pkts = parsePackets(bytes);
    for (const pk of pkts) this.handle(sock, pk.header, pk.body);
  }

  handle(sock, header, body) {
    const type = header & 0xf0;
    if (type === 0x10) {
      let off = 0;
      const pn = readField(body, off); off = pn.next;
      if (pn.value !== 'MQTT') return;
      const flags = body[off + 1];
      const keepalive = (body[off + 2] << 8) | body[off + 3];
      off += 4;
      const cid = readField(body, off); off = cid.next;
      let will = null;
      if (flags & 0x04) {
        const wt = readField(body, off); off = wt.next;
        const wp = readField(body, off); off = wp.next;
        will = { topic: wt.value, payload: wp.value, retain: !!(flags & 0x20) };
      }
      const client = { sock, clientId: cid.value, keepalive, will, subs: new Set(), graceful: false };
      sock._client = client;
      this.clients.add(client);
      sock._receive(Uint8Array.from([0x20, 0x02, 0x00, 0x00]));
      return;
    }
    const client = sock._client;
    if (!client) return;
    if (type === 0x80) { // SUBSCRIBE
      let off = 2;
      const topics = [];
      while (off < body.length) {
        const t = readField(body, off); off = t.next;
        off++; // requested QoS
        client.subs.add(t.value);
        topics.push(t.value);
      }
      sock._receive(Uint8Array.from([0x90, 0x03, body[0], body[1], 0x00]));
      for (const t of topics) {
        if (this.retained.has(t)) this.sendPublish(sock, t, this.retained.get(t), true);
      }
      return;
    }
    if (type === 0xA0) { // UNSUBSCRIBE
      let off = 2;
      while (off < body.length) {
        const t = readField(body, off); off = t.next;
        client.subs.delete(t.value);
      }
      sock._receive(Uint8Array.from([0xB0, 0x02, body[0], body[1]]));
      return;
    }
    if (type === 0x30) { // PUBLISH
      const qos = (header >> 1) & 3;
      const retain = !!(header & 1);
      let off = 0;
      const t = readField(body, off); off = t.next;
      if (qos > 0) off += 2;
      const payload = Buffer.from(body.slice(off)).toString('utf8');
      if (retain) {
        if (payload === '') this.retained.delete(t.value);
        else this.retained.set(t.value, payload);
      }
      this.published.push({ topic: t.value, payload, retain });
      this.deliver(t.value, payload);
      return;
    }
    if (type === 0xC0) { // PINGREQ
      sock._receive(Uint8Array.from([0xD0, 0x00]));
      return;
    }
    if (type === 0xE0) { // DISCONNECT
      client.graceful = true;
    }
  }

  matches(client, topic) {
    for (const f of client.subs) {
      if (f === topic) return true;
      if (f.endsWith('#') && topic.startsWith(f.slice(0, -1))) return true;
    }
    return false;
  }

  sendPublish(sock, topic, payload, retain) {
    const body = concat([encField(topic), new Uint8Array(Buffer.from(payload, 'utf8'))]);
    const pkt = concat([Uint8Array.from([0x30 | (retain ? 1 : 0)]), encVarint(body.length), body]);
    sock._receive(pkt);
  }

  deliver(topic, payload) {
    if (this.dropOnce && this.dropOnce(topic, payload)) return;
    Array.from(this.clients).forEach((c) => {
      if (c.sock.readyState !== 1) return;
      if (this.matches(c, topic)) this.sendPublish(c.sock, topic, payload, false);
    });
  }

  onSocketGone(sock, how) {
    const c = sock._client;
    if (!c) return;
    sock._client = null;
    this.clients.delete(c);
    if (how === 'drop' && c.will && !c.graceful) {
      const w = c.will;
      if (w.retain) {
        if (w.payload === '') this.retained.delete(w.topic);
        else this.retained.set(w.topic, w.payload);
      }
      this.deliver(w.topic, w.payload);
    }
  }

  removeClient(sock) {
    const c = sock._client;
    if (!c) return;
    sock._client = null;
    this.clients.delete(c);
  }
}

/* ---------------- 假浏览器沙箱 ---------------- */

function makeStorage(seed) {
  const map = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); }
  };
}

function makeEl() {
  const classes = new Set();
  return {
    className: '',
    title: '',
    textContent: '',
    innerHTML: '',
    value: '',
    style: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); }
    }
  };
}

function makeState(local) {
  return {
    ws: null,
    token: local.getItem('sb_token') || '',
    cards: {},
    kwText: {},
    kwDesc: {},
    decks: [],
    cfg: {},
    view: null,
    you: null,
    watch: false,
    solo: false,
    local: false,
    relay: false,
    code: '',
    lobby: null,
    sel: null,
    mats: [],
    cmd: null,
    mulliganSel: new Set(),
    overlayMode: '',
    retry: 0,
    name: '',
    deckFilter: 'all',
    deckQuery: '',
    detailOff: false,
    detailKey: '',
    logOpen: true,
    logSeen: 0,
    handSort: 0,
    handOrder: [],
    handPeek: null,
    handView: null,
    handFocus: null,
    endArmed: 0,
    float: null,
    prev: null,
    seenTurn: 0,
    pickSel: new Set(),
    pickOrder: [],
    pickKey: ''
  };
}

function makeBrowser(broker, opts) {
  opts = opts || {};
  const local = opts.localStorage || makeStorage({});
  const session = opts.sessionStorage || makeStorage({});
  const H = {
    id: opts.name || 'B',
    msgs: [],
    toasts: [],
    boot: { done: false, text: '', fail: '', pct: 0 },
    sockets: [],
    elements: new Map()
  };
  const timeouts = new Set();
  const intervals = new Set();
  const sandbox = {};
  const docEl = (id) => {
    if (!H.elements.has(id)) H.elements.set(id, makeEl());
    return H.elements.get(id);
  };

  sandbox.window = sandbox;
  sandbox.location = {
    protocol: 'https:',
    host: 'yukinooshita.github.io',
    href: 'https://yukinooshita.github.io/sheng-bian-card-game/',
    pathname: '/sheng-bian-card-game/',
    search: opts.search || ''
  };
  sandbox.localStorage = local;
  sandbox.sessionStorage = session;
  sandbox.document = {
    getElementById: docEl,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {}
  };
  sandbox.navigator = {};
  sandbox.console = console;
  sandbox.TextEncoder = TextEncoder;
  sandbox.TextDecoder = TextDecoder;
  sandbox.queueMicrotask = queueMicrotask;
  sandbox.addEventListener = () => {};
  sandbox.setTimeout = (fn, ms, ...args) => {
    let id;
    id = setTimeout(() => { timeouts.delete(id); fn(...args); }, ms);
    timeouts.add(id);
    return id;
  };
  sandbox.clearTimeout = (id) => { timeouts.delete(id); clearTimeout(id); };
  sandbox.setInterval = (fn, ms) => {
    const id = setInterval(fn, ms);
    intervals.add(id);
    return id;
  };
  sandbox.clearInterval = (id) => { intervals.delete(id); clearInterval(id); };

  let realm = null;

  class FakeSocket {
    constructor(url, protocol) {
      this.url = url;
      this.protocol = protocol;
      this.readyState = 0;
      this.binaryType = 'blob';
      this.onopen = null;
      this.onmessage = null;
      this.onclose = null;
      this.onerror = null;
      H.sockets.push(this);
      queueMicrotask(() => {
        if (this.readyState !== 0) return;
        this.readyState = 1;
        if (this.onopen) this.onopen({});
      });
    }
    send(data) {
      if (this.readyState !== 1) throw new Error('FakeSocket 未打开');
      broker.fromClient(this, copyBytes(data));
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      broker.onSocketGone(this, 'client');
      queueMicrotask(() => { if (this.onclose) this.onclose({ code: 1000 }); });
    }
    _receive(bytes) {
      if (this.readyState !== 1) return;
      const bytesCopy = copyBytes(bytes);
      queueMicrotask(() => {
        if (this.readyState !== 1 || !this.onmessage) return;
        const ab = new realm.ArrayBuffer(bytesCopy.length);
        new realm.Uint8Array(ab).set(bytesCopy);
        this.onmessage({ data: ab });
      });
    }
    _drop() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      broker.onSocketGone(this, 'drop');
      queueMicrotask(() => { if (this.onclose) this.onclose({ code: 1006 }); });
    }
  }

  function FakeWebSocket(url, protocol) {
    if (String(url).indexOf('wss://broker.emqx.io:8084/mqtt') !== 0) throw new Error('同源没有联机服务器');
    return new FakeSocket(url, protocol);
  }
  FakeWebSocket.CONNECTING = 0;
  FakeWebSocket.OPEN = 1;
  FakeWebSocket.CLOSING = 2;
  FakeWebSocket.CLOSED = 3;
  sandbox.WebSocket = FakeWebSocket;

  sandbox.SB = {};
  const ctx = vm.createContext(sandbox);
  realm = vm.runInContext('({ ArrayBuffer: ArrayBuffer, Uint8Array: Uint8Array })', ctx);
  const SB = sandbox.SB;
  SB.$ = docEl;
  SB.S = makeState(local);
  SB.toast = (msg, isErr) => { H.toasts.push({ msg: String(msg), err: !!isErr }); };
  SB.bootShow = (t) => { H.boot.text = t; H.boot.fail = ''; };
  SB.bootProgress = (p) => { H.boot.pct = p && p.pct; };
  SB.bootFail = (msg) => { H.boot.fail = msg; };
  SB.bootDone = () => { H.boot.done = true; };
  SB.loadEngine = async (onProgress) => {
    if (onProgress) onProgress({ done: 5, total: 10, pct: 50 });
    return MOD;
  };
  SB.showTable = () => {};
  SB.showLobby = () => {};
  SB.renderLobby = () => {};
  SB.renderDecks = () => {};
  SB.renderTable = () => {};
  SB.closeOverlay = () => {};
  SB.closeUnitFloat = () => {};
  SB.clearSel = () => {};

  SCRIPTS.forEach((s) => vm.runInContext(s.src, ctx, { filename: s.name }));
  const netHandle = SB.handle;
  SB.handle = function (msg) {
    H.msgs.push(msg);
    netHandle(msg);
  };

  const browser = { H, sb: SB, sandbox, local, session, broker, ctx };
  H.dropSockets = () => {
    H.sockets.forEach((s) => { if (s.readyState === 1) s._drop(); });
  };
  H.cleanup = () => {
    timeouts.forEach((id) => clearTimeout(id));
    timeouts.clear();
    intervals.forEach((id) => clearInterval(id));
    intervals.clear();
    H.sockets.forEach((s) => {
      s.readyState = 3;
      broker.removeClient(s);
    });
    H.sockets.length = 0;
  };
  return browser;
}

/* ---------------- 断言辅助 ---------------- */

function last(browser, pred) {
  const arr = browser.H.msgs;
  for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) return arr[i];
  return null;
}

function count(browser, pred) {
  return browser.H.msgs.filter(pred).length;
}

async function waitFor(fn, label, timeout = 5000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('等待超时：' + label);
}

async function boot(browser) {
  browser.sb.connect();
  await waitFor(() => browser.H.boot.done && browser.sb.S.relay === true && browser.sb.S.decks.length === 24,
    browser.H.id + ' 启动联机中继');
}

function joinedOf(browser) {
  return last(browser, (m) => m.t === 'joined');
}

function latestState(browser) {
  return last(browser, (m) => m.t === 'state');
}

function isLv1(cid) {
  const d = cardsMod.cards[cid];
  return !!d && d.type === 'unit' && d.level === 1 && !(d.kw && d.kw.swift);
}

/* ---------------- 主流程 ---------------- */

async function testOnline(broker) {
  const A = makeBrowser(broker, { name: 'A房主' });
  const B = makeBrowser(broker, { name: 'B客人' });
  const C = makeBrowser(broker, { name: 'C观战' });
  await boot(A);
  await boot(B);
  await boot(C);
  assert(A.sb.S.cards && Object.keys(A.sb.S.cards).length > 100, 'hello 应下发卡池（浏览器加载的引擎）');
  assert(A.sb.S.decks.length === 24, 'hello 应下发 24 套卡组');

  // 建房（房主浏览器当裁判）
  A.sb.send({ t: 'create', name: '房主甲' });
  await waitFor(() => joinedOf(A), '房主收到 joined');
  const code = joinedOf(A).code;
  assert(code && code.length === 4, '房间码应是 4 位，实际 ' + code);
  await waitFor(() => A.sb.S.lobby && A.sb.S.lobby.code === code, '房主收到大厅');
  assert(A.sb.S.lobby.players.find((p) => p.slot === 'P1').name === '房主甲', 'P1 是房主');

  // 客人加入
  B.sb.send({ t: 'join', code, name: '玩家乙' });
  await waitFor(() => joinedOf(B), '客人收到 joined');
  assert(joinedOf(B).you === 'P2', '客人应坐 P2，实际 ' + joinedOf(B).you);
  await waitFor(() => A.sb.S.lobby && A.sb.S.lobby.players.filter((p) => p.name).length === 2, '房主看到两人大厅');
  await waitFor(() => B.sb.S.lobby && B.sb.S.lobby.code === code, '客人收到大厅');

  // 观战加入
  C.sb.send({ t: 'join', code, name: '观众丙', watch: true });
  await waitFor(() => joinedOf(C), '观战收到 joined');
  const cj = joinedOf(C);
  assert(cj.you === 'SPEC' && cj.watch === true, '观战应拿到 SPEC 身份');
  await waitFor(() => C.sb.S.lobby && C.sb.S.lobby.watch === true && C.sb.S.lobby.spectCount === 1, '观战收到大厅');

  // 第三人加入应被拒
  const D = makeBrowser(broker, { name: 'D路人' });
  await boot(D);
  D.sb.send({ t: 'join', code, name: '第三个人' });
  await waitFor(() => last(D, (m) => m.t === 'err'), '第三人加入被拒');
  assert(last(D, (m) => m.t === 'err').msg.indexOf('房间已满') >= 0, '第三人应提示房间已满');
  D.H.cleanup();

  // 选卡组、准备、开局
  A.sb.send({ t: 'setDeck', deckId: 'madoka' });
  B.sb.send({ t: 'setDeck', deckId: 'onepiece' });
  await waitFor(() => A.sb.S.lobby && A.sb.S.lobby.players.every((p) => p.deckId), '双方选好卡组');
  assert(A.sb.S.lobby.players[0].deckId === 'madoka' && A.sb.S.lobby.players[1].deckId === 'onepiece', '卡组同步正确');
  A.sb.send({ t: 'ready', ready: true });
  B.sb.send({ t: 'ready', ready: true });
  await waitFor(() => latestState(A) && latestState(B) && latestState(C), '双方准备后自动开局');
  let sa = latestState(A).view;
  let sbv = latestState(B).view;
  let sc = latestState(C).view;
  assert(sa.phase === 'mulligan' && sbv.phase === 'mulligan', '开局在换牌阶段');
  assert(sa.me.hand.length >= 4 && sbv.me.hand.length >= 4, '双方都有起手牌');
  assert(sa.foe.hand === null && sbv.foe.hand === null, '看不到对手手牌');
  assert(sc.spectator === true && sc.me.hand === null, '观战视角标记 spectator 且看不到手牌');
  assert(latestState(A).you === 'P1' && latestState(B).you === 'P2', '座位视角正确');

  // 换牌：各自视角
  A.sb.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  B.sb.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  await waitFor(() => latestState(A).view.phase === 'play' && latestState(B).view.phase === 'play', '双方换牌后进入对局');
  await waitFor(() => latestState(C).view.phase === 'play', '观战同步进入对局');
  const p1 = latestState(A).view;
  const p2 = latestState(B).view;
  assert(p1.turn === 1 && p1.active === p2.active, '第 1 回合且双方行动方一致');

  // 当前行动方部署一张 Ⅰ 级（找不到就空过回合）
  let deployed = false;
  let activeCli = null;
  let idleCli = null;
  for (let k = 0; k < 6 && !deployed; k++) {
    const va = latestState(A).view;
    const vb = latestState(B).view;
    const activeSlot = va.active;
    activeCli = activeSlot === 'P1' ? A : B;
    idleCli = activeCli === A ? B : A;
    const av = activeCli === A ? va : vb;
    if (av.phase !== 'play') break;
    const hi = av.me.hand.findIndex((c) => isLv1(c.cid));
    if (hi >= 0) {
      const apBefore = av.me.ap;
      activeCli.sb.send({ t: 'action', action: { type: 'deploy', hand: hi, slot: 0 } });
      await waitFor(() => latestState(activeCli).view.me.field[0], '部署生效');
      const after = latestState(activeCli).view;
      assert(after.me.ap === apBefore - 1, '部署应扣 1 行动点');
      assert(after.me.field[0].sick === true, '新部署单位当回合疲劳');
      await waitFor(() => latestState(idleCli).view.foe.field[0], '对手同步看到部署');
      await waitFor(() => {
        const cv = latestState(C).view;
        return (cv.me.field[0] || cv.foe.field[0]) && cv.me.hand === null;
      }, '观战同步看到部署');
      assert(latestState(C).view.me.hand === null, '观战一直看不到手牌');
      deployed = true;
      break;
    }
    activeCli.sb.send({ t: 'action', action: { type: 'endTurn' } });
    await waitFor(() => latestState(activeCli).view.active !== activeSlot || latestState(activeCli).view.turn > av.turn, '空过换边');
  }
  assert(deployed, '6 个回合内应至少有一方部署出 Ⅰ 级单位');

  // 非法攻击 / 观战操作
  const avNow = latestState(activeCli).view;
  const uid = avNow.me.field[0].uid;
  activeCli.sb.send({ t: 'action', action: { type: 'attack', uid, target: { kind: 'player' } } });
  await waitFor(() => last(activeCli, (m) => m.t === 'err'), '部署当回合攻击被拒');
  assert(last(activeCli, (m) => m.t === 'err').msg.indexOf('不能攻击') >= 0 || last(activeCli, (m) => m.t === 'err').msg.indexOf('部署') >= 0, '应拒绝当回合攻击');
  C.sb.send({ t: 'action', action: { type: 'endTurn' } });
  await waitFor(() => last(C, (m) => m.t === 'err' && m.msg.indexOf('观战') >= 0), '观战操作被拒');

  // 结束回合，另一方看到轮到自己的视角
  activeCli.sb.send({ t: 'action', action: { type: 'endTurn' } });
  await waitFor(() => latestState(idleCli).view.yourTurn === true, '轮到对手');
  assert(latestState(idleCli).view.turn >= 2, '回合数推进');

  // 客人断网自动重连：will 通知房主离线，MQTT 自动重连后 hello 恢复
  const beforeTurn = latestState(B).view.turn;
  B.H.dropSockets();
  await waitFor(() => A.sb.S.lobby && A.sb.S.lobby.players.find((p) => p.slot === 'P2').online === false, '房主看到客人离线');
  await waitFor(() => last(B, (m) => m.t === 'joined' && m.resumed === true), '客人自动重连回房间', 6000);
  await waitFor(() => A.sb.S.lobby && A.sb.S.lobby.players.find((p) => p.slot === 'P2').online === true, '房主看到客人重新上线');
  await waitFor(() => latestState(B).view.turn >= beforeTurn, '重连后补发对局状态');

  // 客人刷新页面：凭 localStorage token + sb_room 自动恢复
  B.H.dropSockets();
  await new Promise((r) => setTimeout(r, 30));
  B.H.cleanup();
  const B2 = makeBrowser(broker, { name: 'B2客人', localStorage: B.local, sessionStorage: B.session });
  await boot(B2);
  await waitFor(() => last(B2, (m) => m.t === 'joined' && m.resumed === true), '客人刷新后自动恢复', 8000);
  assert(joinedOf(B2).code === code, '刷新恢复仍是同一房间');
  await waitFor(() => latestState(B2) && latestState(B2).view.turn >= beforeTurn, '刷新恢复补发对局状态');
  await waitFor(() => A.sb.S.lobby && A.sb.S.lobby.players.find((p) => p.slot === 'P2').online === true, '房主看到刷新后的客人上线');

  // 房主刷新（同一标签页）：从 sessionStorage 恢复并重放对局，向所有人重推大厅/状态
  const turnBeforeHostReload = latestState(A).view.turn;
  A.H.dropSockets();
  await waitFor(() => B2.H.toasts.some((t) => t.msg.indexOf('房主离线') >= 0), '客人看到房主离线提示');
  await new Promise((r) => setTimeout(r, 30));
  A.H.cleanup();
  const A2 = makeBrowser(broker, { name: 'A2房主', localStorage: A.local, sessionStorage: A.session });
  await boot(A2);
  await waitFor(() => last(A2, (m) => m.t === 'joined' && m.resumed === true), '房主刷新后自动恢复房间', 8000);
  assert(joinedOf(A2).code === code, '房主恢复同一房间码');
  await waitFor(() => latestState(A2) && latestState(A2).view.turn >= turnBeforeHostReload, '房主刷新后对局状态恢复');
  await waitFor(() => B2.H.toasts.some((t) => t.msg.indexOf('房主已重新上线') >= 0), '客人看到房主重新上线');
  await waitFor(() => latestState(B2) && latestState(B2).view.turn >= turnBeforeHostReload, '客人重新收到对局状态');
  await waitFor(() => latestState(C) && latestState(C).view.turn >= turnBeforeHostReload, '观战重新收到对局状态');

  // 恢复后仍能继续操作（客人结束/操作，房主收到状态，观战同步）
  const cur = latestState(B2).view;
  const actor = cur.active === 'P1' ? A2 : (cur.active === 'P2' ? B2 : null);
  assert(actor, '恢复后应能确定当前行动方');
  const turnNow = cur.turn;
  actor.sb.send({ t: 'action', action: { type: 'endTurn' } });
  await waitFor(() => latestState(A2).view.turn >= turnNow && latestState(A2).view.turn !== turnNow, '房主收到后续操作');
  await waitFor(() => latestState(B2).view.turn !== turnNow, '客人收到后续操作');
  await waitFor(() => latestState(C).view.turn !== turnNow, '观战收到后续操作');

  // seq 缺口自动补发：丢弃一次发给客人的 state，下次 state 到达时客人请求 resync
  const b2Inbox = 'sbcg/v1/c/' + B2.sb.S.token;
  let droppedCount = 0;
  broker.dropOnce = (topic, payload) => {
    if (droppedCount || topic !== b2Inbox) return false;
    let m = null;
    try { m = JSON.parse(payload); } catch (e) { return false; }
    if (!m || m.t !== 'state') return false;
    droppedCount++;
    return true;
  };
  const beforeStates = count(B2, (m) => m.t === 'state');
  const turnGap = latestState(A2).view.turn;
  const actor1 = latestState(A2).view.active === 'P1' ? A2 : B2;
  actor1.sb.send({ t: 'action', action: { type: 'endTurn' } });
  await waitFor(() => latestState(A2).view.turn !== turnGap, '丢包回合推进');
  assert(droppedCount === 1, '假 broker 应丢弃一次发给客人的 state');
  broker.dropOnce = null;
  const actor2 = latestState(A2).view.active === 'P1' ? A2 : B2;
  actor2.sb.send({ t: 'action', action: { type: 'endTurn' } });
  await waitFor(() => broker.published.some((p) => {
    if (p.topic !== 'sbcg/v1/r/' + code + '/h') return false;
    try {
      const env = JSON.parse(p.payload);
      return env.from === B2.sb.S.token && env.msg && env.msg.t === 'resync';
    } catch (e) { return false; }
  }), '客人发现 seq 缺口并请求 resync');
  await waitFor(() => count(B2, (m) => m.t === 'state') >= beforeStates + 2, '房主补发状态给客人');
  await waitFor(() => latestState(B2).view.turn === latestState(A2).view.turn, '补发后双方状态一致');

  // 房主返回大厅：客人/观战收到 closed，本地存档清理，界面回大厅
  A2.sb.send({ t: 'leave' });
  await waitFor(() => last(B2, (m) => m.t === 'closed'), '客人收到房间关闭');
  await waitFor(() => last(C, (m) => m.t === 'closed'), '观战收到房间关闭');
  assert(B2.sb.S.lobby === null && B2.sb.S.view === null && B2.sb.S.code === '', '客人关闭后回到大厅状态');
  assert(B2.H.toasts.some((t) => t.msg.indexOf('房主已离开') >= 0), '客人看到房主离开提示');
  assert(!B2.local.getItem('sb_room'), '房间关闭后清理 sb_room');

  A.H.cleanup();
  A2.H.cleanup();
  B2.H.cleanup();
  C.H.cleanup();
}

async function testSolo(broker) {
  const E = makeBrowser(broker, { name: 'E单机' });
  await boot(E);
  E.sb.send({ t: 'createSolo', name: '试牌人', deckA: 'madoka', deckB: 'onepiece' });
  await waitFor(() => joinedOf(E), '单机 joined');
  assert(joinedOf(E).solo === true && joinedOf(E).you === 'P1', '单机身份 P1 solo');
  await waitFor(() => latestState(E), '单机开局状态');
  assert(latestState(E).view.phase === 'mulligan' && latestState(E).you === 'P1', '单机甲先换牌');
  E.sb.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  await waitFor(() => latestState(E).you === 'P2' && latestState(E).view.phase === 'mulligan', '单机视角翻到乙');
  E.sb.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  await waitFor(() => latestState(E).view.phase === 'play' && latestState(E).you === latestState(E).view.active, '单机进入对局');
  const phaseBefore = latestState(E).view.phase;

  // 刷新恢复单机
  E.sb.send({ t: 'leave' });
  assert(!E.session.getItem('sb_local_game'), '单机离开后清理存档');
  E.sb.send({ t: 'createSolo', name: '试牌人', deckA: 'madoka', deckB: 'onepiece' });
  await waitFor(() => latestState(E).view.phase === 'mulligan', '单机重开');
  const savedPhase = latestState(E).view.phase;
  E.H.cleanup();
  const E2 = makeBrowser(broker, { name: 'E2单机', localStorage: E.local, sessionStorage: E.session });
  await boot(E2);
  await waitFor(() => last(E2, (m) => m.t === 'joined' && m.solo === true && m.resumed === true), '单机刷新恢复');
  assert(latestState(E2) && latestState(E2).view.phase === savedPhase, '单机恢复后阶段一致');
  assert(phaseBefore === 'play', '单机进入过对局阶段');
  E2.sb.send({ t: 'leave' });
  assert(!E2.session.getItem('sb_local_game'), '单机恢复后离开清理存档');
  E2.H.cleanup();
}

async function testHostLeftWhileGuestOffline(broker) {
  const A = makeBrowser(broker, { name: 'H房主' });
  const B = makeBrowser(broker, { name: 'G客人' });
  await boot(A);
  await boot(B);
  A.sb.send({ t: 'create', name: '房主' });
  await waitFor(() => joinedOf(A), 'H 房主建房');
  const code = joinedOf(A).code;
  B.sb.send({ t: 'join', code, name: '客人' });
  await waitFor(() => joinedOf(B), 'G 客人加入');
  await waitFor(() => A.sb.S.lobby && A.sb.S.lobby.players.filter((p) => p.name).length === 2, '两人在大厅');
  assert(B.local.getItem('sb_room') === code, '客人保存了房间码');

  // 客人断线期间房主离开：closed 消息送不到离线客人，重连后必须超时退出而不是卡在旧房间
  B.H.dropSockets();
  await waitFor(() => A.sb.S.lobby && A.sb.S.lobby.players.find((p) => p.slot === 'P2').online === false, '房主看到客人离线');
  A.sb.send({ t: 'leave' });
  await waitFor(() => count(B, (m) => m.t === 'closed') >= 1, '客人重连后确认房主已离开并收到关闭', 14000);
  assert(B.sb.S.lobby === null && B.sb.S.code === '' && B.sb.S.view === null, '客人回到大厅状态');
  assert(!B.local.getItem('sb_room'), '客人清理本地房间存档');
  assert(B.H.toasts.some((t) => t.msg.indexOf('房间已关闭') >= 0), '客人看到房间关闭提示');
  A.H.cleanup();
  B.H.cleanup();
}

async function main() {
  const broker = new FakeBroker();
  await testOnline(broker);
  await testSolo(broker);
  await testHostLeftWhileGuestOffline(broker);
  console.log('✅ 公共中继联机测试通过（' + pass + ' 条断言）：建房/加入/观战/选卡组/开局/部署/非法拒绝/房间已满/断线重连/刷新恢复/房主恢复/seq 补发/离线期间房主离开/房间关闭/中继单机与恢复');
}

main().then(() => process.exit(0)).catch((e) => {
  console.error('❌ 公共中继联机测试失败：' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
