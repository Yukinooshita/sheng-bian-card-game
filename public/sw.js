'use strict';
/**
 * 离线缓存：联网时优先取最新文件并顺手更新缓存，断网时回退到缓存。
 * 不需要改缓存版本号：每次联网打开都会自动拿到线上最新版。
 */
const CACHE = 'sb-offline-v1';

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

async function handle(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  try {
    const fresh = await withTimeout(fetch(req), 4000);
    if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
    if (fresh && !fresh.ok && hit) return hit;
    return fresh;
  } catch (err) {
    if (hit) return hit;
    if (req.mode === 'navigate') {
      const shell = await cache.match(new URL('./index.html', self.registration.scope).href)
        || await cache.match(new URL('./', self.registration.scope).href);
      if (shell) return shell;
    }
    return new Response('离线且没有缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  e.respondWith(handle(req));
});

// 页面首次打开时把用到的资源交进来，不等第二次访问才缓存
self.addEventListener('message', (e) => {
  const data = e.data || {};
  if (data.type !== 'cache' || !Array.isArray(data.urls)) return;
  e.waitUntil(caches.open(CACHE).then((cache) => Promise.all(data.urls.map(async (u) => {
    try {
      const res = await fetch(u, { cache: 'no-cache' });
      if (res && res.ok) await cache.put(u, res);
    } catch (err) { /* 单个资源失败不影响其它 */ }
  }))));
});
