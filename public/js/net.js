'use strict';
/** 连接与消息分发 */
(function (SB) {
  const { $, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { toast } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const showTable = function () { return SB.showTable.apply(this, arguments); };
  const showLobby = function () { return SB.showLobby.apply(this, arguments); };
  const renderLobby = function () { return SB.renderLobby.apply(this, arguments); };
  const renderDecks = function () { return SB.renderDecks.apply(this, arguments); };
  const renderTable = function () { return SB.renderTable.apply(this, arguments); };

  /* ---------------- 连接 ---------------- */

  let localSwitched = false;
  let relayStarting = false;

  function wsUrl() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return proto + location.host;
  }

  // 连不上服务器（例如静态托管）时，自动切到浏览器内的离线单机模式
  function switchLocal() {
    if (S.local || localSwitched) return;
    localSwitched = true;
    const ws = S.ws;
    S.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try { ws.close(); } catch (e) { /* ignore */ }
    }
    setConn(false);
    if (SB.localConnect) SB.localConnect();
  }

  // 同源没有联机服务器（例如 GitHub Pages 静态托管）时先尝试公共中继联机，连不上再退回离线单机
  function fallbackNoServer() {
    if (location.search.indexOf('local=1') >= 0 || !SB.relayConnect) { switchLocal(); return; }
    if (S.relay || relayStarting) return;
    relayStarting = true;
    const ws = S.ws;
    S.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try { ws.close(); } catch (e) { /* ignore */ }
    }
    Promise.resolve().then(() => SB.relayConnect()).then((ok) => {
      if (ok) return;
      S.relay = false;
      relayStarting = false;
      switchLocal();
    }).catch(() => {
      S.relay = false;
      relayStarting = false;
      switchLocal();
    });
  }

  function connect() {
    if (S.local) {
      if (SB.localConnect) SB.localConnect();
      return;
    }
    if (S.relay) return;
    if (S.ws && (S.ws.readyState === 0 || S.ws.readyState === 1)) return;
    if (location.search.indexOf('local=1') >= 0) { switchLocal(); return; }
    let ws;
    try { ws = new WebSocket(wsUrl()); } catch (e) { fallbackNoServer(); return; }
    S.ws = ws;
    let opened = false;
    const timer = setTimeout(() => {
      if (!opened && S.ws === ws) fallbackNoServer();
    }, 4000);

    ws.onopen = () => {
      opened = true;
      clearTimeout(timer);
      setConn(true);
      S.retry = 0;
      ws.send(JSON.stringify({ t: 'hello', token: S.token }));
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      handle(msg);
    };
    ws.onclose = () => {
      clearTimeout(timer);
      if (!opened) { fallbackNoServer(); return; }
      setConn(false);
      scheduleRetry();
    };
    ws.onerror = () => {
      if (!opened) fallbackNoServer();
      else setConn(false);
    };
  }

  function scheduleRetry() {
    if (S.local) return;
    S.retry = Math.min(S.retry + 1, 6);
    setTimeout(connect, 1000 * S.retry);
  }

  function setConn(on) {
    const d = $('connDot');
    d.className = 'dot ' + (on ? 'online' : 'offline');
    d.title = on ? '已连接' : '连接断开，正在重连…';
  }

  function send(obj) {
    if (S.local) {
      if (SB.localSend) SB.localSend(obj);
      return;
    }
    if (S.relay) {
      if (SB.relaySend) SB.relaySend(obj);
      return;
    }
    if (!S.ws || S.ws.readyState !== 1) { toast('连接断开，正在重连…', true); return; }
    S.ws.send(JSON.stringify(obj));
  }

  function handle(msg) {
    switch (msg.t) {
      case 'hello':
        // 卡池与卡组已就绪：在线连接或离线引擎导入一完成就撤掉开屏遮罩
        if (SB.bootDone) SB.bootDone();
        S.cards = msg.cards || {};
        S.kwText = msg.kwText || {};
        S.kwDesc = msg.kwDesc || {};
        S.decks = msg.decks || [];
        S.cfg = msg.config || {};
        if (msg.token) { S.token = msg.token; localStorage.setItem('sb_token', msg.token); }
        renderLobby();
        renderDecks();
        break;

      case 'joined':
        S.code = msg.code;
        S.you = msg.you;
        S.solo = !!msg.solo;
        S.watch = !!msg.watch || msg.you === 'SPEC';
        $('roomLabel').textContent = S.solo ? '单机练习' : ('房间 ' + msg.code + (S.watch ? '（观战）' : ''));
        if (!S.solo) localStorage.setItem('sb_room', msg.code);
        $('roomPanel').classList.remove('hidden');
        if (msg.resumed) toast('已回到房间 ' + msg.code);
        break;

      case 'lobby':
        S.lobby = msg;
        S.code = msg.code;
        S.you = msg.you;
        S.watch = !!msg.watch || msg.you === 'SPEC';
        if (msg.solo) S.solo = true;
        $('roomLabel').textContent = S.solo ? '单机练习' : ('房间 ' + msg.code + (S.watch ? '（观战）' : ''));
        renderLobby();
        break;

      case 'state':
        S.view = msg.view;
        S.you = msg.you;
        S.solo = !!msg.solo;
        S.watch = msg.you === 'SPEC' || !!(msg.view && msg.view.spectator);
        if (S.solo) $('roomLabel').textContent = '单机练习 · 你是 ' + (msg.you === 'P1' ? '甲' : '乙');
        showTable();
        renderTable();
        break;

      case 'closed': {
        S.view = null;
        S.lobby = null;
        S.solo = false;
        S.watch = false;
        S.code = '';
        S.you = null;
        if (S.mulliganSel) S.mulliganSel.clear();
        S.detailOff = false;
        S.detailKey = '';
        S.prev = null;
        S.handOrder = [];
        S.endArmed = 0;
        try { localStorage.removeItem('sb_room'); } catch (e) { /* ignore */ }
        $('roomLabel').textContent = '';
        $('roomPanel').classList.add('hidden');
        if (SB.closeOverlay) SB.closeOverlay();
        if (SB.closeUnitFloat) SB.closeUnitFloat();
        if (SB.clearSel) SB.clearSel();
        showLobby();
        renderLobby();
        toast(msg.msg || '房间已关闭', true);
        break;
      }

      case 'err':
        toast(msg.msg || '操作失败', true);
        break;

      case 'toast':
        toast(msg.msg || '');
        break;
    }
  }


  Object.assign(SB, { wsUrl, connect, scheduleRetry, setConn, send, handle });
})(window.SB = window.SB || {});
