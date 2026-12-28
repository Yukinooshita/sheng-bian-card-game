'use strict';
/**
 * 浏览器离线单机测试：不启服务器，在 Node 里模拟浏览器环境，
 * 验证引擎加载器能按 require 递归加载 engine/*.js、本地传输层能跑通单机流程。
 * 用法： node test/local.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const loaderSrc = fs.readFileSync(path.join(ROOT, 'public/js/engine-loader.js'), 'utf8');
const roomUtilSrc = fs.readFileSync(path.join(ROOT, 'public/js/room-util.js'), 'utf8');
const roomSrc = fs.readFileSync(path.join(ROOT, 'public/js/room.js'), 'utf8');
const localSrc = fs.readFileSync(path.join(ROOT, 'public/js/local.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
const PREFIX = 'https://example.test/sheng-bian-card-game/';

// 引擎文件总数按 engine/ 目录实际文件统计，新增引擎文件后断言自动跟随
function countEngineFiles(dir) {
  let n = 0;
  fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) n += countEngineFiles(p);
    else if (d.name.endsWith('.js')) n++;
  });
  return n;
}
const ENGINE_FILE_COUNT = countEngineFiles(path.join(ROOT, 'engine'));

let pass = 0;
function assert(cond, msg) {
  if (!cond) throw new Error('断言失败：' + msg);
  pass++;
}

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(k); }
  };
}

function mapToRepo(url) {
  if (!url.startsWith(PREFIX)) return null;
  return url.slice(PREFIX.length);
}

// 最近一次 setupBrowser 的请求统计：每个 URL 的请求次数 / 成功次数 / 最大并发在途数
let fetchStats = null;

// 模拟浏览器全局：fetch 直接把 URL 映射到仓库里的文件
function setupBrowser(pageUrl, failOnce) {
  const page = new URL(pageUrl);
  global.location = { href: pageUrl, pathname: page.pathname, search: '', protocol: 'https:', host: 'example.test' };
  fetchStats = { counts: {}, okCounts: {}, inFlight: 0, maxInFlight: 0 };
  global.fetch = async (url) => {
    const u = String(url);
    fetchStats.counts[u] = (fetchStats.counts[u] || 0) + 1;
    fetchStats.inFlight++;
    if (fetchStats.inFlight > fetchStats.maxInFlight) fetchStats.maxInFlight = fetchStats.inFlight;
    // 加一点延迟，让并行抓取的在途数能被观察到
    await new Promise((resolve) => setTimeout(resolve, 3));
    fetchStats.inFlight--;
    const rel = mapToRepo(u);
    const abs = rel ? path.join(ROOT, rel) : null;
    if (!abs || !fs.existsSync(abs)) return { ok: false, status: 404, text: async () => '404' };
    if (failOnce && failOnce[rel] > 0) {
      failOnce[rel]--;
      return { ok: false, status: 503, text: async () => '503' };
    }
    fetchStats.okCounts[u] = (fetchStats.okCounts[u] || 0) + 1;
    const text = fs.readFileSync(abs, 'utf8');
    return { ok: true, status: 200, text: async () => text };
  };
  global.document = { getElementById: () => null, querySelector: () => null };
  global.localStorage = makeStorage();
  global.sessionStorage = makeStorage();
  global.window = global;
  global.SB = {};
}

function bootLocal(mod, msgs, token, opts) {
  const boot = [];
  global.SB = {
    $: () => null,
    S: { token: token || '' },
    toast: () => {},
    handle: (m) => msgs.push(m),
    loadEngine: async (onProgress) => {
      if (opts && opts.fail) throw new Error(opts.fail);
      if (onProgress) onProgress({ done: 5, total: 10, pct: 50 });
      return mod;
    },
    bootShow: (text) => boot.push(['show', text]),
    bootProgress: (p) => boot.push(['progress', p.pct, p.done, p.total]),
    bootFail: (msg) => boot.push(['fail', msg]),
    bootDone: () => boot.push(['done']),
    boot
  };
  new Function(roomUtilSrc)();
  new Function(roomSrc)();
  new Function(localSrc)();
  return global.SB;
}

async function testLoader() {
  // 布局一：仓库根发布，页面在 public/index.html，引擎在 ../engine/
  setupBrowser(PREFIX + 'public/index.html');
  new Function(loaderSrc)();
  const progress = [];
  const mod = await global.SB.loadEngine((p) => progress.push(p));
  assert(typeof mod.engine.Game === 'function', '加载器应拿到 Game 构造函数');
  assert(mod.engine.DECKS.length === 24, '应加载 24 套卡组，实际 ' + mod.engine.DECKS.length);
  assert(mod.cards.KW_DESC && Object.keys(mod.cards.KW_DESC).length > 0, '应拿到关键词释义 KW_DESC');
  assert(mod.config.actionPointsPerTurn === 3, '应加载 config');
  assert(global.SB.engineUrls().length >= 50, '应记录全部已加载的引擎文件地址');
  const urls = global.SB.engineUrls();
  assert(urls.length === ENGINE_FILE_COUNT, '应记录全部 ' + ENGINE_FILE_COUNT + ' 个引擎文件地址，实际 ' + urls.length);
  assert(new Set(urls).size === urls.length, 'engineUrls() 不应出现重复地址');
  const engineReqs = Object.keys(fetchStats.counts).filter((u) => /\/engine\.js$/.test(u));
  const engineReqTotal = engineReqs.reduce((sum, u) => sum + fetchStats.counts[u], 0);
  assert(engineReqTotal === 1,
    '布局一单次 loadEngine 请求 engine.js 的总次数（含 404 探测）应恰好为 1（先命中 ../engine/ 且复用源码），实际 ' + engineReqTotal);
  assert(fetchStats.maxInFlight >= 4, '依赖应并行抓取，最大并发在途数应 >= 4，实际 ' + fetchStats.maxInFlight);
  assert(progress.length > 1 && progress[0].done === 0 && progress[0].total === 1,
    '导入开始应先报告 0/1 进度，实际 ' + JSON.stringify(progress[0]));
  let prevPct = -1;
  let progressOk = true;
  let sawMid = false;
  progress.forEach((p) => {
    if (p.pct < prevPct || p.pct < 0 || p.pct > 100 || p.done > p.total) progressOk = false;
    if (p.done > 0 && p.done < p.total && p.pct < 100) sawMid = true;
    prevPct = p.pct;
  });
  const lastP = progress[progress.length - 1];
  assert(progressOk, '导入进度应满足 done<=total 且百分比只增不减');
  assert(sawMid, '导入过程中应有中间进度，不能直接跳到 100%');
  assert(lastP.done === ENGINE_FILE_COUNT && lastP.total === ENGINE_FILE_COUNT && lastP.pct === 100,
    '导入结束应报告 100% · ' + ENGINE_FILE_COUNT + '/' + ENGINE_FILE_COUNT + '，实际 ' + JSON.stringify(lastP));
  const again = await global.SB.loadEngine();
  assert(again === mod, '重复 loadEngine 应返回缓存');

  // 布局二：站点根目录组装（index.html 与 engine/ 并列，GitHub Pages Actions 用这种）
  setupBrowser(PREFIX + 'index.html');
  new Function(loaderSrc)();
  const mod2 = await global.SB.loadEngine();
  assert(typeof mod2.engine.Game === 'function', '站点根目录布局也应能加载引擎');
  const engineReqs2 = Object.keys(fetchStats.counts).filter((u) => /\/engine\.js$/.test(u));
  const engineReqTotal2 = engineReqs2.reduce((sum, u) => sum + fetchStats.counts[u], 0);
  assert(engineReqTotal2 === 1,
    '站点根布局单次 loadEngine 请求 engine.js 的总次数（含 404 探测）也应恰好为 1（先命中 ./engine/ 且复用源码），实际 ' + engineReqTotal2);
  assert(fetchStats.maxInFlight >= 4, '站点根布局下依赖也应并行抓取，最大并发在途数应 >= 4，实际 ' + fetchStats.maxInFlight);

  const g = new mod2.engine.Game({
    p1: '甲', p2: '乙', deckP1: mod2.engine.DECKS[0], deckP2: mod2.engine.DECKS[1], config: { interactive: true }
  });
  assert(g.phase === 'mulligan', '浏览器加载的引擎应能开出新对局');
  return mod;
}

// 加载中途失败后重试：不能留下已加载地址或 base 的脏状态
async function testLoaderRetry() {
  setupBrowser(PREFIX + 'public/index.html', { 'engine/cards.js': 1 });
  new Function(loaderSrc)();
  const failedProgress = [];
  let err = null;
  try { await global.SB.loadEngine((p) => failedProgress.push(p)); } catch (e) { err = e; }
  assert(err && err.message.indexOf('cards.js') >= 0 && err.message.indexOf('503') >= 0,
    '首次加载遇 503 应抛出带文件名与状态码的错误');
  assert(global.SB.engineUrls().length === 0, '加载失败后 engineUrls() 应为空，不留脏记录');
  assert(!failedProgress.some((p) => p.pct === 100), '导入失败时不应报告 100% 完成');
  const retryProgress = [];
  const mod = await global.SB.loadEngine((p) => retryProgress.push(p));
  assert(typeof mod.engine.Game === 'function', '失败后重试应能成功加载引擎');
  const urls = global.SB.engineUrls();
  assert(urls.length === ENGINE_FILE_COUNT, '重试成功后 engineUrls() 应恰好 ' + ENGINE_FILE_COUNT + ' 条，实际 ' + urls.length);
  assert(new Set(urls).size === urls.length, '重试成功后 engineUrls() 不应有重复地址');
  assert(retryProgress[0] && retryProgress[0].done === 0 && retryProgress[0].pct === 0,
    '重试时进度应从 0 重新开始，实际 ' + JSON.stringify(retryProgress[0]));
  const lastP = retryProgress[retryProgress.length - 1];
  assert(lastP.done === ENGINE_FILE_COUNT && lastP.total === ENGINE_FILE_COUNT && lastP.pct === 100,
    '重试成功应报告 100% · ' + ENGINE_FILE_COUNT + '/' + ENGINE_FILE_COUNT + '，实际 ' + JSON.stringify(lastP));
}

async function testLocal(mod) {
  setupBrowser(PREFIX + 'index.html');
  const msgs = [];
  let sb = bootLocal(mod, msgs);
  await sb.localConnect();

  assert(sb.boot[0] && sb.boot[0][0] === 'show' && sb.boot[0][1] === '正在导入离线引擎…',
    '进入离线导入时应显示全屏遮罩与主文案，实际 ' + JSON.stringify(sb.boot[0]));
  assert(sb.boot.some((c) => c[0] === 'progress' && c[1] === 50 && c[2] === 5 && c[3] === 10),
    '引擎加载进度应透传给遮罩进度条（50% · 5/10）');

  const hello = msgs.find((m) => m.t === 'hello');
  assert(hello && Object.keys(hello.cards).length > 100, '本地 hello 应下发卡池');
  assert(hello.kwDesc && Object.keys(hello.kwDesc).length > 0, '本地 hello 应下发关键词释义');
  assert(hello.decks.length === 24, '本地 hello 应下发 24 套卡组');
  assert(sb.S.local === true, '连接后应标记本地模式');
  assert(sb.S.token && sb.S.token.length >= 8, '应生成 token');

  msgs.length = 0;
  sb.localSend({ t: 'createSolo', name: '测试员', deckA: 'madoka', deckB: 'onepiece' });
  const joined = msgs.find((m) => m.t === 'joined');
  assert(joined && joined.solo === true && joined.you === 'P1', '单机应返回 joined(P1, solo)');
  assert(joined.code && joined.code.length === 4, '单机也应有 4 位房间码');
  const lobby = msgs.find((m) => m.t === 'lobby');
  assert(lobby && lobby.players[0].name === '测试员·甲' && lobby.players[1].name === '测试员·乙', '大厅座位应带甲乙');
  let st = msgs.filter((m) => m.t === 'state').pop();
  assert(st && st.solo === true && st.you === 'P1', '开局视角应是甲');
  assert(st.view.phase === 'mulligan', '开局是换牌阶段');
  assert(st.view.me.hand.length >= 4, '甲应有起手牌');
  assert(st.view.foe.hand === null, '看不到对面手牌内容');

  // 甲换牌后视角自动翻到乙，乙换牌后进入对局
  msgs.length = 0;
  sb.localSend({ t: 'action', action: { type: 'mulligan', cards: [] } });
  st = msgs.filter((m) => m.t === 'state').pop();
  assert(st && st.you === 'P2' && st.view.phase === 'mulligan', '甲换牌后视角应翻到乙');

  msgs.length = 0;
  sb.localSend({ t: 'action', action: { type: 'mulligan', cards: [] } });
  st = msgs.filter((m) => m.t === 'state').pop();
  assert(st && st.view.phase === 'play' && st.view.yourTurn === true && st.you === st.view.active, '双方换牌后进入对局，行动方即视角');

  // 非法操作：回 err，同时仍回传 state（与 server.js 行为一致）
  msgs.length = 0;
  sb.localSend({ t: 'action', action: { type: 'deploy', hand: 99, slot: 0 } });
  const err = msgs.find((m) => m.t === 'err');
  assert(err && err.msg.indexOf('手牌') >= 0, '非法部署应提示手牌不存在');
  assert(msgs.some((m) => m.t === 'state'), '非法操作后仍会回传 state');

  // 结束回合 → 视角切到另一方
  msgs.length = 0;
  const activeBefore = st.you;
  sb.localSend({ t: 'action', action: { type: 'endTurn' } });
  st = msgs.filter((m) => m.t === 'state').pop();
  assert(st && st.you !== activeBefore && st.view.phase === 'play', '结束回合后视角应切到另一方');

  // 再来一局：重置对局但保留两边卡组
  msgs.length = 0;
  sb.localSend({ t: 'rematch' });
  st = msgs.filter((m) => m.t === 'state').pop();
  assert(st && st.view.phase === 'mulligan' && st.view.me.life === 10, '再来一局应重置对局');

  // 刷新恢复：同一份 sessionStorage，重新加载 local.js
  msgs.length = 0;
  sb.localSend({ t: 'action', action: { type: 'mulligan', cards: [] } });
  const before = msgs.filter((m) => m.t === 'state').pop();
  const msgs2 = [];
  sb = bootLocal(mod, msgs2, sb.S.token);
  await sb.localConnect();
  const resumed = msgs2.find((m) => m.t === 'joined');
  const st2 = msgs2.filter((m) => m.t === 'state').pop();
  assert(resumed && resumed.resumed === true && resumed.solo === true, '刷新后应恢复单机对局');
  assert(st2 && st2.you === before.you && st2.view.phase === before.view.phase && st2.view.me.name === before.view.me.name, '恢复后的视角应与刷新前一致');

  // 离开：清掉本地存档；在线操作被拒绝
  msgs2.length = 0;
  sb.localSend({ t: 'leave' });
  assert(global.sessionStorage.getItem('sb_local_game') === null, '离开后应清掉本地存档');
  sb.localSend({ t: 'create', name: 'x' });
  assert(msgs2.some((m) => m.t === 'err' && m.msg.indexOf('离线') >= 0), '离线模式应拒绝创建房间');
}

// 导入失败：遮罩提示失败原因，不进入离线模式、不下发 hello
async function testLocalFail() {
  setupBrowser(PREFIX + 'index.html');
  const msgs = [];
  const sb = bootLocal(null, msgs, '', { fail: '加载引擎文件失败：cards.js（503）' });
  await sb.localConnect();
  const fail = sb.boot.find((c) => c[0] === 'fail');
  assert(fail && fail[1].indexOf('离线引擎导入失败') >= 0 && fail[1].indexOf('cards.js') >= 0,
    '引擎导入失败时遮罩应显示失败原因，实际 ' + JSON.stringify(fail));
  assert(sb.S.local === false, '导入失败后不应停留在离线模式');
  assert(!msgs.some((m) => m.t === 'hello'), '导入失败时不应下发 hello');
}

/* ---------------- sw.js 沙箱测试：mock self / caches / fetch / Response ---------------- */

