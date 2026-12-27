'use strict';

/** 信息栏停靠回归：原悬浮窗能力迁入 #infoRail，无拖动 / 无位置记忆、与遮罩互斥、刷新与状态守卫。 */
async function run(ctx) {
  const eval3 = ctx.eval3;

  const out = await eval3(`(function(){
    const d = window.__sbDebug, S = d.S;
    if (!S || !S.view) return { skip: true };
    const q = (s) => document.querySelector(s);
    const qa = (s) => [...document.querySelectorAll(s)];
    const rail = document.getElementById('infoRail');
    const railHasUnit = () => !!rail.querySelector('.uf-title');
    const railEmpty = () => rail.innerHTML.trim() === '';
    const railBtns = () => [...rail.querySelectorAll('.btn')];
    const btnAttackLabels = () => railBtns().filter((b) => b.textContent.indexOf('攻击') >= 0).length;
    const saved = { view: S.view, sel: S.sel, cmd: S.cmd, mats: S.mats, handView: S.handView, handPeek: S.handPeek };
    const oldPos = localStorage.getItem('sb_float_pos');
    localStorage.removeItem('sb_float_pos');

    const unitCid = Object.keys(S.cards).find((id) => S.cards[id].type === 'unit' && S.cards[id].text) || 'u_mad_1';
    const devCid = Object.keys(S.cards).find((id) => S.cards[id].kw && S.cards[id].kw.device) || unitCid;
    const unitName = (S.cards[unitCid] || {}).name || unitCid;
    const mk = (uid, cardId, owner, ex) => Object.assign({
      uid: uid, cardId: cardId, name: (S.cards[cardId] || {}).name || cardId, owner: owner,
      level: 1, atk: 5, hp: 20, hpMax: 20, dur: 3, kw: {}, tapped: false, sick: false,
      stunned: false, suppress: 0, pressure: 0, attacksLeft: 1, maxAttacks: 1,
      inherentUsed: false, equipCount: 0, dmg: 0, info: null
    }, ex || {});
    const fake = JSON.parse(JSON.stringify(S.view));
    fake.spectator = false;
    fake.phase = 'play'; fake.yourTurn = true;
    fake.me.ap = 3; fake.me.pending = []; fake.me.hand = [];
    fake.me.field = [
      mk('probe_ready', unitCid, 'P1', { atk: 17, hp: 12, hpMax: 20, dur: 2, kw: { swift: true }, attacksLeft: 1, sick: false }),
      mk('probe_done', unitCid, 'P1', { attacksLeft: 0, sick: true, stunned: true, suppress: 1, equipCount: 2, equips: [{ cid: 'u_op_1', name: '新人', atk: 15, hp: 15 }, { cid: 'x_littlebusters_2', name: '黄毛', atk: 0, hp: 30 }], maxAttacks: 2, dmg: 5, dur: 1 }),
      null
    ];
    const devKw = Object.assign({}, (S.cards[devCid] || {}).kw || {}, { device: true });
    fake.me.devices = [ mk('probe_dev', devCid, 'P1', { dur: 2, kw: devKw }) ];
    fake.foe.field = [ mk('probe_foe', unitCid, 'P2', { attacksLeft: 1, sick: false }), null, null ];
    fake.foe.devices = [];
    S.view = fake; S.sel = null; S.cmd = null; S.mats = []; S.handView = null; S.handPeek = null; S.float = null;
    d.renderTable();
    const cardOf = (uid) => q('#myField .card[data-uid="' + uid + '"]');
    const devOf = (uid) => q('#myDevices .dev-card[data-uid="' + uid + '"]');
    // 信息栏停靠位置：点前后 left/top 不变、贴右栏（距视口右缘很近）
    const r0 = rail.getBoundingClientRect();
    const dock = () => { const r = rail.getBoundingClientRect();
      return { dl: Math.round(r.left) - Math.round(r0.left), dt: Math.round(r.top) - Math.round(r0.top),
        rg: Math.round(innerWidth - r.right), rl: Math.round(r.left), rw: Math.round(r.width), vw: innerWidth }; };
    // 旧悬浮窗 / 拖动条 / 旧详情条是否残留：按 id 前缀整体查，避免绑定某个旧 id
    const dom = { oldCount: qa('#unitFloat, #cardDetail, [id^="unitFloat"]').length,
      dragCount: qa('[draggable="true"], .float-drag-handle').length };

    const fieldText = qa('#myField .card .c-kw, #myDevices .dev-card .c-kw').map((c) => c.textContent).join('|');
    const rdy = cardOf('probe_ready');
    const tappedEl = cardOf('probe_done');
    const staticInfo = {
      tag: qa('#myField .card .c-kw .tag, #myDevices .dev-card .c-kw .tag').length,
      tagBad: qa('#myField .card .c-kw .tag-bad').length,
      canAct: qa('#myField .card.can-act').length,
      sick: qa('#myField .card.sick').length,
      devReady: qa('#myDevices .dev-card.ready').length,
      oldWords: ['眩晕', '已行动', '部署当回合', '压制', '装备', '可攻击', '固有已用'].some((w) => fieldText.indexOf(w) >= 0),
      tapped: qa('#myField .card.tapped').length,
      tappedOpacity: tappedEl ? getComputedStyle(tappedEl).opacity : '',
      atk: rdy ? rdy.querySelector('.c-atk').textContent : '',
      hp: rdy ? rdy.querySelector('.c-hp').textContent : '',
      hpColor: rdy ? getComputedStyle(rdy.querySelector('.c-hp')).color : '',
      dur: rdy ? rdy.querySelector('.c-dur').textContent : '',
      kwText: rdy ? rdy.querySelector('.c-kw').textContent : '',
      textLen: rdy ? rdy.querySelector('.c-text').textContent.length : 0,
      devDur: devOf('probe_dev') ? devOf('probe_dev').querySelector('.dev-dur').textContent : '',
      devTopDur: devOf('probe_dev') ? devOf('probe_dev').querySelector('.c-dur').textContent : ''
    };

    // 点能攻击的己方单位：进入攻击选择，详情停靠到 #infoRail（不弹出任何浮窗）
    if (rdy) rdy.click();
    const atkLine = rail.querySelector('.uf-attacking');
    const attackInfo = {
      sel: S.sel ? S.sel.type : null,
      selUid: S.sel ? S.sel.uid : null,
      selectedCard: qa('#myField .card.selected').length,
      unit: railHasUnit(),
      overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      unitName: unitName,
      title: (rail.querySelector('.uf-title') || { textContent: '' }).textContent,
      stats: (rail.querySelector('.ui-stats') || { textContent: '' }).textContent,
      tags: (rail.querySelector('.ui-tags') || { textContent: '' }).textContent,
      note: rail.querySelectorAll('.ui-note').length,
      attackingNote: atkLine ? atkLine.textContent : '',
      attackingColor: atkLine ? getComputedStyle(atkLine).color : '',
      attackBtns: btnAttackLabels(),
      previewCards: rail.querySelectorAll('.unit-info .cd-preview .card').length,
      textLen: (rail.querySelector('.ui-text') || { textContent: '' }).textContent.length,
      dock: dock()
    };

    // Esc 先关信息栏详情（不取消攻击选择），再按一次才取消选择
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const esc1 = { unit: railHasUnit(), empty: railEmpty(), sel: S.sel ? S.sel.type : null };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const esc2 = { sel: S.sel ? S.sel.type : null };

    // 点不能攻击的己方单位：只在信息栏显示详情，且不再显示“本回合不能攻击”
    if (tappedEl) tappedEl.click();
    const doneLine = rail.querySelector('.ui-line');
    const doneInfo = {
      unit: railHasUnit(),
      sel: S.sel ? S.sel.type : null,
      note: rail.querySelectorAll('.ui-note').length,
      bodyText: rail.textContent,
      tags: (rail.querySelector('.ui-tags') || { textContent: '' }).textContent,
      line: doneLine ? doneLine.textContent : '',
      attackBtns: btnAttackLabels(),
      dock: dock()
    };

    // 非己方回合点己方单位：信息栏显示详情，不进入选择
    fake.yourTurn = false;
    d.renderTable();
    if (rdy) cardOf('probe_ready').click();
    const oppTurn = { unit: railHasUnit(), sel: S.sel ? S.sel.type : null };

    // 点敌方单位：只显示详情
    fake.yourTurn = true;
    d.renderTable();
    q('#foeField .card[data-uid="probe_foe"]').click();
    const foeClick = { unit: railHasUnit(), sel: S.sel ? S.sel.type : null, attackBtns: btnAttackLabels(),
      note: rail.querySelectorAll('.ui-note').length };

    // 装置卡：保留当前耐久、点击显示详情、规则说明保留
    const devEl = devOf('probe_dev');
    if (devEl) devEl.click();
    const devInfo = { unit: railHasUnit(), note: (rail.querySelector('.ui-note') || { textContent: '' }).textContent,
      stats: (rail.querySelector('.ui-stats') || { textContent: '' }).textContent,
      devDur: devOf('probe_dev') ? devOf('probe_dev').querySelector('.dev-dur').textContent : '' };

    // 单详情互斥：打开规则弹层会清空信息栏
    const ruleBtn = qa('.top-right .btn').find((b) => b.textContent === '规则');
    if (ruleBtn) ruleBtn.click();
    const ruleInfo = { overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      railEmpty: railEmpty(), title: q('#overlayCard h2') ? q('#overlayCard h2').textContent : '' };
    const ruleClose = q('#overlayCard .btn.small');
    if (ruleClose) ruleClose.click();
    // 反过来：遮罩弹层开着时点单位，弹层关闭、信息栏显示该单位
    if (ruleBtn) ruleBtn.click();
    if (rdy) cardOf('probe_ready').click();
    const fromOverlay = { overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      unit: railHasUnit(), sel: S.sel ? S.sel.type : null };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    // 卡组说明 / 区域弹层也会清空信息栏
    if (tappedEl) cardOf('probe_done').click();
    const beforeDeck = railHasUnit();
    const deckInfoBtn = document.getElementById('deckInfoBtn');
    if (deckInfoBtn) deckInfoBtn.click();
    const deckInfoOpen = { beforeDeck: beforeDeck, overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      railEmpty: railEmpty() };
    const deckClose = q('#overlayCard .btn.small');
    if (deckClose) deckClose.click();

    if (tappedEl) cardOf('probe_done').click();
    const zoneBox = q('.zone-box[data-zone="myDeck"]');
    if (zoneBox) zoneBox.click();
    const zoneInfo = { overlayHidden: document.getElementById('overlay').classList.contains('hidden'), railEmpty: railEmpty() };
    const zoneClose = q('#overlayCard .btn.small');
    if (zoneClose) zoneClose.click();

    // renderTable 按最新 view 刷新信息栏；单位离场自动清空
    if (rdy) cardOf('probe_ready').click();
    fake.me.field[0].atk = 33;
    fake.me.field[0].hp = 9;
    d.renderTable();
    const refreshInfo = { unit: railHasUnit(),
      stats: (rail.querySelector('.ui-stats') || { textContent: '' }).textContent,
      cardAtk: cardOf('probe_ready') ? cardOf('probe_ready').querySelector('.c-atk').textContent : '' };
    fake.me.field[0] = null;
    d.renderTable();
    const leaveInfo = { empty: railEmpty() };

    // 对局结束自动清空信息栏（结算弹层由 renderOverlay 打开）
    if (tappedEl) cardOf('probe_done').click();
    const beforeOver = railHasUnit();
    fake.phase = 'over'; fake.winner = 'P1';
    d.renderTable();
    const overInfo = { beforeOver: beforeOver, empty: railEmpty(),
      overlayHidden: document.getElementById('overlay').classList.contains('hidden') };

    // 选目标/待选择状态点击场上单位不弹单位详情（走原逻辑）
    fake.phase = 'play'; fake.winner = null; fake.yourTurn = true;
    fake.me.pending = [{ kind: 'discard', n: 1, reason: '测试：弃牌' }];
    S.sel = null; S.cmd = null; S.mats = [];
    window.SB.closeUnitInfo();
    d.renderTable();
    const ownCardNow = cardOf('probe_done');
    if (ownCardNow) ownCardNow.click();
    const pendOwn = railHasUnit();
    const foeCardNow = q('#foeField .card[data-uid="probe_foe"]');
    if (foeCardNow) foeCardNow.click();
    const pendFoe = railHasUnit();
    if (devOf('probe_dev')) devOf('probe_dev').click();
    const pendDev = railHasUnit();

    // 指令选目标模式：点不合法目标只提示，不弹单位详情
    fake.me.pending = [];
    S.view.me.hand = [{ cid: 'c_boc_1', uses: 0 }];
    S.cmd = { i: 0, kind: 'allyUnit' };
    d.renderTable();
    const foeCardCmd = q('#foeField .card[data-uid="probe_foe"]');
    if (foeCardCmd) foeCardCmd.click();
    const cmdUnit = railHasUnit();

    // 装备选宿主模式：点自己（不合法宿主）只提示，不弹单位详情
    S.cmd = null; S.view.me.hand = [];
    S.sel = { type: 'equipUnit', uid: 'probe_done' };
    d.renderTable();
    const eqSelfCard = cardOf('probe_done');
    if (eqSelfCard) eqSelfCard.click();
    const equipUnit = railHasUnit();

    // 观战视角：P1 有 pending 时点装置仍应显示单位详情（pending 只拦自己操作），且只读无操作按钮
    S.sel = null; S.cmd = null; S.mats = [];
    fake.spectator = true;
    fake.me.pending = [{ kind: 'discard', n: 1, reason: '测试：弃牌' }];
    d.renderTable();
    const specDevCard = devOf('probe_dev');
    if (specDevCard) specDevCard.click();
    const specDevUnit = railHasUnit();
    const specBtns = railBtns().map((b) => b.textContent.trim());
    window.SB.closeUnitInfo();
    fake.spectator = false;
    fake.me.pending = [];
    const stateGuard = { pendOwn: pendOwn, pendFoe: pendFoe, pendDev: pendDev, cmd: cmdUnit, equip: equipUnit,
      specDev: specDevUnit, specBtns: specBtns };

    // 还原现场
    S.view = saved.view; S.sel = saved.sel; S.cmd = saved.cmd; S.mats = saved.mats;
    S.handView = saved.handView; S.handPeek = saved.handPeek; S.float = null;
    d.renderTable();
    const posAfter = localStorage.getItem('sb_float_pos');
    if (oldPos == null) localStorage.removeItem('sb_float_pos'); else localStorage.setItem('sb_float_pos', oldPos);
    return { skip: false, dom: dom, staticInfo: staticInfo, attackInfo: attackInfo, esc1: esc1, esc2: esc2,
      doneInfo: doneInfo, oppTurn: oppTurn, foeClick: foeClick, devInfo: devInfo, ruleInfo: ruleInfo,
      fromOverlay: fromOverlay, deckInfoOpen: deckInfoOpen, zoneInfo: zoneInfo, refreshInfo: refreshInfo,
      leaveInfo: leaveInfo, overInfo: overInfo, stateGuard: stateGuard, posAfter: posAfter };
  })()`);
  if (out.skip) return;

  // 不再有旧悬浮窗 / 拖动条 / 旧详情条 DOM；操作后仍未写入 sb_float_pos（信息栏停靠，无拖动与位置记忆）
  if (out.dom.oldCount !== 0 || out.dom.dragCount !== 0) throw new Error('不应再存在旧悬浮窗 / 拖动条 / 旧详情条 DOM：' + JSON.stringify(out.dom));
  if (out.posAfter !== null) throw new Error('信息栏停靠后不应再写入 sb_float_pos：' + out.posAfter);

  const si = out.staticInfo;
  // 场上/装置卡：无状态标签、无 can-act/sick/ready；保留当前攻血耐久与关键词
  if (si.tag !== 0) throw new Error('场上/装置卡不应再有状态文字标签，实际 ' + si.tag);
  if (si.tagBad !== 0) throw new Error('场上卡不应再有 tag-bad 标签');
  if (si.canAct !== 0) throw new Error('场上卡不应再有 can-act 金边');
  if (si.sick !== 0) throw new Error('场上卡不应再有 sick 虚线');
  if (si.devReady !== 0) throw new Error('装置卡不应再有 ready 高亮');
  if (si.oldWords) throw new Error('场上卡面仍出现旧状态文字');
  if (si.tapped !== 1) throw new Error('已行动单位应保留 tapped 变暗，实际 ' + si.tapped);
  if (!(parseFloat(si.tappedOpacity) < 0.99)) throw new Error('tapped 单位应为半透明，实际 ' + si.tappedOpacity);
  if (si.atk !== '17') throw new Error('场上卡应显示当前攻击，实际 ' + si.atk);
  if (si.hp !== '12') throw new Error('场上卡应显示当前血量，实际 ' + si.hp);
  if (si.hpColor.indexOf('255, 139, 122') < 0) throw new Error('掉血后当前血量应标红，实际 ' + si.hpColor);
  if (si.dur !== '耐 2') throw new Error('场上卡应显示当前耐久，实际 ' + si.dur);
  if (si.kwText.indexOf('迅速') < 0) throw new Error('场上卡应保留当前关键词，实际 ' + si.kwText);
  if (!(si.textLen > 0)) throw new Error('场上卡应保留卡面文字');
  if (si.devDur !== '耐 2' || si.devTopDur !== '耐 2') throw new Error('装置卡应保留当前耐久，实际 ' + JSON.stringify(si));

  // 点能攻击的己方单位：信息栏停靠显示攻击者 + 金色“正在选目标”，同时进入攻击选择
  const ai = out.attackInfo;
  if (ai.sel !== 'attack' || ai.selUid !== 'probe_ready') throw new Error('点能攻击的单位应进入攻击选择，实际 ' + JSON.stringify(ai));
  if (ai.selectedCard !== 1) throw new Error('攻击者应在场上标记选中');
  if (!ai.unit) throw new Error('点能攻击的单位应在信息栏显示单位详情');
  if (!ai.overlayHidden) throw new Error('信息栏不应打开遮罩 #overlay');
  if (ai.title.indexOf(ai.unitName) < 0) throw new Error('信息栏应显示攻击者名称：' + ai.title);
  if (ai.note !== 0) throw new Error('信息栏不应出现“本回合不能攻击”提示');
  if (ai.attackingNote.indexOf('正在选目标') < 0) throw new Error('正在选攻击目标时应显示说明，实际 ' + ai.attackingNote);
  if (ai.attackingColor.indexOf('255, 207, 138') < 0) throw new Error('“正在选目标”应为金色，实际 ' + ai.attackingColor);
  if (ai.attackBtns !== 0) throw new Error('单位正在被选为攻击者时不应再显示攻击按钮');
  if (ai.tags.indexOf('迅速') < 0) throw new Error('信息栏缺少状态标签：' + ai.tags);
  if (!ai.stats || ai.stats.indexOf('17') < 0) throw new Error('信息栏缺少当前数值：' + ai.stats);
  if (ai.previewCards !== 1) throw new Error('信息栏缺少卡面预览');
  if (!(ai.textLen > 0)) throw new Error('信息栏缺少卡面文字');
  // 信息栏位置固定：点前后 left/top 不变，始终贴右栏
  if (ai.dock.dl !== 0 || ai.dock.dt !== 0) throw new Error('打开详情不应移动信息栏：' + JSON.stringify(ai.dock));
  if (!(ai.dock.rl > ai.dock.vw * 0.6) || ai.dock.rg < 0 || ai.dock.rg > ai.dock.vw * 0.25) throw new Error('信息栏应固定在右栏：' + JSON.stringify(ai.dock));

  // Esc 先关信息栏详情，再按一次才取消选择
  if (out.esc1.unit || !out.esc1.empty) throw new Error('Esc 应清空信息栏详情：' + JSON.stringify(out.esc1));
  if (out.esc1.sel !== 'attack') throw new Error('Esc 关信息栏时不应顺带取消攻击选择，实际 ' + out.esc1.sel);
  if (out.esc2.sel) throw new Error('再按一次 Esc 应取消选择');

  // 不能攻击的己方单位：信息栏显示详情、无原因提示、有状态标签；位置不变
  const di = out.doneInfo;
  if (!di.unit) throw new Error('点不能攻击的己方单位应在信息栏显示详情');
  if (di.sel) throw new Error('点不能攻击的己方单位不应进入选择');
  if (di.note !== 0) throw new Error('非装置不应显示 ui-note 原因提示');
  if (di.bodyText.indexOf('本回合不能攻击') >= 0) throw new Error('信息栏不应显示“本回合不能攻击：…”提示');
  if (di.tags.indexOf('眩晕中') < 0 || di.tags.indexOf('压制') < 0) throw new Error('信息栏应保留状态标签：' + di.tags);
  if (di.tags.indexOf('已行动') < 0) throw new Error('已行动的单位应在状态标签里显示“已行动”：' + di.tags);
  if (di.tags.indexOf('新人') < 0 || di.tags.indexOf('黄毛') < 0) throw new Error('装备详情应显示装备了哪些单位：' + di.tags);
  if (di.line.indexOf('已累计受到 5 点伤害') < 0) throw new Error('信息栏应显示已受伤害：' + di.line);
  if (di.attackBtns !== 0) throw new Error('不能攻击的单位不应有攻击按钮');
  if (di.dock.dl !== 0 || di.dock.dt !== 0) throw new Error('查看另一个单位不应移动信息栏：' + JSON.stringify(di.dock));

  // 非己方回合点己方单位：信息栏显示详情，不进入选择
  if (!out.oppTurn.unit) throw new Error('非己方回合点己方单位应在信息栏显示详情');
  if (out.oppTurn.sel) throw new Error('非己方回合点己方单位不应进入选择');
  // 敌方单位：只显示详情
  if (!out.foeClick.unit) throw new Error('点敌方单位应在信息栏显示详情');
  if (out.foeClick.sel) throw new Error('非攻击状态下点敌方单位不应进入选择');
  if (out.foeClick.attackBtns !== 0 || out.foeClick.note !== 0) throw new Error('敌方单位详情不应有攻击按钮或原因提示');
  // 装置：规则说明保留、当前耐久
  if (!out.devInfo.unit) throw new Error('点装置卡应在信息栏显示详情');
  if (out.devInfo.note.indexOf('装置') < 0) throw new Error('装置详情应保留装置规则说明：' + out.devInfo.note);
  if (out.devInfo.note.indexOf('本回合不能攻击') >= 0) throw new Error('装置详情不应混入“本回合不能攻击”');
  if (out.devInfo.stats.indexOf('耐久 2') < 0) throw new Error('装置详情应显示当前耐久：' + out.devInfo.stats);
  if (out.devInfo.devDur !== '耐 2') throw new Error('装置小卡应保留当前耐久：' + out.devInfo.devDur);

  // 信息栏与遮罩弹层互斥
  if (out.ruleInfo.overlayHidden) throw new Error('点“规则”应打开遮罩弹层');
  if (!out.ruleInfo.railEmpty) throw new Error('打开规则弹层前应清空信息栏');
  if (!out.fromOverlay.overlayHidden) throw new Error('打开信息栏详情前应关闭遮罩弹层（closeOverlay）');
  if (!out.fromOverlay.unit) throw new Error('遮罩弹层开着时点单位应在信息栏显示详情');
  if (!out.deckInfoOpen.beforeDeck) throw new Error('测试前应已在信息栏显示单位详情');
  if (out.deckInfoOpen.overlayHidden) throw new Error('点“卡组说明”应打开遮罩弹层');
  if (!out.deckInfoOpen.railEmpty) throw new Error('打开卡组说明前应清空信息栏');
  if (out.zoneInfo.overlayHidden) throw new Error('点区域应打开遮罩弹层');
  if (!out.zoneInfo.railEmpty) throw new Error('打开区域弹层前应清空信息栏');

  // renderTable 刷新 / 离场 / 结束
  if (!out.refreshInfo.unit) throw new Error('renderTable 后信息栏应保持显示单位详情');
  if (out.refreshInfo.stats.indexOf('33') < 0 || out.refreshInfo.stats.indexOf('血量 9') < 0) throw new Error('renderTable 应按最新 view 刷新信息栏：' + out.refreshInfo.stats);
  if (out.refreshInfo.cardAtk !== '33') throw new Error('场上卡面也应刷新：' + out.refreshInfo.cardAtk);
  if (!out.leaveInfo.empty) throw new Error('单位离场后信息栏应自动清空');
  if (!out.overInfo.beforeOver) throw new Error('对局结束测试前应已在信息栏显示单位详情');
  if (!out.overInfo.empty) throw new Error('对局结束后信息栏应自动清空');
  if (out.overInfo.overlayHidden) throw new Error('对局结束后应弹出结算弹层');

  // 待选择 / 选目标 / 装备守卫
  const g = out.stateGuard;
  if (g.pendOwn || g.pendFoe || g.pendDev) throw new Error('待选择状态下点击场上/装置单位不应弹出单位详情：' + JSON.stringify(g));
  if (g.cmd) throw new Error('指令选目标模式下点不合法目标不应弹出单位详情');
  if (g.equip) throw new Error('装备选宿主模式下点不合法宿主不应弹出单位详情');
  if (!g.specDev) throw new Error('观战时 P1 有待选择，点装置也应显示单位详情');
  if (g.specBtns.length !== 1 || g.specBtns[0] !== '关闭') throw new Error('观战信息栏只读，不应出现操作按钮：' + JSON.stringify(g.specBtns));
}

module.exports = { run };
