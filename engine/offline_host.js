'use strict';
/**
 * ============================================================
 *  离线单机 · 本地裁判（浏览器 / Node 通用）
 * ============================================================
 *  把 server.js 里「自己打自己」那一小段房间逻辑搬到本进程内：
 *  建局、决定该谁行动、把动作交给 engine 判定、再把视角发回去。
 *
 *  对外长相和 WebSocket 完全一样（onopen / onmessage / send / close），
 *  所以 public/app.js 一行都不用改，只要把 WebSocket 换成这里返回的通道。
 *  消息格式也照抄 server.js（hello / joined / lobby / state / err），
 *  这样界面既不用重做，玩家看到的提示也和联机时一致。
 *
 *  这里只有单机：建房、加入、观战本来就要服务器，离线版不提供。
 * ============================================================
 */

const ENGINE = require('./engine');
const CARD_DATA = require('./cards');
const CONFIG = require('./config');

const Game = ENGINE.Game;
const DECKS = ENGINE.DECKS;

// 单机没有真实房间码，但界面会读它，给一个固定的假码
const SOLO_CODE = 'SOLO';

/* ---------------- 小工具 ---------------- */

function sanitizeName(name) {
  const s = String(name || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 12);
  return s || '无名玩家';
}

function findDeck(id) {
  return DECKS.find((d) => d.id === id) || null;
}

// 单机（自己打自己）：永远把“当前该行动的一方”当成本机视角，回合一切换画面自动翻面
// 换牌阶段要按 P1 → P2 的顺序各换一次，所以单独判一次
function soloPid(game) {
  if (!game) return 'P1';
  if (game.phase === 'mulligan') return game.players.P1.mullDone ? 'P2' : 'P1';
  return game.active;
}

/* ---------------- 房间 ---------------- */

function makeRoom(name, deckA, deckB) {
  return {
    code: SOLO_CODE,
    solo: true,
    name,
    deckA,
    deckB,
    game: null,
    status: 'lobby'
  };
}

function startGame(room) {
  room.game = new Game({
    p1: room.name + '·甲',
    p2: room.name + '·乙',
    deckP1: room.deckA,
    deckP2: room.deckB
  });
  room.status = 'playing';
}

function lobbyInfo(room) {
  const seat = (slot, name, deck) => ({ slot, name, deckId: deck.id, ready: true, online: true });
  return {
    t: 'lobby',
    code: room.code,
    you: 'P1',
    solo: true,
    watch: false,
    spectCount: 0,
    spectNames: [],
    status: room.status,
    players: [
      seat('P1', room.name + '·甲', room.deckA),
      seat('P2', room.name + '·乙', room.deckB)
    ]
  };
}

/* ---------------- 消息处理 ---------------- */

function handle(sock, raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch (e) { return; }
  if (!msg || typeof msg !== 'object') return;
  const t = msg.t;

  // 握手：把卡池、卡组、数值一并下发（联机时这些由 server.js 发）
  if (t === 'hello') {
    sock.reply({
      t: 'hello',
      token: 'offline',
      cards: CARD_DATA.cards,
      kwText: CARD_DATA.KW_TEXT,
      kwDesc: CARD_DATA.KW_DESC,
      decks: DECKS,
      config: CONFIG
    });
    return;
  }

  if (t === 'createSolo') {
    const dA = findDeck(msg.deckA || msg.deckId);
    const dB = findDeck(msg.deckB || msg.deckA || msg.deckId);
    if (!dA || !dB) { sock.reply({ t: 'err', msg: '单机模式要先选好两边的卡组' }); return; }
    // 离线版就一个座位，已经开过就直接用新卡组重开，避免出现“卡在房间里”的死路
    sock.room = makeRoom(sanitizeName(msg.name), dA, dB);
    sock.reply({ t: 'joined', code: SOLO_CODE, you: 'P1', solo: true });
    startGame(sock.room);
    sock.reply(lobbyInfo(sock.room));
    sock.emitState();
    return;
  }

  // 联机专有：离线版明确拒绝，不静默吞掉
  if (t === 'create' || t === 'join' || t === 'ready' || t === 'setDeck' || t === 'leave') {
    sock.reply({ t: 'err', msg: '离线版只有「自己打自己」，建房和加入要用电脑上的服务端' });
    return;
  }

  if (t === 'ping') { sock.reply({ t: 'pong' }); return; }

  const room = sock.room;
  if (!room || !room.game) { sock.reply({ t: 'err', msg: '还没开局' }); return; }

  if (t === 'rematch') {
    startGame(room);
    sock.reply(lobbyInfo(room));
    sock.emitState();
    return;
  }

  if (t === 'action') {
    const game = room.game;
    if (game.phase === 'over') { sock.reply({ t: 'err', msg: '对局已结束' }); return; }
    const pid = soloPid(game);
    const r = game.action(pid, msg.action || {});
    if (!r.ok) sock.reply({ t: 'err', msg: r.error || '操作无效' });
    sock.emitState();
    if (game.phase === 'over') {
      room.status = 'over';
      sock.reply(lobbyInfo(room));
    }
    return;
  }

  sock.reply({ t: 'err', msg: '离线版不支持这个操作' });
}

/* ---------------- 本地通道（长得像 WebSocket） ---------------- */

/**
 * 造一个和 WebSocket 接口一致的本地连接。
 * 只用到 app.js 会碰的那几个成员：readyState / onopen / onmessage / onclose /
 * onerror / send / close。
 *
 * 消息一律异步送出（setTimeout 0），模拟“发出去、对面回话”的节奏，
 * 免得界面在还没画完时就被回包打断。
 */
function createOfflineSocket() {
  const sock = {
    readyState: 0,        // 0 连接中，1 已连通，3 已关闭
    CONNECTING: 0,
    OPEN: 1,
    CLOSED: 3,
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    room: null
  };

  const outbox = [];
  let draining = false;

  function drain() {
    draining = false;
    while (outbox.length && sock.readyState === 1) {
      const data = outbox.shift();
      if (sock.onmessage) sock.onmessage({ data });
    }
  }

  function emit(obj) {
    outbox.push(JSON.stringify(obj));
    if (draining) return;
    draining = true;
    setTimeout(drain, 0);
  }

  sock.reply = emit;

  sock.send = function (text) {
    if (sock.readyState !== 1) return;
    handle(sock, text);
  };

  sock.emitState = function () {
    const game = sock.room && sock.room.game;
    if (!game) return;
    const pid = soloPid(game);
    emit({ t: 'state', view: game.view(pid), you: pid, solo: true });
  };

  sock.close = function () {
    if (sock.readyState === 3) return;
    sock.readyState = 3;
    if (sock.onclose) sock.onclose({});
  };

  // 和真连接一样：先连上，再让调用方发 hello
  setTimeout(() => {
    if (sock.readyState !== 0) return;
    sock.readyState = 1;
    if (sock.onopen) sock.onopen({});
  }, 0);

  return sock;
}

module.exports = { createOfflineSocket, soloPid, SOLO_CODE };
