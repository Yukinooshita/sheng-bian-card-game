'use strict';
/**
 * 一键异地联机的自动化测试：CI 里没有 cloudflared，也不该连外网，
 * 所以用一个假 cloudflared（test/fake_tunnel.js）把整条流程走一遍：
 * 选端口 → 起服务器 → 解析隧道网址 → 打印邀请提示 → 隧道退出后一起收尾。
 * 用法： node test/tunnel.js
 */
const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const tunnel = require('../tunnel');

const ROOT = path.join(__dirname, '..');
const PORT = 18000 + Math.floor(Math.random() * 500);

/* 1. 纯函数：真机日志长这样，网址在中间 */
assert.strictEqual(
  tunnel.parseTunnelUrl('2026-01-01T00:00:01Z INF |  https://funny-cat-1234.trycloudflare.com  |'),
  'https://funny-cat-1234.trycloudflare.com'
);
assert.strictEqual(tunnel.parseTunnelUrl('INF no url in this line'), null);

/* 2. 命令拼装：真 exe 直接执行；测试用的 .js 用 node 跑 */
const exe = tunnel.tunnelCommand('tunnel\\cloudflared.exe');
assert.strictEqual(exe.cmd, 'tunnel\\cloudflared.exe');
assert.deepStrictEqual(exe.args, []);
const js = tunnel.tunnelCommand('test/fake_tunnel.js');
assert.strictEqual(path.basename(js.cmd).toLowerCase().indexOf('node') >= 0, true);
assert.deepStrictEqual(js.args, ['test/fake_tunnel.js']);

/* 3. 完整流程 */
(async () => {
  const child = spawn(process.execPath, ['tunnel.js', String(PORT)], {
    cwd: ROOT,
    env: Object.assign({}, process.env, { TUNNEL_BIN: path.join(__dirname, 'fake_tunnel.js') }),
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });

  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error('超时，隧道流程没有收尾\n' + out)); }, 20000);
    child.on('exit', (c) => { clearTimeout(timer); resolve(c); });
  });

  assert.strictEqual(code, 0, '隧道退出后应正常收尾，实际 ' + code + '\n' + out);
  assert.ok(out.indexOf('http://localhost:' + PORT) >= 0, '服务器应起在指定端口\n' + out);
  assert.ok(out.indexOf('https://fake-test-tunnel.trycloudflare.com') >= 0, '应打印隧道网址\n' + out);
  assert.ok(out.indexOf('复制邀请链接') >= 0, '应提示怎么把邀请发出去\n' + out);

  console.log('✅ 一键异地联机通过：选端口 / 起服务器 / 解析隧道网址 / 打印邀请提示 / 隧道退出后一起收尾');
})().catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
