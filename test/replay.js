'use strict';
/**
 * 对局记录与回放：记录必须能从“种子 + 卡组 + 动作序列”重放出完全相同的状态。
 * 用法： node test/replay.js
 *
 * 这一层是悔棋 / 回放 / 断线重连的地基：
 *   回放整局      = replay(record)
 *   悔棋到第 N 步 = replay({ ...record, actions: record.actions.slice(0, N) })
 * 只要随机与快照可复现（test/deterministic.js），这里就必须逐字一致。
 */
const { Game, DECKS, replay } = require('../engine/engine');
const CARDS = require('../engine/cards').cards;

let pass = 0;
const fails = [];
function ok(cond, msg) {
  if (cond) pass++;
  else fails.push(msg);
}

/* 测试自带的简易机器人：部署 Ⅰ 级 → 攻击 → 结束回合，不做指令（避免 pending 选择） */
function drive(game, maxSteps) {
  let guard = 0;
  while (game.phase === 'play' && guard++ < maxSteps) {
    const pid = game.active;
    const me = game.me(pid);
    const slot = me.field.findIndex((u) => !u);
    const idx = me.hand.findIndex((c) => {
      const def = CARDS[c.cid];
      return def && def.type === 'unit' && def.level === 1;
    });
    if (slot >= 0 && idx >= 0 && me.ap >= game.cfg.deployCost) {
      const r = game.action(pid, { type: 'deploy', hand: idx, slot });
      if (r.ok) continue;
    }

    const attacker = me.field.filter(Boolean).find((u) => (u.attacksLeft || 0) > 0 && !u.sick && !u.stunned);
    const target = game.foe(pid).field.filter(Boolean).find((u) => game.targetable(pid, u));
    if (attacker && target && me.ap >= game.cfg.attackCost) {
      const r = game.action(pid, { type: 'attack', uid: attacker.uid, target: { kind: 'unit', uid: target.uid } });
      if (r.ok) continue;
    }

    const end = game.action(pid, { type: 'endTurn' });
    if (!end.ok) break;
  }
  return game;
}

function playout(seed, steps) {
  const g = new Game({ p1: '记录A', p2: '记录B', deckP1: DECKS[0], deckP2: DECKS[1], seed });
  g.action('P1', { type: 'mulligan', cards: [] });
  g.action('P2', { type: 'mulligan', cards: [] });
  return drive(g, steps);
}

/* 1. 记录的形状：只存种子 / 卡组 / 动作，不存状态快照 */
{
  const g = playout(20261215, 60);
  const rec = g.record();
  const keys = Object.keys(rec).sort().join(',');
  ok(keys === 'actions,config,deckP1,deckP2,fingerprint,p1,p2,seed,turns,winner', '记录字段应只有种子/卡组/动作/结果：' + keys);
  ok(rec.seed === 20261215, '记录应带种子');
  ok(rec.deckP1 === DECKS[0].id && rec.deckP2 === DECKS[1].id, '记录应带卡组 id');
  ok(rec.actions.length > 0, '跑过若干回合后动作序列不应为空');
  ok(rec.fingerprint === g.fingerprint(), '记录里的指纹应等于取记录时的状态指纹');
  ok(!('players' in rec) && !('logs' in rec), '记录里不应带玩家手牌、牌库等隐藏状态');
}

/* 2. 整局重放：指纹、胜者、回合数、日志条数逐项一致 */
{
  const g = playout(20261215, 60);
  const rec = g.record();
  const back = replay(rec);
  ok(back.fingerprint() === rec.fingerprint, `重放后指纹应一致：${back.fingerprint()} vs ${rec.fingerprint}`);
  ok(back.winner === g.winner, '重放后胜者应一致');
  ok(back.turn === g.turn, '重放后回合数应一致');
  ok(back.logs.length === g.logs.length, '重放后日志条数应一致');
  ok(back.record().actions.length === rec.actions.length, '重放过程不应吞掉动作');
}

/* 3. 经过一次 JSON 序列化仍能重放（记录要能存数据库 / 进日志） */
{
  const g = playout(31415926, 40);
  const rec = g.record();
  const copy = JSON.parse(JSON.stringify(rec));
  const back = replay(copy);
  ok(back.fingerprint() === rec.fingerprint, 'JSON 往返后重放指纹应一致');
}

/* 4. 被拒绝的动作不进入记录（否则回放第一步就会失败） */
{
  const g = new Game({ p1: 'A', p2: 'B', deckP1: DECKS[0], deckP2: DECKS[1], seed: 7 });
  g.action('P1', { type: 'mulligan', cards: [] });
  g.action('P2', { type: 'mulligan', cards: [] });
  const before = g.record().actions.length;
  const bad = g.action('P1', { type: 'deploy', hand: 99, slot: 0 });
  ok(bad.ok === false, '越界手牌应被拒绝');
  ok(g.record().actions.length === before, '被拒绝的动作不能进记录');
}

/* 5. 悔棋：重放前 N 步可重复，且与终局不同 */
{
  const g = playout(2718281, 60);
  const rec = g.record();
  const k = Math.min(5, rec.actions.length - 1);
  ok(k > 0, '样本对局至少应有 2 个动作');
  const cut = Object.assign({}, rec, { actions: rec.actions.slice(0, k) });
  const a = replay(cut);
  const b = replay(cut);
  ok(a.fingerprint() === b.fingerprint(), '同一前缀重放两次指纹应一致');
  ok(a.fingerprint() !== rec.fingerprint, '前缀状态与终局状态不应相同');
  ok(a.record().actions.length === k, '前缀记录的动作数应等于 N');
}

/* 6. 篡改动作：回放要失败并指出步号，而不是静默跑出一局别的对局 */
{
  const g = playout(1618033, 30);
  const rec = g.record();
  const broken = Object.assign({}, rec, {
    actions: rec.actions.map((item, i) => (i === 0 ? { pid: item.pid, action: { type: 'deploy', hand: 99, slot: 0 } } : item))
  });
  let message = '';
  try {
    replay(broken);
  } catch (e) {
    message = e.message;
  }
  ok(/第 1 步/.test(message), '回放失败应指出步号，实际：' + (message || '没有报错'));
}

console.log(`对局回放断言：${pass} 条通过 / ${fails.length} 条失败`);
if (fails.length) {
  fails.forEach((m) => console.log('  ✗ ' + m));
  process.exit(1);
}
console.log('✅ 对局记录与回放测试全部通过');
