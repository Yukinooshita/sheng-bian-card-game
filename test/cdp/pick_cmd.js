'use strict';
const { sleep } = require('../cdp_lib');

/** 指令选目标、弃牌多选、返回大厅关悬浮窗回归。 */
async function run(ctx) {
  const { eval3, shot3 } = ctx;
  const opOldCid = ctx.opOldCid;


  // 回归（2026-12-17）：需要选目标的指令，点「打出」后必须真的进入选目标模式。
  // 以前「打出」按钮和装备按钮同款冒泡问题，S.cmd 会被“点空白取消”监听器立刻清掉。
  const cmdTargetMode = JSON.parse(await eval3(`(function(){
    const d = window.__sbDebug, S = d.S;
    if (!S || !S.view) return JSON.stringify({ skip: true });
    const saved = { view: S.view, sel: S.sel, cmd: S.cmd, mats: S.mats, handView: S.handView, handPeek: S.handPeek };
    const probeUnit = (uid, owner) => ({ uid:uid, cardId:'u_yan_1', name:'焰苗', owner:owner,
      level:1, atk:5, hp:20, hpMax:20, dur:3, kw:{}, tapped:false, sick:false, stunned:false,
      suppress:0, pressure:0, attacksLeft:1, maxAttacks:1, equipCount:0, info:null });
    const fake = JSON.parse(JSON.stringify(S.view));
    fake.phase='play'; fake.yourTurn=true; fake.me.pending=[];
    fake.me.ap=3; fake.me.hand=[{cid:'c_boc_1', uses:0}];
    fake.me.field=[probeUnit('probe_own','P1'),null,null];
    fake.foe.field=[probeUnit('probe_foe','P2'),null,null];
    S.view=fake; S.sel=null; S.cmd=null; S.mats=[]; S.handView=null; S.handPeek=null; d.renderTable();
    const card=document.querySelector('#myHand .card');
    if(card) card.click();
    const pre={ sel:S.sel&&S.sel.type, btns:[...document.querySelectorAll('#midActions .btn')].map(b=>b.textContent) };
    const play=[...document.querySelectorAll('#midActions .btn')].find(b=>b.textContent.indexOf('打出')>=0);
    if(play) play.click();
    const mid={
      cmd: S.cmd ? {kind:S.cmd.kind} : null,
      skip: [...document.querySelectorAll('#midActions .btn')].some(b=>b.textContent.indexOf('跳过此效果')>=0),
      cancel: [...document.querySelectorAll('#midActions .btn')].some(b=>b.textContent.indexOf('取消出牌')>=0),
      targetable: document.querySelectorAll('#foeField .card.targetable').length,
      ownTargetable: document.querySelectorAll('#myField .card.targetable').length,
      hint: document.getElementById('hintBar').textContent
    };
    const cancel=[...document.querySelectorAll('#midActions .btn')].find(b=>b.textContent.indexOf('取消出牌')>=0);
    if(cancel) cancel.click();
    const after={ cmd:S.cmd, sel:S.sel };
    S.view=saved.view; S.sel=saved.sel; S.cmd=saved.cmd; S.mats=saved.mats;
    S.handView=saved.handView; S.handPeek=saved.handPeek; d.renderTable();
    return JSON.stringify({pre:pre, mid:mid, after:after});
  })()`));
  console.log('指令选目标回归', cmdTargetMode);
  if (!cmdTargetMode.skip) {
    if (cmdTargetMode.pre.sel !== 'cmd') throw new Error('点指令手牌应选中，实际 ' + cmdTargetMode.pre.sel);
    if (!cmdTargetMode.mid.cmd) throw new Error('点「打出」后应进入选目标模式（S.cmd 被清掉了？）');
    if (cmdTargetMode.mid.cmd.kind !== 'unit') throw new Error('阴暗地爬行应选择任意单位，实际 ' + cmdTargetMode.mid.cmd.kind);
    if (!cmdTargetMode.mid.skip) throw new Error('有后续效果的指令应显示「跳过此效果」');
    if (!cmdTargetMode.mid.cancel) throw new Error('选目标时应显示「取消出牌」');
    if (!cmdTargetMode.mid.targetable) throw new Error('选目标模式下敌方单位应高亮');
    if (!cmdTargetMode.mid.ownTargetable) throw new Error('“任意单位”指令也应能选己方单位');
    if (cmdTargetMode.mid.hint.indexOf('跳过此效果') < 0) throw new Error('提示条没有说明跳过：' + cmdTargetMode.mid.hint);
    if (cmdTargetMode.after.cmd || cmdTargetMode.after.sel) throw new Error('点「取消出牌」应清空选择');
  }

  if (opOldCid) {
    await eval3(`(function(){
      const d=window.__sbDebug; d.S.sel=null; d.S.mats=[]; d.S.cmd=null;
      d.S.view.me.hand[0]={cid:'${opOldCid}'}; d.renderTable();
    })()`);
    await sleep(200);
  }

  // 弃牌选择：只有这种效果要求时才允许多选（这里注入一个“弃 2 张”的选择）
  await eval3(`(function(){
    const d = window.__sbDebug;
    if (!d) return;
    d.S.view.me.pending = [{ kind: 'discard', n: 2, reason: '测试：结束回合弃 2 张' }];
    d.renderTable();
  })()`);
  await sleep(400);
  const pickInfo = JSON.parse(await eval3(`(function(){
    const panel = document.getElementById('pickPanel');
    const visible = panel && !panel.classList.contains('hidden');
    const cards = document.querySelectorAll('#pickBody .pick-pill').length;
    const title = document.getElementById('pickTitle').textContent;
    const rule = (document.getElementById('pickRule') || {}).textContent || '';
    const anim = getComputedStyle(panel).animationName;
    return JSON.stringify({ visible: !!visible, cards: cards, title: title, rule: rule, anim: anim });
  })()`));
  console.log('弃牌选择面板', pickInfo);
  if (!pickInfo.visible) throw new Error('有待选弃牌时面板应该出现');
  if (pickInfo.cards < 2) throw new Error('选择面板里没有足够的手牌可选');
  if (pickInfo.title.indexOf('弃') < 0) throw new Error('面板标题不对：' + pickInfo.title);
  if (!pickInfo.rule || pickInfo.rule.indexOf('规则') < 0) throw new Error('缺少弃牌规则提示：' + pickInfo.rule);
  await shot3('shot_pick_discard.png');
  // 直接在手牌上多选：两张都选中、都被推开
  await eval3(`document.querySelectorAll('#myHand .card')[0].click()`);
  await sleep(250);
  await eval3(`document.querySelectorAll('#myHand .card')[1].click()`);
  await sleep(350);
  const multi = JSON.parse(await eval3(`(function(){
    const wrap=document.getElementById('myHand');
    const sel=[...wrap.querySelectorAll('.card.selected')];
    return JSON.stringify({
      sel: sel.length,
      open: wrap.querySelectorAll('.card.open').length,
      tip: document.getElementById('pickTip').textContent,
      detailName: (document.querySelector('#cardDetail .cd-name')||{textContent:''}).textContent,
      lastName: sel.length?sel[sel.length-1].querySelector('.c-name').textContent:''
    });
  })()`));
  console.log('手牌多选', multi);
  if (multi.sel !== 2) throw new Error('弃牌时手牌应能同时选中两张，实际 ' + multi.sel);
  if (multi.open !== 2) throw new Error('选中的手牌都应被推开，实际 ' + multi.open);
  if (multi.tip.indexOf('2/2') < 0) throw new Error('面板计数不对：' + multi.tip);
  if (multi.detailName !== multi.lastName) throw new Error('详情条应显示最后点选的那张：' + multi.detailName + ' / ' + multi.lastName);
  // 再点第三张：选满了，只推开不选中，并提示
  const pickCap = JSON.parse(await eval3(`(function(){
    const cards=document.querySelectorAll('#myHand .card');
    if(cards.length<3) return JSON.stringify({skip:true});
    cards[2].click();
    const wrap=document.getElementById('myHand');
    return JSON.stringify({
      skip:false,
      sel: wrap.querySelectorAll('.card.selected').length,
      open: wrap.querySelectorAll('.card.open').length,
      toast: document.getElementById('toast').textContent
    });
  })()`));
  console.log('弃牌选满', pickCap);
  if (!pickCap.skip) {
    if (pickCap.sel !== 2) throw new Error('选满后不该再选中第三张，实际 ' + pickCap.sel);
    if (pickCap.open !== 3) throw new Error('选满后第三张应被推开看清，实际 open=' + pickCap.open);
    if (pickCap.toast.indexOf('选择已满') < 0) throw new Error('选满时应提示，实际：' + pickCap.toast);
  }
  // 取消其中一张：详情条切到剩下那张（最后点选的）
  const afterRemove = JSON.parse(await eval3(`(function(){
    const cards=document.querySelectorAll('#myHand .card');
    cards[1].click();
    const wrap=document.getElementById('myHand');
    const sel=[...wrap.querySelectorAll('.card.selected')];
    return JSON.stringify({
      sel: sel.length,
      detailName: (document.querySelector('#cardDetail .cd-name')||{textContent:''}).textContent,
      lastName: sel.length?sel[sel.length-1].querySelector('.c-name').textContent:''
    });
  })()`));
  console.log('取消一张', afterRemove);
  if (afterRemove.sel !== 1) throw new Error('再点一次应取消那张，实际剩 ' + afterRemove.sel);
  if (afterRemove.detailName !== afterRemove.lastName) throw new Error('详情条应切到剩下的那张：' + afterRemove.detailName + ' / ' + afterRemove.lastName);
  // 重新选回来，凑够 2 张
  await eval3(`document.querySelectorAll('#myHand .card')[1].click()`);
  await sleep(300);
  const afterPick = JSON.parse(await eval3(`(function(){
    const btn = document.querySelector('#pickBody .pick-confirm');
    return JSON.stringify({ tip: document.getElementById('pickTip').textContent, disabled: btn ? btn.disabled : null });
  })()`));
  console.log('选牌后', afterPick);
  if (afterPick.disabled !== false) throw new Error('选够张数后确认按钮应可点');
  // 点确认必须真的发出 discardPick（杏子等弃牌效果不能卡在选择里）
  const pickSent = JSON.parse(await eval3(`(async function(){
    const SB = window.SB;
    const orig = SB.send;
    let captured = null;
    SB.send = function (m) { captured = m; };
    const btn = document.querySelector('#pickBody .pick-confirm');
    if (btn) btn.click();
    await new Promise((r) => setTimeout(r, 250));
    SB.send = orig;
    const d = window.__sbDebug;
    d.S.view.me.pending = [];
    d.renderTable();
    return JSON.stringify({ captured: captured });
  })()`));
  console.log('确认弃牌发送', pickSent);
  if (!pickSent.captured || pickSent.captured.t !== 'action' || !pickSent.captured.action || pickSent.captured.action.type !== 'discardPick') {
    throw new Error('点确认弃牌应发送 discardPick：' + JSON.stringify(pickSent));
  }
  if (!Array.isArray(pickSent.captured.action.cards) || pickSent.captured.action.cards.length !== 2) {
    throw new Error('discardPick 应带 2 张选中的牌：' + JSON.stringify(pickSent));
  }
  await sleep(250);

  // 返回大厅时自动关闭悬浮窗
  const leaveFloat = JSON.parse(await eval3(`(function(){
    const d = window.__sbDebug, S = d.S;
    if (!S || !S.view) return JSON.stringify({ skip: true });
    const unitCid = Object.keys(S.cards).find((id) => S.cards[id].type === 'unit') || 'u_yan_1';
    const fake = JSON.parse(JSON.stringify(S.view));
    fake.phase = 'play'; fake.yourTurn = true; fake.me.ap = 3; fake.me.pending = []; fake.me.hand = [];
    fake.me.field = [{ uid:'probe_leave', cardId:unitCid, name:'留', owner:'P1',
      level:1, atk:5, hp:20, hpMax:20, dur:3, kw:{}, tapped:false, sick:true, stunned:false,
      suppress:0, pressure:0, attacksLeft:0, maxAttacks:1, equipCount:0, info:null }, null, null];
    S.view = fake; S.sel = null; S.cmd = null; S.mats = []; S.handView = null; S.handPeek = null;
    d.renderTable();
    const card = document.querySelector('#myField .card[data-uid="probe_leave"]');
    if (card) card.click();
    const before = !document.getElementById('unitFloat').classList.contains('hidden');
    document.getElementById('leaveBtn').click();
    return JSON.stringify({
      skip: false,
      before: before,
      after: document.getElementById('unitFloat').classList.contains('hidden'),
      lobby: !document.getElementById('lobby').classList.contains('hidden')
    });
  })()`));
  console.log('返回大厅关悬浮窗', leaveFloat);
  if (!leaveFloat.skip) {
    if (!leaveFloat.before) throw new Error('返回大厅前应已打开悬浮窗');
    if (!leaveFloat.after) throw new Error('返回大厅后应自动关闭悬浮窗');
    if (!leaveFloat.lobby) throw new Error('点返回大厅后应回到大厅');
  }
}

module.exports = { run };
