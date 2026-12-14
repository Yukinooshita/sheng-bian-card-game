'use strict';
/**
 * ============================================================
 *  一键异地联机：起服务器 + 起 Cloudflare 免费隧道
 * ============================================================
 *  用法： node tunnel.js [端口]
 *        直接双击 异地联机.bat 也一样（它会先补 Node 和 cloudflared）。
 *
 *  做的事：
 *   1. 找一个没被占用的端口，起 server.js；
 *   2. 用 cloudflared 的 quick tunnel（免费、不用注册、不用域名）
 *      把本机 8080 映射成 https://xxx.trycloudflare.com；
 *   3. 把公网网址打出来；建房后点房间面板里的「复制邀请链接」，
 *      那条链接自带 4 位房间码，朋友点开就填好了。
 *
 *  注意：
 *   - quick tunnel 每次重启都会换一个随机域名，这是免费版的限制。
 *   - 隧道走 Cloudflare 海外节点，国内延迟 80~200ms；想更快就用
 *     国内穿透（cpolar / natapp，看 使用说明.md 的方案 A）。
 *   - 默认用 --protocol http2：很多国内网络封了 QUIC(UDP 7844)，
 *     用默认的 quic 会卡在"连接中"不动。想试 quic 就设
 *     TUNNEL_PROTOCOL=quic。
 *   ============================================================
 */

const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const ROOT = __dirname;
const DEFAULT_PORT = 8080;
const URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

function parseTunnelUrl(text) {
  const m = String(text || '').match(URL_RE);
  return m ? m[0] : null;
}

// 端口上已经有人在听 → 不算空闲
function isPortFree(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host: '127.0.0.1' });
    const done = (free) => {
      sock.removeAllListeners();
      sock.destroy();
      resolve(free);
    };
    sock.on('connect', () => done(false));
    sock.on('error', () => done(true));
    sock.setTimeout(800, () => done(true));
  });
}

async function pickPort(start) {
  for (let p = start; p < start + 20 && p <= 65535; p++) {
    if (await isPortFree(p)) return p;
  }
  throw new Error('从 ' + start + ' 起试了 20 个端口都被占用');
}

// 允许用 .js 写一个假的 cloudflared 来跑测试（真机就是 cloudflared.exe）
function tunnelCommand(bin) {
  if (/\.(js|mjs|cjs)$/i.test(bin)) return { cmd: process.execPath, args: [bin] };
  return { cmd: bin, args: [] };
}

function banner(port, url) {
  return [
    '',
    '  ────────────── 异地联机 · 公网网址已就绪 ──────────────',
    '',
    '  公网网址：' + url,
    '  本机网址：http://localhost:' + port,
    '',
    '  接下来：',
    '   1. 打开上面那条公网网址，建房（会拿到 4 位房间码）；',
    '   2. 点房间面板里的「复制邀请链接」，发给朋友；',
    '   3. 朋友点开链接就会自动填好房间码，点「加入」即可。',
    '',
    '  这个域名每次重启都会变（免费版限制）。按 Ctrl+C 结束，',
    '  隧道和服务器会一起关掉。',
    ''
  ].join('\n');
}

async function main() {
  const want = Number(process.argv[2] || process.env.PORT || DEFAULT_PORT) || DEFAULT_PORT;
  const port = await pickPort(want);
  if (port !== want) console.log('端口 ' + want + ' 被占用了，改用 ' + port + '。');

  const bin = process.env.TUNNEL_BIN || path.join(ROOT, 'tunnel', 'cloudflared.exe');
  if (!fs.existsSync(bin)) {
    console.error('缺少 ' + path.relative(ROOT, bin) + '，先跑一次：');
    console.error('  powershell -NoProfile -ExecutionPolicy Bypass -File .\\get-tunnel.ps1');
    console.error('或者直接双击 异地联机.bat（它会自动补）。');
    process.exit(1);
  }

  const server = spawn(process.execPath, ['server.js', String(port)], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout.on('data', (d) => process.stdout.write(d));
  server.stderr.on('data', (d) => process.stderr.write(d));

  // 等服务器真的开始监听，再让隧道指过去
  for (let i = 0; i < 40; i++) {
    if (!(await isPortFree(port))) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  const { cmd, args } = tunnelCommand(bin);
  const proto = process.env.TUNNEL_PROTOCOL || 'http2';
  const tun = spawn(cmd, args.concat(['tunnel', '--no-autoupdate', '--protocol', proto, '--url', 'http://127.0.0.1:' + port]), {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let url = null;
  let hintTimer = null;

  const onData = (chunk) => {
    const text = chunk.toString('utf8');
    process.stdout.write(text.split('\n').filter(Boolean).map((l) => '  [隧道] ' + l + '\n').join(''));
    if (url) return;
    const found = parseTunnelUrl(text);
    if (!found) return;
    url = found;
    clearTimeout(hintTimer);
    console.log(banner(port, url));
  };
  tun.stdout.on('data', onData);
  tun.stderr.on('data', onData);

  hintTimer = setTimeout(() => {
    if (url) return;
    console.log('');
    console.log('  隧道还没拿到网址。常见原因：');
    console.log('   · 公司/校园网封了出站 443 或 UDP，换手机热点试试；');
    console.log('   · 杀毒软件拦了 cloudflared.exe；');
    console.log('   · 想换协议：set TUNNEL_PROTOCOL=quic 后再跑一次。');
    console.log('  本地仍然可以玩：http://localhost:' + port);
    console.log('');
  }, 30000);

  const cleanup = (code) => {
    clearTimeout(hintTimer);
    try { if (!tun.killed) tun.kill(); } catch (e) { /* ignore */ }
    try { if (!server.killed) server.kill(); } catch (e) { /* ignore */ }
    process.exit(code || 0);
  };

  process.on('SIGINT', () => cleanup(0));
  process.on('SIGTERM', () => cleanup(0));

  tun.on('error', (e) => {
    console.error('隧道启动失败：' + e.message);
    cleanup(1);
  });

  // 隧道断了就没法异地了：说清楚，然后一起收
  tun.on('exit', (code) => {
    if (url) console.log('\n  隧道已断开，本地服务器也一起停了。想重新发布就再双击一次 异地联机.bat。');
    else console.log('\n  隧道进程退出了（代码 ' + code + '）。');
    cleanup(code == null ? 1 : code);
  });

  server.on('exit', (code) => {
    if (code) console.error('服务器退出了（代码 ' + code + '），看看上面的报错。');
    cleanup(code || 0);
  });
}

module.exports = { parseTunnelUrl, pickPort, tunnelCommand };

if (require.main === module) {
  main().catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
}
