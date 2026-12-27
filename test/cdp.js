'use strict';
/**
 * 用无头 Edge + CDP 真跑一局，截牌桌图，顺便抓前端异常。
 * 用法： node test/cdp.js
 */
const { spawn } = require('child_process');
const { EDGE, PORT, DBG, PROFILE, getJson, WS, sleep, makeEval, makeShot } = require('./cdp_lib');
const lobbyFlow = require('./cdp/lobby');
const tableFlow = require('./cdp/table');
const spectatorFlow = require('./cdp/spectator');
const soloFlow = require('./cdp/solo');
const floatFlow = require('./cdp/float');
const pickCmdFlow = require('./cdp/pick_cmd');

async function main() {
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--remote-debugging-port=' + DBG,
    '--user-data-dir=' + PROFILE,
    '--window-size=1280,900',
    'http://localhost:' + PORT + '/'
  ], { stdio: 'ignore' });

  try {
    let page = null;
    for (let i = 0; i < 40 && !page; i++) {
      await sleep(250);
      try {
        const list = await getJson('http://127.0.0.1:' + DBG + '/json/list');
        page = list.find((p) => p.type === 'page' && p.url.indexOf('localhost:' + PORT) >= 0);
      } catch (e) { /* 还没起来 */ }
    }
    if (!page) throw new Error('拿不到调试页面');

    const ws = new WS();
    await ws.connect(page.webSocketDebuggerUrl);
    await ws.call('Runtime.enable');
    await ws.call('Page.enable');
    // 收集浏览器日志里的 error（资源 404 / CSS 错误也能抓到）
    await ws.call('Log.enable');
    // 统一按标准横屏 1280×900 起跑；场景里改过视口必须恢复
    await ws.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    const errors = [];
    ws.on((m) => {
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
      }
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
    });

    const evalJs = makeEval(ws, '页面');
    const shot = makeShot(ws);

    await sleep(600);
    // 等页面真正就绪（headless 有时候列表里的页面还没加载完）
    try { await ws.call('Page.navigate', { url: 'http://localhost:' + PORT + '/' }); } catch (e) { /* ignore */ }
    await sleep(900);
    let ready = false;
    for (let i = 0; i < 24 && !ready; i++) {
      try { ready = await evalJs(`!!document.getElementById('nameInput')`); } catch (e) { /* ignore */ }
      if (!ready) await sleep(300);
    }
    if (!ready) throw new Error('页面没有就绪');

    // 清掉上次运行残留的登录态与房间，避免自动重连旧房间导致“创建房间”被忽略
    await evalJs(`localStorage.removeItem('sb_token'); localStorage.removeItem('sb_room'); location.reload();`);
    await sleep(900);
    ready = false;
    for (let i = 0; i < 24 && !ready; i++) {
      try { ready = await evalJs(`!!(window.__sbDebug && window.__sbDebug.S && Object.keys(window.__sbDebug.S.cards).length > 0)`); } catch (e) { /* ignore */ }
      if (!ready) await sleep(300);
    }
    if (!ready) throw new Error('清理登录态后页面没有就绪');

    // 场景间共享的上下文：场景把后续需要的数据写回 ctx，入口按原顺序串起来
    const ctx = {
      ws, evalJs, shot, errors,
      code: '', eval3: null, shot3: null, tgtSolo: null, opOldCid: ''
    };
    await lobbyFlow.run(ctx);
    await tableFlow.run(ctx);
    await spectatorFlow.run(ctx);
    await soloFlow.run(ctx);
    await floatFlow.run(ctx);
    await pickCmdFlow.run(ctx);

    if (ctx.tgtSolo) await ws.call('Target.closeTarget', { targetId: ctx.tgtSolo.targetId });

    if (errors.length) {
      console.log('前端异常：\n' + errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('✅ 牌桌渲染与部署交互正常，无前端异常');
    }
  } finally {
    edge.kill();
  }
}

main()
  .then(() => process.exit(process.exitCode || 0))
  .catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
