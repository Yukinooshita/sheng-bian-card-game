'use strict';
/**
 * 用无头 Edge + CDP 真跑一局，截牌桌图，顺便抓前端异常。
 * 用法： node test/cdp.js
 */
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
// 自己起服务器，不复用 8080：那上面常常是用户自己开着的另一份拷贝，
// 测到的就是别的版本的代码。调试端口与 profile 也每轮独立——上一轮没退
// 干净的 Edge 占着 9222 时，截图会莫名其妙超时。
const PORT = 8098;
const DBG = 9210 + (process.pid % 90);
const PROFILE = path.join(__dirname, 'edge_profile_' + process.pid);

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

class WS {
  constructor() { this.buf = Buffer.alloc(0); this.handlers = []; this.id = 0; }
  connect(wsUrl) {
    return new Promise((resolve, reject) => {
      const u = new URL(wsUrl);
      const sock = net.connect(Number(u.port), u.hostname, () => {
        const key = crypto.randomBytes(16).toString('base64');
        sock.write(`GET ${u.pathname} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
      });
      this.sock = sock;
      let ok = false;
      sock.on('data', (chunk) => {
        if (!ok) {
          const s = chunk.toString('utf8');
          if (s.indexOf('101') < 0) { reject(new Error('CDP 握手失败')); return; }
          ok = true;
          this.buf = Buffer.concat([this.buf, chunk.slice(s.indexOf('\r\n\r\n') + 4)]);
          resolve();
          this.pump();
          return;
        }
        this.buf = Buffer.concat([this.buf, chunk]);
        this.pump();
      });
      sock.on('error', reject);
    });
  }
  pump() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = this.buf.readUInt32BE(6); off = 10; }
      if (this.buf.length < off + len) return;
      const payload = Buffer.from(this.buf.slice(off, off + len));
      this.buf = this.buf.slice(off + len);
      let msg; try { msg = JSON.parse(payload.toString('utf8')); } catch (e) { continue; }
      this.handlers.forEach((h) => h(msg));
    }
  }
  send(obj) {
    const p = Buffer.from(JSON.stringify(obj), 'utf8');
    let head;
    if (p.length < 126) head = Buffer.from([0x81, 0x80 | p.length]);
    else { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 0x80 | 126; head.writeUInt16BE(p.length, 2); }
    const mask = crypto.randomBytes(4);
    const m = Buffer.alloc(p.length);
    for (let i = 0; i < p.length; i++) m[i] = p[i] ^ mask[i % 4];
    this.sock.write(Buffer.concat([head, mask, m]));
  }
  on(fn) { this.handlers.push(fn); }
  call(method, params) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP 超时: ' + method)), 8000);
      const h = (msg) => {
        if (msg.id === id) {
          clearTimeout(timer);
          this.handlers = this.handlers.filter((x) => x !== h);
          if (msg.error) reject(new Error(method + ': ' + JSON.stringify(msg.error)));
          else resolve(msg.result);
        }
      };
      this.on(h);
      this.send({ id, method, params: params || {} });
    });
  }
}

// 参与对局的普通玩家（Node 端）
class Player {
  constructor() { this.buf = Buffer.alloc(0); this.msgs = []; this.waiters = []; }
  connect() {
    return new Promise((resolve, reject) => {
      const sock = net.connect(PORT, '127.0.0.1', () => {
        const key = crypto.randomBytes(16).toString('base64');
        sock.write(`GET / HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
      });
      this.sock = sock;
      let ok = false;
      sock.on('data', (chunk) => {
        if (!ok) {
          const s = chunk.toString('utf8');
          if (s.indexOf('101') < 0) { reject(new Error('握手失败')); return; }
          ok = true;
          this.buf = Buffer.concat([this.buf, chunk.slice(s.indexOf('\r\n\r\n') + 4)]);
          resolve(); this.pump(); return;
        }
        this.buf = Buffer.concat([this.buf, chunk]); this.pump();
      });
      sock.on('error', reject);
    });
  }
  pump() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = this.buf.readUInt32BE(6); off = 10; }
      if (this.buf.length < off + len) return;
      const payload = this.buf.slice(off, off + len);
      this.buf = this.buf.slice(off + len);
      let msg; try { msg = JSON.parse(payload.toString('utf8')); } catch (e) { continue; }
      const i = this.waiters.findIndex((w) => w.pred(msg));
      if (i >= 0) { const w = this.waiters.splice(i, 1)[0]; clearTimeout(w.timer); w.resolve(msg); }
      else this.msgs.push(msg);
    }
  }
  send(o) {
    const p = Buffer.from(JSON.stringify(o), 'utf8');
    let head;
    if (p.length < 126) head = Buffer.from([0x81, 0x80 | p.length]);
    else { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 0x80 | 126; head.writeUInt16BE(p.length, 2); }
    const mask = crypto.randomBytes(4); const m = Buffer.alloc(p.length);
    for (let i = 0; i < p.length; i++) m[i] = p[i] ^ mask[i % 4];
    this.sock.write(Buffer.concat([head, mask, m]));
  }
  wait(pred, label, timeout = 4000) {
    const hit = this.msgs.findIndex(pred);
    if (hit >= 0) return Promise.resolve(this.msgs.splice(hit, 1)[0]);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      w.timer = setTimeout(() => { this.waiters = this.waiters.filter((x) => x !== w); reject(new Error('等待超时：' + label)); }, timeout);
      this.waiters.push(w);
    });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn(process.execPath, ['server.js', String(PORT)], {
    cwd: path.join(__dirname, '..'),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stderr.on('data', (d) => console.error('SERVER ERR', d.toString()));
  await sleep(900);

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

    const errors = [];
    ws.on((m) => {
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
      }
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
    });

    const evalJs = async (expr) => {
      const r = await ws.call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('页面脚本出错：' + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };

    const shot = async (name) => {
      const r = await ws.call('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(__dirname, name), Buffer.from(r.data, 'base64'));
      return name;
    };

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

    // 0.5 大厅“卡组一览”：不进房间也能翻 27 套
    await evalJs(`document.getElementById('catalogBtn').click()`);
    await sleep(350);
    const catRows = await evalJs(`document.querySelectorAll('.cat-row').length`);
    if (catRows !== 27) throw new Error('卡组一览应有 27 套，实际 ' + catRows);
    await shot('shot_catalog.png');
    await evalJs(`document.querySelector('#overlayCard .row .btn').click()`);
    await sleep(200);

    // 1. 浏览器创建房间
    await evalJs(`document.getElementById('nameInput').value='浏览器玩家';document.getElementById('createBtn').click();`);
    await sleep(800);
    const code = await evalJs(`document.getElementById('roomCode').textContent`);
    if (!code || code.length !== 4) throw new Error('房间码没出来：' + code);
    console.log('房间码', code);

    // 1.5 卡组列表：27 套，全部转正后不再有“实验”标签
    await sleep(500);
    const deckListInfo = JSON.parse(await evalJs(`(function(){
      const sep=document.querySelector('.deck-sep');
      const tags=document.querySelectorAll('#deckList .d-tag').length;
      return JSON.stringify({decks:document.querySelectorAll('.deck').length, sep: sep?sep.textContent:'', tags:tags});
    })()`));
    console.log('卡组列表', deckListInfo);
    if (deckListInfo.decks !== 27) throw new Error('卡组数量应为 27，实际 ' + deckListInfo.decks);
    if (deckListInfo.tags !== 0) throw new Error('全部转正后不应再有实验标签，实际 ' + deckListInfo.tags);
    // 搜索：搜“轻音”应只剩 1 套
    const searchHit = JSON.parse(await evalJs(`(function(){
      const s=document.getElementById('deckSearch');
      s.value='轻音'; s.dispatchEvent(new Event('input',{bubbles:true}));
      return JSON.stringify({n:document.querySelectorAll('.deck').length});
    })()`));
    if (searchHit.n !== 1) throw new Error('搜索“轻音”应只剩 1 套，实际 ' + searchHit.n);
    await evalJs(`(function(){
      const s=document.getElementById('deckSearch');
      s.value=''; s.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await sleep(200);
    await evalJs(`window.scrollTo(0,0)`);

    // 1.6 异地联机两个便利点：房间面板有「复制邀请链接」、顶栏在显示延迟
    let rttText = '';
    for (let i = 0; i < 30 && !/^\d+ms$/.test(rttText); i++) {
      rttText = await evalJs(`document.getElementById('rttLabel').textContent`);
      if (!/^\d+ms$/.test(rttText)) await sleep(200);
    }
    if (!/^\d+ms$/.test(rttText)) throw new Error('顶栏没有显示延迟，实际 ' + JSON.stringify(rttText));
    const shareVisible = await evalJs(`(function(){
      const b=document.getElementById('shareBtn');
      return !!b && b.getBoundingClientRect().height > 0 && !b.classList.contains('hidden');
    })()`);
    if (!shareVisible) throw new Error('房间面板没有「复制邀请链接」按钮');
    await evalJs(`document.getElementById('shareBtn').click();`);
    await sleep(400);
    const shareToast = await evalJs(`document.getElementById('toast').textContent`);
    if (String(shareToast).indexOf('/r/') < 0) throw new Error('点了复制邀请链接但没给出链接：' + shareToast);
    console.log('延迟', rttText, '｜邀请提示', String(shareToast).slice(0, 50));

    // 2. Node 玩家加入
    const p = new Player();
    await p.connect();
    p.send({ t: 'hello', token: '' });
    const hello = await p.wait((m) => m.t === 'hello', 'hello');
    p.send({ t: 'join', code, name: 'Node玩家' });
    await p.wait((m) => m.t === 'joined', 'joined');
    p.send({ t: 'setDeck', deckId: 'madoka' });
    await sleep(400);

    // 3. 浏览器选卡组并准备
    await evalJs(`document.querySelector('.deck[data-deck="gakkou"]').click();`);
    await sleep(500);
    await evalJs(`document.getElementById('readyBtn').click();`);
    await sleep(300);
    p.send({ t: 'ready', ready: true });

    const sv = await p.wait((m) => m.t === 'state', '开局');
    console.log('开局阶段', sv.view.phase, '先手', sv.view.first);

    const waitFor = async (expr, label, ms = 6000) => {
      for (let i = 0; i < ms / 200; i++) {
        try { if (await evalJs(expr)) return true; } catch (e) { /* 页面重载中 */ }
        await sleep(200);
      }
      throw new Error('等待页面元素超时：' + label);
    };

    // 4. 双方换牌
    await waitFor(`!!document.querySelector('#midActions .btn.primary')`, '换牌确认按钮');
    await evalJs(`document.querySelector('#midActions .btn.primary').click();`);
    p.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
    const play = await p.wait((m) => m.t === 'state' && m.view.phase === 'play', '进入对局');
    await sleep(500);
    await shot('shot_table_play.png');

    // 5. 如果先手是 Node，先出一张牌；再让浏览器部署
    if (play.view.active === 'P2') {
      const idx = play.view.me.hand.findIndex((c) => hello.cards[c.cid].type === 'unit' && hello.cards[c.cid].level === 1);
      if (idx >= 0) p.send({ t: 'action', action: { type: 'deploy', hand: idx, slot: 0 } });
      await sleep(400);
      p.send({ t: 'action', action: { type: 'endTurn' } });
      await sleep(600);
    }

    await waitFor(`document.querySelectorAll('#myHand .card').length>0`, '手牌出现');
    await evalJs(`
      const c=[...document.querySelectorAll('#myHand .card')].find(el=>{
        const lv=el.querySelector('.c-lv'); return lv && lv.textContent.trim()==='Ⅰ';
      });
      if(c) c.click();
    `);
    await sleep(250);
    await evalJs(`const s=document.querySelector('#myField .slot.drop'); if(s) s.click();`);
    await sleep(700);
    await shot('shot_table_deploy.png');

    // 5.5 选中一张手牌 → 卡牌详情条必须展示完整说明（不能被 line-clamp 截断）
    const selName = await evalJs(`
      (function(){
        const c=[...document.querySelectorAll('#myHand .card')].find(el=>{
          const lv=el.querySelector('.c-lv');
          return lv && lv.textContent.trim() && !el.classList.contains('cmd');
        });
        if(!c) return '';
        c.click();
        return c.querySelector('.c-name').textContent;
      })()
    `);
    if (!selName) throw new Error('手牌里没有可选单位');
    await sleep(300);
    const det = JSON.parse(await evalJs(`(function(){
      const box=document.getElementById('cardDetail');
      const tx=box.querySelector('.cd-text');
      return JSON.stringify({
        hidden: box.classList.contains('hidden'),
        name: (box.querySelector('.cd-name')||{textContent:''}).textContent,
        act: (box.querySelector('.cd-act')||{textContent:''}).textContent,
        kwRows: box.querySelectorAll('.cd-kw-row').length,
        clamp: tx ? getComputedStyle(tx).webkitLineClamp : 'missing',
        clipped: tx ? (tx.scrollHeight > tx.clientHeight + 2) : true,
        textLen: tx ? tx.textContent.length : 0
      });
    })()`));
    console.log('卡牌详情', det);
    if (det.hidden) throw new Error('选中手牌后没有出现卡牌详情条');
    if (det.name !== selName) throw new Error('详情条名称不对：' + det.name + ' / 期望 ' + selName);
    if (det.textLen < 8) throw new Error('详情条没显示说明文字');
    if (det.clamp !== 'none') throw new Error('详情文字仍被截断（line-clamp=' + det.clamp + '）');
    if (!det.act) throw new Error('详情条没有“当前能否打出”的提示');
    await shot('shot_card_detail.png');

    // 5.6 卡组说明弹层：能列出本卡组全部卡牌 + 关键词释义
    await evalJs(`document.getElementById('deckInfoBtn').click();`);
    await sleep(400);
    const deckInfo = JSON.parse(await evalJs(`(function(){
      const ov=document.getElementById('overlay'), box=document.getElementById('overlayCard');
      return JSON.stringify({
        hidden: ov.classList.contains('hidden'),
        wide: ov.classList.contains('wide'),
        title: (box.querySelector('h2')||{textContent:''}).textContent,
        heads: [...box.querySelectorAll('.deck-h')].map(h=>h.textContent),
        rows: box.querySelectorAll('.deck-row').length,
        kwRows: box.querySelectorAll('.cd-kw-row').length
      });
    })()`));
    console.log('卡组说明', deckInfo);
    if (deckInfo.hidden) throw new Error('点“卡组说明”没有打开弹层');
    if (!deckInfo.title) throw new Error('卡组说明没有标题');
    if (deckInfo.rows < 5) throw new Error('卡组说明的卡牌条目太少：' + deckInfo.rows);
    if (deckInfo.kwRows < 1) throw new Error('卡组说明缺少关键词释义');
    await shot('shot_deck_info.png');
    await evalJs(`document.querySelector('#overlayCard .btn.small').click();`);
    await sleep(300);

    const rects = await evalJs(`
      (function(){
        const r=(s)=>{const e=document.querySelector(s); if(!e) return null; const b=e.getBoundingClientRect(); return [Math.round(b.top),Math.round(b.bottom),Math.round(b.height)];};
        return JSON.stringify({table:r('#table'), panel:r('.my-panel'), hand:r('#myHand'), field:r('#myField'), log:r('.log-panel'), viewport:[innerWidth,innerHeight]});
      })()
    `);
    console.log('元素位置', rects);

    // 手机尺寸再看一眼
    await ws.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(600);
    await evalJs(`
      (function(){
        const c=[...document.querySelectorAll('#myHand .card')].find(el=>{
          const lv=el.querySelector('.c-lv');
          return lv && lv.textContent.trim() && !el.classList.contains('cmd');
        });
        if(c) c.click();
      })()
    `);
    await sleep(400);
    await shot('shot_table_mobile.png');
    await ws.call('Emulation.clearDeviceMetricsOverride');

    // 6. 看战报与手牌数
    const handCount = await evalJs(`document.querySelectorAll('#myHand .card').length`);
    const logCount = await evalJs(`document.querySelectorAll('#logList .lg').length`);
    console.log('手牌元素', handCount, '战报条数', logCount);

    // 7. 观战：另开一个标签页，只看不打
    const tgt = await ws.call('Target.createTarget', { url: 'about:blank' });
    let specPage = null;
    for (let i = 0; i < 20 && !specPage; i++) {
      await sleep(250);
      const list = await getJson('http://127.0.0.1:' + DBG + '/json/list');
      specPage = list.find((x) => x.id === tgt.targetId);
    }
    if (!specPage) throw new Error('观战标签页没起来');
    const ws2 = new WS();
    await ws2.connect(specPage.webSocketDebuggerUrl);
    await ws2.call('Runtime.enable');
    await ws2.call('Page.enable');
    const eval2 = async (expr) => {
      const r = await ws2.call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('观战页脚本出错：' + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await ws2.call('Page.navigate', { url: 'http://localhost:' + PORT + '/' });
    await sleep(1200);
    let ready2 = false;
    for (let i = 0; i < 24 && !ready2; i++) {
      try { ready2 = await eval2(`!!document.getElementById('watchBtn')`); } catch (e) { /* ignore */ }
      if (!ready2) await sleep(300);
    }
    if (!ready2) throw new Error('观战页没有就绪');
    // 同一个浏览器配置里 localStorage 存着房主自己的 token，不清掉会被“重连回原座位”
    await eval2(`localStorage.removeItem('sb_token'); localStorage.removeItem('sb_room');`);
    await ws2.call('Page.navigate', { url: 'http://localhost:' + PORT + '/' });
    await sleep(1500);
    ready2 = false;
    for (let i = 0; i < 60 && !ready2; i++) {
      try { ready2 = await eval2(`!!document.getElementById('watchBtn')`); } catch (e) { /* 导航中 */ }
      if (!ready2) await sleep(300);
    }
    if (!ready2) {
      const st = await eval2(`location.href + ' | ' + document.readyState + ' | ' + document.body.innerText.slice(0, 80)`).catch((e) => String(e));
      throw new Error('观战页刷新后没就绪：' + st);
    }
    await eval2(`document.getElementById('codeInput').value='${code}';document.getElementById('watchBtn').click();`);
    await sleep(1100);
    const spec = await eval2(`(function(){
      const chip=document.getElementById('turnChip').textContent;
      const note=document.getElementById('myHand').textContent.trim().slice(0,30);
      const btns=document.querySelectorAll('#midActions .btn').length;
      const cards=document.querySelectorAll('#myHand .card').length;
      return JSON.stringify({chip:chip,note:note,btns:btns,handCards:cards});
    })()`);
    console.log('观战页状态', spec);
    const specObj = JSON.parse(spec);
    if (specObj.chip.indexOf('观战') < 0) throw new Error('观战页标题不对：' + specObj.chip);
    if (specObj.btns !== 0) throw new Error('观战页不该有操作按钮，实际 ' + specObj.btns);
    if (specObj.handCards !== 0) throw new Error('观战页不该看到手牌');
    const shot2 = await ws2.call('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(__dirname, 'shot_spec_table.png'), Buffer.from(shot2.data, 'base64'));

    // 8. 单机（自己打自己）：大厅按钮 → 双卡组选择 → 甲乙轮流换牌 → 牌桌
    const tgtSolo = await ws.call('Target.createTarget', { url: 'about:blank' });
    let soloPage = null;
    for (let i = 0; i < 20 && !soloPage; i++) {
      await sleep(250);
      const list = await getJson('http://127.0.0.1:' + DBG + '/json/list');
      soloPage = list.find((x) => x.id === tgtSolo.targetId);
    }
    if (!soloPage) throw new Error('单机标签页没起来');
    const ws3 = new WS();
    await ws3.connect(soloPage.webSocketDebuggerUrl);
    await ws3.call('Runtime.enable');
    await ws3.call('Page.enable');
    ws3.on((m) => {
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push('[solo] ' + (m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text));
      }
    });
    const eval3 = async (expr) => {
      const r = await ws3.call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('单机页脚本出错：' + JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    await ws3.call('Page.navigate', { url: 'http://localhost:' + PORT + '/' });
    await sleep(1200);
    await eval3(`localStorage.removeItem('sb_token'); localStorage.removeItem('sb_room');`);
    await ws3.call('Page.navigate', { url: 'http://localhost:' + PORT + '/' });
    await sleep(1500);
    let ready3 = false;
    for (let i = 0; i < 60 && !ready3; i++) {
      try { ready3 = await eval3(`!!document.getElementById('soloBtn')`); } catch (e) { /* 导航中 */ }
      if (!ready3) await sleep(300);
    }
    if (!ready3) {
      const st = await eval3(`location.href + ' | ' + document.readyState + ' | ' + document.body.innerText.slice(0, 80)`).catch((e) => String(e));
      throw new Error('单机页没有就绪：' + st);
    }
    const shot3 = async (name) => { const r = await ws3.call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(__dirname, name), Buffer.from(r.data, 'base64')); };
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
      s[0].value='yan'; s[1].value='sen';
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
        label: document.getElementById('roomLabel').textContent,
        me: document.getElementById('myName').textContent,
        foe: document.getElementById('foeName').textContent,
        hand: document.querySelectorAll('#myHand .card').length,
        chip: document.getElementById('turnChip').textContent
      });
    })()`));
    console.log('单机开局', soloInfo);
    if (soloInfo.label.indexOf('单机') < 0) throw new Error('单机模式标题不对：' + soloInfo.label);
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

    // 回归（2026-12-15 反馈）：带“装备”的单位（海贼王「新人」）必须也能放进场，
    // 以前点这张牌只会进装备模式，手上没有 Ⅱ 级单位时整局都出不了牌。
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
      return JSON.stringify({btns:btns, hint:document.getElementById('hintBar').textContent});
    })()`));
    console.log('装备型单位选中后', opBar);
    const opDeploy = opBar.btns.find((b) => b.t.indexOf('放到空槽') >= 0);
    if (!opDeploy) throw new Error('带装备的单位选中后没有“放到空槽”按钮（海贼王出不了解）');
    if (opDeploy.dis) throw new Error('带装备的单位“放到空槽”按钮不应禁用');
    const opEquip = opBar.btns.find((b) => b.t.indexOf('装备') >= 0);
    if (!opEquip) throw new Error('带装备的单位选中后没有“装备”按钮');
    if (opBar.hint.indexOf('装备') < 0) throw new Error('提示里没说明装备这条路：' + opBar.hint);
    await shot3('shot_hybrid_unit.png');
    if (opOldCid) {
      await eval3(`(function(){
        const d=window.__sbDebug; d.S.sel=null; d.S.mats=[]; d.S.cmd=null;
        d.S.view.me.hand[0]={cid:'${opOldCid}'}; d.renderTable();
      })()`);
      await sleep(200);
    }

    // 弃牌选择面板（用调试入口注入一个“要弃 1 张”的选择）
    await eval3(`(function(){
      const d = window.__sbDebug;
      if (!d) return;
      d.S.view.me.pending = [{ kind: 'discard', n: 1, reason: '测试：结束回合弃 1 张' }];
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
    if (pickInfo.cards < 1) throw new Error('选择面板里没有手牌可选');
    if (pickInfo.title.indexOf('弃') < 0) throw new Error('面板标题不对：' + pickInfo.title);
    if (!pickInfo.rule || pickInfo.rule.indexOf('规则') < 0) throw new Error('缺少弃牌规则提示：' + pickInfo.rule);
    await shot3('shot_pick_discard.png');
    // 点第一张牌，确认按钮应可用
    await eval3(`document.querySelector('#pickBody .pick-pill').click()`);
    await sleep(300);
    const afterPick = JSON.parse(await eval3(`(function(){
      const btn = document.querySelector('#pickBody .pick-confirm');
      return JSON.stringify({ tip: document.getElementById('pickTip').textContent, disabled: btn ? btn.disabled : null });
    })()`));
    console.log('选牌后', afterPick);
    if (afterPick.disabled !== false) throw new Error('选够张数后确认按钮应可点');
    // 清掉临时状态
    await eval3(`(function(){ const d=window.__sbDebug; d.S.view.me.pending=[]; d.renderTable(); })()`);
    await sleep(250);

    // 8.5 邀请链接：别人打开 /r/房间码，应自动填好码并提示这是邀请
    await ws3.call('Page.navigate', { url: 'http://localhost:' + PORT + '/r/' + code });
    await sleep(1000);
    for (let i = 0; i < 24; i++) {
      const ok = await eval3(`!!document.getElementById('codeInput')`).catch(() => false);
      if (ok) break;
      await sleep(300);
    }
    const invite = JSON.parse(await eval3(`(function(){
      return JSON.stringify({
        code: document.getElementById('codeInput').value,
        hint: document.querySelector('#lobby .panel .hint').textContent,
        seated: document.getElementById('roomPanel').getBoundingClientRect().height > 0
      });
    })()`));
    console.log('邀请链接落地页', invite);
    if (invite.code !== code) throw new Error('邀请链接没把房间码填好：' + JSON.stringify(invite));
    if (invite.hint.indexOf('邀请') < 0) throw new Error('大厅提示没说明这是邀请：' + invite.hint);
    if (invite.seated) throw new Error('还没加入就把房间面板打开了');
    await shot3('shot_invite.png');
    await ws.call('Target.closeTarget', { targetId: tgtSolo.targetId });

    if (errors.length) {
      console.log('前端异常：\n' + errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('✅ 牌桌渲染与部署交互正常，无前端异常');
    }
  } finally {
    edge.kill();
    server.kill();
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { /* Edge 可能还没退干净 */ }
  }
}

main()
  .then(() => process.exit(process.exitCode || 0))
  .catch((e) => { console.error('❌ ' + e.message); process.exit(1); });


