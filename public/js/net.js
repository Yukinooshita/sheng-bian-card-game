'use strict';
/** 连接与消息分发 */
(function (SB) {
  const { $, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { toast } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const showTable = function () { return SB.showTable.apply(this, arguments); };
  const renderLobby = function () { return SB.renderLobby.apply(this, arguments); };
  const renderDecks = function () { return SB.renderDecks.apply(this, arguments); };
  const renderTable = function () { return SB.renderTable.apply(this, arguments); };

  /* ---------------- 连接 ---------------- */

  function wsUrl() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return proto + location.host;
  }

  function connect() {
    if (S.ws && (S.ws.readyState === 0 || S.ws.readyState === 1)) return;
    let ws;
    try { ws = new WebSocket(wsUrl()); } catch (e) { scheduleRetry(); return; }
    S.ws = ws;

    ws.onopen = () => {
      setConn(true);
      S.retry = 0;
      ws.send(JSON.stringify({ t: 'hello', token: S.token }));
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      handle(msg);
    };
    ws.onclose = () => { setConn(false); scheduleRetry(); };
    ws.onerror = () => { setConn(false); };
  }

  function scheduleRetry() {
    S.retry = Math.min(S.retry + 1, 6);
    setTimeout(connect, 1000 * S.retry);
  }

  function setConn(on) {
    const d = $('connDot');
    d.className = 'dot ' + (on ? 'online' : 'offline');
    d.title = on ? '已连接' : '连接断开，正在重连…';
  }

  function send(obj) {
    if (!S.ws || S.ws.readyState !== 1) { toast('连接断开，正在重连…', true); return; }
    S.ws.send(JSON.stringify(obj));
  }

  function handle(msg) {
    switch (msg.t) {
      case 'hello':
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
