'use strict';
/**
 * 升变卡牌 · 客户端入口
 * 只负责画界面和收集点击；合法性和结果以服务器返回为准。
 */
(function (SB) {
  const {
    $, S, E, toast, FLOAT_POS_KEY, floatOpen, moveUnitFloat, placeUnitFloat, closeUnitFloat,
    connect, send, showLobby, renderDecks, openCatalog, openDeckInfo, renderTable, pendingList,
    renderPick, renderMid, toggleLog, setLogFull, toggleLogFull, clearSel, onHandClick, openZone, closeOverlay,
    openSoloSetup, openRules
  } = SB;

  /* ---------------- 事件绑定 ---------------- */

  $('createBtn').onclick = () => {
    const name = $('nameInput').value.trim() || '无名玩家';
    S.name = name;
    localStorage.setItem('sb_name', name);
    send({ t: 'create', name });
  };

  $('soloBtn').onclick = openSoloSetup;

  $('deckSearch').addEventListener('input', (e) => {
    S.deckQuery = e.target.value || '';
    renderDecks();
  });

  const dfWrap = $('deckFilters');
  if (dfWrap) dfWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    S.deckFilter = btn.dataset.f || 'all';
    Array.from(dfWrap.children).forEach((b) => b.classList.toggle('on', b === btn));
    renderDecks();
  });

  // 战报：点头部收起/展开，点「展开 / 缩小」切换全屏；全屏时点头部缩回
  $('logHead').onclick = () => { if (S.logFull) setLogFull(false); else toggleLog(); };
  $('logHead').title = '点击收起或展开战报';
  $('logFullBtn').onclick = (ev) => { ev.stopPropagation(); toggleLogFull(); };
  $('logFullBtn').title = '全屏查看战报（Esc 缩回）';

  $('joinBtn').onclick = () => {
    const code = $('codeInput').value.trim().toUpperCase();
    if (!code) { toast('先填房间码', true); return; }
    const name = $('nameInput').value.trim() || '无名玩家';
    S.name = name;
    localStorage.setItem('sb_name', name);
    send({ t: 'join', code, name });
  };

  $('watchBtn').onclick = () => {
    const code = $('codeInput').value.trim().toUpperCase();
    if (!code) { toast('先填房间码', true); return; }
    const name = $('nameInput').value.trim() || '路过的人';
    S.name = name;
    localStorage.setItem('sb_name', name);
    send({ t: 'join', code, name, watch: true });
    toast('以观战身份进入…');
  };

  $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });
  $('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('createBtn').click(); });

  $('readyBtn').onclick = () => {    const me = S.lobby && S.lobby.players.find((x) => x.slot === S.lobby.you);
    send({ t: 'ready', ready: !(me && me.ready) });
  };

  $('roomCode').onclick = () => {
    const code = $('roomCode').textContent;
    if (!code) return;
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(() => toast('房间码已复制：' + code));
    else toast('房间码：' + code);
  };

  document.querySelectorAll('.zone-chip[data-zone]').forEach((chip) => {
    chip.onclick = () => openZone(chip.dataset.zone);
  });

  $('overlay').addEventListener('click', (e) => {
    if (e.target === $('overlay') && S.overlayMode !== 'over') closeOverlay();
  });

  // 悬浮详情窗拖动：按住顶部拖动条用 Pointer 事件移动（鼠标/触屏都走这条）
  (function initUnitFloat() {
    const box = $('unitFloat');
    const bar = $('unitFloatBar');
    const closeBtn = $('unitFloatClose');
    if (!box || !bar) return;
    if (closeBtn) closeBtn.onclick = closeUnitFloat;
    let drag = null;
    const onMove = (ev) => {
      if (!drag || ev.pointerId !== drag.id) return;
      moveUnitFloat(ev.clientX - drag.dx, ev.clientY - drag.dy);
    };
    const onUp = (ev) => {
      if (!drag || (ev.pointerId != null && ev.pointerId !== drag.id)) return;
      drag = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const r = box.getBoundingClientRect();
      const p = moveUnitFloat(r.left, r.top);
      if (p) localStorage.setItem(FLOAT_POS_KEY, JSON.stringify(p));
    };
    bar.addEventListener('pointerdown', (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('.uf-close')) return;
      if (ev.button != null && ev.button !== 0) return;
      const r = box.getBoundingClientRect();
      drag = { id: ev.pointerId, dx: ev.clientX - r.left, dy: ev.clientY - r.top };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      ev.preventDefault();
    });
    window.addEventListener('resize', () => {
      if (floatOpen()) placeUnitFloat(true);
    });
  })();

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // Esc 优先缩回全屏战报，其次关悬浮详情窗、遮罩弹层，最后才是取消选择
    if (S.logFull) {
      setLogFull(false);
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (floatOpen()) {
      closeUnitFloat();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (!$('overlay').classList.contains('hidden') && S.overlayMode !== 'over') {
      closeOverlay();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (S.sel || S.cmd || S.handView != null || S.handPeek != null) {
      clearSel();
      if (S.view) renderTable();
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  });

  // 点空白处取消选择
  $('table').addEventListener('click', (e) => {
    if (!S.view) return;
    // 点击回调里重绘会把按钮移出 DOM，这种“已断开”的点击不算点空白
    if (e.target && !e.target.isConnected) return;
    if (e.target.closest('.card') || e.target.closest('.slot') || e.target.closest('.mid-actions') ||
        e.target.closest('.foe-panel') || e.target.closest('.my-panel') || e.target.closest('.log-panel') ||
        e.target.closest('.card-detail') || e.target.closest('.hint-bar')) return;
    if (S.sel || S.cmd || S.handView != null || S.handPeek != null) { clearSel(); renderTable(); }
  });


  const topRight = document.querySelector('.top-right');
  const catalogBtn = E('button', 'btn ghost small', '卡组一览');
  catalogBtn.id = 'catalogBtn';
  catalogBtn.title = '不进房间也能翻所有卡组';
  catalogBtn.onclick = openCatalog;
  topRight.insertBefore(catalogBtn, $('connDot'));

  const ruleBtn = E('button', 'btn ghost small', '规则');
  ruleBtn.onclick = openRules;
  topRight.insertBefore(ruleBtn, $('connDot'));

  const deckBtn = E('button', 'btn ghost small hidden', '卡组说明');
  deckBtn.id = 'deckInfoBtn';
  deckBtn.title = '查看本卡组的全部卡牌与说明';
  deckBtn.onclick = () => openDeckInfo();
  topRight.insertBefore(deckBtn, $('connDot'));

  const leaveBtn = E('button', 'btn ghost small hidden', '返回大厅');
  leaveBtn.id = 'leaveBtn';
  leaveBtn.title = '离开当前房间或单机，回到大厅';
  leaveBtn.onclick = () => {
    send({ t: 'leave' });
    clearSel();
    S.mulliganSel.clear();
    S.view = null;
    S.lobby = null;
    S.solo = false;
    S.watch = false;
    S.code = '';
    S.detailOff = false;
    S.detailKey = '';
    S.prev = null;
    S.handOrder = [];
    S.handSort = 0;
    S.endArmed = 0;
    localStorage.removeItem('sb_room');
    $('roomLabel').textContent = '';
    $('roomPanel').classList.add('hidden');
    closeOverlay();
    showLobby();
    toast('已离开房间');
  };
  topRight.insertBefore(leaveBtn, $('connDot'));

  /* ---------------- 快捷键 / 取消操作 ---------------- */

  function inTable() {
    return !$('table').classList.contains('hidden');
  }

  function requestEndTurn() {
    const v = S.view;
    if (!v || !v.yourTurn || v.phase !== 'play') { toast('现在不能结束回合', true); return; }
    if (pendingList().length) { toast('先完成上面的选择', true); return; }
    if (v.me.ap > 0 && S.endArmed !== v.turn) {
      S.endArmed = v.turn;
      renderMid();
      toast('还剩 ' + v.me.ap + ' 点行动点：再点一次「确认结束」（结束时会按未使用行动点抽牌）');
      setTimeout(() => {
        if (S.endArmed === v.turn) { S.endArmed = 0; renderMid(); }
      }, 3500);
      return;
    }
    S.endArmed = 0;
    clearSel();
    send({ t: 'action', action: { type: 'endTurn' } });
  }

  document.addEventListener('keydown', (ev) => {
    if (!inTable() || S.logFull) return;
    const tag = (ev.target && ev.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (ev.key === 'Escape') {
      if (!$('overlay').classList.contains('hidden')) closeOverlay();
      else if (S.sel || S.cmd || S.handView != null || S.handPeek != null) { clearSel(); renderTable(); }
      else return;
      ev.preventDefault();
      return;
    }
    if (ev.key === 'Enter') {
      if (S.view && S.view.yourTurn && S.view.phase === 'play') { requestEndTurn(); ev.preventDefault(); }
      return;
    }
    if (/^[1-9]$/.test(ev.key) && S.view && S.view.yourTurn && S.view.phase === 'play' && !S.cmd) {
      const shown = S.handOrder[Number(ev.key) - 1];
      if (shown != null) { onHandClick(shown); ev.preventDefault(); }
    }
  });

  // 右键 = 取消当前选择（牌桌内），不弹浏览器菜单
  document.addEventListener('contextmenu', (ev) => {
    if (!inTable()) return;
    if (S.logFull) { ev.preventDefault(); return; }
    if ($('overlay').classList.contains('hidden') === false) return;
    if (S.sel || S.cmd || S.handView != null || S.handPeek != null) {
      ev.preventDefault();
      clearSel();
      renderTable();
      toast('已取消选择');
    }
  });

  // 点牌桌空白处也可以取消
  $('table').addEventListener('click', (ev) => {
    if (ev.target.id === 'table' || ev.target.classList.contains('field')) {
      if (S.sel || S.cmd || S.handView != null || S.handPeek != null) { clearSel(); renderTable(); }
    }
  });

  /* ---------------- 离线缓存（Service Worker） ---------------- */

  let swTried = false;

  function ensureSw() {
    if (swTried || !('serviceWorker' in navigator)) return;
    swTried = true;
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // 把页面用到的静态资源和已加载的引擎文件交给 Service Worker 缓存，首次联网打开后即可离线
  function warmOfflineCache() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready.then((reg) => {
      const urls = [];
      const add = (u) => { if (u && u.indexOf(location.origin) === 0 && urls.indexOf(u) < 0) urls.push(u); };
      document.querySelectorAll('link[rel="stylesheet"][href], link[rel="manifest"][href], script[src]').forEach((el) => add(el.href || el.src));
      add(location.origin + location.pathname);
      if (SB.engineUrls) SB.engineUrls().forEach(add);
      if (reg.active) reg.active.postMessage({ type: 'cache', urls });
    }).catch(() => {});
  }

  /* ---------------- 启动 ---------------- */

  // 给自动化测试用的调试入口（只暴露已经收到的视角数据，没有额外权限）
  window.__sbDebug = { S, renderTable, renderPick };

  if (S.name) $('nameInput').value = S.name;
  if (location.protocol === 'https:') ensureSw();
  connect();
  Object.assign(SB, { inTable, requestEndTurn, ensureSw, warmOfflineCache });
})(window.SB = window.SB || {});
