'use strict';
/** 大厅、卡组筛选、图鉴与卡组说明 */
(function (SB) {
  const { $, ROMAN, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, toast, def, playerKws } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const closeUnitFloat = function () { return SB.closeUnitFloat.apply(this, arguments); };
  const send = function () { return SB.send.apply(this, arguments); };
  const kwDescOf = function () { return SB.kwDescOf.apply(this, arguments); };
  const closeOverlay = function () { return SB.closeOverlay.apply(this, arguments); };

  /* ---------------- 大厅 ---------------- */

  const ENTRY_IDS = ['lobbyHero', 'lobbyEntry', 'rulesTeaser'];
  let inRoomView = false;

  // 房间视图：隐藏大厅标题 / 入口面板 / 底部规则，只留房间面板；回到大厅恢复入口区
  function applyLobbyView() {
    const inRoom = !!S.lobby;
    ENTRY_IDS.forEach((id) => {
      const el = $(id);
      if (el) el.classList.toggle('hidden', inRoom);
    });
    const rp = $('roomPanel');
    if (inRoom) rp.classList.remove('hidden');
    else rp.classList.add('hidden');
    const leave = $('leaveBtn');
    if (leave) leave.classList.toggle('hidden', !inRoom);
    if (inRoom && !inRoomView) $('lobby').scrollTop = 0;
    inRoomView = inRoom;
  }

  function showTable() {
    $('lobby').classList.add('hidden');
    $('table').classList.remove('hidden');
    $('leaveBtn').classList.remove('hidden');
    if ($('catalogBtn')) $('catalogBtn').classList.add('hidden');
  }

  function showLobby() {
    closeUnitFloat();
    $('table').classList.add('hidden');
    $('lobby').classList.remove('hidden');
    if ($('catalogBtn')) $('catalogBtn').classList.remove('hidden');
    // 离开房间 / 房间关闭 / 回到大厅：清掉展开的卡组与战报全屏
    S.deckOpen = null;
    if (SB.closeLogFull) SB.closeLogFull();
    applyLobbyView();
  }

  function renderLobby() {
    const np = $('nameInput');
    if (!np.value) np.value = S.name;

    applyLobbyView();
    if (!S.lobby) {
      S.deckOpen = null;
      if (SB.closeLogFull) SB.closeLogFull();
      renderDecks();
      return;
    }
    $('roomCode').textContent = S.lobby.code;

    const seats = S.lobby.players;
    ['P1', 'P2'].forEach((slot) => {
      const box = $('seat' + slot);
      const p = seats.find((x) => x.slot === slot);
      box.innerHTML = '';
      if (!p || !p.name) {
        box.className = 'seat empty';
        box.textContent = '等待玩家加入…';
        return;
      }
      box.className = 'seat';
      const deckInfo = S.decks.find((x) => x.id === p.deckId);
      box.appendChild(E('div', 's-name', p.name + (slot === S.lobby.you ? '（你）' : '')));
      box.appendChild(E('div', 's-deck', deckInfo ? deckInfo.name : '未选卡组'));
      const r = E('div', 's-ready ' + (p.ready ? 'on' : 'off'), p.ready ? '已准备' : '未准备');
      box.appendChild(r);
      if (!p.online) box.appendChild(E('div', 's-you', '离线，等待重连…'));
    });

    const me = seats.find((x) => x.slot === S.lobby.you);
    const rb = $('readyBtn');
    if (S.watch) {
      rb.textContent = '观战中';
      rb.disabled = true;
    } else {
      rb.textContent = me && me.ready ? '取消准备' : '准备';
      rb.disabled = !(me && me.deckId);
    }
    const watchers = (S.lobby.spectCount || 0) ? '（' + S.lobby.spectCount + ' 人观战）' : '';
    $('roomHint').textContent = S.watch
      ? (S.lobby.status === 'playing'
        ? '对局进行中，正在同步观战…' + watchers
        : '你已进入观战，等双方开始后自动显示牌桌。' + watchers)
      : (S.lobby.status === 'playing'
        ? '对局进行中…' + watchers
        : '双方都点了“准备”后自动开局。' + watchers);

    // 重绘卡组单选条，同步选中状态（S.deckOpen 保持不变）
    renderDecks();
  }

  function deckHaystack(d) {
    const unitNames = (d.units || []).map(([cid]) => def(cid).name).join(' ');
    const cmdNames = (d.commands || []).map((cid) => def(cid).name).join(' ');
    const kws = [];
    (d.units || []).forEach(([cid]) => {
      Object.keys(def(cid).kw || {}).forEach((k) => {
        const label = S.kwText[k] || k;
        if (kws.indexOf(label) < 0) kws.push(label);
      });
    });
    return [d.name, d.faction || '', d.desc || '', unitNames, cmdNames, kws.join(' ')].join(' ').toLowerCase();
  }

  function deckVisible(d) {
    if (S.deckFilter === 'formal' && d.wip) return false;
    if (S.deckFilter === 'wip' && !d.wip) return false;
    const q = S.deckQuery.trim().toLowerCase();
    if (!q) return true;
    return deckHaystack(d).indexOf(q) >= 0;
  }

  // 展开卡片里的全部信息 + 「看卡表」「收起」「选择此卡组」
  function deckCardBox(d, sel) {
    const box = E('div', 'deck-card');
    box.appendChild(E('div', 'd-faction', d.faction));
    const nameRow = E('div', 'd-name', d.name);
    if (d.wip) nameRow.appendChild(E('span', 'd-tag', '实验'));
    box.appendChild(nameRow);
    box.appendChild(E('div', 'd-desc', d.desc || ''));
    const units = (d.units || []).reduce((n, [, c]) => n + c, 0);
    const cmds = (d.commands || []).map((c) => def(c).name).join(' / ');
    box.appendChild(E('div', 'd-meta', units + ' 张单位 · ' + (d.commands || []).length + ' 张指令'));
    box.appendChild(E('div', 'd-cmds', '指令：' + cmds));
    if (d.parts && d.parts.length) {
      const parts = E('div', 'd-parts');
      d.parts.forEach((p) => parts.appendChild(E('span', 'd-part', p)));
      box.appendChild(parts);
    }
    const actions = E('div', 'd-actions');
    const info = E('button', 'btn ghost small', '看卡表');
    info.onclick = (ev) => { ev.stopPropagation(); openDeckInfo(d.id); };
    actions.appendChild(info);
    const close = E('button', 'btn ghost small', '收起');
    close.onclick = (ev) => {
      ev.stopPropagation();
      S.deckOpen = null;
      renderDecks();
    };
    actions.appendChild(close);
    const pick = E('button', 'btn small deck-pick' + (sel ? '' : ' primary'), sel ? '已选' : '选择此卡组');
    pick.disabled = sel;
    pick.onclick = (ev) => {
      ev.stopPropagation();
      if (S.watch) { toast('观战中，不能选卡组'); return; }
      send({ t: 'setDeck', deckId: d.id });
    };
    actions.appendChild(pick);
    box.appendChild(actions);
    return box;
  }

  function renderDecks() {
    const list = $('deckList');
    list.innerHTML = '';
    const me = S.lobby && S.lobby.players ? S.lobby.players.find((x) => x.slot === S.lobby.you) : null;
    // 正式卡组排前面，实验卡组排后面（各自保持原顺序），否则分隔标题会插在中间
    const shown = S.decks.filter(deckVisible)
      .sort((a, b) => (a.wip ? 1 : 0) - (b.wip ? 1 : 0));
    const total = S.decks.length;
    const fc = $('deckCount');
    if (fc) fc.textContent = shown.length === total ? ('共 ' + total + ' 套') : ('筛出 ' + shown.length + ' / ' + total + ' 套');
    if (!shown.length) {
      list.appendChild(E('div', 'deck-empty', '没有匹配的卡组，换个关键词试试。'));
      return;
    }
    let sepAdded = false;
    shown.forEach((d) => {
      if (d.wip && !sepAdded && S.deckFilter === 'all') {
        list.appendChild(E('div', 'deck-sep', '实验卡组 · 卡面已录入，机制还在分批接线'));
        sepAdded = true;
      }
      const sel = !!(me && me.deckId === d.id);
      const open = S.deckOpen === d.id;
      const item = E('div', 'deck-item' + (sel ? ' sel' : '') + (open ? ' open' : ''));
      item.dataset.deck = d.id;
      const bar = E('div', 'deck-bar');
      bar.appendChild(E('span', 'deck-radio'));
      bar.appendChild(E('span', 'deck-name', d.name));
      bar.appendChild(E('span', 'deck-caret'));
      bar.onclick = (ev) => {
        ev.stopPropagation();
        // 点行只展开 / 收起详情，不改选中的卡组
        S.deckOpen = S.deckOpen === d.id ? null : d.id;
        renderDecks();
      };
      item.appendChild(bar);
      if (open) item.appendChild(deckCardBox(d, sel));
      list.appendChild(item);
    });
  }


  /* ---------------- 卡组说明（进入对局后随时可看） ---------------- */

  function deckRow(d, n) {
    const row = E('div', 'deck-row');
    const top = E('div', 'dr-top');
    top.appendChild(E('span', 'dr-lv', d.type === 'command' ? '指令' : (ROMAN[d.level] || '')));
    top.appendChild(E('span', 'dr-name', d.name));
    if (n > 1) top.appendChild(E('span', 'dr-count', '×' + n));
    const stat = d.type === 'command'
      ? '费用 ' + (d.cost == null ? 0 : d.cost)
      : ('攻 ' + (d.atk || 0) + ' / 血 ' + (d.hp || 0) + (d.dur == null ? '' : ' / 耐 ' + d.dur));
    top.appendChild(E('span', 'dr-stat', stat));
    row.appendChild(top);

    const kw = d.kw || {};
    const keys = playerKws(kw);
    if (keys.length) {
      const kwBox = E('div', 'dr-kw');
      keys.forEach((k) => {
        const val = kw[k];
        kwBox.appendChild(E('span', 'dr-kwchip', (S.kwText[k] || k) + (typeof val === 'number' ? ' ' + val : '')));
      });
      row.appendChild(kwBox);
    }
    if (d.text) row.appendChild(E('div', 'dr-text', d.text));
    return row;
  }

  function openCatalog() {
    if (!S.decks.length) { toast('卡池还没加载完，等一下再点', true); return; }
    closeUnitFloat();
    const box = $('overlayCard');
    box.innerHTML = '';
    box.appendChild(E('h2', null, '全部卡组'));
    const formal = S.decks.filter((d) => !d.wip).length;
    box.appendChild(E('p', 'overlay-sub', '正式 ' + formal + ' 套 · 实验 ' + (S.decks.length - formal) + ' 套。点一套直接看卡表，不用先进房间。'));
    const list = E('div', 'catalog');
    S.decks.forEach((d) => {
      const row = E('div', 'cat-row' + (d.wip ? ' wip' : ''));
      const top = E('div', 'cat-top');
      top.appendChild(E('strong', 'cat-name', d.name));
      if (d.wip) top.appendChild(E('span', 'd-tag', '实验'));
      if (d.parts && d.parts.length) top.appendChild(E('span', 'cat-ok', '机制已接线'));
      const units = (d.units || []).reduce((n, x) => n + x[1], 0);
      top.appendChild(E('span', 'cat-meta', units + ' 单位 · ' + (d.commands || []).length + ' 指令'));
      row.appendChild(top);
      row.appendChild(E('div', 'cat-desc', d.desc || ''));
      row.onclick = () => openDeckInfo(d.id, true);
      list.appendChild(row);
    });
    box.appendChild(list);
    const row = E('div', 'row');
    const close = E('button', 'btn small', '关闭');
    close.onclick = closeOverlay;
    row.appendChild(close);
    box.appendChild(row);
    S.overlayMode = 'catalog';
    $('overlay').classList.add('wide');
    $('overlay').classList.remove('hidden');
  }

  function openDeckInfo(deckId, fromCatalog) {
    const v = S.view;
    if (!deckId && (!v || !v.me)) return;
    if (!deckId && v.spectator) { toast('观战中不能看卡组说明', true); return; }
    const id = deckId || v.me.deckId;
    const deck = S.decks.find((d) => d.id === id);
    if (!deck) { toast('这一局没有卡组信息', true); return; }

    closeUnitFloat();
    const box = $('overlayCard');
    box.innerHTML = '';
    box.appendChild(E('h2', null, deck.name));
    if (deck.desc) box.appendChild(E('p', null, deck.desc));
    if (deck.parts && deck.parts.length) {
      const parts = E('div', 'd-parts deck-parts');
      deck.parts.forEach((p) => parts.appendChild(E('span', 'd-part', p)));
      box.appendChild(parts);
      box.appendChild(E('p', 'deck-parts-note', '以上机制已经生效；卡面里其它触发效果仍在逐套接线。'));
    }
    if (deck.wip) {
      box.appendChild(E('p', 'deck-warn', '这套是「卡面录入版」：名称、数值、耐久和迅捷/隐匿/凋亡/连击/反击这些静态关键词已经生效；部署时、亡计、装置、除外时等触发效果还没接线，暂时只能当白板打。'));
    }

    const units = (deck.units || []).slice().sort((a, b) => ((def(a[0]).level || 9) - (def(b[0]).level || 9)));
    const unitCount = units.reduce((s, x) => s + x[1], 0);
    box.appendChild(E('h3', 'deck-h', '单位 · ' + unitCount + ' 张'));
    const wrapU = E('div', 'deck-rows');
    units.forEach(([cid, n]) => wrapU.appendChild(deckRow(def(cid), n)));
    box.appendChild(wrapU);

    box.appendChild(E('h3', 'deck-h', '指令 · ' + (deck.commands || []).length + ' 张'));
    const wrapC = E('div', 'deck-rows');
    (deck.commands || []).forEach((cid) => wrapC.appendChild(deckRow(def(cid), 1)));
    box.appendChild(wrapC);

    const used = [];
    const noteKw = (cid) => Object.keys(def(cid).kw || {}).forEach((k) => { if (used.indexOf(k) < 0) used.push(k); });
    units.forEach(([cid]) => noteKw(cid));
    (deck.commands || []).forEach(noteKw);
    if (used.length) {
      box.appendChild(E('h3', 'deck-h', '关键词'));
      const kwBox = E('div', 'deck-kws');
      used.forEach((k) => {
        const row = E('div', 'cd-kw-row');
        row.appendChild(E('span', 'cd-kw-name', S.kwText[k] || k));
        row.appendChild(E('span', 'cd-kw-desc', kwDescOf(k) || '（还没写释义）'));
        kwBox.appendChild(row);
      });
      box.appendChild(kwBox);
    }

    const row = E('div', 'row');
    if (fromCatalog) {
      const back = E('button', 'btn ghost small', '← 返回卡组一览');
      back.onclick = openCatalog;
      row.appendChild(back);
    }
    const close = E('button', 'btn small', '关闭');
    close.onclick = closeOverlay;
    row.appendChild(close);
    box.appendChild(row);

    S.overlayMode = 'deck';
    $('overlay').classList.add('wide');
    $('overlay').classList.remove('hidden');
  }


  Object.assign(SB, { showTable, showLobby, renderLobby, deckHaystack, deckVisible, renderDecks, deckRow, openCatalog, openDeckInfo });
})(window.SB = window.SB || {});
