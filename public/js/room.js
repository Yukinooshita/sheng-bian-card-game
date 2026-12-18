'use strict';
/**
 * 浏览器内的房间状态机：消息格式与 server.js 一致。
 * 单机（自己打自己）与中继联机（房主浏览器当裁判）共用；
 * 规则判定交给浏览器加载的 engine，本模块只编排座位、准备、动作与恢复。
 */
(function (SB) {
  const U = SB.RoomUtil;
  const sanitizeName = U.sanitizeName;
  const newCode = U.newCode;
  const soloPid = U.soloPid;
  const lobbyInfo = U.lobbyInfo;

  /**
   * env:
   *   engine   浏览器加载的 engine 模块（Game / DECKS / replay）
   *   send     send(token, msg) 把消息投递给某个身份（token 由房间记录）
   *   onChange 房间状态变化后回调（用于房主快照 / 单机存档）
   */
  function create(env) {
    if (!env || !env.engine) throw new Error('RoomCore 需要 engine');
    const engine = env.engine;
    const send = env.send || function () {};
    const onChange = env.onChange || function () {};
    let room = null;

    function deckOf(id) { return engine.DECKS.find((d) => d.id === id) || null; }

    function seatOf(token) {
      if (!room) return null;
      for (const slot of ['P1', 'P2']) {
        const s = room.seats[slot];
        if (s && s.token != null && s.token === token) return { slot, seat: s };
      }
      return null;
    }

    function specOf(token) {
      if (!room) return -1;
      return (room.spectators || []).findIndex((w) => w.token === token);
    }

    function toSeat(slot, msg) {
      const s = room && room.seats[slot];
      if (s && s.token != null) send(s.token, msg);
    }

    function toSpecs(msg) {
      if (!room) return;
      (room.spectators || []).forEach((w) => { if (w.token != null) send(w.token, msg); });
    }

    function broadcastLobby() {
      if (!room) return;
      ['P1', 'P2'].forEach((slot) => {
        if (room.seats[slot]) toSeat(slot, lobbyInfo(room, slot));
      });
      if ((room.spectators || []).length) toSpecs(lobbyInfo(room, 'SPEC'));
    }

    function broadcastState() {
      if (!room || !room.game) return;
      room.seq = (room.seq || 0) + 1;
      const seq = room.seq;
      if (room.solo) {
        const pid = soloPid(room.game);
        toSeat('P1', { t: 'state', view: room.game.view(pid), you: pid, solo: true, seq });
        return;
      }
      ['P1', 'P2'].forEach((slot) => {
        if (!room.seats[slot]) return;
        toSeat(slot, { t: 'state', view: room.game.view(slot), you: slot, seq });
      });
      if ((room.spectators || []).length) {
        toSpecs({ t: 'state', view: room.game.specView(), you: 'SPEC', seq });
      }
    }

    function startGame() {
      if (!room) return false;
      const a = room.seats.P1;
      const b = room.seats.P2;
      if (!a || !b) return false;
      const deckA = deckOf(a.deckId);
      const deckB = deckOf(b.deckId);
      if (!deckA || !deckB) {
        if (room.solo) send(a.token, { t: 'err', msg: '单机模式要先选好两边的卡组' });
        else ['P1', 'P2'].forEach((slot) => toSeat(slot, { t: 'err', msg: '双方都需要先选好卡组' }));
        return false;
      }
      room.game = new engine.Game({ p1: a.name, p2: b.name, deckP1: deckA, deckP2: deckB, config: { interactive: true } });
      room.status = 'playing';
      a.ready = false;
      b.ready = false;
      broadcastLobby();
      broadcastState();
      onChange();
      return true;
    }

    /* ---------------- 单机 / 房主创建与恢复 ---------------- */

    function createSolo(opts) {
      const deckA = deckOf(opts.deckA);
      const deckB = deckOf(opts.deckB);
      if (!deckA || !deckB) {
        send(opts.token, { t: 'err', msg: '单机模式要先选好两边的卡组' });
        return false;
      }
      const name = sanitizeName(opts.name);
      room = {
        code: opts.code || newCode(),
        solo: true,
        status: 'lobby',
        seq: 0,
        seats: {
          P1: { token: opts.token, name: name + '·甲', deckId: deckA.id, ready: true, online: true },
          P2: { token: null, name: name + '·乙', deckId: deckB.id, ready: true, online: false, virtual: true }
        },
        spectators: [],
        game: null
      };
      send(opts.token, { t: 'joined', code: room.code, you: 'P1', solo: true });
      startGame();
      return true;
    }

    function restoreSolo(opts) {
      const rec = opts.rec;
      const game = opts.game;
      room = {
        code: opts.code || newCode(),
        solo: true,
        status: game.phase === 'over' ? 'over' : 'playing',
        seq: 0,
        seats: {
          P1: { token: opts.token, name: rec.p1, deckId: rec.deckP1, ready: false, online: true },
          P2: { token: null, name: rec.p2, deckId: rec.deckP2, ready: false, online: false, virtual: true }
        },
        spectators: [],
        game
      };
      send(opts.token, { t: 'joined', code: room.code, you: 'P1', solo: true, resumed: true });
      broadcastLobby();
      broadcastState();
      return room;
    }

    function createHost(opts) {
      room = {
        code: opts.code || newCode(),
        solo: false,
        status: 'lobby',
        seq: 0,
        seats: {
          P1: { token: opts.token, name: sanitizeName(opts.name), deckId: null, ready: false, online: true, cid: opts.cid || '' },
          P2: null
        },
        spectators: [],
        game: null
      };
      send(opts.token, { t: 'joined', code: room.code, you: 'P1' });
      broadcastLobby();
      onChange();
      return room;
    }

    function restoreHost(meta) {
      if (!meta || !meta.code || !meta.seats) throw new Error('房主快照无效');
      const seats = { P1: null, P2: null };
      ['P1', 'P2'].forEach((slot) => {
        const s = meta.seats[slot];
        if (!s || !s.name) return;
        seats[slot] = {
          token: s.token || null,
          name: s.name,
          deckId: s.deckId || null,
          ready: !!s.ready,
          online: false,
          cid: s.cid || ''
        };
      });
      if (!seats.P1) throw new Error('房主快照缺少 P1');
      let game = null;
      if (meta.record) game = engine.replay(meta.record);
      room = {
        code: meta.code,
        solo: false,
        status: meta.status || (game ? 'playing' : 'lobby'),
        seq: Number(meta.seq) || 0,
        seats,
        spectators: (meta.spectators || []).map((w) => ({
          token: w.token || null,
          name: w.name || '',
          online: false,
          cid: w.cid || ''
        })),
        game
      };
      if (game && game.phase === 'over') room.status = 'over';
      return room;
    }

    /* ---------------- 加入 / 重连 ---------------- */

    function resume(token, cid) {
      if (!room) return false;
      const hit = seatOf(token);
      if (hit) {
        if (cid) hit.seat.cid = cid;
        hit.seat.online = true;
        send(token, { t: 'joined', code: room.code, you: hit.slot, resumed: true, solo: !!room.solo });
        broadcastLobby();
        if (room.game) {
          if (room.solo) {
            const pid = soloPid(room.game);
            send(token, { t: 'state', view: room.game.view(pid), you: pid, solo: true, seq: room.seq || 0 });
          } else {
            send(token, { t: 'state', view: room.game.view(hit.slot), you: hit.slot, seq: room.seq || 0 });
          }
        }
        onChange();
        return true;
      }
      const si = specOf(token);
      if (si >= 0) {
        const sp = room.spectators[si];
        if (cid) sp.cid = cid;
        sp.online = true;
        send(token, { t: 'joined', code: room.code, you: 'SPEC', watch: true, resumed: true });
        broadcastLobby();
        if (room.game) send(token, { t: 'state', view: room.game.specView(), you: 'SPEC', seq: room.seq || 0 });
        onChange();
        return true;
      }
      return false;
    }

    function join(opts) {
      const token = opts.token;
      const code = String(opts.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!room || room.code !== code) {
        send(token, { t: 'err', msg: '房间不存在，检查一下房间码' });
        return false;
      }
      if (seatOf(token) || specOf(token) >= 0) {
        send(token, { t: 'err', msg: '你已经在房间里了' });
        return false;
      }
      if (opts.watch) {
        room.spectators.push({ token, name: sanitizeName(opts.name), online: true, cid: opts.cid || '' });
        send(token, { t: 'joined', code: room.code, you: 'SPEC', watch: true });
        broadcastLobby();
        if (room.game) send(token, { t: 'state', view: room.game.specView(), you: 'SPEC', seq: room.seq || 0 });
        onChange();
        return true;
      }
      let slot = null;
      if (!room.seats.P1) slot = 'P1';
      else if (!room.seats.P2) slot = 'P2';
      if (!slot) {
        send(token, { t: 'err', msg: '房间已满（想旁观可以在大厅点“观战”）' });
        return false;
      }
      room.seats[slot] = {
        token,
        name: sanitizeName(opts.name),
        deckId: null,
        ready: false,
        online: true,
        cid: opts.cid || ''
      };
      send(token, { t: 'joined', code: room.code, you: slot });
      broadcastLobby();
      if (room.game) send(token, { t: 'state', view: room.game.view(slot), you: slot, seq: room.seq || 0 });
      onChange();
      return true;
    }

    /* ---------------- 大厅 / 对局消息 ---------------- */

    function rejectToken(token) {
      send(token, { t: 'err', msg: '请先创建或加入房间' });
    }

    function seatOrReject(token) {
      if (!room) { rejectToken(token); return null; }
      const hit = seatOf(token);
      if (hit) return hit;
      if (specOf(token) >= 0) send(token, { t: 'err', msg: '观战中，不能操作' });
      else rejectToken(token);
      return null;
    }

    function setDeck(token, deckId) {
      const hit = seatOrReject(token);
      if (!hit) return;
      if (room.status !== 'lobby') return;
      if (!deckOf(deckId)) { send(token, { t: 'err', msg: '没有这个卡组' }); return; }
      hit.seat.deckId = deckId;
      hit.seat.ready = false;
      broadcastLobby();
      onChange();
    }

    function ready(token, yes) {
      const hit = seatOrReject(token);
      if (!hit) return;
      if (room.status !== 'lobby') return;
      if (!hit.seat.deckId) { send(token, { t: 'err', msg: '先选一个卡组' }); return; }
      hit.seat.ready = !!yes;
      broadcastLobby();
      if (room.seats.P1 && room.seats.P2 && room.seats.P1.ready && room.seats.P2.ready) startGame();
      else onChange();
    }

    function action(token, actRaw) {
      const hit = seatOrReject(token);
      if (!hit) return;
      if (!room.game) return;
      const act = actRaw || {};
      if (room.game.phase === 'over' && act.type !== 'rematch') {
        send(token, { t: 'err', msg: '对局已结束' });
        return;
      }
      const pid = room.solo ? soloPid(room.game) : hit.slot;
      const r = room.game.action(pid, act);
      if (!r.ok) send(token, { t: 'err', msg: r.error || '操作无效' });
      broadcastState();
      if (room.game.phase === 'over') {
        room.status = 'over';
        ['P1', 'P2'].forEach((slot) => {
          if (room.seats[slot] && room.seats[slot].token != null) toSeat(slot, lobbyInfo(room, slot));
        });
      }
      onChange();
    }

    function rematch(token) {
      const hit = seatOrReject(token);
      if (!hit) return;
      if (room.solo) {
        if (!room.game) return;
        startGame();
        return;
      }
      if (room.status !== 'over' && room.status !== 'playing') return;
      hit.seat.ready = true;
      const a = room.seats.P1;
      const b = room.seats.P2;
      if (a && b && a.ready && b.ready) {
        room.game = null;
        room.status = 'lobby';
        a.ready = false;
        b.ready = false;
        startGame();
      } else {
        broadcastLobby();
        send(token, { t: 'toast', msg: '已准备，等待对手' });
        onChange();
      }
    }

    function bye(token, cid) {
      if (!room) return;
      const hit = seatOf(token);
      if (hit) {
        if (cid && hit.seat.cid && hit.seat.cid !== cid) return;
        if (hit.seat.online === false) return;
        hit.seat.online = false;
        broadcastLobby();
        onChange();
        return;
      }
      const si = specOf(token);
      if (si >= 0) {
        const sp = room.spectators[si];
        if (cid && sp.cid && sp.cid !== cid) return;
        if (sp.online === false) return;
        sp.online = false;
        broadcastLobby();
        onChange();
      }
    }

    function leave(token) {
      if (!room) return;
      const si = specOf(token);
      if (si >= 0) {
        room.spectators.splice(si, 1);
        broadcastLobby();
        onChange();
        return;
      }
      const hit = seatOf(token);
      if (!hit) return;
      hit.seat.online = false;
      hit.seat.token = null;
      hit.seat.cid = '';
      broadcastLobby();
      onChange();
    }

    function resync(token) {
      if (!room || !room.game) return;
      const hit = seatOf(token);
      if (hit) {
        if (room.solo) {
          const pid = soloPid(room.game);
          send(token, { t: 'state', view: room.game.view(pid), you: pid, solo: true, seq: room.seq || 0 });
        } else {
          send(token, { t: 'state', view: room.game.view(hit.slot), you: hit.slot, seq: room.seq || 0 });
        }
        return;
      }
      if (specOf(token) >= 0) {
        send(token, { t: 'state', view: room.game.specView(), you: 'SPEC', seq: room.seq || 0 });
      }
    }

    /* ---------------- 查询与快照 ---------------- */

    function rebroadcast() {
      if (!room) return;
      broadcastLobby();
      broadcastState();
      onChange();
    }

    function meta() { return room ? U.metaOf(room) : null; }
    function recipients() { return room ? U.recipientsOf(room) : []; }
    function willCids() { return room ? U.willCidsOf(room) : []; }

    return {
      createSolo,
      restoreSolo,
      createHost,
      restoreHost,
      join,
      resume,
      setDeck,
      ready,
      action,
      rematch,
      bye,
      leave,
      resync,
      rebroadcast,
      meta,
      recipients,
      willCids,
      getRoom: () => room,
      getGame: () => (room ? room.game : null),
      clear: () => { room = null; }
    };
  }

  Object.assign(SB, {
    RoomCore: {
      create,
      sanitizeName: U.sanitizeName,
      newCode: U.newCode,
      newToken: U.newToken,
      soloPid: U.soloPid,
      lobbyInfo: U.lobbyInfo
    }
  });
})(window.SB = window.SB || {});
