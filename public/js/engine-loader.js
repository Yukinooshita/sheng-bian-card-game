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

  // 按页面路径决定先试哪个目录：仓库根发布时页面在 /public/ 下，引擎在 ../engine/；站点根组装时引擎在 ./engine/
  function baseOrder() {
    const p = (location && location.pathname) || '';
    return p.indexOf('/public/') >= 0 ? [BASES[0], BASES[1]] : [BASES[1], BASES[0]];
  }

  // 探测引擎目录，顺手带回 engine.js 源码，之后不再二次请求 engine.js
  async function pickBase() {
    const order = baseOrder();
    for (let i = 0; i < order.length; i++) {
      const url = new URL(order[i], location.href).href;
      let res;
      try {
        res = await fetch(url + 'engine.js', { cache: 'no-cache' });
      } catch (e) {
        continue; // 试下一个
      }
      if (res.ok) return { url, src: await res.text() };
    }
    throw new Error('找不到 engine/engine.js（静态站点需要把 engine/ 一起部署）');
  }

  async function loadEngine(onProgress) {
    if (cached) return cached;
    // 本次未缓存调用先清空记录；失败抛出前保持 base 未设置、loadedUrls 为空，重试不会留下脏状态
    loadedUrls.length = 0;

    const sources = new Map();
    const seen = new Set();
    const jobs = [];
    const attemptUrls = [];
    let lastPct = 0;

    // 已抓到的文件数 / 已发现的文件总数：总数随依赖发现增长，百分比只增不减，全部完成前最多 99%
    function report() {
      if (typeof onProgress !== 'function') return;
      const done = sources.size;
      const total = seen.size;
      const raw = total > 0 ? Math.floor(done * 100 / total) : 0;
      const pct = total > 0 && done >= total ? 100 : Math.min(99, Math.max(lastPct, raw));
      lastPct = pct;
      onProgress({ done, total, pct });
    }

    // 探测引擎目录前先报 0/1，至少有一个 engine.js 要导入
    if (typeof onProgress === 'function') onProgress({ done: 0, total: 1, pct: 0 });

    let attemptBase = base;
    let seedSrc = null;
    if (!attemptBase) {
      const picked = await pickBase();
      attemptBase = picked.url;
      seedSrc = picked.src;
    }

    function fetchOne(rel) {
      return fetch(attemptBase + rel, { cache: 'no-cache' }).then((res) => {
        if (!res.ok) throw new Error('加载引擎文件失败：' + rel + '（' + res.status + '）');
        return res.text();
      });
    }

    // 每拿到一份源码就立即并行调度尚未请求的依赖；seen 防止重复请求与循环依赖重复展开
    function schedule(rel, knownSrc) {
      if (seen.has(rel)) return;
      seen.add(rel);
      const work = (knownSrc != null ? Promise.resolve(knownSrc) : fetchOne(rel)).then((src) => {
        sources.set(rel, src);
        attemptUrls.push(attemptBase + rel);
        requiresOf(src).forEach((req) => {
          if (req === 'crypto') return;
          if (req.charAt(0) !== '.') throw new Error('引擎里引用了浏览器不支持的模块：' + req);
          schedule(resolveRel(rel, req), null);
        });
        // 扫描完依赖后再上报，分母已包含这一份源码新牵出的文件
        report();
      });
      // 统一转成永不拒绝的结果对象，某个文件失败也不会留下未处理的 Promise 拒绝
      jobs.push(work.then(
        () => ({ ok: true }),
        (err) => ({ ok: false, error: err })
      ));
    }

    schedule('engine.js', seedSrc);
    report();
    let failure = null;
    while (jobs.length) {
      const batch = jobs.splice(0, jobs.length);
      const results = await Promise.all(batch);
      for (let i = 0; i < results.length; i++) {
        if (!results[i].ok && !failure) failure = results[i].error;
      }
    }
    if (failure) {
      loadedUrls.length = 0;
      throw failure;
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
        const fn = new Function('require', 'module', 'exports', src + '\n//# sourceURL=' + attemptBase + rel);
        fn(makeRequire(rel), mod, mod.exports);
        return mod.exports;
      };
    }

    const rootRequire = makeRequire('__root__.js');
    const result = {
      engine: rootRequire('./engine.js'),
      cards: rootRequire('./cards.js'),
      config: rootRequire('./config.js')
    };

    // 全部成功后才记录 base、loadedUrls 与结果缓存
    base = attemptBase;
    for (let i = 0; i < attemptUrls.length; i++) loadedUrls.push(attemptUrls[i]);
    cached = result;
    return cached;
  }

  // 已加载的引擎文件地址，供离线缓存预取
  function engineUrls() {
    return loadedUrls.slice();
  }

  Object.assign(SB, { loadEngine, engineUrls });
})(window.SB = window.SB || {});
