'use strict';
/** 中继联机公用：状态容器、主题名、在线状态与等待工具 */
(function (SB) {
  const DEFAULT_BROKERS = ['wss://broker.emqx.io:8084/mqtt'];
  const TOPIC_PREFIX = 'sbcg/v1/';
  const HOST_KEY = 'sb_host_room';
  const SOLO_KEY = 'sb_local_game';
  const BOOT_TIMEOUT_MS = 12000;
  const JOIN_TIMEOUT_MS = 8000;
  const AUTO_REPLY_MS = 8000;
  const HOST_OFFLINE_GRACE_MS = 20000;

  const C = {
    bootPromise: null,
    bootReady: false,
    engineMod: null,
    mqtt: null,
    cid: '',
    token: '',
    mode: 'idle', // idle | host | guest | spec | solo
    hostCore: null,
    hostCode: '',
    hostInboxSub: '',
    hostGuestWillSubs: new Set(),
    soloCore: null,
    guestCode: '',
    guestOwnInboxSub: '',
    guestPresenceSub: '',
    guestHostWillSub: '',
    hostCid: '',
    hostOffline: false,
    offlineTimer: null,
    presenceState: null,
    pendingReply: null,
    busyJoin: false,
    creatingHost: false,
    lastSeq: 0,
    lastResyncAt: 0
  };

  function brokerUrls() {
    const q = (typeof location !== 'undefined' && location.search) ? location.search : '';
    const m = /[?&]relay=([^&]+)/.exec(q);
    if (m) {
      let v = '';
      try { v = decodeURIComponent(m[1]); } catch (e) { v = ''; }
      if (/^wss?:\/\//i.test(v)) return [v];
    }
    return DEFAULT_BROKERS.slice();
  }

  function inboxTopic(t) { return TOPIC_PREFIX + 'c/' + t; }
  function hostInboxTopic(code) { return TOPIC_PREFIX + 'r/' + code + '/h'; }
  function presenceTopic(code) { return TOPIC_PREFIX + 'r/' + code + '/s'; }
  function willTopic(c) { return TOPIC_PREFIX + 'w/' + c; }

  function randomId() {
    let s = '';
    for (let i = 0; i < 16; i++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  function setRelayDot(cls, title) {
    if (typeof document === 'undefined' || !document.getElementById) return;
    const d = document.getElementById('connDot');
    if (!d) return;
    d.className = 'dot ' + (cls || '');
    d.title = title || '';
  }

  function applyRelayUi() {
    if (typeof document === 'undefined' || !document.querySelector) return;
    const hint = document.querySelector('#lobby .panel .hint');
    if (hint) {
      hint.textContent = '静态页联机：房主浏览器当裁判，消息经公共中继转发；房主需保持页面打开，离开即房间关闭。也可以直接「自己打自己 · 单机」。';
    }
  }

  function parsePresence(payload) {
    if (!payload) return { online: false, cid: '', name: '' };
    try {
      const p = JSON.parse(payload);
      const fresh = !p.ts || Date.now() - Number(p.ts) < 24 * 3600 * 1000;
      return { online: !!p.online && fresh, cid: p.cid || '', name: p.name || '' };
    } catch (e) {
      return { online: false, cid: '', name: '' };
    }
  }

  function clearSavedRoom() {
    try { localStorage.removeItem('sb_room'); } catch (e) { /* ignore */ }
  }

  function sendGuestEnvelope(msg) {
    if (!C.mqtt || !C.guestCode) return false;
    return C.mqtt.publish(hostInboxTopic(C.guestCode), JSON.stringify({ from: C.token, cid: C.cid, msg }));
  }

  function sendGuestHello() {
    if (!C.mqtt || !C.guestCode) return;
    sendGuestEnvelope({ t: 'hello', token: C.token });
  }

  function requestResync() {
    const now = Date.now();
    if (now - C.lastResyncAt < 1500) return;
    C.lastResyncAt = now;
    sendGuestEnvelope({ t: 'resync' });
  }

  function subscribeHostWill(c) {
    if (!c || !C.mqtt) return;
    const t = willTopic(c);
    if (C.guestHostWillSub === t) return;
    const old = C.guestHostWillSub;
    C.guestHostWillSub = t;
    C.hostCid = c;
    C.mqtt.subscribe(t);
    if (old) C.mqtt.unsubscribe(old);
  }

  Object.assign(SB, {
    RelayCtx: {
      C,
      DEFAULT_BROKERS,
      TOPIC_PREFIX,
      HOST_KEY,
      SOLO_KEY,
      BOOT_TIMEOUT_MS,
      JOIN_TIMEOUT_MS,
      AUTO_REPLY_MS,
      HOST_OFFLINE_GRACE_MS,
      brokerUrls,
      inboxTopic,
      hostInboxTopic,
      presenceTopic,
      willTopic,
      randomId,
      setRelayDot,
      applyRelayUi,
      parsePresence,
      clearSavedRoom,
      sendGuestEnvelope,
      sendGuestHello,
      requestResync,
      subscribeHostWill
    }
  });
})(window.SB = window.SB || {});
