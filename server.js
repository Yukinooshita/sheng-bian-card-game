'use strict';
/**
 * ============================================================
 *  联机服务器（零依赖：只用 Node 自带的模块，不需要 npm install）
 * ============================================================
 *  启动：  node server.js          默认端口 8080
 *          node server.js 3000     指定端口
 *
 *  职责：
 *   1. 把 public/ 里的网页发给浏览器
 *   2. 用 WebSocket 在两位玩家之间同步对局
 *   3. 所有操作交给 engine 校验（防作弊）
 *   4. 断线后用本地 token 重连回原座位
 * ============================================================
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { createRoomCore } = require('./room_core');

const PORT = Number(process.env.PORT || process.argv[2] || 8080);
const PUBLIC_DIR = path.join(__dirname, 'public');
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/* ---------------- 静态文件 ---------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(buf);
  });
}

const server = http.createServer((req, res) => {
  let url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/' || url === '') url = '/index.html';
  if (url === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
    return;
  }
  // 邀请链接：/r/ABCD -> /?code=ABCD。朋友点开就自动把房间码填好，只发一条链接
  if (url.indexOf('/r/') === 0) {
    const code = url.slice(3).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    res.writeHead(302, { Location: '/?code=' + code, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  const target = path.normalize(path.join(PUBLIC_DIR, url));
  if (!target.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('403');
    return;
  }
  sendFile(res, target);
});

/* ---------------- WebSocket 底层 ---------------- */

class Conn {
  constructor(socket) {
    this.socket = socket;
    this.buf = Buffer.alloc(0);
    this.closed = false;
    this.onMessage = null;
    this.onClose = null;
    socket.on('data', (d) => this.feed(d));
    socket.on('error', () => this.destroy());
    socket.on('close', () => this.destroy());
  }

  feed(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        len = this.buf.readUInt32BE(6);
        offset = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (this.buf.length < offset + maskLen + len) return;
      const mask = masked ? this.buf.slice(offset, offset + 4) : null;
      const payload = this.buf.slice(offset + maskLen, offset + maskLen + len);
      if (masked) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      }
      this.buf = this.buf.slice(offset + maskLen + len);

      if (opcode === 0x1) {
        try {
          this.onMessage && this.onMessage(payload.toString('utf8'));
        } catch (e) {
          console.error('处理消息出错', e);
        }
      } else if (opcode === 0x8) {
        this.close();
        return;
      } else if (opcode === 0x9) {
        this.raw(Buffer.concat([Buffer.from([0x8a, payload.length]), payload]));
      }
      if (!fin) continue;
    }
  }

  raw(buf) {
    if (this.closed) return;
    try { this.socket.write(buf); } catch (e) { this.destroy(); }
  }

  send(obj) {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    let head;
    if (payload.length < 126) {
      head = Buffer.from([0x81, payload.length]);
    } else if (payload.length < 65536) {
      head = Buffer.alloc(4);
      head[0] = 0x81; head[1] = 126; head.writeUInt16BE(payload.length, 2);
    } else {
      head = Buffer.alloc(10);
      head[0] = 0x81; head[1] = 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(payload.length, 6);
    }
    this.raw(Buffer.concat([head, payload]));
  }

  close() {
    if (this.closed) return;
    try {
      this.raw(Buffer.from([0x88, 0x00]));
      this.socket.end();
    } catch (e) { /* ignore */ }
    this.destroy();
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    try { this.socket.destroy(); } catch (e) { /* ignore */ }
    if (this.onClose) this.onClose();
  }
}

/* ---------------- 房间 / 协议核心 ---------------- */

// 房间、座位、观战、断线重连、消息处理都在 room_core.js —— 与 Cloudflare Worker 共用同一份协议
const core = createRoomCore();

// 在反向代理（Render / nginx / cloudflared）后面时真实来源在 X-Forwarded-For 第一段
function clientIp(req, socket) {
  const xff = String((req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return xff || socket.remoteAddress || 'unknown';
}

/* ---------------- 升级握手 ---------------- */

server.on('upgrade', (req, socket) => {
  if (req.headers.upgrade !== 'websocket') { socket.destroy(); return; }
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n'
  );
  const ws = new Conn(socket);
  ws.ip = clientIp(req, socket);
  ws.onMessage = (text) => core.handle(ws, text);
  ws.onClose = () => core.disconnected(ws);
});

/* ---------------- 保活 / 清理 ---------------- */

setInterval(() => {
  core.keepalive();
  core.sweep();
}, 25000);

/* ---------------- 启动 ---------------- */

function lanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  Object.keys(ifaces).forEach((name) => {
    ifaces[name].forEach((it) => {
      if (it.family === 'IPv4' && !it.internal) out.push(it.address);
    });
  });
  return out;
}

server.listen(PORT, '0.0.0.0', () => {
  const lines = [];
  lines.push('');
  lines.push('  ╔═══════════════════════════════════════════╗');
  lines.push('  ║            升变卡牌 · 联机服务器            ║');
  lines.push('  ╚═══════════════════════════════════════════╝');
  lines.push('');
  lines.push(`  本机打开：   http://localhost:${PORT}`);
  const ips = lanAddresses();
  if (ips.length === 0) {
    lines.push('  同一WiFi：   没检测到局域网地址（可能没连网络）');
  } else {
    ips.forEach((ip, i) => {
      lines.push(`  ${i === 0 ? '同一WiFi：  ' : '             '} http://${ip}:${PORT}`);
    });
    if (ips.length > 1) {
      lines.push('  （有多张网卡时，选你连 WiFi / 插网线的那张，一般是 192.168 开头）');
    }
  }
  lines.push('');
  lines.push('  把“同一WiFi”那条网址发给朋友，就能对局。');
  lines.push('  想让异地的朋友也能玩，看 使用说明.md 的“异地联机”。');
  lines.push('');
  lines.push('  关闭这个窗口 = 关闭服务器。');
  lines.push('');
  console.log(lines.join('\n'));
});
