'use strict';
/** 中继联机 · 客人 / 观战：加入、自动恢复、在线状态与 seq 缺口补发 */
(function (SB) {
  const X = SB.RelayCtx;
  const C = X.C;
  const { toast } = SB;
  const RECONNECT_CONFIRM_MS = 8000;
  let confirmTimer = null;

  function clearConfirmTimer() {
    if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null; }
  }

  // 客人断线重连后主动向房主报到；房主已离开/不在线时超时按房间关闭处理，避免卡在旧房间
  function confirmReconnect() {
    if (C.mode !== 'guest' && C.mode !== 'spec') return;
    clearConfirmTimer();
    X.sendGuestHello();
    confirmTimer = setTimeout(() => {
      confirmTimer = null;
      if (C.mode === 'guest' || C.mode === 'spec') finishGuestClosed('与房主的连接已断开，房间已关闭');
    }, RECONNECT_CONFIRM_MS);
  }

  function cleanupGuestListeners() {
    clearConfirmTimer();
    if (C.mqtt) {
      if (C.guestOwnInboxSub) C.mqtt.unsubscribe(C.guestOwnInboxSub);
      if (C.guestPresenceSub) C.mqtt.unsubscribe(C.guestPresenceSub);
      if (C.guestHostWillSub) C.mqtt.unsubscribe(C.guestHostWillSub);
    }
    C.guestOwnInboxSub = '';
    C.guestPresenceSub = '';
    C.guestHostWillSub = '';
    C.presenceState = null;
    if (C.pendingReply) {
      const p = C.pendingReply;
      C.pendingReply = null;
      clearTimeout(p.timer);
      p.resolve(null);
    }
  }

  function markHostOffline() {
    if (C.mode !== 'guest' && C.mode !== 'spec') return;
    if (C.hostOffline) return;
    C.hostOffline = true;
    X.setRelayDot('offline', '房主离线，等待重连…');
    toast('房主离线，等待重连…', true);
    if (C.offlineTimer) clearTimeout(C.offlineTimer);
    C.offlineTimer = setTimeout(() => {
      C.offlineTimer = null;
      if (C.hostOffline) finishGuestClosed('房主已离开，房间已关闭');
    }, X.HOST_OFFLINE_GRACE_MS);
  }

  function applyHostPresence(p) {
    if (p.online) {
      const cidChanged = !!p.cid && !!C.hostCid && p.cid !== C.hostCid;
      if (p.cid) X.subscribeHostWill(p.cid);
      if (C.hostOffline || cidChanged) {
        C.hostOffline = false;
        if (C.offlineTimer) { clearTimeout(C.offlineTimer); C.offlineTimer = null; }
        toast('房主已重新上线');
        X.sendGuestHello();
      }
      X.setRelayDot('online', '联机中继已连接');
    } else {
      markHostOffline();
    }
  }

  function handlePresence(payload) {
    const p = X.parsePresence(payload);
    C.presenceState = p;
    if (C.mode === 'guest' || C.mode === 'spec') applyHostPresence(p);
  }

  function finishGuestClosed(text) {
    if (C.mode !== 'guest' && C.mode !== 'spec') return;
    cleanupGuestListeners();
    if (C.offlineTimer) { clearTimeout(C.offlineTimer); C.offlineTimer = null; }
    C.hostOffline = false;
    C.mode = 'idle';
    C.guestCode = '';
    C.hostCid = '';
    C.lastSeq = 0;
    X.clearSavedRoom();
    X.setRelayDot('online', '联机中继已连接');
    SB.handle({ t: 'closed', msg: text });
  }

  function handleGuestInbox(payload) {
    let msg = null;
    try { msg = JSON.parse(payload); } catch (e) { return; }
    if (!msg || !msg.t) return;
    clearConfirmTimer();
    if (msg.t === 'joined' && !msg.solo) {
      C.mode = (msg.watch || msg.you === 'SPEC') ? 'spec' : 'guest';
      if (msg.code) C.guestCode = msg.code;
      C.lastSeq = 0;
      if (C.presenceState && C.presenceState.online && C.presenceState.cid) X.subscribeHostWill(C.presenceState.cid);
    }
    if (msg.t === 'state' && typeof msg.seq === 'number') {
      if (C.lastSeq > 0 && msg.seq > C.lastSeq + 1) X.requestResync();
      if (msg.seq > C.lastSeq) C.lastSeq = msg.seq;
    }
    if (C.pendingReply && (msg.t === 'joined' || msg.t === 'err')) {
      const p = C.pendingReply;
      C.pendingReply = null;
      clearTimeout(p.timer);
      p.resolve(msg);
    }
    if (msg.t === 'closed') {
      finishGuestClosed(msg.msg || '房间已关闭');
      return;
    }
    SB.handle(msg);
  }

  function askHost(msg, timeoutMs, timeoutText) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (C.pendingReply && C.pendingReply.timer === timer) {
          C.pendingReply = null;
          toast(timeoutText || '房主没有回应，请检查房间码或稍后重试', true);
          resolve(null);
        }
      }, timeoutMs);
      C.pendingReply = { resolve, timer };
      if (!X.sendGuestEnvelope(msg)) {
        C.pendingReply = null;
        clearTimeout(timer);
        toast('连接断开，正在重连…', true);
        resolve(null);
      }
    });
  }

  async function prepareGuestListeners(code) {
    C.presenceState = null;
    C.guestOwnInboxSub = X.inboxTopic(C.token);
    C.guestPresenceSub = X.presenceTopic(code);
    await Promise.all([
      C.mqtt.subscribe(C.guestOwnInboxSub),
      C.mqtt.subscribe(C.guestPresenceSub)
    ]);
  }

  async function joinRoom(obj) {
    if (C.mode !== 'idle') { toast('已经在房间里了，先返回大厅', true); return; }
    if (C.busyJoin) { toast('正在处理加入请求，请稍候', true); return; }
    const code = String(obj.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 4) { SB.handle({ t: 'err', msg: '房间不存在，检查一下房间码' }); return; }
    C.busyJoin = true;
    try {
      C.guestCode = code;
      C.hostCid = '';
      C.hostOffline = false;
      C.lastSeq = 0;
      await prepareGuestListeners(code);
      const reply = await askHost(
        { t: 'join', code, name: obj.name, watch: !!obj.watch },
        X.JOIN_TIMEOUT_MS,
        '房间不存在，或房主不在线（房主需保持页面打开）'
      );
      if (!reply || reply.t !== 'joined') {
        cleanupGuestListeners();
        C.guestCode = '';
        return;
      }
      X.setRelayDot('online', '联机中继已连接');
    } finally {
      C.busyJoin = false;
    }
  }

  async function autoResume() {
    let code = '';
    try { code = localStorage.getItem('sb_room') || ''; } catch (e) { code = ''; }
    if (!code || C.mode !== 'idle' || C.busyJoin) return;
    C.busyJoin = true;
    try {
      C.guestCode = code;
      C.hostCid = '';
      C.hostOffline = false;
      C.lastSeq = 0;
      await prepareGuestListeners(code);
      const reply = await askHost({ t: 'hello', token: C.token }, X.AUTO_REPLY_MS, '之前的房间已关闭，已回到大厅');
      if (!reply || reply.t !== 'joined') {
        cleanupGuestListeners();
        C.guestCode = '';
        X.clearSavedRoom();
        if (!reply) toast('之前的房间已关闭，已回到大厅', true);
        return;
      }
      X.setRelayDot('online', '联机中继已连接');
    } finally {
      C.busyJoin = false;
    }
  }

  function leaveGuest() {
    if (C.mode !== 'guest' && C.mode !== 'spec') return;
    if (C.mqtt) X.sendGuestEnvelope({ t: 'leave' });
    cleanupGuestListeners();
    if (C.offlineTimer) { clearTimeout(C.offlineTimer); C.offlineTimer = null; }
    C.hostOffline = false;
    C.mode = 'idle';
    C.guestCode = '';
    C.hostCid = '';
    C.lastSeq = 0;
    X.clearSavedRoom();
    X.setRelayDot('online', '联机中继已连接');
  }

  Object.assign(SB, {
    RelayGuest: {
      handlePresence,
      handleGuestInbox,
      finishGuestClosed,
      markHostOffline,
      confirmReconnect,
      joinRoom,
      autoResume,
      leaveGuest
    }
  });
})(window.SB = window.SB || {});
