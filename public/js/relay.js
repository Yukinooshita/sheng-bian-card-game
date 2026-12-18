'use strict';
/**
 * 静态页联机入口：加载引擎、连接公共 MQTT over WSS 中继、分发消息与模式路由。
 * 房主逻辑见 relay-host.js，客人/观战见 relay-guest.js，单机见 relay-solo.js。
 */
(function (SB) {
  const { S, toast } = SB;
  const X = SB.RelayCtx;
  const C = X.C;
  const MQTT = SB.MQTT;

  let firstConnectResolve = null;

  function onMqttMessage(topic, payload) {
    if (C.guestPresenceSub && topic === C.guestPresenceSub) { SB.RelayGuest.handlePresence(payload); return; }
    if (C.mode === 'host' && C.hostInboxSub && topic === C.hostInboxSub) { SB.RelayHost.handleHostInbox(payload); return; }
    if (C.mode === 'host' && C.hostGuestWillSubs.has(topic)) { SB.RelayHost.handleGuestWill(payload); return; }
    if (C.guestOwnInboxSub && topic === C.guestOwnInboxSub) { SB.RelayGuest.handleGuestInbox(payload); return; }
    if (C.guestHostWillSub && topic === C.guestHostWillSub) {
      if (C.mode === 'guest' || C.mode === 'spec') SB.RelayGuest.markHostOffline();
    }
  }

  function handleMqttReconnect() {
    if (C.mode === 'host' && C.hostCore && C.hostCode) {
      SB.RelayHost.publishPresence();
      C.hostCore.rebroadcast();
      SB.RelayHost.persistHost();
      X.setRelayDot('online', '联机中继已重连（你是房主，浏览器当裁判）');
    } else if ((C.mode === 'guest' || C.mode === 'spec') && C.guestCode) {
      SB.RelayGuest.confirmReconnect();
      X.setRelayDot('online', '联机中继已重连');
    } else if (C.mode === 'idle') {
      X.setRelayDot('online', '联机中继已连接');
    }
  }

  function connectMqttWait(urls) {
    return new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(ok);
      };
      timer = setTimeout(() => finish(false), X.BOOT_TIMEOUT_MS);
      firstConnectResolve = () => finish(true);
      C.mqtt = MQTT.createClient({
        urls,
        clientId: C.cid,
        keepalive: 30,
        will: { topic: X.willTopic(C.cid), payload: JSON.stringify({ from: C.token, cid: C.cid }) },
        onConnect: function () {
          if (!C.bootReady) {
            if (firstConnectResolve) {
              const f = firstConnectResolve;
              firstConnectResolve = null;
              f();
            }
            return;
          }
          handleMqttReconnect();
        },
        onMessage: onMqttMessage,
        onDisconnect: function () {
          if (C.bootReady) X.setRelayDot('offline', '中继连接断开，正在重连…');
        }
      });
    });
  }

  function emitHello() {
    SB.handle({
      t: 'hello',
      token: C.token,
      cards: C.engineMod.cards.cards,
      kwText: C.engineMod.cards.KW_TEXT,
      kwDesc: C.engineMod.cards.KW_DESC,
      decks: C.engineMod.engine.DECKS,
      config: C.engineMod.config
    });
  }

  async function relayConnect() {
    if (C.bootPromise) return C.bootPromise;
    S.relay = true;
    S.local = false;
    C.bootPromise = (async () => {
      X.setRelayDot('', '正在加载联机引擎…');
      if (SB.bootShow) SB.bootShow('正在准备联机…');
      try {
        C.engineMod = await SB.loadEngine((p) => { if (SB.bootProgress) SB.bootProgress(p); });
      } catch (e) {
        S.relay = false;
        C.bootPromise = null;
        const reason = e && e.message ? e.message : String(e);
        if (SB.bootFail) SB.bootFail('联机引擎导入失败：' + reason);
        toast('联机引擎导入失败：' + reason, true);
        return false;
      }
      C.token = S.token || '';
      if (!C.token || C.token.length < 8) C.token = SB.RoomCore.newToken();
      S.token = C.token;
      try { localStorage.setItem('sb_token', C.token); } catch (e) { /* ignore */ }
      const st = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('bootStatus') : null;
      if (st) st.textContent = '正在连接联机中继…';
      C.cid = 'sbc-' + X.randomId();
      const connected = await connectMqttWait(X.brokerUrls());
      if (!connected) {
        if (C.mqtt) { try { C.mqtt.destroy(); } catch (e) { /* ignore */ } C.mqtt = null; }
        S.relay = false;
        C.bootPromise = null;
        X.setRelayDot('offline', '联机中继不可用，已切换离线单机');
        return false;
      }
      emitHello();
      X.applyRelayUi();
      X.setRelayDot('online', '联机中继已连接');
      C.bootReady = true;
      if (await SB.RelayHost.tryRestoreHost()) return true;
      if (SB.RelaySolo.tryRestoreSolo()) return true;
      SB.RelayGuest.autoResume();
      return true;
    })();
    return C.bootPromise;
  }

  function relaySend(obj) {
    if (!obj) return;
    if (!C.mqtt) { toast('联机中继还没连上，请稍候', true); return; }
    const t = obj.t;
    if (C.mode === 'solo') {
      if (t === 'leave') { SB.RelaySolo.soloLeave(); return; }
      if (t === 'action') { if (C.soloCore) C.soloCore.action(C.token, obj.action || {}); return; }
      if (t === 'rematch') { if (C.soloCore) C.soloCore.rematch(C.token); return; }
      if (t === 'ping') { SB.handle({ t: 'pong' }); return; }
      if (t === 'createSolo') { toast('已经在单机对局中，先返回大厅', true); return; }
      toast('单机中请先返回大厅', true);
      return;
    }
    if (C.mode === 'host') {
      if (!C.hostCore) return;
      if (t === 'action') { C.hostCore.action(C.token, obj.action || {}); return; }
      if (t === 'setDeck') { C.hostCore.setDeck(C.token, obj.deckId); return; }
      if (t === 'ready') { C.hostCore.ready(C.token, !!obj.ready); return; }
      if (t === 'rematch') { C.hostCore.rematch(C.token); return; }
      if (t === 'leave') { SB.RelayHost.leaveHost(); return; }
      if (t === 'ping') { SB.handle({ t: 'pong' }); return; }
      if (t === 'create' || t === 'join' || t === 'createSolo') { toast('已经在房间里了，先返回大厅', true); return; }
      return;
    }
    if (C.mode === 'guest' || C.mode === 'spec') {
      if (t === 'leave') { SB.RelayGuest.leaveGuest(); return; }
      if (t === 'create' || t === 'join' || t === 'createSolo') { toast('已经在房间里了，先返回大厅', true); return; }
      if (t === 'ping' || t === 'action' || t === 'setDeck' || t === 'ready' || t === 'rematch') {
        if (!X.sendGuestEnvelope(obj)) toast('连接断开，正在重连…', true);
        return;
      }
      return;
    }
    if (t === 'createSolo') {
      if (C.busyJoin) { toast('正在恢复上次的房间，请稍候', true); return; }
      SB.RelaySolo.startSolo(obj);
      return;
    }
    if (t === 'create') { SB.RelayHost.createHost(obj); return; }
    if (t === 'join') { SB.RelayGuest.joinRoom(obj); return; }
    if (t === 'leave') return;
    if (t === 'ping') { SB.handle({ t: 'pong' }); return; }
  }

  Object.assign(SB, { relayConnect, relaySend });
})(window.SB = window.SB || {});
