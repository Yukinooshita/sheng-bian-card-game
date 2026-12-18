'use strict';
/**
 * 浏览器端引擎加载器：在浏览器里按 CommonJS 规则加载 engine/*.js。
 *
 * 不打包、不生成文件：每次打开页面直接 fetch 线上最新的引擎源码。
 * 依赖靠扫描 require('...') 自动发现，引擎里新增文件不用改这里。
 * 只支持相对路径 require 和 Node 的 crypto（用浏览器 crypto.getRandomValues 垫片）。
 */
(function (SB) {
  // 两种静态部署布局：仓库根直接发布（public/ 与 engine/ 并列）或站点根组装（index.html 与 engine/ 并列）
  const BASES = ['../engine/', './engine/'];
  let base = null;
  let cached = null;
  const loadedUrls = [];

  // 去掉注释（保留字符串）再扫 require，避免把说明文字里的示例 require 或 /* 当成代码
  function stripComments(src) {
    let out = '';
    let i = 0;
    const n = src.length;
    while (i < n) {
      const c = src[i];
      const d = src[i + 1];
      if (c === '/' && d === '/') {
        while (i < n && src[i] !== '\n') i++;
        continue;
      }
      if (c === '/' && d === '*') {
        i += 2;
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
        i += 2;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        const q = c;
        out += c;
        i++;
        while (i < n) {
          const ch = src[i];
          out += ch;
          i++;
          if (ch === '\\') {
            if (i < n) { out += src[i]; i++; }
            continue;
          }
          if (ch === q) break;
        }
        continue;
      }
      out += c;
      i++;
    }
    return out;
  }

  function requiresOf(src) {
    const out = [];
    const re = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
    const clean = stripComments(src);
    let m;
    while ((m = re.exec(clean))) out.push(m[1]);
    return out;
  }

  // 把相对路径按 CommonJS 规则解析成 engine/ 下的相对路径（补 .js）
  function resolveRel(fromRel, req) {
    const parts = fromRel.split('/').slice(0, -1).concat(req.split('/'));
    const stack = [];
    parts.forEach((p) => {
      if (!p || p === '.') return;
      if (p === '..') stack.pop();
      else stack.push(p);
    });
    let rel = stack.join('/');
    if (!/\.js$/.test(rel)) rel += '.js';
    return rel;
  }

  const cryptoShim = {
    randomBytes(n) {
      const a = new Uint8Array(n);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a);
      else for (let i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
      return {
        readUInt32LE(off) {
          const o = off || 0;
          return ((a[o]) | (a[o + 1] << 8) | (a[o + 2] << 16) | (a[o + 3] << 24)) >>> 0;
        }
      };
    }
  };

  async function pickBase() {
    for (let i = 0; i < BASES.length; i++) {
      const url = new URL(BASES[i], location.href).href;
      try {
        const res = await fetch(url + 'engine.js', { cache: 'no-cache' });
        if (res.ok) return url;
      } catch (e) { /* 试下一个 */ }
    }
    throw new Error('找不到 engine/engine.js（静态站点需要把 engine/ 一起部署）');
  }

  async function loadEngine() {
    if (cached) return cached;
    if (!base) base = await pickBase();

    const sources = new Map();
    const queue = ['engine.js'];
    while (queue.length) {
      const rel = queue.shift();
      if (sources.has(rel)) continue;
      const res = await fetch(base + rel, { cache: 'no-cache' });
      if (!res.ok) throw new Error('加载引擎文件失败：' + rel + '（' + res.status + '）');
      const src = await res.text();
      sources.set(rel, src);
      loadedUrls.push(base + rel);
      requiresOf(src).forEach((req) => {
        if (req === 'crypto') return;
        if (req.charAt(0) !== '.') throw new Error('引擎里引用了浏览器不支持的模块：' + req);
        queue.push(resolveRel(rel, req));
      });
    }

    const modules = new Map();
    function makeRequire(fromRel) {
      return function (req) {
        if (req === 'crypto') return cryptoShim;
        if (req.charAt(0) !== '.') throw new Error('不支持的模块：' + req);
        const rel = resolveRel(fromRel, req);
        if (modules.has(rel)) return modules.get(rel).exports;
        const src = sources.get(rel);
        if (src == null) throw new Error('缺少引擎文件：' + rel);
        const mod = { exports: {} };
        modules.set(rel, mod);
        const fn = new Function('require', 'module', 'exports', src + '\n//# sourceURL=' + base + rel);
        fn(makeRequire(rel), mod, mod.exports);
        return mod.exports;
      };
    }

    const rootRequire = makeRequire('__root__.js');
    cached = {
      engine: rootRequire('./engine.js'),
      cards: rootRequire('./cards.js'),
      config: rootRequire('./config.js')
    };
    return cached;
  }

  // 已加载的引擎文件地址，供离线缓存预取
  function engineUrls() {
    return loadedUrls.slice();
  }

  Object.assign(SB, { loadEngine, engineUrls });
})(window.SB = window.SB || {});
