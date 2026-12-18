'use strict';
/** 中继联机模式里的「自己打自己 · 单机」（规则在浏览器内跑，刷新可恢复） */
(function (SB) {
  const X = SB.RelayCtx;
  const C = X.C;
  const RoomCore = SB.RoomCore;

  function saveSolo() {
    if (!C.soloCore) return;
    const room = C.soloCore.getRoom();
    const game = C.soloCore.getGame();
    if (!room || !game) return;
    try {
      sessionStorage.setItem(X.SOLO_KEY, JSON.stringify({ code: room.code, record: game.record() }));
    } catch (e) { /* ignore */ }
  }

  function clearSoloRecord() {
    try { sessionStorage.removeItem(X.SOLO_KEY); } catch (e) { /* ignore */ }
  }

  function makeSoloCore() {
    return RoomCore.create({
      engine: C.engineMod.engine,
      send: function (t, msg) { SB.handle(msg); },
      onChange: saveSolo
    });
  }

  function startSolo(obj) {
    if (!C.soloCore) C.soloCore = makeSoloCore();
    const ok = C.soloCore.createSolo({
      token: C.token,
      name: obj.name,
      deckA: obj.deckA || obj.deckId,
      deckB: obj.deckB || obj.deckA || obj.deckId
    });
    if (ok) {
      C.mode = 'solo';
      X.setRelayDot('online', '联机中继已连接（单机在浏览器内运行）');
    }
  }

  function soloLeave() {
    if (C.soloCore) C.soloCore.clear();
    clearSoloRecord();
    C.mode = 'idle';
    X.setRelayDot('online', '联机中继已连接');
  }

  function tryRestoreSolo() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(X.SOLO_KEY) || 'null'); } catch (e) { saved = null; }
    if (!saved || !saved.record || !Array.isArray(saved.record.actions)) {
      if (saved) clearSoloRecord();
      return false;
    }
    const rec = saved.record;
    const decks = C.engineMod.engine.DECKS;
    if (!decks.some((d) => d.id === rec.deckP1) || !decks.some((d) => d.id === rec.deckP2)) {
      clearSoloRecord();
      return false;
    }
    let game = null;
    try { game = C.engineMod.engine.replay(rec); } catch (e) { clearSoloRecord(); return false; }
    C.soloCore = makeSoloCore();
    C.soloCore.restoreSolo({ token: C.token, code: saved.code || RoomCore.newCode(), game, rec });
    C.mode = 'solo';
    X.setRelayDot('online', '联机中继已连接（单机已恢复）');
    return true;
  }

  Object.assign(SB, {
    RelaySolo: { startSolo, soloLeave, tryRestoreSolo, saveSolo }
  });
})(window.SB = window.SB || {});
