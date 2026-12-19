'use strict';
/** 核心状态与基础工具 */
(function (SB) {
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
    local: false,     // 没有服务器，规则直接在浏览器里跑（离线单机版）
    code: '',
    lobby: null,
    sel: null,        // {type:'hand', i} | {type:'attack', uid} | {type:'equipUnit', uid} | {type:'attachDev', uid} | {type:'specialUpgrade', uid}
    mats: [],         // 升变材料 uid
    cmd: null,        // {i, kind:'enemyUnit'|'allyUnit'}
    mulliganSel: new Set(),
    overlayMode: '',
    retry: 0,
    name: localStorage.getItem('sb_name') || '',
    deckFilter: 'all',
    deckQuery: '',
    deckOpen: null,   // 卡组单选条当前展开的卡组 id（null 表示都收起）
    detailOff: false,
    logOpen: false,   // 战报展开（全屏）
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

  /* ---------------- 启动 / 离线引擎导入遮罩 ---------------- */

  function bootShow(text) {
    const box = $('bootOverlay');
    if (!box) return;
    box.classList.remove('hidden');
    box.classList.remove('failed');
    const st = $('bootStatus');
    if (st) st.textContent = text;
    const fill = $('bootFill');
    if (fill) fill.style.width = '0%';
    const cnt = $('bootCount');
    if (cnt) cnt.textContent = '0% · 0/0';
  }

  function bootProgress(p) {
    const fill = $('bootFill');
    if (fill) fill.style.width = p.pct + '%';
    const cnt = $('bootCount');
    if (cnt) cnt.textContent = p.pct + '% · ' + p.done + '/' + p.total;
  }

  function bootFail(msg) {
    const box = $('bootOverlay');
    if (!box) return;
    box.classList.remove('hidden');
    box.classList.add('failed');
    const st = $('bootStatus');
    if (st) st.textContent = msg;
  }

  function bootDone() {
    const box = $('bootOverlay');
    if (box) box.classList.add('hidden');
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


  Object.assign(SB, { $, ROMAN, S, E, toastTimer, toast, def, factionOf, playerKws, kwChips, buildCard,
    bootShow, bootProgress, bootFail, bootDone });
})(window.SB = window.SB || {});
