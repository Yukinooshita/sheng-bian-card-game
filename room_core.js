'use strict';
/**
 * ============================================================
 *  房间与消息协议核心（server.js 与 Cloudflare Worker 共用）
 * ============================================================
 *  就是原 server.js 里「房间 → 消息处理」那一整段：
 *  房间码、座位、观战、断线重连、单机、把动作转发给 engine。
 *  这里不关心传输层，只要求传进来的 ws（一个玩家连接）长这样：
 *
 *    ws.send(obj)   发一个消息对象（适配层自己 JSON.stringify）
 *    ws.closed      连接是否已断
 *    ws.close()     强制断开（重连顶号时用）
 *    ws.ip          来源（判断错码冷却用，可选）
 *    ws.room/slot/token 等字段由这里自己挂
 *
 *  两个适配层：
 *    Node 版  server.js          手写 WebSocket 帧，Conn 包住 socket
 *    Worker 版 worker/index.mjs  Durable Object 的 WebSocket（server.accept）
 *  两边跑的是同一份协议：以后改消息格式只改这里，两边一起生效。
 * ============================================================
 */

const ENGINE = require('./engine/engine');
const CARD_DATA = require('./engine/cards');
const CONFIG = require('./engine/config');

const Game = ENGINE.Game;
const DECKS = ENGINE.DECKS;

/**
 * @param {object} [opts]
 *   newToken  () => string  会话 token（Node 默认 crypto.randomBytes；Worker 用 WebCrypto）
 *   makeGame  (opts) => Game 建局工厂（Worker 传固定 seed 随机源，避开 require('crypto')）
 *   now       () => number   当前毫秒（测试可注入）
 */
