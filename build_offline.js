'use strict';
/**
 * ============================================================
 *  生成「离线单机版」单文件
 * ============================================================
 *  用法： node build_offline.js
 *  产出： offline/升变卡牌-离线版.html
 *
 *  做的事（对应方案里的“打包层”）：
 *   1. 把 engine/ 里的规则裁判按模块装进一个自带的 require 里，
 *      源文件一个字都不改，只是换成浏览器也能跑的运行环境；
 *   2. 把 style.css、app.js 一起内联，页面不再向外要任何东西；
 *   3. 把 WebSocket 换成 engine/offline_host.js 的本地通道，
 *      界面还是那套消息格式，所以 app.js 不用动；
 *   4. 大厅只留「自己打自己 · 单机」。
 *
 *  改了卡牌数值 / 新卡 / 界面之后，重新跑一次这个脚本，
 *  离线版才会更新（和 卡表.md 需要重新生成是同一类约定）。
 * ============================================================
 */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const OUT_DIR = path.join(ROOT, 'offline');
const OUT_FILE = path.join(OUT_DIR, '升变卡牌-离线版.html');
const ENTRY = 'engine/offline_host.js';

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

/* ---------------- 1. 收集模块（只认本项目这种 ./xxx 的静态引用） ---------------- */

const REQUIRE_RE = /require\(\s*['"]([^'"]+)['"]\s*\)/g;

function resolveId(from, p) {
  if (p.charAt(0) !== '.') return p;
  const base = from.split('/');
  base.pop();
  p.split('/').forEach((seg) => {
    if (seg === '..') base.pop();
    else if (seg !== '.' && seg !== '') base.push(seg);
  });
  let id = base.join('/');
  if (!/\.js$/.test(id)) id += '.js';
  return id;
}

function collect(entry) {
  const order = [];
  const seen = {};
  const queue = [entry];
  while (queue.length) {
    const id = queue.shift();
    if (seen[id]) continue;
    seen[id] = true;
    const code = read(id);
    order.push({ id, code });
    // 只在“去掉注释后的代码”里找依赖：注释里的用法示例也写着 require('./xxx')。
    // 必须一遍扫完：先删块注释的话，行注释里出现的 `/*`（如 engine/wiring/*）
    // 会把它后面几十行的真 require 全吞掉。
    const COMMENT_OR_STRING = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g;
    const scan = code.replace(COMMENT_OR_STRING, (m) => (m.charAt(0) === '/' ? ' ' : m));
    let m;
    REQUIRE_RE.lastIndex = 0;
    while ((m = REQUIRE_RE.exec(scan))) {
      // Node 内建模块（如 crypto）没有源文件，运行时用垫片直接返回
      if (m[1].charAt(0) !== '.') continue;
      queue.push(resolveId(id, m[1]));
    }
  }
  return order;
}

// 内联脚本里出现 </script 会提前结束标签，这里统一转义
function safeJs(code) {
  return code.replace(/<\/script/gi, '<\\/script');
}

function buildBundle(mods) {
  const defs = mods.map((mod) => {
    return '    \'' + mod.id + '\': function (module, exports, require) {\n' +
      safeJs(mod.code) + '\n    }';
  }).join(',\n');

  return [
    '/* 规则层：engine/ 的源文件原样装在下面，靠这个迷你 require 互相引用 */',
    '(function () {',
    '  var defs = {',
    defs,
    '  };',
    '  var cache = {};',
    '',
    '  function resolve(from, p) {',
    "    if (p.charAt(0) !== '.') return p;",
    "    var base = from.split('/');",
    '    base.pop();',
    "    p.split('/').forEach(function (seg) {",
    "      if (seg === '..') base.pop();",
    "      else if (seg !== '.' && seg !== '') base.push(seg);",
    '    });',
    "    var id = base.join('/');",
    "    if (!/\\.js$/.test(id)) id += '.js';",
    '    return id;',
    '  }',
    '',
    '  // Node 内建模的浏览器垫片：引擎只用 crypto.randomBytes(n).readUInt32LE(0) 取种子',
    '  var builtins = {',
    '    crypto: {',
    '      randomBytes: function (n) {',
    '        var a = new Uint8Array(n);',
    '        (window.crypto || window.msCrypto).getRandomValues(a);',
    '        return { readUInt32LE: function (o) {',
    '          o = o || 0;',
    '          return (a[o] | (a[o + 1] << 8) | (a[o + 2] << 16) | (a[o + 3] << 24)) >>> 0;',
    '        } };',
    '      }',
    '    }',
    '  };',
    '',
    '  function load(id) {',
    '    if (cache[id]) return cache[id].exports;',
    '    if (builtins[id]) return builtins[id];',
    '    var def = defs[id];',
    "    if (!def) throw new Error('离线包里缺少模块：' + id);",
    '    var mod = { exports: {} };',
    '    cache[id] = mod;',
    '    def(mod, mod.exports, function (p) { return load(resolve(id, p)); });',
    '    return mod.exports;',
    '  }',
    '',
    '  window.__sbOffline = { require: load };',
    '})();'
  ].join('\n');
}

