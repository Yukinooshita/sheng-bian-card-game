'use strict';
const { WS, PORT, sleep, makeEval, makeShot, openTarget } = require('../cdp_lib');

/** 观战：另开标签页输入房间码，确认看不到手牌与操作按钮。 */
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
  const spec = await eval2(`(function(){
    const chip=document.getElementById('turnChip').textContent;
    const note=document.getElementById('myHand').textContent.trim().slice(0,30);
    const btns=[...document.querySelectorAll('#midActions .btn')].map(b=>b.textContent);
    const cards=document.querySelectorAll('#myHand .card').length;
    return JSON.stringify({chip:chip,note:note,btns:btns,handCards:cards});
  })()`);
  console.log('观战页状态', spec);
  const specObj = JSON.parse(spec);
  if (specObj.chip.indexOf('观战') < 0) throw new Error('观战页标题不对：' + specObj.chip);
  if (specObj.btns.some((t) => t.indexOf('战报') !== 0)) throw new Error('观战页不该有操作按钮，实际 ' + JSON.stringify(specObj.btns));
  if (specObj.btns.length !== 1) throw new Error('观战页中栏应只有战报按钮，实际 ' + JSON.stringify(specObj.btns));
  if (specObj.handCards !== 0) throw new Error('观战页不该看到手牌');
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
