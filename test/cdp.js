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
const PORT = Number(process.env.PORT || 8080);
const DBG = 9222;
const PROFILE = path.join(__dirname, 'edge_profile');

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

    // 清掉上次运行残留的登录态与房间，避免自动重连旧房间导致“创建房间”被忽略
    await evalJs(`localStorage.removeItem('sb_token'); localStorage.removeItem('sb_room'); location.reload();`);
    await sleep(900);
    ready = false;
    for (let i = 0; i < 24 && !ready; i++) {
      try { ready = await evalJs(`!!(window.__sbDebug && window.__sbDebug.S && Object.keys(window.__sbDebug.S.cards).length > 0)`); } catch (e) { /* ignore */ }
      if (!ready) await sleep(300);
    }
    if (!ready) throw new Error('清理登录态后页面没有就绪');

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

    // 4.5 手牌堆叠：默认每张压住左边那张，只露出等级；最右一张完整可见
    const stackInfo = JSON.parse(await evalJs(`(function(){
      const wrap=document.getElementById('myHand');
      const cards=[...wrap.querySelectorAll('.card')];
      const rects=cards.map(c=>c.getBoundingClientRect());
      const vis=(c)=>{const n=c.querySelector('.c-name');return n?getComputedStyle(n).visibility:'missing';};
      return JSON.stringify({
        stacked: wrap.classList.contains('stacked'),
        n: cards.length,
        step: rects.length>1?Math.round(rects[1].left-rects[0].left):0,
        width: rects.length?Math.round(rects[0].width):0,
        coveredHidden: cards.slice(0,-1).every(c=>vis(c)==='hidden'),
        lastVisible: cards.length?vis(cards[cards.length-1])==='visible':false
      });
    })()`));
    console.log('手牌堆叠', stackInfo);
    if (!stackInfo.stacked) throw new Error('对局中手牌应默认堆叠');
    if (stackInfo.n > 1 && !(stackInfo.step > 0 && stackInfo.step < stackInfo.width)) throw new Error('手牌没有互相叠住：step=' + stackInfo.step);
    if (!stackInfo.coveredHidden) throw new Error('被压住的手牌应只露出等级');
    if (!stackInfo.lastVisible) throw new Error('最右一张手牌没有被压住，应完整可见');

    // 4.6 桌面悬停：把右侧整块推开、牌本身不动、不选中；移开鼠标恢复堆叠
    const hoverProbe = JSON.parse(await evalJs(`(function(){
      const cards=[...document.querySelectorAll('#myHand .card')];
      if(cards.length<2) return JSON.stringify({skip:true});
      const r=cards[0].getBoundingClientRect();
      return JSON.stringify({
        skip:false,
        // 只露出左侧一窄条，鼠标要落在露出的那一块上
        x:Math.round(r.left+15),
        y:Math.round(r.top+r.height/2),
        left:Math.round(r.left)
      });
    })()`));
    if (!hoverProbe.skip) {
      await ws.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hoverProbe.x, y: hoverProbe.y, button: 'none' });
      await sleep(350);
      const hoverInfo = JSON.parse(await evalJs(`(function(){
        const wrap=document.getElementById('myHand');
        const cards=[...wrap.querySelectorAll('.card')];
        const a=cards[0].getBoundingClientRect(), b=cards[1].getBoundingClientRect();
        return JSON.stringify({
          fine: matchMedia('(hover: hover) and (pointer: fine)').matches,
          left: Math.round(a.left),
          gap: Math.round(b.left-a.right),
          sel: wrap.querySelectorAll('.card.selected').length,
          face: getComputedStyle(cards[0].querySelector('.c-name')).visibility
        });
      })()`));
      console.log('悬停推开', hoverInfo);
      if (hoverInfo.fine) {
        if (hoverInfo.left !== hoverProbe.left) throw new Error('悬停不该移动牌本身：' + hoverInfo.left + ' / ' + hoverProbe.left);
        if (hoverInfo.gap !== 0) throw new Error('悬停时右侧手牌应紧贴推开，gap=' + hoverInfo.gap);
        if (hoverInfo.sel !== 0) throw new Error('悬停不该选中牌');
        if (hoverInfo.face !== 'visible') throw new Error('悬停应露出完整牌面');
      }
      await ws.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none' });
      await sleep(350);
      const backInfo = JSON.parse(await evalJs(`(function(){
        const cards=[...document.querySelectorAll('#myHand .card')];
        const a=cards[0].getBoundingClientRect(), b=cards[1].getBoundingClientRect();
        return JSON.stringify({gap: Math.round(b.left-a.right)});
      })()`));
      console.log('移开鼠标', backInfo);
      if (hoverInfo.fine && backInfo.gap >= 0) throw new Error('移开鼠标后应恢复堆叠，gap=' + backInfo.gap);
    }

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
    // 5.5 选中的牌：手牌继续堆叠，只有这张把右侧推开、整张露出，上移 8px，详情条弹出
    const openInfo = JSON.parse(await evalJs(`(function(){
      const wrap=document.getElementById('myHand');
      const cards=[...wrap.querySelectorAll('.card')];
      const sel=wrap.querySelector('.card.selected');
      if(!sel) return JSON.stringify({selected:false});
      const i=cards.indexOf(sel);
      const rect=sel.getBoundingClientRect();
      const next=cards[i+1]?cards[i+1].getBoundingClientRect():null;
      return JSON.stringify({
        selected: true,
        stacked: wrap.classList.contains('stacked'),
        open: sel.classList.contains('open'),
        face: getComputedStyle(sel.querySelector('.c-name')).visibility,
        transform: getComputedStyle(sel).transform,
        border: getComputedStyle(sel).borderTopColor,
        gap: next?Math.round(next.left-rect.right):0
      });
    })()`));
    console.log('选中表现', openInfo);
    if (!openInfo.selected) throw new Error('点手牌没有选中');
    if (!openInfo.stacked) throw new Error('选中后手牌应继续保持堆叠');
    if (!openInfo.open) throw new Error('选中的手牌应标记为点开（右侧整块推开）');
    if (openInfo.face !== 'visible') throw new Error('选中的手牌应完整显示牌面');
    if (openInfo.transform.indexOf('-8') < 0) throw new Error('选中应只上移 8px，实际 transform=' + openInfo.transform);
    if (openInfo.gap !== 0) throw new Error('点开的牌与右侧手牌之间不应有间隙，实际 ' + openInfo.gap);
    await shot('shot_card_detail.png');

    // 5.5b 详情条 × = 取消选中并恢复堆叠
    await evalJs(`document.querySelector('.cd-close').click()`);
    await sleep(300);
    const collapsed = JSON.parse(await evalJs(`(function(){
      const wrap=document.getElementById('myHand');
      return JSON.stringify({
        stacked: wrap.classList.contains('stacked'),
        hidden: document.getElementById('cardDetail').classList.contains('hidden'),
        sel: wrap.querySelectorAll('.card.selected').length,
        open: wrap.querySelectorAll('.card.open').length
      });
    })()`));
    console.log('收起说明', collapsed);
    if (!collapsed.stacked) throw new Error('取消选中后手牌应保持堆叠');
    if (!collapsed.hidden) throw new Error('收起说明后详情条应隐藏');
    if (collapsed.sel !== 0 || collapsed.open !== 0) throw new Error('详情条 × 应取消选中并恢复堆叠');

    // 5.5c 基础操作一次只能选一张：已选中时点另一张，只推开看清 + 提示选择已满
    const capIdx = JSON.parse(await evalJs(`(function(){
      const ok=[...document.querySelectorAll('#myHand .card')].filter((c)=>{
        const lv=c.querySelector('.c-lv');
        return lv && lv.textContent.trim() && !c.classList.contains('cmd');
      });
      return JSON.stringify({a: ok[0]?ok[0].dataset.hand:null, b: ok[1]?ok[1].dataset.hand:null});
    })()`));
    if (capIdx.a != null && capIdx.b != null) {
      await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.a}') c.click(); })`);
      await sleep(250);
      await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.b}') c.click(); })`);
      await sleep(250);
      const capInfo = JSON.parse(await evalJs(`(function(){
        const wrap=document.getElementById('myHand');
        const sel=wrap.querySelectorAll('.card.selected');
        let b=null;
        wrap.querySelectorAll('.card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.b}') b=c; });
        return JSON.stringify({
          selCount: sel.length,
          selHand: sel.length?sel[0].dataset.hand:null,
          bOpen: !!(b && b.classList.contains('open')),
          bSel: !!(b && b.classList.contains('selected')),
          toast: document.getElementById('toast').textContent
        });
      })()`));
      console.log('选择上限', capInfo);
      if (capInfo.selCount !== 1) throw new Error('基础操作只允许选中一张，实际 ' + capInfo.selCount);
      if (capInfo.selHand !== String(capIdx.a)) throw new Error('已选中的那张被换掉了：' + capInfo.selHand);
      if (capInfo.bSel) throw new Error('选择已满时不该再选中另一张');
      if (!capInfo.bOpen) throw new Error('选择已满时点另一张应把它推开看清');
      if (capInfo.toast.indexOf('选择已满') < 0) throw new Error('选择已满时应提示，实际：' + capInfo.toast);

      // 5.5d 再点同一张 = 取消选中
      await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.a}') c.click(); })`);
      await sleep(250);
      const tog = JSON.parse(await evalJs(`(function(){
        const wrap=document.getElementById('myHand');
        return JSON.stringify({
          sel: wrap.querySelectorAll('.card.selected').length,
          open: wrap.querySelectorAll('.card.open').length,
          detailHidden: document.getElementById('cardDetail').classList.contains('hidden')
        });
      })()`));
      console.log('再点取消', tog);
      if (tog.sel !== 0 || tog.open !== 0) throw new Error('再点同一张应取消选中并恢复堆叠');
      if (!tog.detailHidden) throw new Error('取消选中后详情条应收起');
    }

    // 5.5e 指令牌：选中后出现「打出」按钮，Esc 取消整个选择
    const cmdInfo = JSON.parse(await evalJs(`(function(){
      const d=window.__sbDebug;
      d.S.view.me.ap=3;
      // 固定塞一张无目标的指令牌，专门验「打出」按钮这条路径（起手随机的指令可能要选目标，会选不中）
      if(d.S.view.me.hand && d.S.view.me.hand.length){
        d.S.view.me.hand[0]={cid:'c_gak_1', uses:0};
      }
      d.renderTable();
      const c=document.querySelector('#myHand .card.cmd');
      if(!c) return JSON.stringify({skip:true});
      c.click();
      const again=document.querySelector('#myHand .card.cmd');
      const btns=[...document.querySelectorAll('#midActions .btn')].map((b)=>b.textContent);
      return JSON.stringify({
        skip:false,
        selType: d.S.sel && d.S.sel.type,
        open: !!(again && again.classList.contains('open')),
        btns: btns
      });
    })()`));
    console.log('指令打出按钮', cmdInfo);
    if (!cmdInfo.skip) {
      if (cmdInfo.selType !== 'cmd') throw new Error('点指令牌应选中，实际 ' + cmdInfo.selType);
      if (!cmdInfo.open) throw new Error('选中的指令牌应把右侧推开');
      if (!cmdInfo.btns.some((t) => t.indexOf('打出') >= 0)) throw new Error('选中指令后应出现「打出」按钮：' + JSON.stringify(cmdInfo.btns));
      await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
      await sleep(200);
      const escSel = await evalJs(`window.__sbDebug.S.sel`);
      if (escSel) throw new Error('Esc 应取消选中');
      const escBtns = await evalJs(`document.querySelectorAll('#midActions .btn').length`);
      console.log('Esc 后按钮数', escBtns);
    }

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
    await eval2(`localStorage.removeItem('sb_token'); localStorage.removeItem('sb_room'); location.reload();`);
    await sleep(1200);
    ready2 = false;
    for (let i = 0; i < 24 && !ready2; i++) {
      try { ready2 = await eval2(`!!document.getElementById('watchBtn')`); } catch (e) { /* ignore */ }
      if (!ready2) await sleep(300);
    }
    if (!ready2) throw new Error('观战页刷新后没就绪');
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
    await eval3(`localStorage.removeItem('sb_token'); localStorage.removeItem('sb_room'); location.reload();`);
    await sleep(1200);
    let ready3 = false;
    for (let i = 0; i < 24 && !ready3; i++) {
      try { ready3 = await eval3(`!!document.getElementById('soloBtn')`); } catch (e) { /* ignore */ }
      if (!ready3) await sleep(300);
    }
    if (!ready3) throw new Error('单机页没有就绪');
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
      return JSON.stringify({btns:btns, hint:document.getElementById('hintBar').textContent});
    })()`));
    console.log('装备型单位选中后', opBar);
    const opDeploy = opBar.btns.find((b) => b.t.indexOf('放到空槽') >= 0);
    if (!opDeploy) throw new Error('带装备的单位选中后没有“放到空槽”按钮（海贼王出不了解）');
    if (opDeploy.dis) throw new Error('带装备的单位“放到空槽”按钮不应禁用');
    const opEquip = opBar.btns.find((b) => b.t.indexOf('装备') >= 0);
    if (opEquip) throw new Error('手牌选中后不应再出现装备按钮（装备只能由场上单位发动）');
    if (opBar.hint.indexOf('装备') >= 0) throw new Error('手牌提示不应再引导手牌装备：' + opBar.hint);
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
        probeUnit('probe_src','u_op_1','新人',1,15,15,{equip:true,equipMinLevel:2}),
        probeUnit('probe_host','u_op_2','超新星',2,25,25,{}),
        null
      ];
      S.view = fake; S.sel = null; S.cmd = null; S.mats = []; d.renderTable();
      const srcCard = document.querySelector('#myField .card[data-uid="probe_src"]');
      if (srcCard) srcCard.click();
      const btn = [...document.querySelectorAll('#unitFloat .btn')].find((b) => b.textContent.indexOf('装备到己方单位') >= 0);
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
      if (!eqMode.hasBtn) throw new Error('场上带装备能力的单位详情里应有“装备到己方单位”按钮');
      if (eqMode.sel !== 'equipUnit') throw new Error('点“装备到己方单位”后应进入选目标模式，实际 ' + eqMode.sel);
      if (eqMode.targetable !== 1) throw new Error('装备模式下应只高亮符合条件的宿主，实际 ' + eqMode.targetable);
      if (eqMode.hint.indexOf('装备') < 0) throw new Error('提示条没有说明装备目标：' + eqMode.hint);
    }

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
        mk('probe_done', unitCid, 'P1', { attacksLeft: 0, sick: true, stunned: true, suppress: 1, equipCount: 2, maxAttacks: 2, dmg: 5, dur: 1 }),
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
      if (floatMode.staticInfo.kwText.indexOf('迅捷') < 0) throw new Error('场上卡应保留当前关键词，实际 ' + floatMode.staticInfo.kwText);
      if (!(floatMode.staticInfo.textLen > 0)) throw new Error('场上卡应保留卡面文字');
      if (floatMode.staticInfo.devDur !== '耐 2' || floatMode.staticInfo.devTopDur !== '耐 2') throw new Error('装置卡应保留当前耐久，实际 ' + JSON.stringify(floatMode.staticInfo));
      // 点能攻击的己方单位：同时进入攻击选择并弹出悬浮窗
      if (floatMode.attackInfo.sel !== 'attack' || floatMode.attackInfo.selUid !== 'probe_ready') throw new Error('点能攻击的单位应进入攻击选择，实际 ' + JSON.stringify(floatMode.attackInfo));
      if (!floatMode.attackInfo.visible) throw new Error('点能攻击的单位应同时弹出悬浮窗');
      if (!floatMode.attackInfo.overlayHidden) throw new Error('悬浮窗不应打开遮罩 #overlay');
      if (floatMode.attackInfo.note !== 0) throw new Error('悬浮窗不应出现“本回合不能攻击”提示');
      if (floatMode.attackInfo.attackingNote.indexOf('正在选目标') < 0) throw new Error('正在选攻击目标时应显示说明，实际 ' + floatMode.attackInfo.attackingNote);
      if (floatMode.attackInfo.attackBtns !== 0) throw new Error('单位正在被选为攻击者时不应再显示攻击按钮');
      if (floatMode.attackInfo.tags.indexOf('迅捷') < 0) throw new Error('悬浮窗缺少状态标签：' + floatMode.attackInfo.tags);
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
    // 清掉临时状态
    await eval3(`(function(){ const d=window.__sbDebug; d.S.view.me.pending=[]; d.renderTable(); })()`);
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

    await ws.call('Target.closeTarget', { targetId: tgtSolo.targetId });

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