function MockResponse(body, init) {
  const status = (init && init.status) || 200;
  this.body = String(body == null ? '' : body);
  this.status = status;
  this.ok = status >= 200 && status < 300;
  this.headers = (init && init.headers) || {};
}
MockResponse.prototype.clone = function () {
  return new MockResponse(this.body, { status: this.status, headers: this.headers });
};

function reqUrl(req) {
  if (typeof req === 'string') return req;
  if (req && typeof req.url === 'string') return req.url;
  return String(req);
}

function makeSwSandbox(seed, fetchImpl) {
  const store = new Map();
  if (seed) Object.keys(seed).forEach((k) => store.set(k, seed[k]));
  const stripQuery = (u) => String(u).split('?')[0];
  const cacheObj = {
    async match(req, opts) {
      const key = reqUrl(req);
      if (opts && opts.ignoreSearch) {
        const s = stripQuery(key);
        for (const [k, v] of store.entries()) if (stripQuery(k) === s) return v;
        return undefined;
      }
      return store.has(key) ? store.get(key) : undefined;
    },
    async put(req, res) { store.set(reqUrl(req), res); }
  };
  const opened = new Map();
  const caches = {
    async open(name) {
      if (!opened.has(name)) opened.set(name, cacheObj);
      return opened.get(name);
    },
    async keys() { return Array.from(opened.keys()); },
    async delete(name) { return opened.delete(name); }
  };
  const listeners = {};
  const self = {
    location: { origin: 'https://app.test' },
    registration: { scope: 'https://app.test/app/' },
    skipWaiting() {},
    clients: { claim: () => Promise.resolve() },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); }
  };
  const fetched = [];
  const fetchMock = (input) => {
    const u = reqUrl(input);
    fetched.push(u);
    return fetchImpl(u);
  };
  new Function('self', 'caches', 'fetch', 'Response', swSrc)(self, caches, fetchMock, MockResponse);
  return { store, listeners, fetched };
}