function createRoomCore(opts) {
  opts = opts || {};
  const newToken = opts.newToken || (() => require('crypto').randomBytes(9).toString('hex'));
  // seed（可选）：每局取一个随机种子。Worker 传 WebCrypto 版，避开 require('crypto')；
  // Node 不传，由 engine 自己用 crypto.randomBytes 取
  const makeGame = opts.makeGame || ((o) => new Game(opts.seed ? Object.assign({ seed: opts.seed() }, o) : o));
  const now = opts.now || (() => Date.now());

  const rooms = new Map();
  const tokens = new Map(); // token -> { code, slot }
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function newCode() {
    let code;
    do {
      code = '';
      for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    } while (rooms.has(code));
    return code;
  }

  // 公网托管后 4 位房间码可能被脚本枚举：同一 IP 连续输错就冷却一会儿。
  // 房间码空间 32^4 ≈ 100 万，限住每个 IP 每分钟 8 次就没什么可担心的。
  const JOIN_FAIL_LIMIT = 8;
  const JOIN_FAIL_WINDOW = 60 * 1000;
  const JOIN_COOLDOWN = 30 * 1000;
  const joinFails = new Map(); // ip -> { n, resetAt, until }

  function joinCooling(ip, t) {
    const f = joinFails.get(ip);
    return !!(f && f.until && t < f.until);
  }

  function noteJoinFail(ip, t) {
    if (joinFails.size > 5000) {
      joinFails.forEach((f, k) => {
        if ((!f.until || t > f.until) && t > f.resetAt) joinFails.delete(k);
      });
    }
    const f = joinFails.get(ip) || { n: 0, resetAt: 0, until: 0 };
    if (t > f.resetAt) { f.n = 0; f.resetAt = t + JOIN_FAIL_WINDOW; }
    f.n += 1;
    if (f.n >= JOIN_FAIL_LIMIT) { f.n = 0; f.until = t + JOIN_COOLDOWN; }
    joinFails.set(ip, f);
  }

  function makeRoom() {
    const code = newCode();
    const room = { code, seats: { P1: null, P2: null }, spectators: [], game: null, status: 'lobby', solo: false, createdAt: now() };
    rooms.set(code, room);
    return room;
  }

  // 单机（自己打自己）：P2 是虚拟座位，没有连接，动作都由 P1 的连接发出
  function soloPid(room) {
    const g = room.game;
    if (!g) return 'P1';
    if (g.phase === 'mulligan') return g.players.P1.mullDone ? 'P2' : 'P1';
    return g.active;
  }

  function lobbyInfo(room, you) {
    return {
      t: 'lobby',
      code: room.code,
      you,
      solo: !!room.solo,
      watch: you === 'SPEC',
      spectCount: room.spectators.length,
      spectNames: room.spectators.map((w) => w.watchName || '').filter(Boolean),
      status: room.status,
      players: ['P1', 'P2'].map((slot) => {
        const s = room.seats[slot];
        return s
          ? { slot, name: s.name, deckId: s.deckId, ready: s.ready, online: !!(s.ws && !s.ws.closed) }
          : { slot, name: null, deckId: null, ready: false, online: false };
      })
    };
  }

  function sendTo(room, slot, msg) {
    const s = room.seats[slot];
    if (s && s.ws && !s.ws.closed) s.ws.send(msg);
  }

  function sendToSpecs(room, msg) {
    room.spectators.forEach((w) => { if (w && !w.closed) w.send(msg); });
  }

  function broadcastState(room) {
    if (!room.game) return;
    if (room.solo) {
      // 单机：永远把“当前该行动的一方”当成本机视角，回合一切换画面自动翻面
      const pid = soloPid(room);
      sendTo(room, 'P1', { t: 'state', view: room.game.view(pid), you: pid, solo: true });
      return;
    }
    ['P1', 'P2'].forEach((slot) => {
      if (!room.seats[slot]) return;
      sendTo(room, slot, { t: 'state', view: room.game.view(slot), you: slot });
    });
    if (room.spectators.length) {
      sendToSpecs(room, { t: 'state', view: room.game.specView(), you: 'SPEC' });
    }
  }

  function broadcastLobby(room) {
    ['P1', 'P2'].forEach((slot) => {
      if (room.seats[slot]) sendTo(room, slot, lobbyInfo(room, slot));
    });
    if (room.spectators.length) sendToSpecs(room, lobbyInfo(room, 'SPEC'));
  }

  function startGame(room) {
    const a = room.seats.P1;
    const b = room.seats.P2;
    if (!a || !b) return;
    const deckA = DECKS.find((d) => d.id === a.deckId);
    const deckB = DECKS.find((d) => d.id === b.deckId);
    if (!deckA || !deckB) {
      [a, b].forEach((s) => sendTo(room, s.slot, { t: 'err', msg: '双方都需要先选好卡组' }));
      return;
    }
    room.game = makeGame({ p1: a.name, p2: b.name, deckP1: deckA, deckP2: deckB, config: { interactive: true } });
    room.status = 'playing';
    room.seats.P1.ready = false;
    room.seats.P2.ready = false;
    broadcastLobby(room);
    broadcastState(room);
  }

  /* ---------------- 消息处理 ---------------- */

  function handle(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    const t = msg.t;

    if (t === 'hello') {
      ws.token = typeof msg.token === 'string' && msg.token.length >= 8 ? msg.token : newToken();
      ws.send({
        t: 'hello',
        token: ws.token,
        cards: CARD_DATA.cards,
        kwText: CARD_DATA.KW_TEXT,
        kwDesc: CARD_DATA.KW_DESC,
        decks: DECKS,
        config: CONFIG
      });
      // 断线重连
      const back = tokens.get(ws.token);
      if (back) {
        const room = rooms.get(back.code);
        if (room && room.seats[back.slot]) {
          const seat = room.seats[back.slot];
          if (seat.ws && !seat.ws.closed) seat.ws.close();
          seat.ws = ws;
          ws.room = room;
          ws.slot = back.slot;
          ws.send({ t: 'joined', code: room.code, you: back.slot, resumed: true, solo: !!room.solo });
          broadcastLobby(room);
          if (room.game) {
            if (room.solo) {
              const pid = soloPid(room);
              sendTo(room, 'P1', { t: 'state', view: room.game.view(pid), you: pid, solo: true });
            } else {
              sendTo(room, back.slot, { t: 'state', view: room.game.view(back.slot), you: back.slot });
            }
          }
          return;
        }
      }
      ws.send({ t: 'ready', solo: true });
      return;
    }

    if (t === 'create') {
      if (ws.room) return;
      const room = makeRoom();
      const slot = 'P1';
      room.seats[slot] = { token: ws.token, name: sanitizeName(msg.name), deckId: null, ready: false, ws, slot };
      tokens.set(ws.token, { code: room.code, slot });
      ws.room = room; ws.slot = slot;
      ws.send({ t: 'joined', code: room.code, you: slot });
      broadcastLobby(room);
      return;
    }

    if (t === 'createSolo') {
      if (ws.room) { ws.send({ t: 'err', msg: '你已经在房间里了，先退出再开单机' }); return; }
      const deckA = DECKS.find((d) => d.id === (msg.deckA || msg.deckId));
      const deckB = DECKS.find((d) => d.id === (msg.deckB || msg.deckA || msg.deckId));
      if (!deckA || !deckB) { ws.send({ t: 'err', msg: '单机模式要先选好两边的卡组' }); return; }
      const room = makeRoom();
      room.solo = true;
      const name = sanitizeName(msg.name);
      room.seats.P1 = { token: ws.token, name: name + '·甲', deckId: deckA.id, ready: true, ws, slot: 'P1' };
      // P2 是虚拟座位：没有连接，也不会被 kick，动作全部由 P1 的连接代发
      room.seats.P2 = { token: null, name: name + '·乙', deckId: deckB.id, ready: true, ws: null, slot: 'P2', virtual: true };
      tokens.set(ws.token, { code: room.code, slot: 'P1' });
      ws.room = room; ws.slot = 'P1';
      ws.send({ t: 'joined', code: room.code, you: 'P1', solo: true });
      startGame(room);
      return;
    }

    if (t === 'join') {
      const t0 = now();
      const ip = ws.ip || 'unknown';
      if (joinCooling(ip, t0)) {
        ws.send({ t: 'err', msg: '房间码试错太多次，先歇 30 秒再来' });
        return;
      }
      const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms.get(code);
      if (!room) {
        noteJoinFail(ip, t0);
        ws.send({ t: 'err', msg: '房间不存在，检查一下房间码' });
        return;
      }
      if (ws.room) { ws.send({ t: 'err', msg: '你已经在房间里了' }); return; }
      joinFails.delete(ip);
      if (msg.watch) {
        // 观战：不占座位，只收状态
        ws.room = room; ws.slot = 'SPEC';
        ws.watchName = sanitizeName(msg.name);
        room.spectators.push(ws);
        ws.send({ t: 'joined', code: room.code, you: 'SPEC', watch: true });
        broadcastLobby(room);
        if (room.game) ws.send({ t: 'state', view: room.game.specView(), you: 'SPEC' });
        return;
      }
      let slot = null;
      if (!room.seats.P1) slot = 'P1';
      else if (!room.seats.P2) slot = 'P2';
      if (!slot) { ws.send({ t: 'err', msg: '房间已满（想旁观可以在大厅点“观战”）' }); return; }
      room.seats[slot] = { token: ws.token, name: sanitizeName(msg.name), deckId: null, ready: false, ws, slot };
      tokens.set(ws.token, { code: room.code, slot });
      ws.room = room; ws.slot = slot;
      ws.send({ t: 'joined', code: room.code, you: slot });
      broadcastLobby(room);
      return;
    }

    if (t === 'ping') { ws.send({ t: 'pong' }); return; }

    const room = ws.room;
    if (!room) { ws.send({ t: 'err', msg: '请先创建或加入房间' }); return; }
    if (ws.slot === 'SPEC') { ws.send({ t: 'err', msg: '观战中，不能操作' }); return; }
    const seat = room.seats[ws.slot];
    if (!seat) return;

    if (t === 'setDeck') {
      if (room.status !== 'lobby') return;
      if (!DECKS.some((d) => d.id === msg.deckId)) { ws.send({ t: 'err', msg: '没有这个卡组' }); return; }
      seat.deckId = msg.deckId;
      seat.ready = false;
      broadcastLobby(room);
      return;
    }

    if (t === 'ready') {
      if (room.status !== 'lobby') return;
      if (!seat.deckId) { ws.send({ t: 'err', msg: '先选一个卡组' }); return; }
      seat.ready = !!msg.ready;
      broadcastLobby(room);
      if (room.seats.P1 && room.seats.P2 && room.seats.P1.ready && room.seats.P2.ready) startGame(room);
      return;
    }

    if (t === 'action') {
      if (!room.game) return;
      if (room.game.phase === 'over' && msg.action && msg.action.type !== 'rematch') {
        ws.send({ t: 'err', msg: '对局已结束' });
        return;
      }
      const r = room.game.action(room.solo ? soloPid(room) : ws.slot, msg.action || {});
      if (!r.ok) ws.send({ t: 'err', msg: r.error || '操作无效' });
      broadcastState(room);
      if (room.game.phase === 'over') {
        room.status = 'over';
        ['P1', 'P2'].forEach((s) => sendTo(room, s, lobbyInfo(room, s)));
      }
      return;
    }

    if (t === 'rematch') {
      if (room.solo) {
        if (!room.game) return;
        startGame(room);
        return;
      }
      if (room.status !== 'over' && room.status !== 'playing') return;
      seat.ready = true;
      const a = room.seats.P1;
      const b = room.seats.P2;
      if (a && b && a.ready && b.ready) {
        room.game = null;
        room.status = 'lobby';
        a.ready = false; b.ready = false;
        startGame(room);
      } else {
        broadcastLobby(room);
        ws.send({ t: 'toast', msg: '已准备，等待对手' });
      }
      return;
    }

    if (t === 'leave') {
      if (ws.room) {
        const r = ws.room;
        if (ws.slot === 'SPEC') {
          r.spectators = r.spectators.filter((w) => w !== ws);
        } else if (r.seats[ws.slot] && r.seats[ws.slot].ws === ws) {
          r.seats[ws.slot].ws = null;
          tokens.delete(ws.token);
        }
        ws.room = null; ws.slot = null;
        broadcastLobby(r);
      }
      return;
    }
  }

  function sanitizeName(name) {
    const s = String(name || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 12);
    return s || '无名玩家';
  }

  /* ---------------- 连接断开 / 定时任务 ---------------- */

  // 传进来的连接断了：观战的从名单里摘掉；在座的标记离线（token 保留，方便重连）
  function disconnected(ws) {
    if (!ws.room) return;
    const room = ws.room;
    if (ws.slot === 'SPEC') {
      room.spectators = room.spectators.filter((w) => w !== ws);
      broadcastLobby(room);
      return;
    }
    if (room.seats[ws.slot] && room.seats[ws.slot].ws === ws) {
      room.seats[ws.slot].ws = null;
      broadcastLobby(room);
    }
  }

  // 每 25 秒给在座连接推一个 pong（兼做中间层保活）
  function keepalive() {
    rooms.forEach((room) => {
      ['P1', 'P2'].forEach((slot) => {
        const s = room.seats[slot];
        if (s && s.ws && !s.ws.closed) s.ws.send({ t: 'pong' });
      });
    });
  }

  // 清理：超过 6 小时的房直接删；两个人都不在线且超过 30 分钟的房删掉并回收 token
  function sweep() {
    const t = now();
    rooms.forEach((room) => {
      if (t - room.createdAt > 6 * 3600 * 1000) rooms.delete(room.code);
    });
    rooms.forEach((room) => {
      const online = ['P1', 'P2'].some((slot) => room.seats[slot] && room.seats[slot].ws);
      if (!online && t - room.createdAt > 30 * 60 * 1000) {
        rooms.delete(room.code);
        ['P1', 'P2'].forEach((slot) => {
          if (room.seats[slot]) tokens.delete(room.seats[slot].token);
        });
      }
    });
  }

  return {
    handle,
    disconnected,
    keepalive,
    sweep,
    // 只给测试/调试看，别在业务里用
    _rooms: rooms,
    _tokens: tokens
  };
}

module.exports = { createRoomCore };
