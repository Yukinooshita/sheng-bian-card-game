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
  const RoomCore = SB.RoomCore;
  const STORE_KEY = 'sb_local_game';

  let mod = null;      // { engine, cards, config }
  let loading = null;
  let core = null;     // 浏览器内房间状态机（见 room.js）

  function emit(msg) {
    if (SB.handle) SB.handle(msg);
  }

  function ensureCore() {
    if (core) return core;
    core = RoomCore.create({
      engine: mod.engine,
      send: function (token, msg) { emit(msg); },
      onChange: saveRecord
    });
    return core;
  }

  function saveRecord() {
    if (!core) return;
    const room = core.getRoom();
    const game = core.getGame();
    if (!room || !game) return;
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({ code: room.code, record: game.record() }));
    } catch (e) { /* 存不下就算了，不影响对局 */ }
  }

  function clearRecord() {
    try { sessionStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
  }

  function createSolo(msg) {
    ensureCore().createSolo({
      token: S.token,
      name: msg.name,
      deckA: msg.deckA || msg.deckId,
      deckB: msg.deckB || msg.deckA || msg.deckId
    });
  }

  function doAction(msg) {
    if (!core) return;
    const room = core.getRoom();
    if (!room || !room.game) return;
    core.action(room.seats.P1.token, msg.action || {});
  }

  function rematch() {
    if (!core) return;
    const room = core.getRoom();
    if (!room || !room.game) return;
    core.rematch(room.seats.P1.token);
  }

  function restoreRecord() {
    if (!core || core.getRoom()) return;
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
    core.restoreSolo({
      token: S.token,
      code: saved.code || RoomCore.newCode(),
      game,
      rec
    });
  }

  function localSend(obj) {
    if (!obj) return;
    if (!mod) { toast('离线引擎还在加载，请稍候再试', true); return; }
    ensureCore();
    const t = obj.t;
    if (t === 'createSolo') { createSolo(obj); return; }
    if (t === 'action') { doAction(obj); return; }
    if (t === 'rematch') { rematch(); return; }
    if (t === 'leave') { core.clear(); clearRecord(); return; }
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
      if (!token || token.length < 8) token = RoomCore.newToken();
      S.token = token;
      try { localStorage.setItem('sb_token', token); } catch (e) { /* ignore */ }
      ensureCore();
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
