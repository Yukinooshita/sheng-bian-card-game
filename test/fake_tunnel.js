'use strict';
/**
 * 测试用的假 cloudflared：按真机 quick tunnel 的样子把网址打到 stderr，
 * 停一下再退出，好让 test/tunnel.js 检查 tunnel.js 的整条流程。
 * 真机上跑的是 tunnel/cloudflared.exe，这个文件只在测试里用。
 */
const URL = 'https://fake-test-tunnel.trycloudflare.com';

process.stderr.write('2026-01-01T00:00:00Z INF Thank you for trying Cloudflare Tunnel.\n');
process.stderr.write('2026-01-01T00:00:01Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |\n');
process.stderr.write('2026-01-01T00:00:01Z INF |  ' + URL + '  |\n');

setTimeout(() => process.exit(0), 500);
