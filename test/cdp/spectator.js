'use strict';
const { WS, PORT, sleep, makeEval, makeShot, openTarget } = require('../cdp_lib');

/** 观战：另开标签页输入房间码，确认上下手牌带全是牌背、中线只有战报按钮、点单位只能只读查看。 */
async function run(ctx) {
  const { ws, code } = ctx;

  // 7. 观战：另开一个标签页，只看不打
  const { page: specPage } = await openTarget(ws, '观战标签页');
  const ws2 = new WS();
  await ws2.connect(specPage.webSocketDebuggerUrl);
  await ws2.call('Runtime.enable');
  await ws2.call('Page.enable');
  const eval2 = makeEval(ws2, '观战页');
  // 同一个浏览器配置里 localStorage 存着房主自己的 token；
  // 先在 /health（同源、不加载前端脚本）清掉，再进正式页面，避免新标签页抢先以房主身份自动重连。
  await ws2.call('Page.navigate', { url: 'http://localhost:' + PORT + '/health' });
  await sleep(400);
  await eval2(`localStorage.removeItem('sb_token'); localStorage.removeItem('sb_room');`);
  await ws2.call('Page.navigate', { url: 'http://localhost:' + PORT + '/' });
  await sleep(1200);
  let ready2 = false;
  for (let i = 0; i < 24 && !ready2; i++) {
    try { ready2 = await eval2(`!!document.getElementById('watchBtn')`); } catch (e) { /* ignore */ }
    if (!ready2) await sleep(300);
  }
  if (!ready2) throw new Error('观战页没有就绪');
  await eval2(`document.getElementById('codeInput').value='${code}';document.getElementById('watchBtn').click();`);
  await sleep(1100);
  const spec = JSON.parse(await eval2(`(function(){
    const S=window.__sbDebug.S, v=S.view;
    const backs=(sel)=>{const el=document.querySelector(sel); if(!el) return {n:0,back:0,name:0,text:0};
      return {n:el.querySelectorAll('.card').length, back:el.querySelectorAll('.card.back').length,
        name:el.querySelectorAll('.c-name').length, text:el.querySelectorAll('.c-text').length};};
    return JSON.stringify({
      chip:document.getElementById('turnChip').textContent,
      btns:[...document.querySelectorAll('#midActions .btn')].map(b=>b.textContent),
      midBtns:[...document.querySelectorAll('.mid-bar .btn')].map(b=>b.textContent),
      my:backs('#myHand'), foe:backs('#foeHandBacks'),
      myCount:v? (v.me&&v.me.handCount):-1, foeCount:v? (v.foe&&v.foe.handCount):-1,
      hasFoeHandChip:!!document.getElementById('foeHand'),
      deckInfoHidden:document.getElementById('deckInfoBtn').classList.contains('hidden')
    });
  })()`));
  console.log('观战页状态', JSON.stringify(spec));
  if (spec.chip.indexOf('观战') < 0) throw new Error('观战页标题不对：' + spec.chip);
  if (spec.btns.length !== 1 || spec.midBtns.length !== 1) throw new Error('观战页中线应只有战报按钮，实际 ' + JSON.stringify(spec.midBtns));
  if (spec.btns.some((t) => t.indexOf('战报') !== 0)) throw new Error('观战页不该有操作按钮，实际 ' + JSON.stringify(spec.btns));
  if (!spec.deckInfoHidden) throw new Error('观战页顶栏应隐藏“卡组说明”');
  if (spec.hasFoeHandChip) throw new Error('不应再存在 #foeHand 数字 chip');
  // 双向手牌带都只画牌背：数量 = 各自 handCount，且不露牌名 / 牌面文字
  if (!(spec.myCount > 0 && spec.foeCount > 0)) throw new Error('观战双方 handCount 应有值：' + spec.myCount + ' / ' + spec.foeCount);
  if (spec.my.n !== spec.myCount || spec.my.back !== spec.myCount) throw new Error('观战 #myHand 牌背数应等于 me.handCount：' + JSON.stringify(spec.my) + ' / ' + spec.myCount);
  if (spec.foe.n !== spec.foeCount || spec.foe.back !== spec.foeCount) throw new Error('观战 #foeHandBacks 牌背数应等于 foe.handCount：' + JSON.stringify(spec.foe) + ' / ' + spec.foeCount);
  if (spec.my.name || spec.my.text || spec.foe.name || spec.foe.text) throw new Error('观战手牌带不应露出牌名 / 牌面文字：' + JSON.stringify({ my: spec.my, foe: spec.foe }));

  // 点单位：信息栏只读显示详情，没有任何操作按钮
  const specUnit = JSON.parse(await eval2(`(function(){
    const card=document.querySelector('#myField .card') || document.querySelector('#foeField .card');
    if(!card) return JSON.stringify({skip:true});
    card.click();
    const rail=document.getElementById('infoRail');
    return JSON.stringify({skip:false,
      unit:!!rail.querySelector('.uf-title'),
      title:(rail.querySelector('.uf-title')||{textContent:''}).textContent,
      btns:[...rail.querySelectorAll('.btn')].map(b=>b.textContent.trim())});
  })()`));
  console.log('观战点单位', JSON.stringify(specUnit));
  if (specUnit.skip) throw new Error('观战牌桌上应有单位可点');
  if (!specUnit.unit) throw new Error('观战点单位应在信息栏显示只读详情');
  if (specUnit.btns.length !== 1 || specUnit.btns[0] !== '关闭') throw new Error('观战信息栏只读，不应出现操作按钮：' + JSON.stringify(specUnit.btns));

  // 观战者也能用中栏按钮展开/收起战报
  await eval2(`document.getElementById('logToggleBtn').click()`);
  await sleep(200);
  const specLogOpen = await eval2(`!document.getElementById('logPanel').classList.contains('hidden')`);
  if (!specLogOpen) throw new Error('观战页点「战报」应展开战报');
  await eval2(`document.getElementById('logToggleBtn').click()`);
  await sleep(200);
  const specLogClosed = await eval2(`document.getElementById('logPanel').classList.contains('hidden')`);
  if (!specLogClosed) throw new Error('观战页再点应能收起战报');
  const shot2 = makeShot(ws2);
  await shot2('shot_spec_table.png');
}

module.exports = { run };
