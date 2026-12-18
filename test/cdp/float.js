'use strict';

/** 悬浮详情窗回归：简化卡面、拖动、单弹窗互斥、刷新与状态守卫。 */
async function run(ctx) {
  const eval3 = ctx.eval3;

  // 回归（2026-12-17）：场上/装置卡简化显示 + 可拖动悬浮详情窗（#unitFloat）
  const floatMode = JSON.parse(await eval3(`(function(){
    const d = window.__sbDebug, S = d.S;
    if (!S || !S.view) return JSON.stringify({ skip: true });
    const saved = { view: S.view, sel: S.sel, cmd: S.cmd, mats: S.mats, handView: S.handView, handPeek: S.handPeek };
    const oldPos = localStorage.getItem('sb_float_pos');
    localStorage.removeItem('sb_float_pos');
    const unitCid = Object.keys(S.cards).find((id) => S.cards[id].type === 'unit' && S.cards[id].text) || 'u_yan_1';
    const devCid = Object.keys(S.cards).find((id) => S.cards[id].kw && S.cards[id].kw.device) || unitCid;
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
    S.view = fake; S.sel = null; S.cmd = null; S.mats = []; S.handView = null; S.handPeek = null;
    d.renderTable();
    const fbox = document.getElementById('unitFloat');
    const fbody = document.getElementById('unitFloatBody');
    const q = (sel) => document.querySelector(sel);
    const qa = (sel) => [...document.querySelectorAll(sel)];
    const cardOf = (uid) => q('#myField .card[data-uid="' + uid + '"]');
    const devOf = (uid) => q('#myDevices .dev-card[data-uid="' + uid + '"]');
    const btnAttackLabels = () => [...fbody.querySelectorAll('.btn')].filter((b) => b.textContent.indexOf('攻击') >= 0).length;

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

    // 点能攻击的己方单位：进入攻击选择并同时弹悬浮窗
    if (rdy) rdy.click();
    const attackInfo = {
      sel: S.sel ? S.sel.type : null,
      selUid: S.sel ? S.sel.uid : null,
      selectedCard: qa('#myField .card.selected').length,
      visible: !fbox.classList.contains('hidden'),
      overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      title: fbody.querySelector('.uf-title') ? fbody.querySelector('.uf-title').textContent : '',
      stats: fbody.querySelector('.ui-stats') ? fbody.querySelector('.ui-stats').textContent : '',
      tags: fbody.querySelector('.ui-tags') ? fbody.querySelector('.ui-tags').textContent : '',
      note: fbody.querySelectorAll('.ui-note').length,
      attackingNote: fbody.querySelector('.uf-attacking') ? fbody.querySelector('.uf-attacking').textContent : '',
      attackBtns: btnAttackLabels(),
      previewCards: fbody.querySelectorAll('.unit-info .cd-preview .card').length,
      textLen: fbody.querySelector('.ui-text') ? fbody.querySelector('.ui-text').textContent.length : 0
    };

    // 拖动：按住拖动条移动，位置记住并 clamp 在视口内
    const bar = document.getElementById('unitFloatBar');
    const pe = (type, x, y) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, button: 0, buttons: 1 });
    const dragTo = (dx, dy) => {
      const r = fbox.getBoundingClientRect();
      const sx = r.left + 30, sy = r.top + 10;
      bar.dispatchEvent(pe('pointerdown', sx, sy));
      bar.dispatchEvent(pe('pointermove', sx + dx, sy + dy));
      bar.dispatchEvent(pe('pointerup', sx + dx, sy + dy));
    };
    const r0 = fbox.getBoundingClientRect();
    dragTo(-120, 60);
    const r1 = fbox.getBoundingClientRect();
    const savedPos = JSON.parse(localStorage.getItem('sb_float_pos') || 'null');
    dragTo(-5000, -5000);
    const r2 = fbox.getBoundingClientRect();
    const savedPos2 = JSON.parse(localStorage.getItem('sb_float_pos') || 'null');
    dragTo(5000, 5000);
    const r3 = fbox.getBoundingClientRect();
    dragTo(-5000, -5000);
    const r4 = fbox.getBoundingClientRect();
    const mid = document.querySelector('.mid-bar').getBoundingClientRect();
    const hitMid = document.elementFromPoint(Math.round(mid.left + mid.width / 2), Math.round(mid.top + mid.height / 2));
    const hitCenter = document.elementFromPoint(Math.round(innerWidth / 2), Math.round(innerHeight / 2));
    const dragInfo = {
      dx: Math.round(r0.left - r1.left),
      dy: Math.round(r1.top - r0.top),
      r1Left: Math.round(r1.left), r1Top: Math.round(r1.top),
      saved: savedPos,
      left2: Math.round(r2.left), top2: Math.round(r2.top),
      saved2: savedPos2,
      right3: Math.round(r3.right), bottom3: Math.round(r3.bottom),
      vw: innerWidth, vh: innerHeight,
      left4: Math.round(r4.left), top4: Math.round(r4.top),
      midBlocked: !hitMid || !!hitMid.closest('#unitFloat'),
      centerBlocked: !hitCenter || !!hitCenter.closest('#unitFloat'),
      boxW: Math.round(fbox.getBoundingClientRect().width),
      boxH: Math.round(fbox.getBoundingClientRect().height),
      overlayHidden: document.getElementById('overlay').classList.contains('hidden')
    };

    // Esc 先关悬浮窗（不取消攻击选择），再按一次才取消选择
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const esc1 = { hidden: fbox.classList.contains('hidden'), sel: S.sel ? S.sel.type : null };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const esc2 = { sel: S.sel ? S.sel.type : null };

    // 点不能攻击的己方单位：只弹窗，且不再显示“本回合不能攻击”
    if (tappedEl) tappedEl.click();
    const doneInfo = {
      visible: !fbox.classList.contains('hidden'),
      sel: S.sel ? S.sel.type : null,
      note: fbody.querySelectorAll('.ui-note').length,
      bodyText: fbody.textContent,
      tags: fbody.querySelector('.ui-tags') ? fbody.querySelector('.ui-tags').textContent : '',
      line: fbody.querySelector('.ui-line') ? fbody.querySelector('.ui-line').textContent : '',
      attackBtns: btnAttackLabels()
    };

    // 非己方回合点己方单位：弹窗
    fake.yourTurn = false;
    d.renderTable();
    if (rdy) cardOf('probe_ready').click();
    const oppTurn = { visible: !fbox.classList.contains('hidden'), sel: S.sel ? S.sel.type : null };

    // 点敌方单位：弹窗
    fake.yourTurn = true;
    d.renderTable();
    q('#foeField .card[data-uid="probe_foe"]').click();
    const foeClick = {
      visible: !fbox.classList.contains('hidden'),
      sel: S.sel ? S.sel.type : null,
      attackBtns: btnAttackLabels(),
      note: fbody.querySelectorAll('.ui-note').length
    };

    // 装置卡：保留当前耐久、点击弹窗、规则说明保留
    const devEl = devOf('probe_dev');
    if (devEl) devEl.click();
    const devInfo = {
      visible: !fbox.classList.contains('hidden'),
      note: fbody.querySelector('.ui-note') ? fbody.querySelector('.ui-note').textContent : '',
      stats: fbody.querySelector('.ui-stats') ? fbody.querySelector('.ui-stats').textContent : '',
      devDur: devOf('probe_dev') ? devOf('probe_dev').querySelector('.dev-dur').textContent : ''
    };

    // 单弹窗：打开规则弹层会关闭悬浮窗
    const ruleBtn = qa('.top-right .btn').find((b) => b.textContent === '规则');
    if (ruleBtn) ruleBtn.click();
    const ruleInfo = {
      overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      floatHidden: fbox.classList.contains('hidden'),
      title: q('#overlayCard h2') ? q('#overlayCard h2').textContent : ''
    };
    const ruleClose = q('#overlayCard .btn.small');
    if (ruleClose) ruleClose.click();
    // 反过来：遮罩弹层开着时点单位，弹层关闭、悬浮窗打开
    if (ruleBtn) ruleBtn.click();
    if (rdy) cardOf('probe_ready').click();
    const fromOverlay = {
      overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      visible: !fbox.classList.contains('hidden'),
      sel: S.sel ? S.sel.type : null
    };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    // 卡组说明 / 区域弹层也会关闭悬浮窗
    if (tappedEl) cardOf('probe_done').click();
    const beforeDeck = !fbox.classList.contains('hidden');
    const deckInfoBtn = document.getElementById('deckInfoBtn');
    if (deckInfoBtn) deckInfoBtn.click();
    const deckInfoOpen = {
      beforeDeck: beforeDeck,
      overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      floatHidden: fbox.classList.contains('hidden')
    };
    const deckClose = q('#overlayCard .btn.small');
    if (deckClose) deckClose.click();

    if (tappedEl) cardOf('probe_done').click();
    const zoneChip = q('.zone-chip[data-zone="myDeck"]');
    if (zoneChip) zoneChip.click();
    const zoneInfo = {
      overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
      floatHidden: fbox.classList.contains('hidden')
    };
    const zoneClose = q('#overlayCard .btn.small');
    if (zoneClose) zoneClose.click();

    // renderTable 按最新 view 刷新悬浮窗内容；单位离场自动关闭
    if (rdy) cardOf('probe_ready').click();
    fake.me.field[0].atk = 33;
    fake.me.field[0].hp = 9;
    d.renderTable();
    const refreshInfo = {
      visible: !fbox.classList.contains('hidden'),
      stats: fbody.querySelector('.ui-stats') ? fbody.querySelector('.ui-stats').textContent : '',
      cardAtk: cardOf('probe_ready') ? cardOf('probe_ready').querySelector('.c-atk').textContent : ''
    };
    fake.me.field[0] = null;
    d.renderTable();
    const leaveInfo = { hidden: fbox.classList.contains('hidden') };

    // 对局结束自动关闭悬浮窗
    if (tappedEl) cardOf('probe_done').click();
    const beforeOver = !fbox.classList.contains('hidden');
    fake.phase = 'over'; fake.winner = 'P1';
    d.renderTable();
    const overInfo = {
      beforeOver: beforeOver,
      hidden: fbox.classList.contains('hidden'),
      overlayHidden: document.getElementById('overlay').classList.contains('hidden')
    };

    // 选目标/待选择状态点击场上单位不弹窗（走原逻辑）
    fake.phase = 'play'; fake.winner = null; fake.yourTurn = true;
    fake.me.pending = [{ kind: 'discard', n: 1, reason: '测试：弃牌' }];
    S.sel = null; S.cmd = null; S.mats = [];
    d.renderTable();
    if (document.getElementById('unitFloatClose')) document.getElementById('unitFloatClose').click();
    const ownCardNow = cardOf('probe_done');
    if (ownCardNow) ownCardNow.click();
    const pendOwn = !fbox.classList.contains('hidden');
    const foeCardNow = q('#foeField .card[data-uid="probe_foe"]');
    if (foeCardNow) foeCardNow.click();
    const pendFoe = !fbox.classList.contains('hidden');
    if (devOf('probe_dev')) devOf('probe_dev').click();
    const pendDev = !fbox.classList.contains('hidden');

    // 指令选目标模式：点不合法目标只提示，不弹窗
    fake.me.pending = [];
    S.view.me.hand = [{ cid: 'c_boc_1', uses: 0 }];
    S.cmd = { i: 0, kind: 'allyUnit' };
    d.renderTable();
    const foeCardCmd = q('#foeField .card[data-uid="probe_foe"]');
    if (foeCardCmd) foeCardCmd.click();
    const cmdNoFloat = !fbox.classList.contains('hidden');

    // 装备选宿主模式：点自己（不合法宿主）只提示，不弹窗
    S.cmd = null; S.view.me.hand = [];
    S.sel = { type: 'equipUnit', uid: 'probe_done' };
    d.renderTable();
    const eqSelfCard = cardOf('probe_done');
    if (eqSelfCard) eqSelfCard.click();
    const equipNoFloat = !fbox.classList.contains('hidden');

    // 观战视角：P1 有 pending 时点装置仍应弹窗（pending 只拦自己操作）
    S.sel = null; S.cmd = null; S.mats = [];
    fake.spectator = true;
    fake.me.pending = [{ kind: 'discard', n: 1, reason: '测试：弃牌' }];
    d.renderTable();
    const specDevCard = devOf('probe_dev');
    if (specDevCard) specDevCard.click();
    const specDevFloat = !fbox.classList.contains('hidden');
    if (document.getElementById('unitFloatClose')) document.getElementById('unitFloatClose').click();
    fake.spectator = false;
    fake.me.pending = [];
    const stateGuard = {
      pendOwn: pendOwn, pendFoe: pendFoe, pendDev: pendDev,
      cmd: cmdNoFloat, equip: equipNoFloat, specDev: specDevFloat
    };

    // 还原现场
    S.view = saved.view; S.sel = saved.sel; S.cmd = saved.cmd; S.mats = saved.mats;
    S.handView = saved.handView; S.handPeek = saved.handPeek;
    d.renderTable();
    if (oldPos == null) localStorage.removeItem('sb_float_pos'); else localStorage.setItem('sb_float_pos', oldPos);
    return JSON.stringify({
      skip: false,
      staticInfo: staticInfo,
      attackInfo: attackInfo,
      dragInfo: dragInfo,
      esc1: esc1,
      esc2: esc2,
      doneInfo: doneInfo,
      oppTurn: oppTurn,
      foeClick: foeClick,
      devInfo: devInfo,
      ruleInfo: ruleInfo,
      fromOverlay: fromOverlay,
      deckInfoOpen: deckInfoOpen,
      zoneInfo: zoneInfo,
      refreshInfo: refreshInfo,
      leaveInfo: leaveInfo,
      overInfo: overInfo,
      stateGuard: stateGuard
    });
  })()`));
  console.log('悬浮详情窗回归', floatMode);
  if (!floatMode.skip) {
    // 场上/装置卡：无状态标签、无 can-act/sick/ready；保留当前攻血耐久与关键词
    if (floatMode.staticInfo.tag !== 0) throw new Error('场上/装置卡不应再有状态文字标签，实际 ' + floatMode.staticInfo.tag);
    if (floatMode.staticInfo.tagBad !== 0) throw new Error('场上卡不应再有 tag-bad 标签');
    if (floatMode.staticInfo.canAct !== 0) throw new Error('场上卡不应再有 can-act 金边');
    if (floatMode.staticInfo.sick !== 0) throw new Error('场上卡不应再有 sick 虚线');
    if (floatMode.staticInfo.devReady !== 0) throw new Error('装置卡不应再有 ready 高亮');
    if (floatMode.staticInfo.oldWords) throw new Error('场上卡面仍出现旧状态文字');
    if (floatMode.staticInfo.tapped !== 1) throw new Error('已行动单位应保留 tapped 变暗，实际 ' + floatMode.staticInfo.tapped);
    if (!(parseFloat(floatMode.staticInfo.tappedOpacity) < 0.99)) throw new Error('tapped 单位应为半透明，实际 ' + floatMode.staticInfo.tappedOpacity);
    if (floatMode.staticInfo.atk !== '17') throw new Error('场上卡应显示当前攻击，实际 ' + floatMode.staticInfo.atk);
    if (floatMode.staticInfo.hp !== '12') throw new Error('场上卡应显示当前血量，实际 ' + floatMode.staticInfo.hp);
    if (floatMode.staticInfo.hpColor.indexOf('255, 139, 122') < 0) throw new Error('掉血后当前血量应标红，实际 ' + floatMode.staticInfo.hpColor);
    if (floatMode.staticInfo.dur !== '耐 2') throw new Error('场上卡应显示当前耐久，实际 ' + floatMode.staticInfo.dur);
    if (floatMode.staticInfo.kwText.indexOf('迅速') < 0) throw new Error('场上卡应保留当前关键词，实际 ' + floatMode.staticInfo.kwText);
    if (!(floatMode.staticInfo.textLen > 0)) throw new Error('场上卡应保留卡面文字');
    if (floatMode.staticInfo.devDur !== '耐 2' || floatMode.staticInfo.devTopDur !== '耐 2') throw new Error('装置卡应保留当前耐久，实际 ' + JSON.stringify(floatMode.staticInfo));
    // 点能攻击的己方单位：同时进入攻击选择并弹出悬浮窗
    if (floatMode.attackInfo.sel !== 'attack' || floatMode.attackInfo.selUid !== 'probe_ready') throw new Error('点能攻击的单位应进入攻击选择，实际 ' + JSON.stringify(floatMode.attackInfo));
    if (!floatMode.attackInfo.visible) throw new Error('点能攻击的单位应同时弹出悬浮窗');
    if (!floatMode.attackInfo.overlayHidden) throw new Error('悬浮窗不应打开遮罩 #overlay');
    if (floatMode.attackInfo.note !== 0) throw new Error('悬浮窗不应出现“本回合不能攻击”提示');
    if (floatMode.attackInfo.attackingNote.indexOf('正在选目标') < 0) throw new Error('正在选攻击目标时应显示说明，实际 ' + floatMode.attackInfo.attackingNote);
    if (floatMode.attackInfo.attackBtns !== 0) throw new Error('单位正在被选为攻击者时不应再显示攻击按钮');
    if (floatMode.attackInfo.tags.indexOf('迅速') < 0) throw new Error('悬浮窗缺少状态标签：' + floatMode.attackInfo.tags);
    if (!floatMode.attackInfo.stats || floatMode.attackInfo.stats.indexOf('17') < 0) throw new Error('悬浮窗缺少当前数值：' + floatMode.attackInfo.stats);
    if (floatMode.attackInfo.previewCards !== 1) throw new Error('悬浮窗缺少卡面预览');
    // 拖动、记住位置、clamp 视口、不挡牌桌
    if (!(floatMode.dragInfo.dx > 60)) throw new Error('拖动条没把悬浮窗横向拖动：dx=' + floatMode.dragInfo.dx);
    if (!(floatMode.dragInfo.dy > 30)) throw new Error('拖动条没把悬浮窗纵向拖动：dy=' + floatMode.dragInfo.dy);
    if (!floatMode.dragInfo.saved || Math.abs(floatMode.dragInfo.saved.left - floatMode.dragInfo.r1Left) > 1 || Math.abs(floatMode.dragInfo.saved.top - floatMode.dragInfo.r1Top) > 1) throw new Error('拖动后没有记住位置：' + JSON.stringify(floatMode.dragInfo));
    if (floatMode.dragInfo.left2 < 0 || floatMode.dragInfo.top2 < 0 || floatMode.dragInfo.left2 > 8 || floatMode.dragInfo.top2 > 8) throw new Error('拖到左上外应 clamp 在视口内：' + JSON.stringify(floatMode.dragInfo));
    if (!floatMode.dragInfo.saved2 || floatMode.dragInfo.saved2.left !== floatMode.dragInfo.left2 || floatMode.dragInfo.saved2.top !== floatMode.dragInfo.top2) throw new Error('clamp 后的位置没有记住');
    if (floatMode.dragInfo.right3 > floatMode.dragInfo.vw || floatMode.dragInfo.bottom3 > floatMode.dragInfo.vh) throw new Error('拖到右下外应 clamp 在视口内：' + JSON.stringify(floatMode.dragInfo));
    if (floatMode.dragInfo.midBlocked || floatMode.dragInfo.centerBlocked) throw new Error('悬浮窗不应挡住牌桌其它点击');
    if (floatMode.dragInfo.boxW >= floatMode.dragInfo.vw || floatMode.dragInfo.boxH >= floatMode.dragInfo.vh) throw new Error('悬浮窗不应铺满视口（非模态、无遮罩）');
    if (floatMode.dragInfo.overlayHidden !== true) throw new Error('悬浮窗非模态，不应显示遮罩');
    // Esc 先关悬浮窗
    if (!floatMode.esc1.hidden) throw new Error('Esc 应关闭悬浮窗');
    if (floatMode.esc1.sel !== 'attack') throw new Error('Esc 关悬浮窗时不应顺带取消攻击选择');
    if (floatMode.esc2.sel) throw new Error('再按一次 Esc 应取消选择');
    // 不能攻击的己方单位：弹窗、无原因提示、有状态标签
    if (!floatMode.doneInfo.visible) throw new Error('点不能攻击的己方单位应弹出悬浮窗');
    if (floatMode.doneInfo.sel) throw new Error('点不能攻击的己方单位不应进入选择');
    if (floatMode.doneInfo.note !== 0) throw new Error('非装置不应显示 ui-note 原因提示');
    if (floatMode.doneInfo.bodyText.indexOf('本回合不能攻击') >= 0) throw new Error('悬浮窗不应显示“本回合不能攻击：…”提示');
    if (floatMode.doneInfo.tags.indexOf('眩晕中') < 0 || floatMode.doneInfo.tags.indexOf('压制') < 0) throw new Error('悬浮窗应保留状态标签：' + floatMode.doneInfo.tags);
    if (floatMode.doneInfo.tags.indexOf('已行动') < 0) throw new Error('已行动的单位应在状态标签里显示“已行动”：' + floatMode.doneInfo.tags);
    if (floatMode.doneInfo.tags.indexOf('新人') < 0 || floatMode.doneInfo.tags.indexOf('黄毛') < 0) throw new Error('装备详情应显示装备了哪些单位：' + floatMode.doneInfo.tags);
    if (floatMode.doneInfo.line.indexOf('已累计受到 5 点伤害') < 0) throw new Error('悬浮窗应显示已受伤害：' + floatMode.doneInfo.line);
    if (floatMode.doneInfo.attackBtns !== 0) throw new Error('不能攻击的单位不应有攻击按钮');
    // 非己方回合点己方单位：弹窗
    if (!floatMode.oppTurn.visible) throw new Error('非己方回合点己方单位应弹出悬浮窗');
    if (floatMode.oppTurn.sel) throw new Error('非己方回合点己方单位不应进入选择');
    // 敌方单位：弹窗
    if (!floatMode.foeClick.visible) throw new Error('点敌方单位应弹出悬浮窗');
    if (floatMode.foeClick.sel) throw new Error('非攻击状态下点敌方单位不应进入选择');
    if (floatMode.foeClick.attackBtns !== 0 || floatMode.foeClick.note !== 0) throw new Error('敌方单位弹窗不应有攻击按钮或原因提示');
    // 装置：规则说明保留、当前耐久
    if (!floatMode.devInfo.visible) throw new Error('点装置卡应弹出悬浮窗');
    if (floatMode.devInfo.note.indexOf('装置') < 0) throw new Error('装置弹窗应保留装置规则说明：' + floatMode.devInfo.note);
    if (floatMode.devInfo.note.indexOf('本回合不能攻击') >= 0) throw new Error('装置弹窗不应混入“本回合不能攻击”');
    if (floatMode.devInfo.stats.indexOf('耐久 2') < 0) throw new Error('装置弹窗应显示当前耐久：' + floatMode.devInfo.stats);
    if (floatMode.devInfo.devDur !== '耐 2') throw new Error('装置小卡应保留当前耐久：' + floatMode.devInfo.devDur);
    // 单弹窗互斥
    if (floatMode.ruleInfo.overlayHidden) throw new Error('点“规则”应打开遮罩弹层');
    if (!floatMode.ruleInfo.floatHidden) throw new Error('打开规则弹层前应关闭悬浮窗');
    if (!floatMode.fromOverlay.overlayHidden) throw new Error('打开悬浮窗前应关闭遮罩弹层（closeOverlay）');
    if (!floatMode.fromOverlay.visible) throw new Error('遮罩弹层开着时点单位应弹出悬浮窗');
    if (!floatMode.deckInfoOpen.beforeDeck) throw new Error('测试前应已打开悬浮窗');
    if (floatMode.deckInfoOpen.overlayHidden) throw new Error('点“卡组说明”应打开遮罩弹层');
    if (!floatMode.deckInfoOpen.floatHidden) throw new Error('打开卡组说明前应关闭悬浮窗');
    if (floatMode.zoneInfo.overlayHidden) throw new Error('点区域应打开遮罩弹层');
    if (!floatMode.zoneInfo.floatHidden) throw new Error('打开区域弹层前应关闭悬浮窗');
    // renderTable 刷新 / 离场 / 结束
    if (!floatMode.refreshInfo.visible) throw new Error('renderTable 后悬浮窗应保持打开');
    if (floatMode.refreshInfo.stats.indexOf('33') < 0 || floatMode.refreshInfo.stats.indexOf('血量 9') < 0) throw new Error('renderTable 应按最新 view 刷新悬浮窗：' + floatMode.refreshInfo.stats);
    if (floatMode.refreshInfo.cardAtk !== '33') throw new Error('场上卡面也应刷新：' + floatMode.refreshInfo.cardAtk);
    if (!floatMode.leaveInfo.hidden) throw new Error('单位离场后悬浮窗应自动关闭');
    if (!floatMode.overInfo.beforeOver) throw new Error('对局结束测试前应已打开悬浮窗');
    if (!floatMode.overInfo.hidden) throw new Error('对局结束后悬浮窗应自动关闭');
    // 待选择 / 选目标状态点击场上单位不弹窗
    if (floatMode.stateGuard.pendOwn || floatMode.stateGuard.pendFoe || floatMode.stateGuard.pendDev) {
      throw new Error('待选择状态下点击场上/装置单位不应弹出悬浮窗：' + JSON.stringify(floatMode.stateGuard));
    }
    if (floatMode.stateGuard.cmd) throw new Error('指令选目标模式下点不合法目标不应弹出悬浮窗');
    if (floatMode.stateGuard.equip) throw new Error('装备选宿主模式下点不合法宿主不应弹出悬浮窗');
    if (!floatMode.stateGuard.specDev) throw new Error('观战时 P1 有待选择，点装置也应弹出悬浮窗');
  }
}

module.exports = { run };