/* ---------------- 2. 浏览器侧的接线（把 WebSocket 换成本地裁判） ---------------- */

function buildBoot() {
  return [
    '/* 离线接线：界面以为自己在连服务器，其实是进程内的规则裁判在回话 */',
    '(function () {',
    '  var host = window.__sbOffline.require(\'engine/offline_host.js\');',
    '',
    '  // 本地存储：个别浏览器在 file:// 下会直接抛错，缺了就退成内存版',
    '  try {',
    "    window.localStorage.setItem('__sb_probe', '1');",
    "    window.localStorage.removeItem('__sb_probe');",
    '  } catch (e) {',
    '    var mem = {};',
    '    var shim = {',
    '      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },',
    '      setItem: function (k, v) { mem[k] = String(v); },',
    '      removeItem: function (k) { delete mem[k]; },',
    '      clear: function () { mem = {}; }',
    '    };',
    '    try {',
    "      Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return shim; } });",
    '    } catch (e2) {',
    '      window.localStorage = shim;',
    '    }',
    '  }',
    '',
    '  // 换掉 WebSocket：new WebSocket(url) 拿到的就是本地单机通道',
    '  var RealWS = window.WebSocket;',
    '  function LocalSocket() { return host.createOfflineSocket(); }',
    '  if (RealWS) LocalSocket.prototype = RealWS.prototype;',
    '  LocalSocket.CONNECTING = 0;',
    '  LocalSocket.OPEN = 1;',
    '  LocalSocket.CLOSING = 2;',
    '  LocalSocket.CLOSED = 3;',
    '  window.WebSocket = LocalSocket;',
    '',
    '  // 大厅只留「自己打自己 · 单机」：建房 / 加入 / 观战本来就要服务器',
    "  document.title = '升变卡牌 · 离线单机';",
    "  var tag = document.querySelector('.brand-tag');",
    "  if (tag) tag.textContent = '离线单机';",
    "  var createBtn = document.getElementById('createBtn');",
    '  if (createBtn && createBtn.parentNode) createBtn.parentNode.style.display = \'none\';',
    "  var hint = document.querySelector('#lobby .panel .hint');",
    '  if (hint) {',
    "    hint.textContent = '离线单机版：不用电脑、不用网络。点「自己打自己 · 单机」，选两边的卡组就能开局；" +
      "轮到哪一方，画面自动切到哪一方。';",
    '  }',
    '})();'
  ].join('\n');
}

/* ---------------- 3. 拼成单个 html ---------------- */

function main() {
  const html = read('public/index.html');
  const css = read('public/style.css');
  const app = read('public/app.js');
  const mods = collect(ENTRY);

  let out = html;

  const LINK = '<link rel="stylesheet" href="style.css">';
  if (out.indexOf(LINK) < 0) throw new Error('public/index.html 里找不到 ' + LINK);
  out = out.replace(LINK, '<style>\n' + css + '\n</style>');

  const SCRIPT = '<script src="app.js"></script>';
  if (out.indexOf(SCRIPT) < 0) throw new Error('public/index.html 里找不到 ' + SCRIPT);
  out = out.replace(SCRIPT, [
    '<script>',
    buildBundle(mods),
    '</script>',
    '<script>',
    buildBoot(),
    '</script>',
    '<script>',
    safeJs(app),
    '</script>'
  ].join('\n'));

  // 离线版专用样式：房间面板是联机才有的东西，直接藏掉
  out = out.replace('</head>', [
    '<style>',
    '  /* 离线版：没有服务器，联机的房间面板不显示 */',
    '  #roomPanel { display: none !important; }',
    '  .offline-note { color: #7d8794; font-size: 12px; margin-top: 6px; }',
    '</style>',
    '</head>'
  ].join('\n'));

  out = '<!-- 自动生成，请勿手改：改动请看 engine/ 与 public/，然后跑 node build_offline.js -->\n' + out;

  // 自检：不能还有向外求资源的地方
  const leftovers = ['href="style.css"', 'src="app.js"', 'src="http', "href=\"http"].filter((s) => out.indexOf(s) >= 0);
  if (leftovers.length) throw new Error('离线文件里还有外部引用：' + leftovers.join('、'));

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, out, 'utf8');

  const kb = (Buffer.byteLength(out, 'utf8') / 1024).toFixed(1);
  console.log('离线单机版已生成：' + path.relative(ROOT, OUT_FILE));
  console.log('  装入模块 ' + mods.length + ' 个（含 Node 内建垫片 crypto）');
  console.log('  体积 ' + kb + ' KB，单文件、无外部依赖');
}

main();
