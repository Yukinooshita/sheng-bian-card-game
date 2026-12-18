'use strict';
/** 浏览器内房间公用小工具：姓名清洗、房间码、token、单机座位视角、大厅信息结构 */
(function (SB) {
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function sanitizeName(name) {
    const s = String(name || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 12);
    return s || '无名玩家';
  }

  function newCode() {
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return code;
  }

  function newToken() {
    let s = '';
    for (let i = 0; i < 18; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  // 与 server.js 的 soloPid 一致：换牌阶段先甲后乙，对局中跟随当前行动方
  function soloPid(game) {
    if (!game) return 'P1';
    if (game.phase === 'mulligan') return game.players.P1.mullDone ? 'P2' : 'P1';
    return game.active;
  }

  function lobbyInfo(room, you) {
    const onlineSpecs = (room.spectators || []).filter((w) => w.online !== false);
    return {
      t: 'lobby',
      code: room.code,
      you,
      solo: !!room.solo,
      watch: you === 'SPEC',
      spectCount: onlineSpecs.length,
      spectNames: onlineSpecs.map((w) => w.name || '').filter(Boolean),
      status: room.status,
      players: ['P1', 'P2'].map((slot) => {
        const s = room.seats[slot];
        if (!s) return { slot, name: null, deckId: null, ready: false, online: false };
        return { slot, name: s.name, deckId: s.deckId, ready: !!s.ready, online: s.online !== false };
      })
    };
  }

  function metaOf(room) {
    const seats = {};
    ['P1', 'P2'].forEach((slot) => {
      const s = room.seats[slot];
      seats[slot] = s ? {
        name: s.name,
        deckId: s.deckId,
        ready: !!s.ready,
        token: s.token,
        cid: s.cid || ''
      } : null;
    });
    return {
      code: room.code,
      status: room.status,
      seq: room.seq || 0,
      seats,
      spectators: (room.spectators || []).map((w) => ({ name: w.name, token: w.token, cid: w.cid || '' })),
      record: room.game ? room.game.record() : null
    };
  }

  function recipientsOf(room) {
    const out = [];
    ['P1', 'P2'].forEach((slot) => {
      const s = room.seats[slot];
      if (s && s.token != null) out.push(s.token);
    });
    (room.spectators || []).forEach((w) => { if (w.token != null) out.push(w.token); });
    return out;
  }

  function willCidsOf(room) {
    const out = [];
    ['P1', 'P2'].forEach((slot) => {
      const s = room.seats[slot];
      if (s && s.cid) out.push(s.cid);
    });
    (room.spectators || []).forEach((w) => { if (w.cid) out.push(w.cid); });
    return out;
  }

  Object.assign(SB, {
    RoomUtil: { sanitizeName, newCode, newToken, soloPid, lobbyInfo, metaOf, recipientsOf, willCidsOf }
  });
})(window.SB = window.SB || {});
