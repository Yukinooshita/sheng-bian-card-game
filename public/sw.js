'use strict';
/**
 * 离线缓存：缓存命中时与网络竞速，断网时回退到缓存。
 * 缓存命中时最多等 RACE_MS：网络在此前返回且 ok 就用最新响应并写缓存；
 * 超时、网络失败或非 ok 先返回缓存，后台继续把最新文件写进缓存，最迟下一次打开生效。
 * 不需要改缓存版本号：每次联网打开都会在后台更新线上最新版。
 */
const CACHE = 'sb-offline-v1';
const RACE_MS = 300;
const NET_MS = 4000;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

// 发一次网络请求并更新缓存：raw 永不拒绝（失败给 null），done 等到缓存写完，供 waitUntil 保住
function startNetwork(req, cache) {
  const raw = withTimeout(fetch(req), NET_MS).then(
    (res) => res,
    () => null
  );
  const done = raw.then(async (res) => {
    if (res && res.ok) {
      try { await cache.put(req, res.clone()); } catch (err) { /* 缓存写入失败不影响响应 */ }
    }
  });
  return { raw, done };
}

async function handle(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  const net = startNetwork(req, cache);

  if (hit) {
    // 缓存命中：与网络竞速，最多等 RACE_MS；超时、失败或非 ok 都先用缓存，后台更新继续
    const raced = await new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve(null);
      }, RACE_MS);
      net.raw.then((res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res && res.ok ? res : null);
      });
    });
    return { response: raced || hit, background: net.done };
  }

  const fresh = await net.raw;
  if (fresh) return { response: fresh, background: net.done };
  if (req.mode === 'navigate') {
    const shell = await cache.match(new URL('./index.html', self.registration.scope).href)
      || await cache.match(new URL('./', self.registration.scope).href);
    if (shell) return { response: shell, background: net.done };
  }
  return {
    response: new Response('离线且没有缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }),
    background: net.done
  };
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  const task = handle(req);
  e.respondWith(task.then((r) => r.response));
  e.waitUntil(task.then((r) => r.background, () => {}));
});

// 页面首次打开时把用到的资源交进来，不等第二次访问才缓存；已缓存过的 URL 跳过，只抓缺失的
self.addEventListener('message', (e) => {
  const data = e.data || {};
  if (data.type !== 'cache' || !Array.isArray(data.urls)) return;
  e.waitUntil(caches.open(CACHE).then((cache) => Promise.all(data.urls.map(async (u) => {
    try {
      const hit = await cache.match(u, { ignoreSearch: true });
      if (hit) return;
      const res = await fetch(u, { cache: 'no-cache' });
      if (res && res.ok) await cache.put(u, res);
    } catch (err) { /* 单个资源失败不影响其它 */ }
  }))));
});
