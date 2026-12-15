'use strict';
/**
 * 可复现性断言：随机源、整局重放、失败回滚。
 * 用法： node test/deterministic.js
 *
 * 这里不测具体规则，只测“同一份种子 + 同一串动作，结果必须完全一样”。
 * 规则细节有 rules.js / rules_new.js / mechanics.js；这一层挂了说明随机没接干净，
 * 之后 sim 报的错都没法按种子复现。
 */
const { Game, DECKS } = require('../engine/engine');
const RNG = require('../engine/rng');
const { runGame } = require('./sim');

let pass = 0;
const fails = [];
function ok(cond, msg) {
  if (cond) pass++;
  else fails.push(msg);
}

function fresh(seed) {
  return new Game({ p1: 'A', p2: 'B', deckP1: DECKS[0], deckP2: DECKS[1], seed });
}

function open(g) {
  g.action('P1', { type: 'mulligan', cards: [] });
  g.action('P2', { type: 'mulligan', cards: [] });
  return g;
}

/* 1. 随机源本身 */
{
  const a = RNG.create(42);
  const b = RNG.create(42);
  const xs = [];
  const ys = [];
  for (let i = 0; i < 20; i++) { xs.push(a.next()); ys.push(b.next()); }
  ok(xs.join() === ys.join(), '同种子两次生成的数列应完全相同');

  ok(RNG.create(43).next() !== xs[0], '不同种子的第一个数不该相同');

  const zero = RNG.create(0);
  ok(zero.seed !== 0, '种子 0 要被兜底成非零，否则 xorshift 会卡死在 0');

  const arr = [1, 2, 3, 4, 5];
  RNG.create(7).shuffle(arr);
  ok(arr.slice().sort().join() === '1,2,3,4,5', '洗牌不能丢牌或复制牌');

  const r = RNG.create(9);
  const before = r.state();
  r.next();
  ok(r.state() !== before, 'next() 之后状态应推进');
  r.restore(before);
  ok(r.state() === before, 'restore() 应把状态还原');
}

/* 2. 整局：同种子两次跑完，指纹、胜者、回合数都一致 */
{
  const a = runGame(0, 123456);
  const b = runGame(0, 123456);
  ok(a.fingerprint === b.fingerprint, `同种子两局指纹应相同：${a.fingerprint} vs ${b.fingerprint}`);
  ok(a.winner === b.winner && a.turns === b.turns, '同种子两局胜者与回合数应相同');

  const c = runGame(0, 654321);
  ok(c.fingerprint !== a.fingerprint, '换种子后指纹应不同（否则随机源没真正接上）');
}

/* 3. 失败的行动：整局回滚，随机状态也回滚 */
{
  const g1 = open(fresh(20261215));
  const g2 = open(fresh(20261215));
  ok(g1.fingerprint() === g2.fingerprint(), '同种子开局后指纹应一致');

  const bad = g1.action('P1', { type: 'deploy', hand: 99, slot: 0 });
  ok(bad.ok === false, '越界手牌应被拒绝');
  ok(g1.fingerprint() === g2.fingerprint(), '被拒绝的行动不能留下任何状态或随机数消耗');

  const good = g1.action('P1', { type: 'endTurn' });
  ok(good.ok === true, '回合结束应成功');
  const same = g2.action('P1', { type: 'endTurn' });
  ok(same.ok === true, '另一局同样能回合结束');
  ok(g1.fingerprint() === g2.fingerprint(), '之后继续同样的动作，两局仍应一致');
}

/* 4. 两局用同一个种子但不同的动作序列，指纹应分开（防止指纹退化成常量） */
{
  const g1 = open(fresh(777));
  const g2 = open(fresh(777));
  g1.action('P1', { type: 'endTurn' });
  ok(g1.fingerprint() !== g2.fingerprint(), '动作不同，指纹必须不同');
}

console.log(`可复现性断言：${pass} 条通过 / ${fails.length} 条失败`);
if (fails.length) {
  fails.forEach((m) => console.log('  ✗ ' + m));
  process.exit(1);
}
console.log('✅ 可复现性测试全部通过');
