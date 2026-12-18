'use strict';
/** 中继联机 · 房主模式：浏览器内房间状态机 + 定向投递 + 刷新恢复 */
(function (SB) {
  const X = SB.RelayCtx;
  const C = X.C;
  const { toast } = SB;
  const RoomCore = SB.RoomCore;

  function persistHost() {
    if (!C.hostCore) return;
    const m = C.hostCore.meta();
    if (!m) return;
    try { sessionStorage.setItem(X.HOST_KEY, JSON.stringify(m)); } catch (e) { /* ignore */ }
  }

  function hostDeliver(toToken, msg) {
    if (!toToken) return;
    if (toToken === C.token) { SB.handle(msg); return; }
    if (C.mqtt) C.mqtt.publish(X.inboxTopic(toToken), JSON.stringify(msg));
  }

  // 公共 broker 不保存 retained 消息：在线状态靠房主主动广播（新建/恢复/重连/有客人加入时）
  function publishPresence() {
    if (!C.mqtt || !C.hostCode || !C.hostCore) return;
    const room = C.hostCore.getRoom();
    const name = room && room.seats.P1 ? room.seats.P1.name : '';
    C.mqtt.publish(X.presenceTopic(C.hostCode), JSON.stringify({
      online: true,
      cid: C.cid,
      name,
      ts: Date.now()
    }));
  }

  function ensureGuestWillSub(c) {
    if (!c || !C.mqtt) return;
    const t = X.willTopic(c);
    if (C.hostGuestWillSubs.has(t)) return;
    C.hostGuestWillSubs.add(t);
    C.mqtt.subscribe(t);
  }

  function cleanupHostSubs() {
    if (C.mqtt) {
      if (C.hostInboxSub) C.mqtt.unsubscribe(C.hostInboxSub);
      C.hostGuestWillSubs.forEach((t) => C.mqtt.unsubscribe(t));
    }
    C.hostInboxSub = '';
    C.hostGuestWillSubs.clear();
  }

  function handleHostInbox(payload) {
    let env = null;
    try { env = JSON.parse(payload); } catch (e) { return; }
    if (!env || typeof env.from !== 'string' || !env.msg || !C.hostCore) return;
    const from = env.from;
    const fromCid = typeof env.cid === 'string' ? env.cid : '';
    const msg = env.msg;
    if (fromCid) ensureGuestWillSub(fromCid);
    switch (msg.t) {
      case 'hello':
        if (C.hostCore.resume(from, fromCid)) publishPresence();
        else hostDeliver(from, { t: 'closed', msg: '房间已关闭或需要重新加入' });
        break;
      case 'join':
        C.hostCore.join({ token: from, cid: fromCid, name: msg.name, watch: !!msg.watch, code: C.hostCode });
        publishPresence();
        break;
      case 'setDeck': C.hostCore.setDeck(from, msg.deckId); break;
      case 'ready': C.hostCore.ready(from, msg.ready); break;
      case 'action': C.hostCore.action(from, msg.action); break;
      case 'rematch': C.hostCore.rematch(from); break;
      case 'leave': C.hostCore.leave(from); break;
      case 'resync': C.hostCore.resync(from); break;
      case 'ping': hostDeliver(from, { t: 'pong' }); break;
      case '_bye': C.hostCore.bye(from, fromCid); break;
      default: break;
    }
  }

  function handleGuestWill(payload) {
    let p = null;
    try { p = JSON.parse(payload); } catch (e) { return; }
    if (!p || typeof p.from !== 'string' || !C.hostCore) return;
    C.hostCore.bye(p.from, p.cid || '');
  }

  async function createHost(obj) {
    if (C.mode !== 'idle') { toast('先返回大厅再创建房间', true); return; }
    if (C.creatingHost) return;
    if (C.busyJoin) { toast('正在恢复上次的房间，请稍候', true); return; }
    C.creatingHost = true;
    try {
      const name = RoomCore.sanitizeName(obj.name);
      const code = RoomCore.newCode();
      C.hostCode = code;
      C.hostInboxSub = X.hostInboxTopic(code);
      const subOk = await C.mqtt.subscribe(C.hostInboxSub);
      if (!subOk) {
        C.hostInboxSub = '';
        C.hostCode = '';
        toast('中继订阅失败，请稍后重试', true);
        return;
      }
      C.hostCore = RoomCore.create({
        engine: C.engineMod.engine,
        send: hostDeliver,
        onChange: persistHost
      });
      C.hostCore.createHost({ token: C.token, name, code, cid: C.cid });
      C.mode = 'host';
      publishPresence();
      persistHost();
      X.setRelayDot('online', '联机中继已连接（你是房主，浏览器当裁判）');
      toast('房间已创建：' + code);
    } catch (e) {
      if (C.hostCore) { C.hostCore.clear(); C.hostCore = null; }
      cleanupHostSubs();
      C.hostCode = '';
      C.mode = 'idle';
      toast('建房失败：' + (e && e.message ? e.message : e), true);
    } finally {
      C.creatingHost = false;
    }
  }

  async function tryRestoreHost() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(X.HOST_KEY) || 'null'); } catch (e) { saved = null; }
    if (!saved || !saved.code || !saved.seats || !saved.seats.P1) return false;
    if (saved.seats.P1.token !== C.token) {
      try { sessionStorage.removeItem(X.HOST_KEY); } catch (e) { /* ignore */ }
      return false;
    }
    let restored = null;
    try {
      C.hostCore = RoomCore.create({ engine: C.engineMod.engine, send: hostDeliver, onChange: persistHost });
      restored = C.hostCore.restoreHost(saved);
    } catch (e) {
      C.hostCore = null;
      try { sessionStorage.removeItem(X.HOST_KEY); } catch (err) { /* ignore */ }
      toast('恢复房主对局失败：' + (e && e.message ? e.message : e), true);
      return false;
    }
    C.hostCode = restored.code;
    C.hostInboxSub = X.hostInboxTopic(C.hostCode);
    C.mode = 'host';
    await C.mqtt.subscribe(C.hostInboxSub);
    ['P1', 'P2'].forEach((slot) => {
      const s = saved.seats[slot];
      if (s && s.cid) ensureGuestWillSub(s.cid);
    });
    (saved.spectators || []).forEach((w) => { if (w && w.cid) ensureGuestWillSub(w.cid); });
    C.hostCore.resume(C.token, C.cid);
    C.hostCore.rebroadcast();
    publishPresence();
    persistHost();
    X.setRelayDot('online', '联机中继已连接（你是房主，浏览器当裁判）');
    return true;
  }

  function leaveHost() {
    if (!C.hostCore) { C.mode = 'idle'; return; }
    const others = C.hostCore.recipients().filter((t) => t !== C.token);
    others.forEach((t) => {
      if (C.mqtt) C.mqtt.publish(X.inboxTopic(t), JSON.stringify({ t: 'closed', msg: '房主已离开，房间已关闭' }));
    });
    if (C.mqtt && C.hostCode) C.mqtt.publish(X.presenceTopic(C.hostCode), JSON.stringify({ online: false }));
    cleanupHostSubs();
    try { sessionStorage.removeItem(X.HOST_KEY); } catch (e) { /* ignore */ }
    C.hostCore.clear();
    C.hostCore = null;
    C.hostCode = '';
    C.mode = 'idle';
    X.setRelayDot('online', '联机中继已连接');
  }

  Object.assign(SB, {
    RelayHost: {
      persistHost,
      hostDeliver,
      publishPresence,
      ensureGuestWillSub,
      cleanupHostSubs,
      handleHostInbox,
      handleGuestWill,
      createHost,
      tryRestoreHost,
      leaveHost
    }
  });
})(window.SB = window.SB || {});
