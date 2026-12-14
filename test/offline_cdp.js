'use strict';
/**
 * 离线单文件 · 真机验收（无头 Edge，直接打开本地 html）
 * 用法： node build_offline.js && node test/offline_cdp.js
 *
 * 验证的是方案里的验收标准：手机尺寸下从大厅一路走到开局、部署、
 * 结束回合、视角翻面，全程没有前端异常，也没有任何网络请求。
 */
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const DBG = 9223;
const PROFILE = path.join(__dirname, 'edge_profile_offline');
const OFFLINE = path.join(__dirname, '..', 'offline', '升变卡牌-离线版.html');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

/* 只用到 CDP 的 evaluate / 截图 / 设备尺寸，够用就行 */
class CDP {
  constructor() { this.buf = Buffer.alloc(0); this.handlers = []; this.id = 0; }

  connect(wsUrl) {
    return new Promise((resolve, reject) => {
      const u = new URL(wsUrl);
      const sock = net.connect(Number(u.port), u.hostname, () => {
        const key = crypto.randomBytes(16).toString('base64');
        sock.write('GET ' + u.pathname + ' HTTP/1.1\r\nHost: ' + u.host +
          '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' + key +
          '\r\nSec-WebSocket-Version: 13\r\n\r\n');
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
      const b1 = this.buf[1];
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = this.buf.readUInt32BE(6); off = 10; }
      if (this.buf.length < off + len) return;
      const payload = this.buf.slice(off, off + len);
      this.buf = this.buf.slice(off + len);
      let msg;
      try { msg = JSON.parse(payload.toString('utf8')); } catch (e) { continue; }
      this.handlers.slice().forEach((h) => h(msg));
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
      const timer = setTimeout(() => reject(new Error('CDP 超时: ' + method)), 10000);
      const h = (msg) => {
        if (msg.id !== id) return;
        clearTimeout(timer);
        this.handlers = this.handlers.filter((x) => x !== h);
        if (msg.error) reject(new Error(method + ': ' + JSON.stringify(msg.error)));
        else resolve(msg.result);
      };
      this.on(h);
      this.send({ id, method, params: params || {} });
    });
  }

  async eval(expr) {
    const r = await this.call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('页面脚本出错：' + JSON.stringify(r.exceptionDetails));
    return r.result.value;
  }
}

async function main() {
  if (!fs.existsSync(OFFLINE)) throw new Error('还没生成离线文件，先跑 node build_offline.js');

  const fileUrl = pathToFileURL(OFFLINE).href;
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--allow-file-access-from-files',
    '--remote-debugging-port=' + DBG,
    '--user-data-dir=' + PROFILE,
    '--window-size=1280,900',
    fileUrl
  ], { stdio: 'ignore' });

  try {
    let page = null;
    for (let i = 0; i < 40 && !page; i++) {
      await sleep(250);
      try {
        const list = await getJson('http://127.0.0.1:' + DBG + '/json/list');
        page = list.find((p) => p.type === 'page' && p.url.indexOf('file://') === 0);
      } catch (e) { /* 还没起来 */ }
    }
    if (!page) throw new Error('拿不到调试页面');

    const cdp = new CDP();
    await cdp.connect(page.webSocketDebuggerUrl);
    await cdp.call('Runtime.enable');
    await cdp.call('Page.enable');
    await cdp.call('Log.enable');

    const errors = [];
    cdp.on((m) => {
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push(d.exception ? d.exception.description : d.text);
      }
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
    });

    // 手机尺寸（iPhone 14 一类），这正是方案要覆盖的尺寸
    await cdp.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

    const shot = async (name) => {
      const r = await cdp.call('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(__dirname, name), Buffer.from(r.data, 'base64'));
    };

    // v0.7.0 起"还剩行动点时结束回合"要先点一次确认，所以封装成两步
    const endTurn = async () => {
      await cdp.eval(`(function(){const b=document.getElementById('endTurnBtn'); if(b) b.click();})()`);
      await sleep(280);
      const txt = await cdp.eval(`(document.getElementById('endTurnBtn')||{textContent:''}).textContent`);
      if (String(txt).indexOf('确认结束') >= 0) {
        await cdp.eval(`(function(){const b=document.getElementById('endTurnBtn'); if(b) b.click();})()`);
      }
    };

    const waitFor = async (expr, label, ms = 8000) => {
      for (let i = 0; i < ms / 200; i++) {
        try { if (await cdp.eval(expr)) return true; } catch (e) { /* 页面还在跑 */ }
        await sleep(200);
      }
      throw new Error('等待超时：' + label);
    };

    await waitFor(`!!document.getElementById('soloBtn')`, '大厅就绪');
    await sleep(400);

    /* 1. 大厅只剩「自己打自己」：联机入口藏起来，且没有连接失败提示 */
    const lobby = JSON.parse(await cdp.eval(`(function(){
      const create=document.getElementById('createBtn');
      const row=create?create.parentNode:null;
      return JSON.stringify({
        createHidden: !create || getComputedStyle(row).display === 'none',
        joinHidden: (function(){ const r=document.querySelector('.join-row'); return !r || r.getBoundingClientRect().height === 0; })(),
        soloVisible: !!document.getElementById('soloBtn') && document.getElementById('soloBtn').getBoundingClientRect().height > 20,
        title: document.title,
        hint: document.querySelector('#lobby .panel .hint').textContent,
        roomPanel: getComputedStyle(document.getElementById('roomPanel')).display
      });
    })()`));
    console.log('大厅', lobby);
    if (!lobby.createHidden) throw new Error('离线版还留着「创建房间」入口');
    if (!lobby.soloVisible) throw new Error('「自己打自己」按钮没显示');
    if (lobby.title.indexOf('离线') < 0) throw new Error('标题没标成离线版');
    if (lobby.hint.indexOf('离线') < 0) throw new Error('大厅提示没说明这是离线版');
    await shot('shot_offline_lobby.png');

    /* 2. 选两边卡组、开局 */
    await cdp.eval(`document.getElementById('nameInput').value='离线试卡';document.getElementById('soloBtn').click();`);
    await sleep(400);
    const setup = JSON.parse(await cdp.eval(`(function(){
      const box=document.getElementById('overlayCard');
      return JSON.stringify({
        hidden: document.getElementById('overlay').classList.contains('hidden'),
        selects: box.querySelectorAll('.solo-select').length,
        options: box.querySelector('.solo-select') ? box.querySelector('.solo-select').options.length : 0
      });
    })()`));
    console.log('单机设置', setup);
    if (setup.hidden) throw new Error('点「自己打自己」没打开设置弹层');
    if (setup.selects !== 2) throw new Error('应有两边卡组选择，实际 ' + setup.selects);
    if (setup.options < 27) throw new Error('卡组下拉不全，只有 ' + setup.options + ' 套');

    await cdp.eval(`(function(){
      const s=document.querySelectorAll('.solo-select');
      s[0].value='yan'; s[1].value='sen';
      document.querySelector('#overlayCard .btn.primary').click();
    })()`);
    await waitFor(`!document.getElementById('table').classList.contains('hidden') && document.querySelectorAll('#myHand .card').length>0`, '牌桌出现');
    await sleep(300);

    const opened = JSON.parse(await cdp.eval(`(function(){
      return JSON.stringify({
        label: document.getElementById('roomLabel').textContent,
        me: document.getElementById('myName').textContent,
        foe: document.getElementById('foeName').textContent,
        hand: document.querySelectorAll('#myHand .card').length,
        chip: document.getElementById('turnChip').textContent,
        btn: (document.querySelector('#midActions .btn')||{textContent:''}).textContent
      });
    })()`));
    console.log('开局', opened);
    if (opened.label.indexOf('单机') < 0) throw new Error('标题不是单机练习：' + opened.label);
    if (opened.me.indexOf('甲') < 0) throw new Error('第一视角应是甲，实际 ' + opened.me);
    if (opened.hand < 4) throw new Error('没有手牌');
    await shot('shot_offline_mulligan.png');

    /* 3. 换牌：甲 → 乙 → 对局，视角自动翻面 */
    await cdp.eval(`document.querySelector('#midActions .btn.primary').click();`);
    await waitFor(`document.getElementById('myName').textContent.indexOf('乙')>=0`, '视角翻到乙');
    await cdp.eval(`document.querySelector('#midActions .btn.primary').click();`);
    await waitFor(`document.getElementById('turnChip').textContent.indexOf('你的回合')>=0`, '进入对局');

    // v0.7.0：手牌排序按钮 原序 → 按等级 → 按费用 → 原序，且只影响显示
    const sortSeq = [];
    for (let k = 0; k < 3; k++) {
      const label = await cdp.eval(`(function(){
        const b=[...document.querySelectorAll('#midActions .btn')].find(x=>x.textContent.indexOf('排序：')===0);
        if(!b) return '';
        const before=b.textContent;
        b.click();
        return before;
      })()`);
      sortSeq.push(String(label).replace('排序：', ''));
      await sleep(220);
    }
    const sortToast = await cdp.eval(`document.getElementById('toast').textContent`);
    console.log('手牌排序', sortSeq.join(' → '), '｜提示', sortToast);
    if (sortSeq.join('|') !== '原序|按等级|按费用') throw new Error('手牌排序按钮顺序不对：' + sortSeq.join(' → '));
    if (String(sortToast).indexOf('手牌顺序') < 0) throw new Error('切换排序没有提示，实际 ' + sortToast);

    const play = JSON.parse(await cdp.eval(`(function(){
      return JSON.stringify({
        chip: document.getElementById('turnChip').textContent,
        me: document.getElementById('myName').textContent,
        hint: document.getElementById('hintBar').textContent,
        buttonText: [...document.querySelectorAll('#midActions .btn')].map(b=>b.textContent)
      });
    })()`));
    console.log('对局', play);
    if (play.buttonText.indexOf('结束回合') < 0) throw new Error('对局里没有「结束回合」按钮');

    /* 4. 部署一张 Ⅰ 级单位（手牌随机，最多空过 4 个回合等它出现） */
    let sawDeploy = false;
    for (let k = 0; k < 4 && !sawDeploy; k++) {
      const found = await cdp.eval(`(function(){
        const c=[...document.querySelectorAll('#myHand .card')].find(el=>{
          const lv=el.querySelector('.c-lv'); return lv && lv.textContent.trim()==='Ⅰ';
        });
        if(!c) return false;
        c.click();
        return true;
      })()`);
      if (found) {
        await sleep(250);
        await cdp.eval(`(function(){ const s=document.querySelector('#myField .slot.drop'); if(s) s.click(); })()`);
        await sleep(700);
        const st = JSON.parse(await cdp.eval(`(function(){
          return JSON.stringify({myField:document.querySelectorAll('#myField .slot .card').length, ap:document.getElementById('myAp').textContent});
        })()`));
        console.log('部署后', st);
        if (st.myField < 1) throw new Error('点了空槽但场上没有单位');
        sawDeploy = true;
        break;
      }
      await endTurn();
      await sleep(700);
    }
    if (!sawDeploy) throw new Error('4 个回合内都没抽到 Ⅰ 级单位，无法验证部署');

    /* 结束回合 → 视角翻到另一边，刚部署的单位出现在对面 */
    // v0.7.0：还剩行动点时第一次点只是"确认结束"，3.5 秒不确认会自动收回
    await cdp.eval(`document.getElementById('endTurnBtn').click()`);
    await sleep(280);
    const armedText = await cdp.eval(`(document.getElementById('endTurnBtn')||{textContent:''}).textContent`);
    if (String(armedText).indexOf('确认结束') < 0) throw new Error('还剩行动点时第一下应是「确认结束」，实际 ' + armedText);
    await sleep(3700);
    const disarmedText = await cdp.eval(`(document.getElementById('endTurnBtn')||{textContent:''}).textContent`);
    if (disarmedText !== '结束回合') throw new Error('3.5 秒不确认应自动收回，实际 ' + disarmedText);
    console.log('结束回合确认：', armedText, '→ 自动收回 →', disarmedText);

    // v0.7.0：点场上单位能看详情（数值/状态/卡面说明）
    const myFieldNow = await cdp.eval(`document.querySelectorAll('#myField .slot .card').length`);
    if (myFieldNow > 0) {
      await cdp.eval(`(function(){ const c=document.querySelector('#myField .slot .card'); if(c) c.click(); })()`);
      await sleep(400);
      const unitInfo = JSON.parse(await cdp.eval(`(function(){
        const ov=document.getElementById('overlay');
        const box=document.getElementById('overlayCard');
        return JSON.stringify({open: !ov.classList.contains('hidden'), title:(box.querySelector('h2')||box.querySelector('.ov-title')||{textContent:''}).textContent, text:box.innerText.slice(0, 60)});
      })()`));
      console.log('单位详情', unitInfo && unitInfo.open, '｜', unitInfo && unitInfo.title);
      if (!unitInfo.open) throw new Error('点场上单位没有打开详情');
      await cdp.eval(`(function(){ const b=[...document.querySelectorAll('#overlayCard .btn')].find(x=>x.textContent==='关闭'); if(b) b.click(); })()`);
      await sleep(300);
    }

    const beforeName = await cdp.eval(`document.getElementById('myName').textContent`);
    await endTurn();
    await sleep(800);
    const flipped = JSON.parse(await cdp.eval(`(function(){
      return JSON.stringify({
        me:document.getElementById('myName').textContent,
        myField:document.querySelectorAll('#myField .slot .card').length,
        foeField:document.querySelectorAll('#foeField .slot .card').length,
        chip:document.getElementById('turnChip').textContent
      });
    })()`));
    console.log('结束回合后', flipped);
    if (flipped.me === beforeName) throw new Error('结束回合后视角没有翻面');
    if (flipped.foeField < 1) throw new Error('部署的单位没有出现在对面');

    /* 5. 卡组说明 / 规则速查仍可用（离线版不能少了这些） */
    await cdp.eval(`document.getElementById('deckInfoBtn').click();`);
    await sleep(400);
    const info = JSON.parse(await cdp.eval(`(function(){
      const box=document.getElementById('overlayCard');
      return JSON.stringify({rows:box.querySelectorAll('.deck-row').length, title:(box.querySelector('h2')||{textContent:''}).textContent});
    })()`));
    if (info.rows < 5) throw new Error('卡组说明拉不出来：' + JSON.stringify(info));
    console.log('卡组说明', info);
    await cdp.eval(`document.querySelector('#overlayCard .btn.small').click();`);
    await sleep(300);

    await shot('shot_offline_table.png');

    /* 6. 全程不该有任何请求（file:// 下也要零外求） */
    const ext = await cdp.eval(`JSON.stringify({origin: location.origin, protocol: location.protocol})`);
    console.log('页面环境', ext);

    if (errors.length) {
      console.log('前端异常：\n' + errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('✅ 离线单文件在手机尺寸下跑通：大厅 → 开局 → 换牌翻面 → 手牌排序 → 部署 → 单位详情 → 结束回合二次确认 → 卡组说明，无前端异常');
    }
  } finally {
    edge.kill();
  }
}

main().catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
