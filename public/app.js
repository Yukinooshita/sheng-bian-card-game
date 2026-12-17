'use strict';
/**
 * 升变卡牌 · 客户端
 * 只负责画界面和收集点击；合法性和结果以服务器返回为准。
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const ROMAN = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ'];

  const S = {
    ws: null,
    token: localStorage.getItem('sb_token') || '',
    cards: {},
    kwText: {},
    kwDesc: {},
    decks: [],
    cfg: {},
    view: null,
    you: null,
    watch: false,
    solo: false,      // 单机：自己打自己
    code: '',
    lobby: null,
    sel: null,        // {type:'hand', i} | {type:'attack', uid} | {type:'equipUnit', uid}
    mats: [],         // 升变材料 uid
    cmd: null,        // {i, kind:'enemyUnit'|'allyUnit'}
    mulliganSel: new Set(),
    overlayMode: '',
    retry: 0,
    name: localStorage.getItem('sb_name') || '',
    deckFilter: 'all',
    deckQuery: '',
    detailOff: false,
    logOpen: window.innerWidth > 900,
    logSeen: 0,
    handSort: 0,      // 0 原序 / 1 按等级 / 2 按费用
    handOrder: [],    // 手牌当前显示顺序（原手牌下标）
    handPeek: null,   // 只推开、不选中的临时查看（选择已满 / 行动点不够）
    handView: null,   // 只查看、不操作的手牌下标（对手回合等）
    handFocus: null,  // 需要滚进视野并显示详情的手牌下标
    endArmed: 0,      // 结束回合的二次确认（记回合号）
    float: null,      // 悬浮详情窗当前显示的单位 { uid }（null 表示关闭）
    prev: null,       // 上一帧快照，用来飘伤害数字
    seenTurn: 0,
    pickSel: new Set(), // 正在挑选的弃牌（手牌下标）
    pickOrder: [],      // 弃牌挑选顺序（决定详情条显示哪张）
    pickKey: ''        // 当前选择项的指纹，换了一项就清空选择
  };

  /* ---------------- 基础工具 ---------------- */

  function E(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  let toastTimer = null;
  function toast(msg, isErr) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast'; }, isErr ? 2600 : 1800);
  }

  function def(cid) { return S.cards[cid] || { id: cid, name: cid, type: 'unit', level: 1, atk: 0, hp: 0, text: '' }; }
  function factionOf(cid) {
    if (String(cid).indexOf('_yan') >= 0) return 'yan';
    if (String(cid).indexOf('_sen') >= 0) return 'sen';
    if (String(cid).indexOf('_ying') >= 0) return 'ying';
    return 'none';
  }

  // 只把“给玩家看的”关键词摆出来；equipMinLevel / attachBonus 这种配置项不往卡面上写
  function playerKws(kw) {
    return Object.keys(kw || {}).filter((k) => !!S.kwText[k]);
  }

  function kwChips(kw) {
    const wrap = E('div', 'c-kw');
    if (!kw) return wrap;
    playerKws(kw).forEach((k) => {
      const label = S.kwText[k] || k;
      const val = kw[k];
      const text = typeof val === 'number' ? label + val : label;
      wrap.appendChild(E('span', null, text));
    });
    return wrap;
  }

  /* ---------------- 卡牌渲染 ---------------- */

  function buildCard(cardDef, unit, extra) {
    const c = E('div', 'card f-' + factionOf(cardDef.id));
    if (cardDef.type === 'command') c.classList.add('cmd');
    if (extra && extra.selected) c.classList.add('selected');
    if (extra && extra.open) c.classList.add('open');
    if (extra && extra.dim) c.classList.add('dim');
    if (extra && extra.targetable) c.classList.add('targetable');

    if (cardDef.type === 'command') {
      c.appendChild(E('div', 'c-cost', String(cardDef.cost == null ? 0 : cardDef.cost)));
    }

    const top = E('div', 'c-top');
    if (cardDef.type === 'command') {
      top.appendChild(E('span', 'c-lv', ''));
      top.appendChild(E('span', 'c-dur', '指令'));
    } else {
      const lv = unit ? unit.level : cardDef.level;
      top.appendChild(E('span', 'c-lv', ROMAN[lv] || ''));
      const dur = unit ? ('耐 ' + unit.dur) : (cardDef.dur == null ? '' : '耐 ' + cardDef.dur);
      top.appendChild(E('span', 'c-dur', dur));
    }
    c.appendChild(top);

    c.appendChild(E('div', 'c-name', cardDef.name));
    if (extra && extra.ready) c.classList.add('ready');

    const kwWrap = kwChips(unit ? unit.kw : cardDef.kw);
    // 场上/装置卡只保留卡面与当前数值：状态文字标签（眩晕/已行动/压制…）移到悬浮详情窗
    if (unit && (unit.attacksLeft || 0) <= 0) c.classList.add('tapped');
    c.appendChild(kwWrap);

    const text = cardDef.text || '';
    if (text) c.appendChild(E('div', 'c-text', text));

    const stats = E('div', 'c-stats');
    if (cardDef.type === 'unit') {
      stats.appendChild(E('div', 'c-atk', String(unit ? unit.atk : cardDef.atk || 0)));
      const hp = unit ? unit.hp : (cardDef.hp || 0);
      const hpEl = E('div', 'c-hp', String(hp));
      if (unit && hp < unit.hpMax) hpEl.style.color = '#ff8b7a';
      stats.appendChild(hpEl);
    }
    c.appendChild(stats);
    return c;
  }

  /* ---------------- 单位悬浮详情窗（非模态、可拖动） ---------------- */

  const FLOAT_POS_KEY = 'sb_float_pos';

  function floatOpen() {
    const box = $('unitFloat');
    return !!(box && !box.classList.contains('hidden'));
  }

  function readFloatPos() {
    const raw = localStorage.getItem(FLOAT_POS_KEY);
    if (!raw) return null;
    let p = null;
    try { p = JSON.parse(raw); } catch (e) { return null; }
    if (!p || typeof p.left !== 'number' || typeof p.top !== 'number') return null;
    return p;
  }

  /* 把悬浮窗放到 (left, top)，限制在视口内 */
  function moveUnitFloat(left, top) {
    const box = $('unitFloat');
    if (!box || box.classList.contains('hidden')) return null;
    const pad = 6;
    const w = box.offsetWidth || 320;
    const h = box.offsetHeight || 160;
    const maxL = Math.max(pad, window.innerWidth - w - pad);
    const maxT = Math.max(pad, window.innerHeight - h - pad);
    const l = Math.min(Math.max(pad, left), maxL);
    const t = Math.min(Math.max(pad, top), maxT);
    box.style.left = l + 'px';
    box.style.top = t + 'px';
    box.style.right = 'auto';
    return { left: l, top: t };
  }

  /* keep=true 保持当前位置（只做视口 clamp）；否则读记住的位置，没记录过就放右上角 */
  function placeUnitFloat(keep) {
    const box = $('unitFloat');
    if (!box || box.classList.contains('hidden')) return;
    if (keep) {
      const r = box.getBoundingClientRect();
      moveUnitFloat(r.left, r.top);
      return;
    }
    const saved = readFloatPos();
    if (saved) { moveUnitFloat(saved.left, saved.top); return; }
    moveUnitFloat(window.innerWidth - (box.offsetWidth || 320) - 12, 60);
  }

  function closeUnitFloat() {
    const box = $('unitFloat');
    if (!box) return;
    box.classList.add('hidden');
    const body = $('unitFloatBody');
    if (body) body.innerHTML = '';
    S.float = null;
  }

  /* 按 uid 在最新 view 里找这个单位，并判断是不是己方（观战一律按对方算） */
  function locateUnit(uid) {
    const v = S.view;
    if (!v) return null;
    const groups = [
      [v.me ? v.me.field : null, true],
      [v.foe ? v.foe.field : null, false],
      [v.me ? v.me.devices : null, true],
      [v.foe ? v.foe.devices : null, false]
    ];
    for (let i = 0; i < groups.length; i++) {
      const list = groups[i][0] || [];
      const u = list.find((x) => x && x.uid === uid);
      if (u) return { u: u, own: !v.spectator && groups[i][1] };
    }
    return null;
  }

  /* 点击单位卡时展示它的悬浮详情（手机上卡片太小，文字看不全） */
  function unitInfo(u) {
    openUnitInfo(u);
  }

  /* 现在为什么不能发动固有（能发动就返回空串；只做提示，真正判定在服务器） */
  function inherentBlock(u) {
    const v = S.view;
    if (!v || v.phase !== 'play') return '对局还没开始';
    if (!v.yourTurn) return '现在不是你的回合';
    const d = def(u.cardId);
    if (!(d.kw && d.kw.inherent)) return '这个单位没有固有';
    if (u.inherentUsed) return '本回合已经发动过固有';
    if (u.stunned) return '眩晕中';
    const req = d.activateReq;
    if (req === 'otherAlly' && !v.me.field.some((x) => x && x.uid !== u.uid)) return '需要己方场上另有 1 张单位';
    if (req === 'handDevice' && !(v.me.hand || []).some((h) => (def(h.cid).kw || {}).device)) return '手牌里没有装置可以除外';
    if (req === 'handCard' && !(v.me.hand || []).length) return '手牌里没有牌可以加入墓地';
    if (req === 'discardCard' && !(v.me.discard || []).length) return '弃牌区没有牌可以除外';
    const cost = d.inherentCost || 0;
    if (v.me.ap < cost) return '行动点不够（需要 ' + cost + '）';
    return '';
  }

  /* 打开悬浮详情窗：先关掉遮罩弹层（全局单弹窗），再按最新 view 画面 */
  function openUnitInfo(u) {
    if (!u) return;
    closeOverlay();
    S.float = { uid: u.uid };
    renderUnitFloat();
  }

  /* 按最新 view 重画悬浮窗内容；单位不在了 / 对局结束就自动收起 */
  function renderUnitFloat() {
    const box = $('unitFloat');
    const body = $('unitFloatBody');
    if (!box || !body) return;
    if (!S.float) { closeUnitFloat(); return; }
    const v = S.view;
    const loc = locateUnit(S.float.uid);
    if (!v || v.phase === 'over' || !loc) { closeUnitFloat(); return; }
    const u = loc.u;
    const own = loc.own;
    const d = def(u.cardId);
    const isDevice = !!(d.kw && d.kw.device);
    const wasOpen = floatOpen();

    body.innerHTML = '';
    body.appendChild(E('h2', 'uf-title', d.name + ' ' + (ROMAN[u.level] || '')));
    const wrap = E('div', 'unit-info');
    const pv = E('div', 'cd-preview');
    pv.appendChild(buildCard(d, u, {}));
    const info = E('div', 'ui-body');
    info.appendChild(E('div', 'ui-stats', '攻击 ' + u.atk + '　血量 ' + u.hp + ' / ' + u.hpMax + '　耐久 ' + u.dur));
    if (u.dmg) info.appendChild(E('div', 'ui-line', '已累计受到 ' + u.dmg + ' 点伤害'));
    const tags = [];
    if (u.kw && u.kw.swift) tags.push('迅捷');
    if (u.kw && u.kw.stealth) tags.push('隐匿');
    if (u.kw && u.kw.defense) tags.push('防御 ' + u.kw.defense);
    if (u.kw && u.kw.counter) tags.push('反击 ' + u.kw.counter);
    if (u.stunned) tags.push('眩晕中');
    if (u.suppress) tags.push('压制 ' + u.suppress + ' 层');
    if (u.sick) tags.push('部署当回合');
    if (!isDevice && (u.attacksLeft || 0) <= 0) tags.push('已行动');
    if (!isDevice && u.maxAttacks > 1) tags.push('可攻击 ' + u.maxAttacks + ' 次');
    if (u.dur < (d.dur == null ? S.cfg.defaultDurability : d.dur)) tags.push('耐久已损耗');
    if (u.equipCount) tags.push('装备 ' + u.equipCount + ' 件');
    if (u.inherentUsed) tags.push('本回合已发动固有');
    info.appendChild(E('div', 'ui-tags', tags.length ? tags.join(' · ') : '没有额外状态'));
    // 非装置不再显示“本回合不能攻击：…”原因提示；装置保留自身规则说明
    if (own && isDevice) info.appendChild(E('div', 'ui-note', '装置：不占部署槽、不能攻击、每回合掉 1 耐久。'));
    const attacking = !isDevice && own && S.sel && S.sel.type === 'attack' && S.sel.uid === u.uid;
    if (attacking) info.appendChild(E('div', 'ui-line uf-attacking', '正在选目标：点一个敌方单位，或点对手信息栏打脸。'));
    if (d.text) info.appendChild(E('div', 'ui-text', d.text));
    wrap.appendChild(pv);
    wrap.appendChild(info);
    body.appendChild(wrap);

    const inPlay = !!v.yourTurn && v.phase === 'play';
    const row = E('div', 'row uf-actions');
    if (isDevice && own && d.kw.attach && inPlay) {
      const b = E('button', 'btn primary small', '装备到己方单位');
      b.onclick = () => {
        closeUnitFloat();
        S.sel = { type: 'attachDev', uid: u.uid };
        S.cmd = null;
        renderTable();
        toast('点一个己方场上单位，把这台装置装备上去');
      };
      row.appendChild(b);
    }
    if (!isDevice && own && d.kw && d.kw.equip && inPlay) {
      const minLv = d.kw.equipMinLevel || 2;
      const hasHost = v.me.field.some((x) => x && x.uid !== u.uid && x.level >= minLv);
      const b = E('button', 'btn primary small', hasHost ? '装备到己方单位' : ('装备到己方单位（需 ' + minLv + ' 级单位）'));
      b.title = hasHost ? '选择场上另一个 ' + minLv + ' 级及以上的己方单位作为宿主' : '场上没有另一个 ' + minLv + ' 级及以上的己方单位';
      b.disabled = !hasHost;
      b.onclick = (ev) => {
        ev.stopPropagation();
        if (!hasHost) { toast('需要场上另有 ' + minLv + ' 级及以上的己方单位才能装备', true); return; }
        closeUnitFloat();
        clearSel();
        S.sel = { type: 'equipUnit', uid: u.uid };
        renderTable();
        toast('点一个 ' + minLv + ' 级及以上的己方单位，把【' + d.name + '】装备上去');
      };
      row.appendChild(b);
    }
    if (!isDevice && own && d.kw && d.kw.inherent && inPlay) {
      const cost = d.inherentCost || 0;
      const inhWhy = inherentBlock(u);
      const b = E('button', 'btn primary small',
        u.inherentUsed ? '本回合已发动固有' : (cost ? '发动固有（' + cost + ' 行动点）' : '发动固有'));
      b.title = inhWhy || '手动发动这个单位的固有（每回合 1 次）';
      b.disabled = !!inhWhy;
      b.onclick = () => {
        if (inhWhy) { toast(inhWhy, true); return; }
        closeUnitFloat();
        clearSel();
        send({ t: 'action', action: { type: 'inherent', uid: u.uid } });
      };
      row.appendChild(b);
    }
    if (!isDevice && own && !attacking && inPlay && canAttackNow(u)) {
      const b = E('button', 'btn primary small', '用这个单位攻击');
      b.onclick = () => {
        closeUnitFloat();
        S.sel = { type: 'attack', uid: u.uid };
        S.cmd = null;
        S.mats = [];
        renderTable();
      };
      row.appendChild(b);
    }
    const close = E('button', 'btn small', '关闭');
    close.onclick = closeUnitFloat;
    row.appendChild(close);
    body.appendChild(row);

    box.classList.remove('hidden');
    placeUnitFloat(wasOpen);
  }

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

  /* ---------------- 大厅 ---------------- */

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
    $('leaveBtn').classList.add('hidden');
    if ($('catalogBtn')) $('catalogBtn').classList.remove('hidden');
  }

  function renderLobby() {
    const np = $('nameInput');
    if (!np.value) np.value = S.name;

    const rp = $('roomPanel');
    if (!S.lobby) { rp.classList.add('hidden'); return; }
    rp.classList.remove('hidden');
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

    Array.from($('deckList').children).forEach((node) => {
      node.classList.toggle('sel', !!(me && node.dataset.deck === me.deckId));
    });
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
      const box = E('div', 'deck' + (me && me.deckId === d.id ? ' sel' : ''));
      box.dataset.deck = d.id;
      box.appendChild(E('div', 'd-faction', d.faction));
      const nameRow = E('div', 'd-name', d.name);
      if (d.wip) nameRow.appendChild(E('span', 'd-tag', '实验'));
      if (me && me.deckId === d.id) nameRow.appendChild(E('span', 'd-sel', '已选'));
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
      box.appendChild(actions);
      box.onclick = () => {
        if (S.watch) { toast('观战中，不能选卡组'); return; }
        send({ t: 'setDeck', deckId: d.id });
      };
      list.appendChild(box);
    });
  }

  /* ---------------- 牌桌渲染 ---------------- */

  function apPips(el, ap, total) {
    el.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const p = E('span', 'ap-pip' + (i < ap ? '' : ' void'));
      el.appendChild(p);
    }
    el.appendChild(E('span', 'ap-num', ap + '/' + total));
  }

  function renderTable() {
    const v = S.view;
    if (!v) return;
    if (v.spectator) S.watch = true;
    if (!v.yourTurn && v.phase === 'play') { if (S.sel || S.cmd) clearSel(); }
    if (S.sel && S.sel.type === 'equipUnit' && !v.me.field.some((x) => x && x.uid === S.sel.uid)) clearSel();
    const prev = S.prev;

    $('myName').textContent = v.me.name;
    $('foeName').textContent = v.foe.name;
    $('myLife').textContent = v.me.life;
    $('foeLife').textContent = v.foe.life;
    apPips($('myAp'), v.me.ap, S.cfg.actionPointsPerTurn || 3);
    apPips($('foeAp'), v.foe.ap, S.cfg.actionPointsPerTurn || 3);

    $('myDeck').textContent = v.me.deckCount;
    $('myDiscard').textContent = v.me.discard.length;
    $('myGrave').textContent = v.me.grave.length;
    $('myExile').textContent = v.me.exile.length;
    $('foeDeck').textContent = v.foe.deckCount;
    $('foeDiscard').textContent = v.foe.discard.length;
    $('foeGrave').textContent = v.foe.grave.length;
    $('foeHand').textContent = v.foe.handCount;

    renderField('foe');
    renderField('me');
    renderDevices('foe');
    renderDevices('me');
    renderHand();
    renderPick();
    renderCardDetail();
    renderMid();
    renderHintAndBar();
    renderLog();
    renderOverlay();
    renderUnitFloat();
    $('deckInfoBtn').classList.toggle('hidden', !!v.spectator);
    popFeedback(prev, v);
  }

  /* 数字飘字 / 回合横幅：靠比较前后两帧的 view 得到 */
  function snapshot(v) {
    const units = {};
    [].concat(v.me.field || [], v.foe.field || []).forEach((u) => {
      if (u && u.uid) units[u.uid] = { hp: u.hp, dmg: u.dmg, dur: u.dur };
    });
    return {
    units,
    life: { me: v.me.life, foe: v.foe.life },
    zones: {
      meDiscard: (v.me.discard || []).length,
      meGrave: (v.me.grave || []).length,
      foeDiscard: (v.foe.discard || []).length,
      foeGrave: (v.foe.grave || []).length
    },
    turn: v.turn,
    active: v.active,
    phase: v.phase
  };
  }

  function floatAt(el, text, cls) {
    if (!el) return;
    const f = E('span', 'float-num ' + (cls || ''), text);
    el.appendChild(f);
    setTimeout(() => f.remove(), 950);
  }

  function popFeedback(prev, v) {
    if (prev && prev.phase === 'play') {
      [].concat(v.me.field || [], v.foe.field || []).forEach((u) => {
        if (!u || !u.uid) return;
        const old = prev.units[u.uid];
        if (!old) return;
        const card = document.querySelector('.field .card[data-uid="' + u.uid + '"]');
        if (!card) return;
        const dHp = (old.hp || 0) - (u.hp || 0);
        if (dHp > 0) floatAt(card.parentElement || card, '-' + dHp, 'dmg');
        else if (dHp < 0) floatAt(card.parentElement || card, '+' + (-dHp), 'heal');
      });
      const dMe = (prev.life.me || 0) - (v.me.life || 0);
      const dFoe = (prev.life.foe || 0) - (v.foe.life || 0);
      if (dMe > 0) floatAt($('myLife').parentElement, '-' + dMe, 'dmg');
      if (dMe < 0) floatAt($('myLife').parentElement, '+' + (-dMe), 'heal');
      if (dFoe > 0) floatAt($('foeLife').parentElement, '-' + dFoe, 'dmg');
      if (dFoe < 0) floatAt($('foeLife').parentElement, '+' + (-dFoe), 'heal');
      // 弃牌 / 阵亡：让“弃”“墓”的数字亮一下，告诉玩家牌去哪了
      const z = prev.zones || {};
      const pulse = (id, d, label) => {
        if (!d) return;
        const n = $(id);
        if (!n) return;
        const chip = n.parentElement;
        chip.classList.remove('pulse');
        void chip.offsetWidth;
        chip.classList.add('pulse');
        floatAt(chip, (d > 0 ? '+' : '') + d + ' ' + label, d > 0 ? 'dmg' : 'heal');
      };
      if (z.meDiscard != null) pulse('myDiscard', (v.me.discard || []).length - z.meDiscard, '弃');
      if (z.meGrave != null) pulse('myGrave', (v.me.grave || []).length - z.meGrave, '墓');
      if (z.foeDiscard != null) pulse('foeDiscard', (v.foe.discard || []).length - z.foeDiscard, '弃');
      if (z.foeGrave != null) pulse('foeGrave', (v.foe.grave || []).length - z.foeGrave, '墓');
    }
    // 回合切换：只让现有的回合标签亮一下，不额外遮住牌桌
    if (v.phase === 'play' && (!prev || prev.turn !== v.turn || prev.active !== v.active)) {
      const chip = $('turnChip');
      if (chip) {
        chip.classList.remove('flash');
        void chip.offsetWidth;
        chip.classList.add('flash');
        clearTimeout(popFeedback._t);
        popFeedback._t = setTimeout(() => chip.classList.remove('flash'), 1300);
      }
    }
    S.prev = snapshot(v);
  }

  function unitDef(u) { return def(u.cardId); }

  /* 指令选目标时的限制：不可压制 / 不受敌方指令影响（真正判定在服务器） */
  function cmdTargetBlock(cd, u, isOwn) {
    if (!cd || !u) return '';
    const chosen = (Array.isArray(cd.effects) ? cd.effects : []).filter((e) => e.target === 'chosen');
    const suppressOnly = chosen.length > 0 && chosen.every((e) => String(e.op).indexOf('suppress') === 0);
    if (suppressOnly && u.kw && u.kw.unsuppressible) return '该单位不可被压制';
    if (!isOwn && u.kw && u.kw.immuneCmd) return '该单位不受敌方指令影响';
    return '';
  }

  /* 跳过选目标后还有独立效果可结算，才显示「跳过此效果」（与服务器同一条规则） */
  function canSkipCommandTarget(cd) {
    const effs = cd && Array.isArray(cd.effects) ? cd.effects : [];
    return effs.some((e) => e.target === 'chosen') && effs.some((e) => e.target !== 'chosen');
  }

  /* 场上有没有这张指令的合法目标 */
  function commandAnyTarget(cd) {
    const v = S.view;
    if (!v || !cd) return false;
    if (cd.target === 'enemyUnit' || cd.target === 'unit') {
      const list = v.foe.field.filter(Boolean);
      const someone = list.some((u) => {
        const visible = !u.kw.stealth || !list.some((x) => x.uid !== u.uid && !x.kw.stealth);
        return visible && !cmdTargetBlock(cd, u, false);
      });
      if (someone) return true;
    }
    if (cd.target === 'allyUnit' || cd.target === 'unit') {
      return v.me.field.filter(Boolean).some((u) => !cmdTargetBlock(cd, u, true));
    }
    return false;
  }

  function cmdCard() {
    if (!S.cmd || !S.view) return null;
    const hc = S.view.me.hand[S.cmd.i];
    return hc ? def(hc.cid) : null;
  }

  function renderField(side) {
    const v = S.view;
    const isMe = side === 'me';
    const data = isMe ? v.me.field : v.foe.field;
    const wrap = isMe ? $('myField') : $('foeField');
    wrap.innerHTML = '';
    const foeField = v.foe.field.filter(Boolean);
    const attackMode = !!(S.sel && S.sel.type === 'attack' && v.yourTurn && v.phase === 'play');
    const cmdEnemy = !!(S.cmd && S.cmd.kind === 'enemyUnit');
    const cmdAlly = !!(S.cmd && S.cmd.kind === 'allyUnit');
    const cmdAny = !!(S.cmd && S.cmd.kind === 'unit');
    const cmdActive = !!S.cmd;
    const cmdDef = cmdActive ? cmdCard() : null;
    const cmdWantsFoe = cmdEnemy || cmdAny;
    const cmdWantsAlly = cmdAlly || cmdAny;
    const matMode = !!(S.sel && S.sel.type === 'hand' && levelOfHand() >= 2);
    const equipMode = !!(S.sel && S.sel.type === 'equipUnit' && v.yourTurn && v.phase === 'play');
    const attachMode = !!(S.sel && S.sel.type === 'attachDev' && v.yourTurn && v.phase === 'play');
    const equipSrc = equipMode ? v.me.field.find((x) => x && x.uid === S.sel.uid) : null;
    const equipMin = equipSrc ? ((def(equipSrc.cardId).kw || {}).equipMinLevel || 2) : 2;

    for (let slot = 0; slot < v.slots; slot++) {
      const u = data[slot];
      const box = E('div', 'slot');
      if (!u) {
        box.classList.add('empty');
        box.textContent = '+';
        if (isMe && handDeployMode()) {
          box.classList.add('drop');
          box.onclick = () => tryDeploy(slot);
        }
        wrap.appendChild(box);
        continue;
      }
      const card = buildCard(unitDef(u), u, {});
      card.dataset.uid = u.uid;
      const visible = !u.kw.stealth || !foeField.some((x) => x.uid !== u.uid && !x.kw.stealth);

      if (v.spectator) {
        card.onclick = (ev) => { ev.stopPropagation(); unitInfo(u); };
      } else if (!isMe) {
        if (cmdActive) {
          if (!cmdWantsFoe) {
            card.classList.add('dim');
            card.onclick = (ev) => { ev.stopPropagation(); toast('这个指令需要选择己方单位', true); };
          } else if (!visible) {
            card.classList.add('dim');
            card.onclick = (ev) => { ev.stopPropagation(); toast('该单位处于隐匿状态，无法被选中', true); };
          } else {
            const why = cmdTargetBlock(cmdDef, u, false);
            if (why) {
              card.classList.add('dim');
              card.onclick = (ev) => { ev.stopPropagation(); toast(why, true); };
            } else {
              card.classList.add('targetable');
              card.onclick = (ev) => { ev.stopPropagation(); onFoeUnit(u.uid); };
            }
          }
        } else if (attackMode && visible) {
          card.classList.add('targetable');
          card.onclick = (ev) => { ev.stopPropagation(); onFoeUnit(u.uid); };
        } else {
          if (attackMode && !visible) card.classList.add('dim');
          card.onclick = (ev) => {
            ev.stopPropagation();
            if (attackMode) toast('该单位处于隐匿状态，无法被选中', true);
            else if (pendingList().length) toast('先完成上面的选择', true);
            else unitInfo(u);
          };
        }
      } else {
        if (cmdActive) {
          if (!cmdWantsAlly) {
            card.classList.add('dim');
            card.onclick = (ev) => { ev.stopPropagation(); toast('这个指令需要选择敌方单位', true); };
          } else {
            const why = cmdTargetBlock(cmdDef, u, true);
            if (why) {
              card.classList.add('dim');
              card.onclick = (ev) => { ev.stopPropagation(); toast(why, true); };
            } else {
              card.classList.add('targetable');
              card.onclick = (ev) => { ev.stopPropagation(); onMyUnit(u.uid); };
            }
          }
        } else if (equipMode) {
          const isSelf = !!(equipSrc && u.uid === equipSrc.uid);
          const canHost = !!equipSrc && !isSelf && u.level >= equipMin;
          if (isSelf) card.classList.add('selected');
          else if (canHost) card.classList.add('targetable');
          else card.classList.add('dim');
          card.onclick = (ev) => { ev.stopPropagation(); doEquip(u.uid, canHost, isSelf); };
        } else if (attachMode) {
          card.classList.add('targetable');
          card.onclick = (ev) => { ev.stopPropagation(); onMyUnit(u.uid); };
        } else if (matMode) {
          if (S.mats.indexOf(u.uid) >= 0) card.classList.add('selected');
          else card.classList.add('targetable');
          card.onclick = (ev) => { ev.stopPropagation(); toggleMat(u.uid); };
        } else {
          if (S.sel && S.sel.type === 'attack' && S.sel.uid === u.uid) card.classList.add('selected');
          card.onclick = (ev) => { ev.stopPropagation(); onMyUnit(u.uid); };
        }
      }
      box.appendChild(card);
      wrap.appendChild(box);
    }

    if (!isMe) {
      const fp = $('foePanel');
      const canHitFace = attackMode && canAttackPlayer();
      fp.classList.toggle('targetable', !!canHitFace);
      fp.onclick = canHitFace ? (ev) => {
        if (ev.target.closest('.zone-chip')) return;
        attackPlayer();
      } : null;
    }
  }

  function levelOfHand() {
    if (!S.sel || S.sel.type !== 'hand' || !S.view) return 0;
    const card = S.view.me.hand[S.sel.i];
    if (!card) return 0;
    return def(card.cid).level || 1;
  }

  // 己方场上是不是“唯一单位”状态（下北泽的暑假会让全场都算唯一）
  function soleOnField() {
    if (!S.view) return false;
    return !!S.view.soleAll || !S.view.me.field.some(Boolean);
  }

  // 当前选中的手牌能不能直接“放到空槽”（Ⅰ 级 / 不占槽 / 卡面写明可直接部署）
  function handDeployMode() {
    if (!S.sel || S.sel.type !== 'hand' || !S.view) return false;
    const hc = S.view.me.hand[S.sel.i];
    if (!hc) return false;
    const cd = def(hc.cid);
    if (cd.type !== 'unit') return false;
    if (cd.level === 1) return true;
    if (cd.kw && cd.kw.freeSlot) return true;
    if (cd.kw && cd.kw.directDeploy) return true;
    if (cd.kw && cd.kw.directDeployIfSole) return soleOnField();
    return false;
  }

  function handCard() {
    if (!S.sel || S.sel.type !== 'hand') return null;
    return S.view.me.hand[S.sel.i] || null;
  }

  // 现在能不能打出这张手牌（只做提示，真正判定在服务器）
  function recipeReady(cd) {
    const recs = S.cfg.upgradeRecipes[cd.level] || [];
    const pool = S.view.me.field.filter(Boolean).map((u) => u.level).sort();
    return recs.some((rec) => {
      const need = [];
      Object.keys(rec).forEach((lv) => { for (let k = 0; k < rec[lv]; k++) need.push(Number(lv)); });
      need.sort();
      const rest = pool.slice();
      for (const lv of need) {
        const at = rest.indexOf(lv);
        if (at < 0) return false;
        rest.splice(at, 1);
      }
      return true;
    });
  }

  function handReady(cd) {
    const v = S.view;
    if (!v || !v.yourTurn || v.phase !== 'play') return false;
    const ap = v.me.ap;
    if (cd.type === 'command') {
      if (ap < (cd.cost || 0)) return false;
      if (cd.require && cd.require.ownHasLevelAtLeast) {
        return v.me.field.some((u) => u && u.level >= cd.require.ownHasLevelAtLeast);
      }
      return true;
    }
    const lv = cd.level || 1;
    if (lv === 1 || (cd.kw && cd.kw.freeSlot)) return ap >= deployCost(cd);
    if (cd.kw && cd.kw.directDeploy) return ap >= deployCost(cd);
    if (cd.kw && cd.kw.directDeployIfSole) return soleOnField() && ap >= deployCost(cd);
    return ap >= (S.cfg.upgradeCost || 0) && recipeReady(cd);
  }

  /* 装置区：不占部署槽，单独一行小卡；点开看详情/装备 */
  function renderDevices(side) {
    const v = S.view;
    const isMe = side === 'me';
    const list = (isMe ? v.me.devices : v.foe.devices) || [];
    const wrap = $(isMe ? 'myDevices' : 'foeDevices');
    wrap.innerHTML = '';
    wrap.classList.toggle('hidden', !list.length);
    if (!list.length) return;
    wrap.appendChild(E('span', 'dev-label', isMe ? '装置' : '对方装置'));
    list.forEach((u) => {
      const card = buildCard(unitDef(u), u, {});
      card.classList.add('dev-card');
      card.dataset.uid = u.uid;
      card.appendChild(E('span', 'dev-dur', '耐 ' + u.dur));
      card.onclick = (ev) => {
        ev.stopPropagation();
        if (pendingList().length) { toast('先完成上面的选择', true); return; }
        openUnitInfo(u);
      };
      wrap.appendChild(card);
    });
  }

  function renderHand() {
    const v = S.view;
    const wrap = $('myHand');
    wrap.innerHTML = '';
    // 对局中永远堆叠（被压住的牌只露等级）；只有开局换牌阶段整手平铺
    wrap.classList.toggle('stacked', !v.spectator && v.phase === 'play');
    if (v.spectator) {
      wrap.appendChild(E('div', 'hint spec-note', '观战中：两家手牌都不公开，只能看场上和战报。'));
      return;
    }
    if (!v.me.hand) return;

    const pend = pendingList()[0];
    const pickMode = !!(pend && pend.kind === 'discard');

    const rows = v.me.hand.map((hc, i) => ({ hc, i, cd: def(hc.cid) }));
    if (S.handSort === 1) rows.sort((a, b) => (a.cd.level || 0) - (b.cd.level || 0) || (a.cd.cost || 0) - (b.cd.cost || 0) || a.i - b.i);
    else if (S.handSort === 2) rows.sort((a, b) => (a.cd.cost || 0) - (b.cd.cost || 0) || (a.cd.level || 0) - (b.cd.level || 0) || a.i - b.i);
    S.handOrder = rows.map((r) => r.i);

    rows.forEach(({ hc, i, cd }) => {
      const extra = {};
      if (S.view.phase === 'mulligan') {
        if (S.mulliganSel.has(i)) extra.dim = true;
      } else if (pickMode && S.pickSel.has(i)) {
        extra.selected = true;
      } else if (S.sel && (S.sel.type === 'hand' || S.sel.type === 'cmd') && S.sel.i === i) {
        extra.selected = true;
      }
      // 点开的牌（选中的 / 只查看的 / 选择已满只推开的）把右侧整块推开，自己完整露出
      if (extra.selected || S.handView === i || S.handPeek === i) extra.open = true;
      const ready = S.view.phase === 'play' && handReady(cd);
      if (ready) extra.ready = true;
      if (S.view.phase === 'play' && S.view.yourTurn && cd.type === 'command' && !ready) extra.dim = true;
      const card = buildCard(cd, null, extra);
      if (hc.atkBuff) card.appendChild(E('span', 'hb-buff', '+' + hc.atkBuff + '/+' + (hc.hpBuff || 0)));
      card.dataset.hand = i;
      card.onclick = () => onHandClick(i);
      wrap.appendChild(card);
    });

    // 刚点开的那张滚进可见范围（窄屏一屏放不下整手牌）
    if (S.handFocus != null) {
      const el = wrap.querySelector('.card[data-hand="' + S.handFocus + '"]');
      S.handFocus = null;
      if (el && wrap.scrollWidth > wrap.clientWidth) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  /* ---------------- 需要玩家自己选：弃牌 / 扣己方血 ---------------- */

  function pendingList() {
    const v = S.view;
    if (!v || v.spectator || !v.me || !Array.isArray(v.me.pending)) return [];
    return v.me.pending;
  }

  function renderPick() {
    const wrap = $('pickPanel');
    if (!wrap) return;
    if (!S.view || S.view.spectator) { wrap.classList.add('hidden'); return; }
    const list = pendingList();
    if (!list.length) { wrap.classList.add('hidden'); S.pickSel.clear(); S.pickOrder = []; S.pickKey = ''; return; }
    const item = list[0];
    const key = item.kind + '|' + (item.n || '') + '|' + (item.value || '') + '|' + (item.reason || '') + '|' + S.view.me.hand.length + '|' + S.view.turn;
    if (key !== S.pickKey) { S.pickKey = key; S.pickSel.clear(); S.pickOrder = []; }

    wrap.classList.remove('hidden');
    const titles = { discard: '选择要弃掉的牌', allyDamage: '选择承受伤害的单位', suppress: '选择要压制的敌方单位' };
    $('pickTitle').textContent = titles[item.kind] || '选择';
    $('pickRule').textContent =
      item.kind === 'discard'
        ? '规则：弃牌由你自己挑' + (S.view.yourTurn ? '' : '（对手的效果，轮到你也能先选）')
        : item.kind === 'suppress'
          ? '规则：只排除不可压制的单位；也可以跳过本次压制'
          : '规则：这 ' + (item.value || 0) + ' 点伤害落在你选的单位上';
    const body = $('pickBody');
    body.innerHTML = '';

    if (item.kind === 'discard') {
      const hand = S.view.me.hand || [];
      $('pickTip').textContent = (item.reason || '弃牌') + ' · 已选 ' + S.pickSel.size + '/' + item.n;
      hand.forEach((hc, i) => {
        const cd = def(hc.cid);
        const pill = E('button', 'pick-pill' + (S.pickSel.has(i) ? ' on' : ''));
        pill.appendChild(E('span', 'pp-lv', ROMAN[cd.level || 1] || ''));
        pill.appendChild(E('span', 'pp-name', cd.name));
        if (cd.type === 'command') pill.appendChild(E('span', 'pp-cost', '费 ' + (cd.cost || 0)));
        else pill.appendChild(E('span', 'pp-num', (cd.atk || 0) + '/' + (cd.hp || 0)));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          togglePickCard(i, item);
        };
        body.appendChild(pill);
      });
      const btn = E('button', 'btn primary pick-confirm', S.pickSel.size === item.n ? '确认弃掉这 ' + item.n + ' 张' : '还要再选 ' + (item.n - S.pickSel.size) + ' 张');
      btn.disabled = S.pickSel.size !== item.n;
      btn.onclick = () => {
        const cards = [...S.pickSel];
        S.pickSel.clear();
        S.pickOrder = [];
        // 先让选中的牌“飞走”，再发请求，避免刚点确认画面就整块刷新
        body.querySelectorAll('.pick-pill.on').forEach((el) => el.classList.add('dropping'));
        btn.disabled = true;
        setTimeout(() => send({ t: 'action', action: { type: 'discardPick', cards } }), 150);
      };
      body.appendChild(btn);
      return;
    }

    // 选择压制的敌方单位（虹夏）：点敌方单位，或跳过本次压制
    if (item.kind === 'suppress') {
      $('pickTip').textContent = item.reason || '选择要压制的敌方单位';
      const foes = (S.view.foe.field || []).filter((u) => u && !(u.kw && u.kw.unsuppressible));
      foes.forEach((u) => {
        const pill = E('button', 'pick-pill targetable');
        pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
        pill.appendChild(E('span', 'pp-name', u.name));
        pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + (u.suppress ? ' · 压制 ' + u.suppress : '')));
        pill.onclick = (ev) => {
          ev.stopPropagation();
          send({ t: 'action', action: { type: 'suppressPick', uid: u.uid } });
        };
        body.appendChild(pill);
      });
      if (!foes.length) $('pickTip').textContent = '没有可以压制的敌方单位。';
      const skipBtn = E('button', 'btn ghost small pick-confirm', '跳过效果');
      skipBtn.title = '不压制任何单位，结束本次选择';
      skipBtn.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action: { type: 'suppressPick', skip: true } });
      };
      body.appendChild(skipBtn);
      return;
    }

    // 扣己方血：点一个自己的单位
    $('pickTip').textContent = (item.reason || '') + '（' + item.value + ' 伤害）';
    const field = (S.view.me.field || []).filter(Boolean);
    if (!field.length) {
      $('pickTip').textContent = '没有可以承受伤害的单位，伤害落空。';
      return;
    }
    field.forEach((u) => {
      const pill = E('button', 'pick-pill targetable');
      pill.appendChild(E('span', 'pp-lv', ROMAN[u.level] || ''));
      pill.appendChild(E('span', 'pp-name', u.name));
      pill.appendChild(E('span', 'pp-num', u.atk + '/' + u.hp + ' · 耐 ' + u.dur));
      pill.onclick = (ev) => {
        ev.stopPropagation();
        send({ t: 'action', action: { type: 'allyDamagePick', uid: u.uid } });
      };
      body.appendChild(pill);
    });
  }

  /* ---------------- 选中牌的完整说明（卡牌详情条） ---------------- */

  function kwDescOf(k) { return (S.kwDesc && S.kwDesc[k]) || ''; }

  /* 当前该为哪张牌展示详情：手牌选中 / 指令选目标 / 攻击中的单位 */
  function detailSource() {
    if (!S.view) return null;
    const v = S.view;
    // 弃牌挑选：详情条跟着最后点选的那张走
    const pend = pendingList()[0];
    if (pend && pend.kind === 'discard' && S.pickOrder.length && v.me.hand) {
      const pi = S.pickOrder[S.pickOrder.length - 1];
      if (v.me.hand[pi]) return { cd: def(v.me.hand[pi].cid), unit: null, mode: 'pick' };
    }
    if (S.cmd && S.cmd.i != null && v.me.hand && v.me.hand[S.cmd.i]) {
      return { cd: def(v.me.hand[S.cmd.i].cid), unit: null, mode: 'cmd' };
    }
    if (S.sel && S.sel.type === 'hand' && v.me.hand && v.me.hand[S.sel.i]) {
      return { cd: def(v.me.hand[S.sel.i].cid), unit: null, mode: S.sel.type };
    }
    if (S.sel && S.sel.type === 'cmd' && v.me.hand && v.me.hand[S.sel.i]) {
      return { cd: def(v.me.hand[S.sel.i].cid), unit: null, mode: S.cmd ? 'cmd' : 'cmdsel' };
    }
    if (S.sel && S.sel.type === 'attack') {
      const u = v.me.field.find((x) => x && x.uid === S.sel.uid);
      if (u) return { cd: unitDef(u), unit: u, mode: 'attack' };
    }
    // 只是推开查看（对手回合等场景），不产生任何操作
    if (S.handView != null && v.me.hand && v.me.hand[S.handView]) {
      return { cd: def(v.me.hand[S.handView].cid), unit: null, mode: 'view' };
    }
    return null;
  }

  function detailAction(src) {
    const v = S.view;
    const cd = src.cd;
    if (src.mode === 'attack') {
      const u = src.unit;
      if (!v.yourTurn || v.phase !== 'play') return '现在不是你的回合，不能攻击。';
      if (u.stunned) return '眩晕中：本回合不能攻击。';
      if ((u.attacksLeft || 0) <= 0) return '本回合已经行动过（攻击次数用完了）。';
      if (u.sick && !(u.kw && u.kw.swift)) return '部署当回合不能攻击，要等下一回合（迅捷除外）。';
      if ((u.suppress || 0) >= 2) return '压制 ' + u.suppress + ' 层：不能攻击。';
      const cost = u.kw.immediate ? 0 : ((S.cfg.attackCost || 0) + (u.suppress || 0));
      if (v.me.ap < cost) return '行动点不够：攻击需要 ' + cost + '，现在 ' + v.me.ap + '。';
      return '可以攻击：点一个敌方单位，或点对手信息栏打脸。';
    }
    if (src.mode === 'cmd') {
      return '指令目标：点一个' + (S.cmd && S.cmd.kind === 'enemyUnit' ? '敌方单位' : (S.cmd && S.cmd.kind === 'unit' ? '场上单位' : '己方单位')) + '。';
    }
    if (src.mode === 'pick') {
      return '已选 ' + S.pickSel.size + ' 张：继续点手牌选择，选够后点「确认弃掉」。';
    }
    if (src.mode === 'view') {
      return v.yourTurn ? '现在只是查看牌面：点这张牌可以选中它。' : '现在不是你的回合，只能查看牌面。';
    }
    if (src.mode === 'cmdsel') {
      return '已选中：点中栏的「打出」打出这张指令，Esc 取消。';
    }
    if (cd.type === 'command') {
      const cost = cd.cost || 0;
      return v.me.ap < cost
        ? ('费用 ' + cost + '，行动点不够（现在 ' + v.me.ap + '）。')
        : ('费用 ' + cost + '：可以直接打出。');
    }
    if ((cd.level || 1) === 1) {
      const cost = deployCost(cd);
      return v.me.ap < cost
        ? ('可部署，但行动点不够（需要 ' + cost + '，现在 ' + v.me.ap + '）。')
        : ('可部署（消耗 ' + cost + ' 行动点）：点一个空部署槽。');
    }
    if (cd.kw && cd.kw.directDeploy) {
      const cost = deployCost(cd);
      return v.me.ap < cost
        ? ('可直接部署，但行动点不够（需要 ' + cost + '，现在 ' + v.me.ap + '）。')
        : ('可直接部署（消耗 ' + cost + ' 行动点）：点一个空部署槽；也可以拿 Ⅰ 级单位升变。');
    }
    if (cd.kw && cd.kw.directDeployIfSole && soleOnField()) {
      const cost = deployCost(cd);
      return v.me.ap < cost
        ? ('可直接部署，但行动点不够（需要 ' + cost + '，现在 ' + v.me.ap + '）。')
        : ('己方唯一单位：可直接部署（消耗 ' + cost + ' 行动点），点一个空部署槽；也可以拿 Ⅰ 级单位升变。');
    }
    const recs = (S.cfg.upgradeRecipes || {})[cd.level] || [];
    const recTxt = recs.map((r) => Object.keys(r).map((lv) => ROMAN[Number(lv)] + '×' + r[lv]).join('+')).join(' 或 ');
    const ok = matchRecipe(cd.level, selectedMats());
    const upCost = S.cfg.upgradeCost || 0;
    return '升变需要 ' + (recTxt || '未配置配方') +
      '；已选材料：' + (selectedMats().map((u) => ROMAN[u.level]).join('+') || '无') +
      (ok ? '，可以升变' + (upCost ? '（消耗 ' + upCost + ' 行动点）' : '（不消耗行动点）') + '。' : '。');
  }

  function renderCardDetail() {
    const box = $('cardDetail');
    if (!box) return;
    const raw = detailSource();
    const key = raw ? (raw.cd.id + '|' + (raw.unit ? raw.unit.uid : '') + '|' + raw.mode) : '';
    if (key !== S.detailKey) { S.detailKey = key; S.detailOff = false; }
    const src = S.detailOff ? null : raw;
    if (!src) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML = '';

    const prev = E('div', 'cd-preview');
    prev.appendChild(buildCard(src.cd, src.unit || null, {}));
    box.appendChild(prev);

    const body = E('div', 'cd-body');
    const head = E('div', 'cd-head');
    head.appendChild(E('span', 'cd-name', src.cd.name));
    const bits = [];
    if (src.cd.type === 'command') {
      bits.push('指令', '费用 ' + (src.cd.cost == null ? 0 : src.cd.cost));
    } else {
      const lv = src.unit ? src.unit.level : (src.cd.level || 1);
      const atk = src.unit ? src.unit.atk : (src.cd.atk || 0);
      const hp = src.unit ? src.unit.hp : (src.cd.hp || 0);
      const dur = src.unit ? src.unit.dur : src.cd.dur;
      bits.push('单位 ' + (ROMAN[lv] || ''), '攻 ' + atk + ' / 血 ' + hp + (dur == null ? '' : ' / 耐 ' + dur));
      if (src.unit && src.unit.stunned) bits.push('眩晕中');
      if (src.unit && src.unit.sick) bits.push('部署当回合');
    }
    head.appendChild(E('span', 'cd-meta', bits.join(' · ')));
    const close = E('button', 'cd-close', '×');
    close.title = '收起说明';
    close.onclick = (ev) => {
      ev.stopPropagation();
      S.detailOff = true;
      // 详情条的 × 等于“点其它区域”：收起说明并取消选中、恢复堆叠
      const cur = pendingList()[0];
      if (!(cur && cur.kind === 'discard')) clearSel();
      renderTable();
    };
    head.appendChild(close);
    body.appendChild(head);

    const kw = (src.unit ? src.unit.kw : src.cd.kw) || {};
    const keys = playerKws(kw);
    if (keys.length) {
      const kwBox = E('div', 'cd-kws');
      keys.forEach((k) => {
        const val = kw[k];
        const row = E('div', 'cd-kw-row');
        row.appendChild(E('span', 'cd-kw-name', (S.kwText[k] || k) + (typeof val === 'number' ? ' ' + val : '')));
        const desc = kwDescOf(k);
        if (desc) row.appendChild(E('span', 'cd-kw-desc', desc));
        kwBox.appendChild(row);
      });
      body.appendChild(kwBox);
    }

    body.appendChild(E('div', 'cd-text', src.cd.text || '这张牌没有额外说明。'));
    body.appendChild(E('div', 'cd-act', detailAction(src)));
    box.appendChild(body);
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

  function renderMid() {
    const v = S.view;
    const bar = $('midActions');
    bar.innerHTML = '';

    if (v.spectator) {
      bar.appendChild(E('span', 'turn-chip spec', '观战中'));
      return;
    }

    if (v.phase === 'mulligan') {
      const btn = E('button', 'btn primary small', '确认换牌');
      btn.disabled = !!v.me.mullDone;
      btn.onclick = () => {
        send({ t: 'action', action: { type: 'mulligan', cards: Array.from(S.mulliganSel) } });
        S.mulliganSel.clear();
      };
      bar.appendChild(btn);
      return;
    }

    if (v.phase === 'over') {
      const btn = E('button', 'btn primary small', '再来一局');
      btn.onclick = () => send({ t: 'rematch' });
      bar.appendChild(btn);
      return;
    }

    if (v.yourTurn) {
      if (S.sel && S.sel.type === 'hand' && levelOfHand() >= 2) {
        const rec = matchRecipe(levelOfHand(), selectedMats());
        if (rec) {
          const b = E('button', 'btn primary small', '确认升变');
          b.onclick = () => doUpgrade();
          bar.appendChild(b);
        }
      }
      if (handDeployMode()) {
        const empty = v.me.field.findIndex((u) => !u);
        const target = empty >= 0 ? empty : v.me.field.length;
        const b = E('button', 'btn primary small', '放到空槽');
        b.title = '把选中的单位放到第 ' + (target + 1) + ' 个空槽';
        b.onclick = () => tryDeploy(target);
        bar.appendChild(b);
      }
      if (S.sel && S.sel.type === 'cmd' && !S.cmd && v.me.hand && v.me.hand[S.sel.i]) {
        const cd = def(v.me.hand[S.sel.i].cid);
        const ci = S.sel.i;
        const b = E('button', 'btn primary small', '打出【' + cd.name + '】');
        // 这里会重绘中栏，按钮随即离开 DOM；必须拦住冒泡，否则会被“点空白取消”当成空白点击
        b.onclick = (ev) => { ev.stopPropagation(); playCommand(ci); };
        bar.appendChild(b);
      }
      if (S.cmd) {
        const cd = cmdCard();
        if (cd && canSkipCommandTarget(cd)) {
          const b = E('button', 'btn primary small', '跳过此效果');
          b.title = '不选目标，继续结算后面的效果';
          b.onclick = (ev) => {
            ev.stopPropagation();
            if (!S.cmd) return;
            const i = S.cmd.i;
            clearSel();
            send({ t: 'action', action: { type: 'command', hand: i, skipTarget: true } });
          };
          bar.appendChild(b);
        }
      }
      if (S.sel && S.sel.type === 'attack') {
        const u = v.me.field.find((x) => x && x.uid === S.sel.uid);
        if (u) {
          const b = E('button', 'btn ghost small', '查看 ' + def(u.cardId).name);
          b.title = '看它的数值、状态和卡面说明';
          b.onclick = () => openUnitInfo(u);
          bar.appendChild(b);
        }
      }
      const sortNames = ['原序', '按等级', '按费用'];
      const sortBtn = E('button', 'btn ghost small', '排序：' + sortNames[S.handSort]);
      sortBtn.title = '切换手牌显示顺序（不影响出牌）';
      sortBtn.onclick = () => {
        S.handSort = (S.handSort + 1) % 3;
        // 顺序一变，按下标记的“点开查看”就对不上了，直接收起
        S.handPeek = null;
        S.handView = null;
        renderTable();
        toast('手牌顺序：' + sortNames[S.handSort]);
      };
      bar.appendChild(sortBtn);

      const armed = S.endArmed === v.turn && v.me.ap > 0;
      const end = E('button', 'btn small' + (armed ? ' armed' : ''), armed ? ('确认结束（剩 ' + v.me.ap + ' AP）') : '结束回合');
      end.id = 'endTurnBtn';
      end.title = '快捷键 Enter；还有行动点时会先确认一次';
      end.onclick = requestEndTurn;
      bar.appendChild(end);
    }
    if (S.sel || S.cmd) {
      const cancel = E('button', 'btn ghost small', S.cmd ? '取消出牌' : '取消');
      cancel.onclick = () => { clearSel(); renderTable(); };
      bar.appendChild(cancel);
    }
    const logBtn = E('button', 'btn ghost small', S.logOpen ? '收起战报' : '战报');
    logBtn.onclick = toggleLog;
    bar.appendChild(logBtn);
  }

  function renderHintAndBar() {
    const v = S.view;
    const chip = $('turnChip');
    if (v.spectator) {
      const activeName = v.active === 'P1' ? v.me.name : v.foe.name;
      chip.textContent = v.phase === 'mulligan' ? '观战 · 换牌阶段' : ('观战 · 第 ' + v.turn + ' 回合 · ' + activeName + '的回合');
      chip.className = 'turn-chip spec';
      $('hintBar').textContent = v.phase === 'mulligan' ? '观战中，等双方换完牌开始。' : '观战中：只能看，不能操作。';
      return;
    }
    chip.textContent = v.phase === 'mulligan'
      ? '换牌阶段'
      : ('第 ' + v.turn + ' 回合 · ' + (v.yourTurn ? '你的回合' : v.foe.name + ' 的回合'));
    chip.className = 'turn-chip' + (v.yourTurn ? ' mine' : '');

    let hint = '';
    const pend = pendingList()[0];
    if (pend) {
      hint = pend.kind === 'discard'
        ? ('先选 ' + pend.n + ' 张要弃掉的牌（' + (pend.reason || '弃牌') + '）：直接点手牌多选，选够后点确认。')
        : pend.kind === 'suppress'
          ? ('选择要压制的敌方单位（' + (pend.reason || '效果') + '）：点下方按钮选择，或点“跳过效果”不选。')
          : ('选择一个己方单位承受 ' + pend.value + ' 伤害（' + (pend.reason || '效果') + '）。');
      $('hintBar').textContent = hint;
      return;
    }
    if (v.phase === 'mulligan') {
      hint = v.me.mullDone
        ? (S.solo ? '这一边换好了，接着换另一边的牌…' : '已确认换牌，等待对手…')
        : '点击不想要的牌（可多选），再点“确认换牌”；不选就是全部保留。';
    } else if (v.phase === 'over') {
      hint = S.solo ? '对局结束。点“再来一局”用同样的两边卡组重开。' : '对局结束。';
    } else if (!v.yourTurn) {
      hint = '等待对手操作…点手牌可以查看牌面。';
    } else if (S.solo && !S.cmd && !S.sel) {
      hint = '现在轮到 ' + v.me.name + '：选一张手牌开始。';
    } else if (S.sel && S.sel.type === 'attachDev') {
      hint = '点一个己方场上单位，把这台装置装备上去。';
    } else if (S.sel && S.sel.type === 'equipUnit') {
      const src = v.me.field.find((x) => x && x.uid === S.sel.uid);
      const sd = src ? def(src.cardId) : null;
      const min = sd ? ((sd.kw || {}).equipMinLevel || 2) : 2;
      hint = '点一个 ' + min + ' 级及以上的己方场上单位，把【' + (sd ? sd.name : '装备') + '】装备上去；Esc / 右键取消。';
    } else if (S.cmd) {
      const cd = cmdCard();
      const where = S.cmd.kind === 'enemyUnit' ? '敌方单位' : (S.cmd.kind === 'unit' ? '场上单位' : '己方单位');
      hint = '点击一个' + where + '作为指令目标' +
        (cd && canSkipCommandTarget(cd) ? '；也可以点「跳过此效果」继续结算，Esc 取消出牌。' : '；Esc / 右键取消出牌。');
    } else if (S.sel && S.sel.type === 'cmd') {
      hint = '已选中指令：点中栏「打出」打出，Esc 取消。';
    } else if (S.sel && S.sel.type === 'attack') {
      hint = '点击敌方单位，或点击对手信息栏直接攻击玩家。';
    } else if (S.sel && S.sel.type === 'hand') {
      const card = handCard();
      if (!card) { hint = ''; }
      else if (handDeployMode()) {
        const dc = def(card.cid);
        hint = '点击一个空部署槽，把【' + dc.name + '】放上去。';
      } else {
        const recs = S.cfg.upgradeRecipes[levelOfHand()] || [];
        const recTxt = recs.map((r) => Object.keys(r).map((lv) => ROMAN[Number(lv)] + '×' + r[lv]).join('')).join(' 或 ');
        const ok = matchRecipe(levelOfHand(), selectedMats());
        hint = '升变【' + def(card.cid).name + '】需要 ' + (recTxt || '无配方') +
          '，已选：' + (selectedMats().map((u) => ROMAN[u.level]).join('+') || '无') +
          (ok ? '（可以升变，点“确认升变”）' : '');
      }
    } else {
      hint = '你的回合：点一张手牌选中（一次一张），再按提示操作；Esc 或右键取消，Enter 结束回合，数字键 1~9 选牌。';
    }
    $('hintBar').textContent = hint;
  }

  function renderLog() {
    const list = $('logList');
    const logs = (S.view && S.view.log) || [];
    list.innerHTML = '';
    logs.forEach((l) => {
      const isTurn = l.text.indexOf('———') === 0;
      const d = E('div', 'lg' + (isTurn ? ' turn' : ''), l.text);
      list.appendChild(d);
    });
    list.scrollTop = list.scrollHeight;
    const panel = $('logPanel');
    panel.classList.toggle('collapsed', !S.logOpen);
    const badge = $('logBadge');
    if (S.logOpen) {
      S.logSeen = logs.length;
      badge.classList.add('hidden');
    } else {
      const n = Math.max(0, logs.length - S.logSeen);
      badge.textContent = n ? String(n) : '';
      badge.classList.toggle('hidden', !n);
    }
  }

  function toggleLog() {
    S.logOpen = !S.logOpen;
    renderLog();
    renderMid();
  }

  /* ---------------- 选择与行动 ---------------- */

  function clearSel() {
    S.sel = null;
    S.mats = [];
    S.cmd = null;
    S.handView = null;
    S.handPeek = null;
    S.handFocus = null;
  }

  function selectedMats() {
    if (!S.view) return [];
    const byUid = {};
    S.view.me.field.filter(Boolean).forEach((u) => { byUid[u.uid] = u; });
    return S.mats.map((uid) => byUid[uid]).filter(Boolean);
  }

  function matchRecipe(level, mats) {
    const recipes = (S.cfg.upgradeRecipes || {})[level] || [];
    const got = mats.map((u) => u.level).sort();
    if (!got.length) return null;
    return recipes.find((rec) => {
      const need = [];
      Object.keys(rec).forEach((lv) => {
        for (let k = 0; k < rec[lv]; k++) need.push(Number(lv));
      });
      need.sort();
      return need.length === got.length && need.every((v, i) => v === got[i]);
    }) || null;
  }

  function deployCost(cd) {
    return (cd.kw && cd.kw.immediate) ? 0 : (S.cfg.deployCost == null ? 1 : S.cfg.deployCost);
  }

  function canAttackNow(u) {
    if (!S.view || !S.view.yourTurn || S.view.phase !== 'play') return false;
    if (u.attacksLeft <= 0 || u.stunned) return false;
    if (u.suppress >= 2) return false;
    if (u.sick && !u.kw.swift) return false;
    let cost = u.kw.immediate ? 0 : (S.cfg.attackCost + (u.suppress || 0));
    if (S.view.freeLevel2 && u.level === 2) cost = 0;
    return S.view.me.ap >= cost;
  }

  function canAttackPlayer() {
    if (!S.view) return false;
    if (S.view.foe.field.some(Boolean) && S.cfg.playerAttackRequiresEmptyField) return false;
    return true;
  }

  /* 这张手牌现在为什么不能选中（能选就返回空串） */
  function handSelectBlock(cd) {
    const v = S.view;
    const ap = v.me.ap;
    if (cd.type === 'command') {
      if (ap < (cd.cost || 0)) return '行动点不够（需要 ' + (cd.cost || 0) + '）';
      if (cd.require && cd.require.ownHasLevelAtLeast &&
          !v.me.field.some((u) => u && u.level >= cd.require.ownHasLevelAtLeast)) {
        return '需要场上有 ' + cd.require.ownHasLevelAtLeast + ' 级及以上的单位';
      }
      if (cd.target && !commandAnyTarget(cd) && !canSkipCommandTarget(cd)) {
        return '场上没有可选的指令目标';
      }
      return '';
    }
    const lv = cd.level || 1;
    const cost = deployCost(cd);
    const deployPath = lv === 1 || (cd.kw && (cd.kw.freeSlot || cd.kw.directDeploy)) ||
      (cd.kw && cd.kw.directDeployIfSole && soleOnField());
    if (deployPath && ap < cost) return '行动点不够（部署需要 ' + cost + '）';
    return '';
  }

  /* 效果要求弃牌时：手牌本身支持多选，最多 item.n 张 */
  function togglePickCard(i, item) {
    S.detailOff = false;
    if (S.pickSel.has(i)) {
      S.pickSel.delete(i);
      S.pickOrder = S.pickOrder.filter((x) => x !== i);
    } else if (S.pickSel.size >= item.n) {
      S.handView = null;
      S.handPeek = i;
      S.handFocus = i;
      renderTable();
      toast('选择已满：这次要选 ' + item.n + ' 张，先取消一张再点', true);
      return;
    } else {
      S.pickSel.add(i);
      S.pickOrder.push(i);
    }
    S.handView = null;
    S.handPeek = null;
    S.handFocus = i;
    renderTable();
  }

  function onHandClick(i) {
    const v = S.view;
    if (!v) return;
    if (v.phase === 'mulligan') {
      if (v.me.mullDone) return;
      if (S.mulliganSel.has(i)) S.mulliganSel.delete(i); else S.mulliganSel.add(i);
      renderHand();
      return;
    }
    if (v.phase !== 'play') return;

    // 效果让玩家自己弃牌：这时才允许同时选中多张
    const pend = pendingList()[0];
    if (pend) {
      if (pend.kind !== 'discard') { toast('先完成上面的选择', true); return; }
      togglePickCard(i, pend);
      return;
    }

    const hc = v.me.hand[i];
    if (!hc) return;
    const cd = def(hc.cid);
    const onCard = !!(S.sel && (S.sel.type === 'hand' || S.sel.type === 'cmd') && S.sel.i === i);

    S.detailOff = false;

    // 再点一次同一张 = 取消选中，手牌回到堆叠
    if (onCard) {
      S.sel = null; S.mats = []; S.cmd = null;
      S.handView = null; S.handPeek = null;
      renderTable();
      return;
    }

    // 基础操作一次只能选一张：已经有选中时，只把这张推开看清，不改选择
    if (S.sel && (S.sel.type === 'hand' || S.sel.type === 'cmd')) {
      S.handView = null;
      S.handPeek = i;
      S.handFocus = i;
      renderTable();
      toast('选择已满（一次只能选一张）：先取消已选的那张', true);
      return;
    }

    // 对手回合：只推开看清牌面，不产生任何操作（再点一次收起）
    if (!v.yourTurn) {
      if (S.handView === i) { S.handView = null; S.handPeek = null; renderTable(); return; }
      S.sel = null; S.mats = []; S.cmd = null;
      S.handView = i;
      S.handPeek = null;
      S.handFocus = i;
      renderTable();
      return;
    }

    const why = handSelectBlock(cd);
    if (why) {
      S.handView = null;
      S.handPeek = i;
      S.handFocus = i;
      renderTable();
      toast('【' + cd.name + '】' + why, true);
      return;
    }

    S.handView = null;
    S.handPeek = null;
    S.handFocus = i;
    S.mats = [];
    if (cd.type === 'command') {
      // 指令牌：先选中，再按中栏「打出」；要选目标的，按下后才进入选目标
      S.cmd = null;
      S.sel = { type: 'cmd', i };
      renderTable();
      toast('已选中【' + cd.name + '】：点中栏「打出」打出，Esc 取消');
      return;
    }
    // 单位牌：选中后按提示部署 / 升变
    S.cmd = null;
    S.sel = { type: 'hand', i };
    renderTable();
  }

  function castCommand(i) {
    S.cmd = null;
    clearSel();
    send({ t: 'action', action: { type: 'command', hand: i } });
  }

  /* 中栏「打出」：无目标的直接打出；要选目标的，按下后才进入选目标 */
  function playCommand(i) {
    const v = S.view;
    const hc = v && v.me.hand ? v.me.hand[i] : null;
    if (!hc) return;
    const cd = def(hc.cid);
    if (cd.target) {
      S.cmd = { i, kind: cd.target };
      renderTable();
      toast('【' + cd.name + '】请点一个' +
        (cd.target === 'enemyUnit' ? '敌方单位' : (cd.target === 'unit' ? '场上单位' : '己方单位')) + '作为目标');
      return;
    }
    castCommand(i);
  }

  function tryDeploy(slot) {
    if (!S.sel || S.sel.type !== 'hand') return;
    const i = S.sel.i;
    clearSel();
    send({ t: 'action', action: { type: 'deploy', hand: i, slot } });
  }

  function toggleMat(uid) {
    const idx = S.mats.indexOf(uid);
    if (idx >= 0) S.mats.splice(idx, 1); else S.mats.push(uid);
    renderTable();
  }

  function doUpgrade() {
    if (!S.sel || S.sel.type !== 'hand' || !S.mats.length) return;
    const i = S.sel.i;
    const mats = S.mats.slice();
    clearSel();
    send({ t: 'action', action: { type: 'upgrade', hand: i, materials: mats } });
  }

  function doEquip(hostUid, canHost, isSelf) {
    if (!S.sel || S.sel.type !== 'equipUnit') return;
    const srcUid = S.sel.uid;
    const src = S.view && S.view.me.field.find((x) => x && x.uid === srcUid);
    if (!src) { clearSel(); renderTable(); return; }
    const min = (def(src.cardId).kw || {}).equipMinLevel || 2;
    if (!canHost) {
      toast(isSelf ? '不能把单位装备到自己身上' : ('这个单位等级不够，装备需要 ' + min + ' 级及以上'), true);
      return;
    }
    clearSel();
    send({ t: 'action', action: { type: 'equip', uid: srcUid, host: hostUid } });
  }

  function onMyUnit(uid) {
    if (pendingList().length) { toast('先完成上面的选择', true); return; }
    if (S.sel && S.sel.type === 'attachDev') {
      const devUid = S.sel.uid;
      clearSel();
      send({ t: 'action', action: { type: 'attach', uid: devUid, host: uid } });
      return;
    }
    if (S.cmd) {
      if (S.cmd.kind === 'allyUnit' || S.cmd.kind === 'unit') {
        const i = S.cmd.i;
        clearSel();
        send({ t: 'action', action: { type: 'command', hand: i, target: { kind: 'unit', uid, side: 'ally' } } });
        return;
      }
      toast('这个指令需要选择敌方单位', true);
      return;
    }
    const v = S.view;
    if (!v) return;
    const u = v.me.field.find((x) => x && x.uid === uid);
    if (!u) return;
    if (!v.yourTurn || v.phase !== 'play' || !canAttackNow(u)) {
      // 不能攻击 / 非己方回合：只弹悬浮详情窗
      openUnitInfo(u);
      return;
    }
    // 能攻击：直接进入攻击选择，同时弹出悬浮详情窗
    S.cmd = null; S.mats = [];
    S.handView = null; S.handPeek = null;
    S.sel = { type: 'attack', uid };
    renderTable();
    openUnitInfo(u);
  }

  function onFoeUnit(uid) {
    if (pendingList().length) { toast('先完成上面的选择', true); return; }
    if (S.cmd) {
      const i = S.cmd.i;
      const kind = S.cmd.kind;
      if (kind !== 'enemyUnit' && kind !== 'unit') { toast('这个指令需要选择己方单位', true); return; }
      clearSel();
      send({ t: 'action', action: { type: 'command', hand: i, target: { kind: 'unit', uid } } });
      return;
    }
    if (!S.sel || S.sel.type !== 'attack') { toast('先选择一个自己的单位', true); return; }
    const atkUid = S.sel.uid;
    clearSel();
    send({ t: 'action', action: { type: 'attack', uid: atkUid, target: { kind: 'unit', uid } } });
  }

  function attackPlayer() {
    if (!S.sel || S.sel.type !== 'attack') return;
    const uid = S.sel.uid;
    clearSel();
    send({ t: 'action', action: { type: 'attack', uid, target: { kind: 'player' } } });
  }

  /* ---------------- 区域查看 / 弹层 ---------------- */

  function zoneData(key) {
    const v = S.view;
    if (!v) return null;
    switch (key) {
      case 'myDeck': return { title: '你的牌库', cids: null, count: v.me.deckCount };
      case 'myDiscard': return { title: '你的弃牌区', cids: v.me.discard };
      case 'myGrave': return { title: '你的阵亡区', cids: v.me.grave, grave: true };
      case 'myExile': return { title: '你的除外区', cids: v.me.exile };
      case 'foeDiscard': return { title: v.foe.name + ' 的弃牌区', cids: v.foe.discard };
      case 'foeGrave': return { title: v.foe.name + ' 的阵亡区', cids: v.foe.grave };
      case 'foeDeck': return { title: v.foe.name + ' 的牌库', cids: null, count: v.foe.deckCount };
      default: return null;
    }
  }

  function openZone(key) {
    const z = zoneData(key);
    if (!z) return;
    closeUnitFloat();
    const box = $('overlayCard');
    box.innerHTML = '';
    box.appendChild(E('h2', null, z.title));
    if (!z.cids) {
      box.appendChild(E('p', null, '还有 ' + (z.count || 0) + ' 张牌（不可查看具体内容）。'));
    } else if (!z.cids.length) {
      box.appendChild(E('p', null, '这里是空的。'));
    } else {
      const list = E('div', 'zone-list');
      z.cids.forEach((cid, idx) => {
        const name = def(cid).name + ' ' + (ROMAN[def(cid).level] || '');
        const item = E('span', 'zone-item', name);
        if (z.grave && def(cid).effects && def(cid).effects.onDeath) {
          item.style.cursor = 'pointer';
          item.style.borderColor = 'rgba(232,180,90,.5)';
          item.title = '点击发动亡计';
          item.onclick = () => {
            closeOverlay();
            send({ t: 'action', action: { type: 'deathrattle', grave: idx } });
          };
        } else {
          item.title = '点击查看卡面说明';
          item.onclick = () => {
            const old = box.querySelector('.zone-text');
            if (old) old.remove();
            const p = E('div', 'zone-text', def(cid).name + '：' + (def(cid).text || '（没有卡面说明）'));
            box.insertBefore(p, row);
          };
        }
        list.appendChild(item);
      });
      box.appendChild(list);
      if (z.grave) box.appendChild(E('p', null, '带金色边框的牌可以用“亡计”：点击发动，效果结算后除外。'));
    }
    const row = E('div', 'row');
    const close = E('button', 'btn small', '关闭');
    close.onclick = closeOverlay;
    row.appendChild(close);
    box.appendChild(row);
    S.overlayMode = 'zone';
    $('overlay').classList.remove('wide');
    $('overlay').classList.remove('hidden');
  }

  function closeOverlay() {
    $('overlay').classList.add('hidden');
    $('overlay').classList.remove('wide');
    S.overlayMode = '';
  }

  function renderOverlay() {
    const v = S.view;
    if (!v) return;
    if (v.spectator) return;
    if (v.phase !== 'over') {
      if (S.overlayMode === 'over' || S.overlayMode === 'overDismissed') closeOverlay();
      return;
    }
    if (S.overlayMode) return;
    closeUnitFloat();
    const box = $('overlayCard');
    box.innerHTML = '';
    const title = v.winner === 'draw' ? '平局'
      : (S.solo ? ((v.winner === 'P1' ? '甲' : '乙') + ' 胜') : (v.winner === S.you ? '你赢了' : '你输了'));
    box.appendChild(E('h2', null, title));
    box.appendChild(E('p', null, v.winner === 'draw' ? '双方生命同时归零。'
      : (S.solo ? ((v.winner === 'P1' ? '甲' : '乙') + ' 把对面打到 0 生命。')
        : (v.winner === S.you ? '对手生命归零。' : '你的生命归零了。'))));
    const row = E('div', 'row');
    const btn = E('button', 'btn primary', '再来一局');
    btn.onclick = () => { send({ t: 'rematch' }); toast('已准备，等待对手'); };
    row.appendChild(btn);
    const close = E('button', 'btn ghost', '查看牌桌');
    close.onclick = () => {
      S.overlayMode = 'overDismissed';
      $('overlay').classList.add('hidden');
    };
    row.appendChild(close);
    box.appendChild(row);
    S.overlayMode = 'over';
    $('overlay').classList.remove('hidden');
  }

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

  $('logHead').onclick = toggleLog;
  $('logHead').title = '点击收起或展开战报';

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
    // Esc 优先关悬浮详情窗，其次遮罩弹层，最后才是取消选择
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

  /* ---------------- 单机：自己打自己 ---------------- */

  function openSoloSetup() {
    if (S.watch) { toast('观战中，不能开单机', true); return; }
    if (!S.decks.length) { toast('卡池还没加载完，等一下再开', true); return; }
    closeUnitFloat();
    const box = $('overlayCard');
    box.innerHTML = '';
    box.appendChild(E('h2', null, '单机 · 自己打自己'));
    box.appendChild(E('p', null, '两边都由你操作。轮到哪一方，画面就自动切到那一方的视角：手牌在下方，对面是另一方。适合试新卡组、验证规则。'));

    const me = S.lobby && S.lobby.players ? S.lobby.players.find((x) => x.slot === S.lobby.you) : null;
    const preset = (me && me.deckId) || localStorage.getItem('sb_deck') || (S.decks[0] && S.decks[0].id);

    const mkSelect = (label, def) => {
      const row = E('div', 'solo-row');
      row.appendChild(E('label', 'solo-label', label));
      const sel = document.createElement('select');
      sel.className = 'solo-select';
      S.decks.forEach((d) => {
        const o = document.createElement('option');
        o.value = d.id;
        o.textContent = d.name + (d.wip ? '（实验）' : '');
        if (d.id === def) o.selected = true;
        sel.appendChild(o);
      });
      row.appendChild(sel);
      box.appendChild(row);
      return sel;
    };
    const selA = mkSelect('先手 · 甲', preset);
    const selB = mkSelect('后手 · 乙', preset);

    const row = E('div', 'row');
    const start = E('button', 'btn primary', '开始');
    start.onclick = () => {
      const name = $('nameInput').value.trim() || '无名玩家';
      S.name = name;
      localStorage.setItem('sb_name', name);
      localStorage.setItem('sb_deck', selA.value);
      closeOverlay();
      send({ t: 'createSolo', name, deckA: selA.value, deckB: selB.value });
    };
    row.appendChild(start);
    const close = E('button', 'btn ghost', '取消');
    close.onclick = closeOverlay;
    row.appendChild(close);
    box.appendChild(row);

    S.overlayMode = 'solo';
    $('overlay').classList.remove('wide');
    $('overlay').classList.remove('hidden');
  }

  /* ---------------- 规则速查 ---------------- */

  function openRules() {
    closeUnitFloat();
    const box = $('overlayCard');
    box.innerHTML = '';
    box.appendChild(E('h2', null, '规则速查'));
    const lines = [
      '每回合 3 行动点：部署 1、攻击 1、升变 1、指令按卡面消耗。',
      '玩家 10 点生命，单位攻击玩家时造成“单位等级”点伤害；敌方场上还有单位时不能打玩家。',
      '只有 Ⅰ 级能直接部署；Ⅱ 级以上用升变：把场上单位当材料，新单位落在材料的位置。',
      '升变配方：Ⅱ=Ⅰ×1；Ⅲ=Ⅰ×2 或 Ⅱ×1；Ⅳ=Ⅰ×3 或 Ⅲ×1；Ⅴ=Ⅱ×2 或 Ⅳ×1。',
      '单位每回合开始时耐久 -1，耐久归零进弃牌区；血量归零进阵亡区。',
      '部署当回合不能攻击（带“迅捷”的除外）；单位攻击一次后转为“已行动”。',
      '玩家被攻击时抽 1 张；回合结束时每剩 1 点行动点抽 1 张；第 2 回合起每回合开始抽 2 张。',
      '指令用后进弃牌区；同一张指令第 3 次使用后改为除外。',
      '攻击/伤害/血量不是 5 的倍数时向上取 5。'
    ];
    const ul = E('div', 'zone-list');
    ul.style.display = 'block';
    lines.forEach((l) => {
      const p = E('p', null, '· ' + l);
      p.style.margin = '6px 0';
      p.style.color = '#c3cdd9';
      ul.appendChild(p);
    });
    box.appendChild(ul);
    const row = E('div', 'row');
    const close = E('button', 'btn small', '关闭');
    close.onclick = closeOverlay;
    row.appendChild(close);
    box.appendChild(row);
    S.overlayMode = 'rules';
    $('overlay').classList.remove('hidden');
  }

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
    if (!inTable()) return;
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

  /* ---------------- 启动 ---------------- */

  // 给自动化测试用的调试入口（只暴露已经收到的视角数据，没有额外权限）
  window.__sbDebug = { S, renderTable, renderPick };

  if (S.name) $('nameInput').value = S.name;
  connect();
})();
