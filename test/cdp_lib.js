'use strict';
/**
 * 无头 Edge 验收公共库：CDP WebSocket、游戏端 WS 玩家、页面工具。
 * 只被 test/cdp.js 与 test/cdp/* 场景使用。
 */
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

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

function makeEval(ws, label) {
  return async (expr) => {
    const r = await ws.call('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(label + '脚本出错：' + JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
}

function makeShot(ws) {
  return async (name) => {
    const r = await ws.call('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(__dirname, name), Buffer.from(r.data, 'base64'));
    return name;
  };
}

async function waitForPage(ws, targetId, label) {
  let page = null;
  for (let i = 0; i < 20 && !page; i++) {
    await sleep(250);
    const list = await getJson('http://127.0.0.1:' + DBG + '/json/list');
    page = list.find((x) => x.id === targetId);
  }
  if (!page) throw new Error(label + '没起来');
  return page;
}

async function openTarget(ws, label) {
  const tgt = await ws.call('Target.createTarget', { url: 'about:blank' });
  const page = await waitForPage(ws, tgt.targetId, label);
  return { tgt, page };
}

module.exports = { EDGE, PORT, DBG, PROFILE, getJson, WS, Player, sleep, makeEval, makeShot, waitForPage, openTarget };