function swFetch(sw, url, mode) {
  let responsePromise = null;
  const waits = [];
  const ev = {
    request: { method: 'GET', url: url, mode: mode || 'cors' },
    respondWith(p) { responsePromise = Promise.resolve(p); },
    waitUntil(p) { waits.push(Promise.resolve(p)); }
  };
  sw.listeners.fetch.forEach((fn) => fn(ev));
  return { response: responsePromise, wait: () => Promise.all(waits) };
}

async function testSw() {
  // a. 无缓存：走网络并写入缓存
  {
    const url = 'https://app.test/app/engine/engine.js';
    const sw = makeSwSandbox(null, async () => new MockResponse('fresh-a', 200));
    const call = swFetch(sw, url);
    const res = await call.response;
    assert(res && res.ok && res.body === 'fresh-a', 'sw 无缓存时应返回网络响应');
    await call.wait();
    assert(sw.store.has(url) && sw.store.get(url).body === 'fresh-a', 'sw 成功响应应写入缓存');
  }

  // b. 有缓存、网络悬挂：先返回旧缓存（约 300ms），网络到达后后台更新缓存
  {
    const url = 'https://app.test/app/engine/cards.js';
    let release = null;
    const netPromise = new Promise((resolve) => { release = () => resolve(new MockResponse('fresh-b', 200)); });
    const sw = makeSwSandbox({ [url]: new MockResponse('old-b', 200) }, () => netPromise);
    const t0 = Date.now();
    const call = swFetch(sw, url);
    const res = await call.response;
    const cost = Date.now() - t0;
    assert(res && res.body === 'old-b', 'sw 网络悬挂时应先返回缓存');
    assert(cost < 2000, 'sw 竞速超时应很快回落缓存，实际耗时 ' + cost + 'ms');
    release();
    await call.wait();
    assert(sw.store.get(url) && sw.store.get(url).body === 'fresh-b', 'sw 后台网络到达后应更新缓存');
  }

  // c. 有缓存、网络拒绝（离线）：立即返回缓存
  {
    const url = 'https://app.test/app/engine/config.js';
    const sw = makeSwSandbox({ [url]: new MockResponse('old-c', 200) }, () => Promise.reject(new Error('offline')));
    const t0 = Date.now();
    const call = swFetch(sw, url);
    const res = await call.response;
    const cost = Date.now() - t0;
    assert(res && res.body === 'old-c', 'sw 网络失败时应返回缓存');
    assert(cost < 2000, 'sw 网络失败时应立即回落缓存，实际耗时 ' + cost + 'ms');
    await call.wait();
    assert(sw.store.get(url).body === 'old-c', 'sw 网络失败时缓存不应被清除');
  }

  // d. cache 预热消息：跳过已缓存 URL，只抓缺失的
  {
    const cached = 'https://app.test/app/style.css';
    const missing = 'https://app.test/app/js/core.js';
    const sw = makeSwSandbox({ [cached]: new MockResponse('old-css', 200) }, async () => new MockResponse('fresh-d', 200));
    const waits = [];
    sw.listeners.message.forEach((fn) => fn({
      data: { type: 'cache', urls: [cached, missing] },
      waitUntil(p) { waits.push(Promise.resolve(p)); }
    }));
    await Promise.all(waits);
    assert(sw.fetched.length === 1 && sw.fetched[0] === missing, 'cache 预热应跳过已缓存 URL，只请求缺失的');
    assert(sw.store.get(missing) && sw.store.get(missing).body === 'fresh-d', 'cache 预热应缓存缺失 URL');
    assert(sw.store.get(cached).body === 'old-css', 'cache 预热不应覆盖已缓存 URL');
  }
}

async function main() {
  const mod = await testLoader();
  await testLoaderRetry();
  await testLocal(mod);
  await testLocalFail();
  await testSw();
  console.log('✅ 离线单机测试通过（' + pass + ' 条断言）：浏览器并行加载引擎 / 导入进度上报 / 遮罩提示与失败 / Service Worker 缓存策略 / 本地传输层单机流程 / 刷新恢复 / 在线操作被拒');
}

main().catch((e) => {
  console.error('❌ 离线单机测试失败：' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
