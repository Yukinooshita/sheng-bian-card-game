'use strict';
/**
 * 本地传输层：没有服务器时在浏览器里直接跑「单机 · 自己打自己」。
 *
 * 收发的消息与 server.js 完全一致（hello / joined / lobby / state / err / toast），
 * 所以牌桌、操作、弹层等前端模块不需要知道规则跑在本地还是服务器。
 * 引擎由 engine-loader.js 按需加载，每次打开页面读的都是线上最新文件。
 */
(function (SB) {
  const { S, toast } = SB;
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const STORE_KEY = 'sb_local_game';

  let mod = null;      // { engine, cards, config }
  let loading = null;
  let room = null;     // { code, solo, status, seats, game }

  function sanitizeName(name) {
    const s = String(name || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 12);
    return s || '无名玩家';
  }

  function newToken() {
    let s = '';
    for (let i = 0; i < 18; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  function newCode() {
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return code;
  }

  // 与 server.js 的 soloPid 一致：换牌阶段先甲后乙，对局中跟随当前行动方
  function soloPid(g) {
    if (!g) return 'P1';
    if (g.phase === 'mulligan') return g.players.P1.mullDone ? 'P2' : 'P1';
    return g.active;
  }

  function lobbyInfo(r) {
    return {
      t: 'lobby',
      code: r.code,
      you: 'P1',
      solo: true,
      watch: false,
      spectCount: 0,
      spectNames: [],
      status: r.status,
      players: ['P1', 'P2'].map((slot) => {
        const s = r.seats[slot];
        return { slot, name: s.name, deckId: s.deckId, ready: s.ready, online: !!s.online };
      })
    };
  }

  function emit(msg) {
    if (SB.handle) SB.handle(msg);
  }

  function broadcastState() {
    const g = room && room.game;
    if (!g) return;
    const pid = soloPid(g);
    emit({ t: 'state', view: g.view(pid), you: pid, solo: true });
  }

  function saveRecord() {
    if (!room || !room.game) return;
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ code: room.code, record: room.game.record() }));
    } catch (e) { /* 存不下就算了，不影响对局 */ }
  }

  function clearRecord() {
    try { sessionStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
  }

  function startGame() {
    if (!room) return;
    const a = room.seats.P1;
    const b = room.seats.P2;
    const deckA = mod.engine.DECKS.find((d) => d.id === a.deckId);
    const deckB = mod.engine.DECKS.find((d) => d.id === b.deckId);
    if (!deckA || !deckB) {
      emit({ t: 'err', msg: '单机模式要先选好两边的卡组' });
      return;
    }
    room.game = new mod.engine.Game({
      p1: a.name,
      p2: b.name,
      deckP1: deckA,
      deckP2: deckB,
      config: { interactive: true }
    });
    room.status = 'playing';
    a.ready = false;
    b.ready = false;
    saveRecord();
    emit(lobbyInfo(room));
    broadcastState();
  }

  function createSolo(msg) {
    const deckA = mod.engine.DECKS.find((d) => d.id === (msg.deckA || msg.deckId));
    const deckB = mod.engine.DECKS.find((d) => d.id === (msg.deckB || msg.deckA || msg.deckId));
    if (!deckA || !deckB) {
      emit({ t: 'err', msg: '单机模式要先选好两边的卡组' });
      return;
    }
    const name = sanitizeName(msg.name);
    room = {
      code: newCode(),
      solo: true,
      status: 'lobby',
      seats: {
        P1: { name: name + '·甲', deckId: deckA.id, ready: true, online: true },
        P2: { name: name + '·乙', deckId: deckB.id, ready: true, online: false }
      },
      game: null
    };
    emit({ t: 'joined', code: room.code, you: 'P1', solo: true });
    startGame();
  }

  function doAction(msg) {
    if (!room || !room.game) return;
    const g = room.game;
    const action = msg.action || {};
    if (g.phase === 'over' && action.type !== 'rematch') {
      emit({ t: 'err', msg: '对局已结束' });
      return;
    }
    const r = g.action(soloPid(g), action);
    if (!r.ok) emit({ t: 'err', msg: r.error || '操作无效' });
    broadcastState();
    if (g.phase === 'over') {
      room.status = 'over';
      emit(lobbyInfo(room));
    }
    saveRecord();
  }

  function rematch() {
    if (!room || !room.game) return;
    startGame();
  }

  function restoreRecord() {
    if (room) return;
    let raw = null;
    try { raw = sessionStorage.getItem(STORE_KEY); } catch (e) { return; }
    if (!raw) return;
    let saved = null;
    try { saved = JSON.parse(raw); } catch (e) { clearRecord(); return; }
    const rec = saved && saved.record;
    if (!rec || !Array.isArray(rec.actions)) { clearRecord(); return; }
    let game = null;
    try { game = mod.engine.replay(rec); } catch (e) { clearRecord(); return; }
    if (!mod.engine.DECKS.some((d) => d.id === rec.deckP1) || !mod.engine.DECKS.some((d) => d.id === rec.deckP2)) {
      clearRecord();
      return;
    }
    room = {
      code: saved.code || newCode(),
      solo: true,
      status: game.phase === 'over' ? 'over' : 'playing',
      seats: {
        P1: { name: rec.p1, deckId: rec.deckP1, ready: false, online: true },
        P2: { name: rec.p2, deckId: rec.deckP2, ready: false, online: false }
      },
      game
    };
    emit({ t: 'joined', code: room.code, you: 'P1', solo: true, resumed: true });
    emit(lobbyInfo(room));
    broadcastState();
  }

  function localSend(obj) {
    if (!obj) return;
    if (!mod) { toast('离线引擎还在加载，请稍候再试', true); return; }
    const t = obj.t;
    if (t === 'createSolo') { createSolo(obj); return; }
    if (t === 'action') { doAction(obj); return; }
    if (t === 'rematch') { rematch(); return; }
    if (t === 'leave') { room = null; clearRecord(); return; }
    if (t === 'ping') { emit({ t: 'pong' }); return; }
    if (t === 'create' || t === 'join' || t === 'setDeck' || t === 'ready') {
      emit({ t: 'err', msg: '离线单机版只支持「自己打自己 · 单机」' });
    }
  }

  function setDot(cls, title) {
    const d = typeof document !== 'undefined' && document.getElementById ? document.getElementById('connDot') : null;
    if (!d) return;
    d.className = 'dot ' + cls;
    d.title = title;
  }

  function applyLocalUi() {
    if (typeof document === 'undefined') return;
    const hide = (id) => {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    };
    hide('createBtn');
    const joinRow = document.querySelector('.join-row');
    if (joinRow) joinRow.classList.add('hidden');
    const hint = document.querySelector('#lobby .panel .hint');
    if (hint) hint.textContent = '离线单机版：规则直接在浏览器里运行，不需要电脑和网络；点下面「自己打自己 · 单机」选两边卡组就能开局。';
  }

  function localConnect() {
    if (mod) return Promise.resolve();
    if (loading) return loading;
    S.local = true;
    setDot('', '正在加载离线引擎…');
    if (SB.bootShow) SB.bootShow('正在导入离线引擎…');
    loading = (async () => {
      try {
        mod = await SB.loadEngine((p) => { if (SB.bootProgress) SB.bootProgress(p); });
      } catch (e) {
        S.local = false;
        loading = null;
        setDot('offline', '离线引擎加载失败');
        const reason = e && e.message ? e.message : String(e);
        if (SB.bootFail) SB.bootFail('离线引擎导入失败：' + reason);
        toast('离线引擎加载失败：' + reason, true);
        return;
      }
      let token = S.token || '';
      if (!token || token.length < 8) token = newToken();
      S.token = token;
      try { localStorage.setItem('sb_token', token); } catch (e) { /* ignore */ }
      emit({
        t: 'hello',
        token,
        cards: mod.cards.cards,
        kwText: mod.cards.KW_TEXT,
        kwDesc: mod.cards.KW_DESC,
        decks: mod.engine.DECKS,
        config: mod.config
      });
      applyLocalUi();
      setDot('online', '离线单机（浏览器内运行）');
      restoreRecord();
      if (SB.ensureSw) SB.ensureSw();
      if (SB.warmOfflineCache) SB.warmOfflineCache();
    })();
    return loading;
  }

  Object.assign(SB, { localConnect, localSend });
})(window.SB = window.SB || {});
