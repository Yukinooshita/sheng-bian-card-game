'use strict';
const { WS, PORT, sleep, makeEval, makeShot, openTarget } = require('../cdp_lib');

/** 单机（自己打自己）：设置弹层 → 开局换牌 → 装备型单位与装备模式回归。 */
async function run(ctx) {
  const { ws, errors } = ctx;

  // 8. 单机（自己打自己）：大厅按钮 → 双卡组选择 → 甲乙轮流换牌 → 牌桌
  const { tgt: tgtSolo, page: soloPage } = await openTarget(ws, '单机标签页');
  const ws3 = new WS();
  await ws3.connect(soloPage.webSocketDebuggerUrl);
  await ws3.call('Runtime.enable');
  await ws3.call('Page.enable');
  ws3.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') {
      errors.push('[solo] ' + (m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text));
    }
  });
  const eval3 = makeEval(ws3, '单机页');
  // 先在 /health 清掉房主 token，再进正式页面，避免新标签页自动重连回原房间
  await ws3.call('Page.navigate', { url: 'http://localhost:' + PORT + '/health' });
  await sleep(400);
  await eval3(`localStorage.removeItem('sb_token'); localStorage.removeItem('sb_room');`);
  await ws3.call('Page.navigate', { url: 'http://localhost:' + PORT + '/' });
  await sleep(1200);
  let ready3 = false;
  for (let i = 0; i < 24 && !ready3; i++) {
    try { ready3 = await eval3(`!!document.getElementById('soloBtn')`); } catch (e) { /* ignore */ }
    if (!ready3) await sleep(300);
  }
  if (!ready3) throw new Error('单机页没有就绪');
  const shot3 = makeShot(ws3);
  await shot3('shot_lobby.png');

  const lobbyLayout = JSON.parse(await eval3(`(function(){
    const b=document.getElementById('soloBtn');
    const r=b?b.getBoundingClientRect():null;
    return JSON.stringify({solo:!!b, w:r?Math.round(r.width):0, h:r?Math.round(r.height):0, text:b?b.textContent:''});
  })()`));
  console.log('大厅单机按钮', lobbyLayout);
  if (!lobbyLayout.solo) throw new Error('大厅没有“自己打自己”按钮');
  if (lobbyLayout.h < 30 || lobbyLayout.w < 100) throw new Error('单机按钮尺寸异常：' + lobbyLayout.w + 'x' + lobbyLayout.h);

  await eval3(`document.getElementById('nameInput').value='单机试卡';document.getElementById('soloBtn').click();`);
  await sleep(500);
  const setup = JSON.parse(await eval3(`(function(){
    const box=document.getElementById('overlayCard');
    return JSON.stringify({
      hidden: document.getElementById('overlay').classList.contains('hidden'),
      title: (box.querySelector('h2')||{textContent:''}).textContent,
      selects: box.querySelectorAll('.solo-select').length,
      options: box.querySelector('.solo-select') ? box.querySelector('.solo-select').options.length : 0,
      btn: (box.querySelector('.btn.primary')||{textContent:''}).textContent
    });
  })()`));
  console.log('单机设置', setup);
  if (setup.hidden) throw new Error('点“自己打自己”没有打开设置弹层');
  if (setup.selects !== 2) throw new Error('单机设置应有两边卡组选择，实际 ' + setup.selects);
  if (setup.options < 20) throw new Error('卡组下拉选项太少：' + setup.options);
  await shot3('shot_solo_setup.png');

  await eval3(`(function(){
    const s=document.querySelectorAll('.solo-select');
    s[0].value='madoka'; s[1].value='onepiece';
    document.querySelector('#overlayCard .btn.primary').click();
  })()`);
  await sleep(900);
  for (let i = 0; i < 30; i++) {
    const ok = await eval3(`!document.getElementById('table').classList.contains('hidden') && document.querySelectorAll('#myHand .card').length>0`);
    if (ok) break;
    await sleep(200);
  }
  const soloInfo = JSON.parse(await eval3(`(function(){
    return JSON.stringify({
      solo: !!(window.__sbDebug && window.__sbDebug.S && window.__sbDebug.S.solo),
      label: !!document.getElementById('roomLabel'),
      me: document.getElementById('myName').textContent,
      foe: document.getElementById('foeName').textContent,
      hand: document.querySelectorAll('#myHand .card').length,
      chip: document.getElementById('turnChip').textContent
    });
  })()`));
  console.log('单机开局', soloInfo);
  if (!soloInfo.solo) throw new Error('单机模式状态不对：' + JSON.stringify(soloInfo));
  if (soloInfo.label) throw new Error('顶栏不应再显示房间标签');
  if (soloInfo.me.indexOf('甲') < 0) throw new Error('第一视角应是甲，实际 ' + soloInfo.me);
  if (soloInfo.hand < 4) throw new Error('单机没有手牌');
  await shot3('shot_solo_mulligan.png');

  // 甲确认换牌 → 视角应自动翻到乙
  await eval3(`document.querySelector('#midActions .btn.primary').click();`);
  await sleep(700);
  const flip = await eval3(`document.getElementById('myName').textContent`);
  console.log('换牌后视角', flip);
  if (flip.indexOf('乙') < 0) throw new Error('甲确认换牌后视角没有翻到乙，实际 ' + flip);
  await eval3(`document.querySelector('#midActions .btn.primary').click();`);
  await sleep(800);
  const playInfo = JSON.parse(await eval3(`(function(){
    return JSON.stringify({
      chip: document.getElementById('turnChip').textContent,
      hint: document.getElementById('hintBar').textContent,
      me: document.getElementById('myName').textContent,
      hand: document.querySelectorAll('#myHand .card').length
    });
  })()`));
  console.log('单机对局', playInfo);
  if (playInfo.chip.indexOf('你的回合') < 0) throw new Error('单机进入对局后应显示“你的回合”，实际 ' + playInfo.chip);
  await shot3('shot_solo_play.png');

  // 回归（2026-12-15 反馈）：带“装备”的单位（海贼王「新人」）必须也能放进场；
  // 2026-12-17 调整：装备改为由场上单位发动，手牌选中后不再出现装备按钮。
  const opOldCid = await eval3(`(function(){
    const d=window.__sbDebug; if(!d||!d.S.view) return '';
    const hand=d.S.view.me.hand; if(!hand||!hand[0]) return '';
    const old=hand[0].cid; hand[0]={cid:'u_op_1'};
    if(d.S.view.me.ap<1) d.S.view.me.ap=3;
    d.renderTable(); return old;
  })()`);
  await sleep(300);
  await eval3(`(function(){ const c=document.querySelectorAll('#myHand .card'); if(c[0]) c[0].click(); })()`);
  await sleep(350);
  const opBar = JSON.parse(await eval3(`(function(){
    const btns=[...document.querySelectorAll('#midActions .btn')].map(b=>({t:b.textContent,dis:!!b.disabled}));
    return JSON.stringify({btns:btns, hint:document.getElementById('hintBar').textContent,
      drops:document.querySelectorAll('#myField .slot.empty.drop').length});
  })()`));
  console.log('装备型单位选中后', opBar);
  // 横屏后去掉重复入口「放到空槽」：选中 Ⅰ 级单位后直接点空部署槽落位
  if (opBar.btns.some((b) => b.t.indexOf('放到空槽') >= 0)) throw new Error('中栏不应再出现重复的“放到空槽”按钮');
  if (!(opBar.drops >= 1)) throw new Error('带装备的单位选中后应有可点的空部署槽落点（海贼王出不了解）');
  const opEquip = opBar.btns.find((b) => b.t.indexOf('装备') >= 0);
  if (opEquip) throw new Error('手牌选中后不应再出现装备按钮（装备只能由场上单位发动）');
  if (opBar.hint.indexOf('装备') >= 0) throw new Error('手牌提示不应再引导手牌装备：' + opBar.hint);
  if (opBar.hint.indexOf('空部署槽') < 0) throw new Error('手牌提示应引导点空部署槽：' + opBar.hint);
  await shot3('shot_hybrid_unit.png');

  // 回归（2026-12-17）：装备入口只在场上单位详情弹层，点按钮后进入选目标模式并高亮宿主。
  const eqMode = JSON.parse(await eval3(`(function(){
    const d = window.__sbDebug, S = d.S;
    if (!S || !S.view) return JSON.stringify({ skip: true });
    const saved = { view: S.view, sel: S.sel, cmd: S.cmd, mats: S.mats };
    const probeUnit = (uid, cardId, name, level, atk, hp, kw) => ({ uid:uid, cardId:cardId, name:name, owner:'P1',
      level:level, atk:atk, hp:hp, hpMax:hp, dur:3, kw:kw||{}, tapped:false, sick:true, stunned:false,
      suppress:0, pressure:0, attacksLeft:0, maxAttacks:1, equipCount:0, info:null });
    const fake = JSON.parse(JSON.stringify(S.view));
    fake.phase = 'play'; fake.yourTurn = true;
    fake.me.ap = 3; fake.me.pending = []; fake.me.hand = [];
    fake.me.field = [
      probeUnit('probe_src','u_op_1','新人',1,15,15,{equip:true,equipMinLevel:2,equipAnySide:true}),
      probeUnit('probe_host','u_op_2','超新星',2,25,25,{}),
      null
    ];
    S.view = fake; S.sel = null; S.cmd = null; S.mats = []; d.renderTable();
    const srcCard = document.querySelector('#myField .card[data-uid="probe_src"]');
    if (srcCard) srcCard.click();
    const btn = [...document.querySelectorAll('#infoRail .btn')].find((b) => b.textContent.indexOf('装备到') >= 0);
    const hasBtn = !!btn;
    if (btn) btn.click();
    const res = {
      hasBtn: hasBtn,
      sel: S.sel ? S.sel.type : null,
      targetable: document.querySelectorAll('#myField .card.targetable').length,
      hint: document.getElementById('hintBar').textContent
    };
    S.view = saved.view; S.sel = saved.sel; S.cmd = saved.cmd; S.mats = saved.mats; d.renderTable();
    return JSON.stringify(res);
  })()`));
  console.log('场上装备模式回归', eqMode);
  if (!eqMode.skip) {
    if (!eqMode.hasBtn) throw new Error('场上带装备能力的单位详情里应有“装备到…”按钮');
    if (eqMode.sel !== 'equipUnit') throw new Error('点“装备到…”后应进入选目标模式，实际 ' + eqMode.sel);
    if (eqMode.targetable !== 1) throw new Error('装备模式下应只高亮符合条件的宿主，实际 ' + eqMode.targetable);
    if (eqMode.hint.indexOf('装备') < 0) throw new Error('提示条没有说明装备目标：' + eqMode.hint);
  }

  ctx.ws3 = ws3;
  ctx.eval3 = eval3;
  ctx.shot3 = shot3;
  ctx.tgtSolo = tgtSolo;
  ctx.opOldCid = opOldCid;
}

module.exports = { run };
