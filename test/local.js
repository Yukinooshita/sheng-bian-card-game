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
const localSrc = fs.readFileSync(path.join(ROOT, 'public/js/local.js'), 'utf8');
const PREFIX = 'https://example.test/sheng-bian-card-game/';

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

// 模拟浏览器全局：fetch 直接把 URL 映射到仓库里的文件
function setupBrowser(pageUrl) {
  global.location = { href: pageUrl, search: '', protocol: 'https:', host: 'example.test' };
  global.fetch = async (url) => {
    const rel = mapToRepo(String(url));
    const abs = rel ? path.join(ROOT, rel) : null;
    if (!abs || !fs.existsSync(abs)) return { ok: false, status: 404, text: async () => '404' };
    const text = fs.readFileSync(abs, 'utf8');
    return { ok: true, status: 200, text: async () => text };
  };
  global.document = { getElementById: () => null, querySelector: () => null };
  global.localStorage = makeStorage();
  global.sessionStorage = makeStorage();
  global.window = global;
  global.SB = {};
}

function bootLocal(mod, msgs, token) {
  global.SB = {
    $: () => null,
    S: { token: token || '' },
    toast: () => {},
    handle: (m) => msgs.push(m),
    loadEngine: async () => mod
  };
  new Function(localSrc)();
  return global.SB;
}

async function testLoader() {
  // 布局一：仓库根发布，页面在 public/index.html，引擎在 ../engine/
  setupBrowser(PREFIX + 'public/index.html');
  new Function(loaderSrc)();
  const mod = await global.SB.loadEngine();
  assert(typeof mod.engine.Game === 'function', '加载器应拿到 Game 构造函数');
  assert(mod.engine.DECKS.length === 27, '应加载 27 套卡组，实际 ' + mod.engine.DECKS.length);
  assert(mod.cards.KW_DESC && Object.keys(mod.cards.KW_DESC).length > 0, '应拿到关键词释义 KW_DESC');
  assert(mod.config.actionPointsPerTurn === 3, '应加载 config');
  assert(global.SB.engineUrls().length >= 50, '应记录全部已加载的引擎文件地址');
  const again = await global.SB.loadEngine();
  assert(again === mod, '重复 loadEngine 应返回缓存');

  // 布局二：站点根目录组装（index.html 与 engine/ 并列，GitHub Pages Actions 用这种）
  setupBrowser(PREFIX + 'index.html');
  new Function(loaderSrc)();
  const mod2 = await global.SB.loadEngine();
  assert(typeof mod2.engine.Game === 'function', '站点根目录布局也应能加载引擎');

  const g = new mod2.engine.Game({
    p1: '甲', p2: '乙', deckP1: mod2.engine.DECKS[0], deckP2: mod2.engine.DECKS[1], config: { interactive: true }
  });
  assert(g.phase === 'mulligan', '浏览器加载的引擎应能开出新对局');
  return mod;
}

async function testLocal(mod) {
  setupBrowser(PREFIX + 'index.html');
  const msgs = [];
  let sb = bootLocal(mod, msgs);
  await sb.localConnect();

  const hello = msgs.find((m) => m.t === 'hello');
  assert(hello && Object.keys(hello.cards).length > 100, '本地 hello 应下发卡池');
  assert(hello.kwDesc && Object.keys(hello.kwDesc).length > 0, '本地 hello 应下发关键词释义');
  assert(hello.decks.length === 27, '本地 hello 应下发 27 套卡组');
  assert(sb.S.local === true, '连接后应标记本地模式');
  assert(sb.S.token && sb.S.token.length >= 8, '应生成 token');

  msgs.length = 0;
  sb.localSend({ t: 'createSolo', name: '测试员', deckA: 'yan', deckB: 'sen' });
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

async function main() {
  const mod = await testLoader();
  await testLocal(mod);
  console.log('✅ 离线单机测试通过（' + pass + ' 条断言）：浏览器加载引擎 / 本地传输层单机流程 / 刷新恢复 / 在线操作被拒');
}

main().catch((e) => {
  console.error('❌ 离线单机测试失败：' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
