'use strict';
const { sleep } = require('../cdp_lib');

/** 指令选目标、弃牌平铺直选、待选（选择条 / 右栏候选 / 场上直选）与返回大厅清信息栏回归。 */
async function run(ctx) {
  const { eval3, shot3 } = ctx;
  const opOldCid = ctx.opOldCid;

  // 页面侧通用小工具：fake view 构造 / 捕获 send / 取文本
  const HELPERS = `
    const d=window.__sbDebug, S=d.S;
    const q=(s)=>document.querySelector(s);
    const qa=(s)=>[...document.querySelectorAll(s)];
    const txt=(e)=>e?e.textContent.trim():'';
    const btnTexts=(sel)=>qa(sel).map((b)=>b.textContent.trim());
    const U=(uid,cardId,level,ex)=>Object.assign({ uid:uid, cardId:cardId, name:(S.cards[cardId]||{}).name||cardId,
      owner:'P1', level:level, atk:5, hp:20, hpMax:20, dur:3, kw:{}, tapped:false, sick:false, stunned:false,
      suppress:0, pressure:0, attacksLeft:1, maxAttacks:1, equipCount:0, dmg:0, info:null }, ex||{});
    const baseFake=()=>{ const f=JSON.parse(JSON.stringify(S.view));
      f.spectator=false; f.phase='play'; f.yourTurn=true; f.winner=null;
      f.me.ap=3; f.me.pending=[]; f.me.hand=[{cid:'c_boc_1',uses:0}]; f.me.devices=[]; f.foe.devices=[];
      return f; };
    const apply=(f,pending)=>{ f.me.pending=pending?[pending]:[]; S.view=f; S.sel=null; S.cmd=null; S.mats=[];
      S.handView=null; S.handPeek=null; S.float=null; d.renderTable(); };
    const cap=()=>{ const orig=window.SB.send; const out=[];
      window.SB.send=function(m){ out.push(JSON.parse(JSON.stringify(m))); };
      return { out:out, back:function(){ window.SB.send=orig; } }; };
  `;
  const runProbe = async (body) => JSON.parse(await eval3('(function(){' + HELPERS + `
    const saved={view:S.view,sel:S.sel,cmd:S.cmd,mats:S.mats,handView:S.handView,handPeek:S.handPeek};
    const res=(function(){` + body + `})();
    S.view=saved.view; S.sel=saved.sel; S.cmd=saved.cmd; S.mats=saved.mats;
    S.handView=saved.handView; S.handPeek=saved.handPeek; S.float=null; d.renderTable();
    return JSON.stringify(res);
  })()`));

  // 回归（2026-12-17）：需要选目标的指令，点「打出」后必须真的进入选目标模式。
  // 以前「打出」按钮和装备按钮同款冒泡问题，S.cmd 会被“点空白取消”监听器立刻清掉。
  const cmdTargetMode = await runProbe(`
    if(!S||!S.view) return { skip:true };
    const probeUnit=(uid,owner)=>({ uid:uid, cardId:'u_mad_1', name:'丘比', owner:owner,
      level:1, atk:5, hp:20, hpMax:20, dur:3, kw:{}, tapped:false, sick:false, stunned:false,
      suppress:0, pressure:0, attacksLeft:1, maxAttacks:1, equipCount:0, info:null });
    const fake=baseFake();
    fake.me.field=[probeUnit('probe_own','P1'),null,null];
    fake.foe.field=[probeUnit('probe_foe','P2'),null,null];
    apply(fake,null);
    const card=q('#myHand .card'); if(card) card.click();
    const pre={ sel:S.sel&&S.sel.type, btns:btnTexts('#midActions .btn') };
    const play=qa('#midActions .btn').find(b=>b.textContent.indexOf('打出')>=0);
    if(play) play.click();
    const mid={ cmd: S.cmd ? { kind:S.cmd.kind } : null,
      skip: btnTexts('#midActions .btn').some((t)=>t.indexOf('跳过此效果')>=0),
      cancel: btnTexts('#midActions .btn').some((t)=>t.indexOf('取消出牌')>=0),
      targetable: document.querySelectorAll('#foeField .card.targetable').length,
      ownTargetable: document.querySelectorAll('#myField .card.targetable').length,
      hint: txt(document.getElementById('hintBar')) };
    const cancel=qa('#midActions .btn').find(b=>b.textContent.indexOf('取消出牌')>=0);
    if(cancel) cancel.click();
    return { pre:pre, mid:mid, after:{ cmd:S.cmd, sel:S.sel } };
  `);
  console.log('指令选目标回归', JSON.stringify(cmdTargetMode));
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

  // 弃牌选择：中线选择条只放标题 / 计数 / 规则 / 确认；手牌临时平铺直选
  await eval3(`(function(){
    const d = window.__sbDebug;
    if (!d) return;
    d.S.view.me.pending = [{ kind: 'discard', n: 2, reason: '测试：结束回合弃 2 张' }];
    d.renderTable();
  })()`);
  await sleep(400);
  const pickInfo = JSON.parse(await eval3(`(function(){
    const panel = document.getElementById('pickPanel');
    const wrap = document.getElementById('myHand');
    const cards = [...wrap.querySelectorAll('.card')];
    const rects = cards.map(c=>c.getBoundingClientRect());
    const btn = document.querySelector('#pickBody .pick-confirm');
    return JSON.stringify({
      visible: panel && !panel.classList.contains('hidden'),
      pills: document.querySelectorAll('#pickBody .pick-pill').length,
      confirm: document.querySelectorAll('#pickBody .pick-confirm').length,
      confirmDisabled: btn ? !!btn.disabled : null,
      flat: wrap.classList.contains('flat'),
      gap: rects.length > 1 ? Math.round(rects[1].left - rects[0].right) : null,
      title: document.getElementById('pickTitle').textContent,
      rule: (document.getElementById('pickRule') || {}).textContent || ''
    });
  })()`));
  console.log('弃牌选择面板', JSON.stringify(pickInfo));
  if (!pickInfo.visible) throw new Error('有待选弃牌时中线选择条应该出现');
  if (pickInfo.pills !== 0) throw new Error('弃牌直选不应在 #pickBody 生成 pill，实际 ' + pickInfo.pills);
  if (pickInfo.confirm !== 1) throw new Error('#pickBody 应恰好有 1 个确认按钮，实际 ' + pickInfo.confirm);
  if (pickInfo.confirmDisabled !== true) throw new Error('一张都没选时确认按钮应禁用');
  if (!pickInfo.flat) throw new Error('弃牌多选时 #myHand 应临时平铺');
  if (!(pickInfo.gap >= 8)) throw new Error('平铺手牌不应互相压住，gap=' + pickInfo.gap);
  if (pickInfo.title.indexOf('弃') < 0) throw new Error('选择条标题不对：' + pickInfo.title);
  if (!pickInfo.rule || pickInfo.rule.indexOf('规则') < 0) throw new Error('缺少弃牌规则提示：' + pickInfo.rule);
  await shot3('shot_pick_discard.png');
  // 直接在手牌上多选：两张都选中、都整张露出，详情进右栏信息栏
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
      detailName: (document.querySelector('#infoRail .cd-name')||{textContent:''}).textContent,
      lastName: sel.length?sel[sel.length-1].querySelector('.c-name').textContent:''
    });
  })()`));
  console.log('手牌多选', JSON.stringify(multi));
  if (multi.sel !== 2) throw new Error('弃牌时手牌应能同时选中两张，实际 ' + multi.sel);
  if (multi.open !== 2) throw new Error('选中的手牌都应整张露出，实际 ' + multi.open);
  if (multi.tip.indexOf('2/2') < 0) throw new Error('选择条计数不对：' + multi.tip);
  if (multi.detailName !== multi.lastName) throw new Error('信息栏应显示最后点选的那张：' + multi.detailName + ' / ' + multi.lastName);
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
  console.log('弃牌选满', JSON.stringify(pickCap));
  if (!pickCap.skip) {
    if (pickCap.sel !== 2) throw new Error('选满后不该再选中第三张，实际 ' + pickCap.sel);
    if (pickCap.open !== 3) throw new Error('选满后第三张应被推开看清，实际 open=' + pickCap.open);
    if (pickCap.toast.indexOf('选择已满') < 0) throw new Error('选满时应提示，实际：' + pickCap.toast);
  }
  // 取消其中一张：信息栏详情切到剩下那张
  const afterRemove = JSON.parse(await eval3(`(function(){
    const cards=document.querySelectorAll('#myHand .card');
    cards[1].click();
    const wrap=document.getElementById('myHand');
    const sel=[...wrap.querySelectorAll('.card.selected')];
    return JSON.stringify({
      sel: sel.length,
      detailName: (document.querySelector('#infoRail .cd-name')||{textContent:''}).textContent,
      lastName: sel.length?sel[sel.length-1].querySelector('.c-name').textContent:''
    });
  })()`));
  console.log('取消一张', JSON.stringify(afterRemove));
  if (afterRemove.sel !== 1) throw new Error('再点一次应取消那张，实际剩 ' + afterRemove.sel);
  if (afterRemove.detailName !== afterRemove.lastName) throw new Error('信息栏详情应切到剩下的那张：' + afterRemove.detailName + ' / ' + afterRemove.lastName);
  // 重新选回来，凑够 2 张：确认按钮才可点
  await eval3(`document.querySelectorAll('#myHand .card')[1].click()`);
  await sleep(300);
  const afterPick = JSON.parse(await eval3(`(function(){
    const btn = document.querySelector('#pickBody .pick-confirm');
    return JSON.stringify({ tip: document.getElementById('pickTip').textContent, disabled: btn ? btn.disabled : null });
  })()`));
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
  console.log('确认弃牌发送', JSON.stringify(pickSent));
  if (!pickSent.captured || pickSent.captured.t !== 'action' || !pickSent.captured.action || pickSent.captured.action.type !== 'discardPick') {
    throw new Error('点确认弃牌应发送 discardPick：' + JSON.stringify(pickSent));
  }
  if (!Array.isArray(pickSent.captured.action.cards) || pickSent.captured.action.cards.length !== 2) {
    throw new Error('discardPick 应带 2 张选中的牌：' + JSON.stringify(pickSent));
  }
  await sleep(250);

  // 注入 pending：空槽直选 slotPick（点空槽即发，不再列“第 N 槽”按钮）
  const slotPick = await runProbe(`
    const f=baseFake();
    f.me.field=[null,null,null];
    f.foe.field=[U('foe_a','u_mad_1',1),null,null];
    apply(f,{ kind:'slotPick', reason:'测试' });
    const drops=qa('#myField .slot.empty.drop');
    const c=cap();
    if(drops[1]) drops[1].click();
    const sent=c.out.slice(); c.back();
    return { drops:drops.length, panel:!document.getElementById('pickPanel').classList.contains('hidden'),
      title:txt(document.getElementById('pickTitle')), pills:qa('#pickBody .pick-pill').length,
      bodyBtns:btnTexts('#pickBody .btn'), sent:sent, railRows:qa('#infoRail .cand-row').length };
  `);
  console.log('待选 slotPick', JSON.stringify(slotPick));
  if (slotPick.drops !== 3) throw new Error('slotPick 时 3 个空槽都应高亮可点，实际 ' + slotPick.drops);
  if (!slotPick.panel || slotPick.title !== '选择部署位置') throw new Error('slotPick 应显示中线选择条：' + JSON.stringify(slotPick));
  if (slotPick.pills !== 0 || slotPick.bodyBtns.length !== 0) throw new Error('slotPick 不应再有直选按钮：' + JSON.stringify(slotPick.bodyBtns));
  if (slotPick.railRows !== 0) throw new Error('slotPick 不应在信息栏列候选：' + slotPick.railRows);
  if (slotPick.sent.length !== 1 || slotPick.sent[0].t !== 'action' || slotPick.sent[0].action.type !== 'slotPick' || slotPick.sent[0].action.slot !== 1) {
    throw new Error('点空槽应发 slotPick(slot=1)：' + JSON.stringify(slotPick.sent));
  }

  // suppress（遏制形态）：只能选敌方、不能跳过
  const suppress = await runProbe(`
    const f=baseFake();
    f.me.field=[U('own_a','u_mad_1',1),null,null];
    f.foe.field=[U('foe_a','u_mad_1',1),null,null];
    apply(f,{ kind:'suppress', status:'pressure', reason:'测试' });
    const c=cap();
    const t=q('#foeField .card.targetable'); if(t) t.click();
    const sent=c.out.slice(); c.back();
    return { title:txt(document.getElementById('pickTitle')), foeT:qa('#foeField .card.targetable').length,
      ownDim:qa('#myField .card.dim').length, ownT:qa('#myField .card.targetable').length,
      bodyBtns:btnTexts('#pickBody .btn'), sent:sent };
  `);
  console.log('待选 suppress', JSON.stringify(suppress));
  if (suppress.title !== '选择要遏制的单位') throw new Error('遏制待选标题不对：' + suppress.title);
  if (suppress.foeT !== 1 || suppress.ownDim !== 1 || suppress.ownT !== 0) throw new Error('遏制只能选敌方单位：' + JSON.stringify(suppress));
  if (suppress.bodyBtns.length !== 0) throw new Error('遏制不能跳过：' + JSON.stringify(suppress.bodyBtns));
  if (suppress.sent.length !== 1 || suppress.sent[0].action.type !== 'suppressPick' || suppress.sent[0].action.uid !== 'foe_a') throw new Error('点敌方单位应发 suppressPick：' + JSON.stringify(suppress.sent));

  // repairPick：双方单位都可点，且选择条可跳过（生命 +1）
  const repair = await runProbe(`
    const f=baseFake();
    f.me.field=[U('own_a','u_mad_1',1),null,null];
    f.foe.field=[U('foe_a','u_mad_1',1),null,null];
    apply(f,{ kind:'repairPick', reason:'测试' });
    const c=cap();
    const skip=qa('#pickBody .btn').find(b=>b.textContent.indexOf('跳过')>=0);
    if(skip) skip.click();
    const skipSent=c.out.slice();
    const t=q('#myField .card.targetable'); if(t) t.click();
    const sent=c.out.slice(); c.back();
    return { title:txt(document.getElementById('pickTitle')), skipText:skip?skip.textContent.trim():'',
      foeT:qa('#foeField .card.targetable').length, ownT:qa('#myField .card.targetable').length,
      skipSent:skipSent, sent:sent };
  `);
  console.log('待选 repairPick', JSON.stringify(repair));
  if (repair.title !== '选择要修复的单位') throw new Error('修复待选标题不对：' + repair.title);
  if (repair.ownT !== 1 || repair.foeT !== 1) throw new Error('修复应可选双方场上单位：' + JSON.stringify(repair));
  if (repair.skipText.indexOf('跳过') < 0) throw new Error('修复待选应提供跳过按钮：' + repair.skipText);
  if (repair.skipSent.length !== 1 || repair.skipSent[0].action.type !== 'repairPick' || repair.skipSent[0].action.skip !== true) throw new Error('点跳过应发 repairPick(skip)：' + JSON.stringify(repair.skipSent));
  if (repair.sent.length !== 2 || repair.sent[1].action.type !== 'repairPick' || repair.sent[1].action.uid !== 'own_a') throw new Error('点单位应发 repairPick(uid)：' + JSON.stringify(repair.sent));

  // immediateAttackPick：敌方空场时中线给“攻击敌方玩家”按钮
  const immAtk = await runProbe(`
    const f=baseFake();
    f.me.field=[U('own_a','u_mad_1',1),null,null];
    f.foe.field=[null,null,null];
    apply(f,{ kind:'immediateAttackPick', reason:'测试', remaining:1 });
    const c=cap();
    const b=qa('#pickBody .btn').find(x=>x.textContent.indexOf('攻击敌方玩家')>=0);
    if(b) b.click();
    const sent=c.out.slice(); c.back();
    return { btn:!!b, pills:qa('#pickBody .pick-pill').length, sent:sent };
  `);
  console.log('待选 immediateAttackPick', JSON.stringify(immAtk));
  if (!immAtk.btn) throw new Error('敌方空场时立即攻击待选应给出“攻击敌方玩家”按钮');
  if (immAtk.pills !== 0) throw new Error('立即攻击待选不应生成 pill');
  if (immAtk.sent.length !== 1 || immAtk.sent[0].action.type !== 'immediateAttackPick' || immAtk.sent[0].action.target.kind !== 'player') throw new Error('点“攻击敌方玩家”应发 immediateAttackPick(player)：' + JSON.stringify(immAtk.sent));

  // addOneOfPick：候选列在 #infoRail .cand-row，点击即发 action；可跳过
  const addOne = await runProbe(`
    const f=baseFake();
    f.me.field=[null,null,null]; f.foe.field=[null,null,null];
    apply(f,{ kind:'addOneOfPick', cids:['c_boc_1','u_mad_1'], canSkip:true, reason:'测试' });
    const rows=qa('#infoRail .cand-row');
    const names=rows.map(r=>txt(r.querySelector('.cr-name')));
    const c=cap();
    if(rows[0]) rows[0].click();
    const sent=c.out.slice(); c.back();
    return { rows:rows.length, names:names, expect:(S.cards['c_boc_1']||{}).name,
      bodyBtns:btnTexts('#pickBody .btn'), sent:sent };
  `);
  console.log('待选 addOneOfPick', JSON.stringify(addOne));
  if (addOne.rows !== 2) throw new Error('addOneOfPick 应在 #infoRail 列出 2 个候选：' + addOne.rows);
  if (addOne.names[0] !== addOne.expect) throw new Error('候选行应显示卡名：' + JSON.stringify(addOne.names));
  if (!addOne.bodyBtns.some((t) => t.indexOf('跳过加入手牌') >= 0)) throw new Error('可跳过的 addOneOfPick 应有跳过按钮：' + JSON.stringify(addOne.bodyBtns));
  if (addOne.sent.length !== 1 || addOne.sent[0].action.type !== 'addOneOfPick' || addOne.sent[0].action.cid !== 'c_boc_1') throw new Error('点候选行应发 addOneOfPick：' + JSON.stringify(addOne.sent));

  // viewHandBottomPick：候选在 #infoRail .cand-row，可放弃此步
  const viewBottom = await runProbe(`
    const f=baseFake();
    f.me.field=[null,null,null]; f.foe.field=[null,null,null];
    apply(f,{ kind:'viewHandBottomPick', cards:[{cid:'c_boc_1'},{cid:'u_mad_1'}], reason:'测试' });
    const rows=qa('#infoRail .cand-row');
    const c=cap();
    if(rows[1]) rows[1].click();
    const sent=c.out.slice();
    const skip=qa('#pickBody .btn').find(b=>b.textContent.indexOf('放弃此步')>=0);
    if(skip) skip.click();
    const sent2=c.out.slice(); c.back();
    return { rows:rows.length, skipText:skip?skip.textContent.trim():'', sent:sent, sent2:sent2 };
  `);
  console.log('待选 viewHandBottomPick', JSON.stringify(viewBottom));
  if (viewBottom.rows !== 2) throw new Error('viewHandBottomPick 应在 #infoRail 列出 2 张候选：' + viewBottom.rows);
  if (viewBottom.sent.length !== 1 || viewBottom.sent[0].action.type !== 'viewHandBottomPick' || viewBottom.sent[0].action.index !== 1) throw new Error('点候选行应发 viewHandBottomPick(index)：' + JSON.stringify(viewBottom.sent));
  if (viewBottom.skipText.indexOf('放弃此步') < 0) throw new Error('viewHandBottomPick 应可放弃此步：' + viewBottom.skipText);
  if (viewBottom.sent2.length !== 2 || viewBottom.sent2[1].action.type !== 'viewHandBottomPick' || viewBottom.sent2[1].action.skip !== true) throw new Error('点“放弃此步”应发 viewHandBottomPick(skip)：' + JSON.stringify(viewBottom.sent2));

  // exilePick：来源自身不可选（变暗），敌方合法单位高亮可点；不能跳过
  const exile = await runProbe(`
    const f=baseFake();
    f.me.field=[U('own_s','u_mad_1',1),null,null];
    f.foe.field=[U('foe_a','u_mad_1',1),null,null];
    apply(f,{ kind:'exilePick', sourceUid:'own_s', reason:'测试' });
    const c=cap();
    const t=q('#foeField .card.targetable'); if(t) t.click();
    const sent=c.out.slice(); c.back();
    return { title:txt(document.getElementById('pickTitle')), ownDim:qa('#myField .card.dim').length,
      foeT:qa('#foeField .card.targetable').length, bodyBtns:btnTexts('#pickBody .btn'), sent:sent };
  `);
  console.log('待选 exilePick', JSON.stringify(exile));
  if (exile.ownDim !== 1 || exile.foeT !== 1) throw new Error('放逐高亮不对（来源自身应变暗、敌方合法目标高亮）：' + JSON.stringify(exile));
  if (exile.bodyBtns.length !== 0) throw new Error('放逐不能跳过：' + JSON.stringify(exile.bodyBtns));
  if (exile.sent.length !== 1 || exile.sent[0].action.type !== 'exilePick' || exile.sent[0].action.uid !== 'foe_a') throw new Error('点合法目标应发 exilePick：' + JSON.stringify(exile.sent));

  // destroyLowPick：等级高于上限与来源自身变暗，合法目标高亮可点
  const destroyLow = await runProbe(`
    const f=baseFake();
    f.me.field=[U('own_s','u_mad_1',1), U('own_3','u_mad_1',3), null];
    f.foe.field=[U('foe_1','u_mad_1',1), U('foe_3','u_mad_1',3), null];
    apply(f,{ kind:'destroyLowPick', maxLevel:2, sourceUid:'own_s', reason:'测试' });
    const c=cap();
    const t=q('#foeField .card.targetable'); if(t) t.click();
    const sent=c.out.slice(); c.back();
    return { ownDim:qa('#myField .card.dim').length, ownT:qa('#myField .card.targetable').length,
      foeT:qa('#foeField .card.targetable').length, foeDim:qa('#foeField .card.dim').length,
      bodyBtns:btnTexts('#pickBody .btn'), sent:sent };
  `);
  console.log('待选 destroyLowPick', JSON.stringify(destroyLow));
  if (destroyLow.ownDim !== 2 || destroyLow.ownT !== 0) throw new Error('消灭低等级：己方来源自身与Ⅲ级单位应变暗：' + JSON.stringify(destroyLow));
  if (destroyLow.foeT !== 1 || destroyLow.foeDim !== 1) throw new Error('消灭低等级：敌方Ⅰ级高亮、Ⅲ级变暗：' + JSON.stringify(destroyLow));
  if (destroyLow.bodyBtns.length !== 0) throw new Error('消灭低等级不能跳过：' + JSON.stringify(destroyLow.bodyBtns));
  if (destroyLow.sent.length !== 1 || destroyLow.sent[0].action.type !== 'destroyLowPick' || destroyLow.sent[0].action.uid !== 'foe_1') throw new Error('点合法目标应发 destroyLowPick：' + JSON.stringify(destroyLow.sent));

  // 返回大厅时自动清空信息栏
  const leaveInfo = JSON.parse(await eval3(`(function(){
    const d = window.__sbDebug, S = d.S;
    if (!S || !S.view) return JSON.stringify({ skip: true });
    const unitCid = Object.keys(S.cards).find((id) => S.cards[id].type === 'unit') || 'u_mad_1';
    const fake = JSON.parse(JSON.stringify(S.view));
    fake.phase = 'play'; fake.yourTurn = true; fake.me.ap = 3; fake.me.pending = []; fake.me.hand = [];
    fake.me.field = [{ uid:'probe_leave', cardId:unitCid, name:'留', owner:'P1',
      level:1, atk:5, hp:20, hpMax:20, dur:3, kw:{}, tapped:false, sick:true, stunned:false,
      suppress:0, pressure:0, attacksLeft:0, maxAttacks:1, equipCount:0, info:null }, null, null];
    S.view = fake; S.sel = null; S.cmd = null; S.mats = []; S.handView = null; S.handPeek = null; S.float = null;
    d.renderTable();
    const card = document.querySelector('#myField .card[data-uid="probe_leave"]');
    if (card) card.click();
    const before = !!document.querySelector('#infoRail .uf-title');
    const btns = document.querySelectorAll('#infoRail .btn').length;
    document.getElementById('leaveBtn').click();
    return JSON.stringify({
      skip: false, before: before, btns: btns,
      railEmpty: document.getElementById('infoRail').innerHTML === '',
      float: S.float, lobby: !document.getElementById('lobby').classList.contains('hidden'),
      overlayHidden: document.getElementById('overlay').classList.contains('hidden')
    });
  })()`));
  console.log('返回大厅清信息栏', JSON.stringify(leaveInfo));
  if (!leaveInfo.skip) {
    if (!leaveInfo.before) throw new Error('返回大厅前应已在信息栏显示单位详情');
    if (leaveInfo.btns !== 1) throw new Error('单位详情应只有“关闭”一个按钮，实际 ' + leaveInfo.btns);
    if (!leaveInfo.railEmpty) throw new Error('返回大厅后应清空信息栏');
    if (leaveInfo.float) throw new Error('返回大厅后 S.float 应清空');
    if (!leaveInfo.lobby || !leaveInfo.overlayHidden) throw new Error('点返回大厅后应回到大厅且收起弹层');
  }
}

module.exports = { run };
