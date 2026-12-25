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

/* 7. 含新 pending 动作（沙耶香修复 / 碎裂选目标 / 奇迹与魔法两步）的小圆对局可完整重放 */
{
  const dots = DECKS.find((d) => d.id === 'madoka');
  function answerPending(game, pid) {
    const p = game.me(pid);
    const item = (p.pending || [])[0];
    if (!item) return null;
    if (item.kind === 'repairPick') return game.action(pid, { type: 'repairPick', skip: true });
    if (item.kind === 'discardPick') {
      const need = item.n || 1;
      const idxs = [];
      for (let i = 0; i < p.hand.length && idxs.length < need; i++) {
        if (game.matchDiscardFilter(p.hand[i].cid, item.filter)) idxs.push(i);
      }
      return game.action(pid, { type: 'discardPick', cards: idxs });
    }
    if (item.kind === 'immediateAttackPick') {
      const t = game.immediateTargets(pid);
      if (t.units.length) {
        return game.action(pid, { type: 'immediateAttackPick', target: { kind: 'unit', uid: t.units[0].uid } });
      }
      return game.action(pid, { type: 'immediateAttackPick', target: { kind: 'player' } });
    }
    if (item.kind === 'handToGravePick') {
      return game.action(pid, { type: 'handToGravePick', hand: p.hand.length - 1 });
    }
    if (item.kind === 'graveUnitPick') {
      const idx = p.grave.findIndex((cid) => CARDS[cid] && CARDS[cid].type === 'unit');
      return game.action(pid, { type: 'graveUnitPick', index: idx });
    }
    if (item.kind === 'slotPick') {
      const slot = (item.slots || []).find((s) => !p.field[s]);
      return slot == null ? null : game.action(pid, { type: 'slotPick', slot });
    }
    return null;
  }
  function madokaDrive(game, maxSteps) {
    let guard = 0;
    while (game.phase === 'play' && guard++ < maxSteps) {
      const pid = game.active;
      const me = game.me(pid);
      if (me.pending && me.pending.length) {
        const pr = answerPending(game, pid);
        if (pr && pr.ok) continue;
        break;
      }
      let acted = false;
      // 1) 部署 Ⅰ 级
      const slot = me.field.findIndex((u) => !u);
      const i1 = me.hand.findIndex((c) => CARDS[c.cid].type === 'unit' && CARDS[c.cid].level === 1);
      if (slot >= 0 && i1 >= 0 && me.ap >= game.cfg.deployCost) {
        const r = game.action(pid, { type: 'deploy', hand: i1, slot });
        if (r.ok) acted = true;
      }
      if (acted) continue;
      // 2) 指令
      for (let i = 0; i < me.hand.length && !acted; i++) {
        const def = CARDS[me.hand[i].cid];
        if (def.type !== 'command' || (def.cost || 0) > me.ap) continue;
        let target;
        if (def.target === 'allyUnit') {
          const u = me.field.filter(Boolean)[0];
          if (!u) continue;
          target = { kind: 'unit', uid: u.uid };
        }
        const r = game.action(pid, { type: 'command', hand: i, target });
        if (r.ok) acted = true;
      }
      if (acted) continue;
      // 3) 升变（枚举材料组合）
      const uids = me.field.filter(Boolean).map((u) => u.uid);
      const combos = [];
      const pick = (start, cur) => {
        if (cur.length) combos.push(cur.slice());
        if (cur.length >= 3) return;
        for (let k = start; k < uids.length; k++) { cur.push(uids[k]); pick(k + 1, cur); cur.pop(); }
      };
      pick(0, []);
      for (let i = 0; i < me.hand.length && !acted; i++) {
        const def = CARDS[me.hand[i].cid];
        if (def.type !== 'unit' || def.level < 2) continue;
        for (const combo of combos) {
          // 材料先离场：可选落点 = 现有空槽 + 材料槽，取第一个（真人升变必须传 slot）
          const freed = new Set(combo);
          let dest = -1;
          for (let s = 0; s < me.field.length; s++) {
            if (!me.field[s] || freed.has(me.field[s].uid)) { dest = s; break; }
          }
          if (dest < 0) continue;
          const r = game.action(pid, { type: 'upgrade', hand: i, slot: dest, materials: combo });
          if (r.ok) { acted = true; break; }
        }
      }
      if (acted) continue;
      // 4) 攻击
      const attacker = me.field.filter(Boolean).find((u) => (u.attacksLeft || 0) > 0 && !u.sick && !u.stunned && u.suppress < 2);
      if (attacker && me.ap >= game.cfg.attackCost) {
        const targets = game.foe(pid).field.filter(Boolean).filter((u) => game.targetable(pid, u));
        if (targets.length) {
          const r = game.action(pid, { type: 'attack', uid: attacker.uid, target: { kind: 'unit', uid: targets[0].uid } });
          if (r.ok) continue;
        } else {
          const r = game.action(pid, { type: 'attack', uid: attacker.uid, target: { kind: 'player' } });
          if (r.ok) continue;
        }
      }
      const end = game.action(pid, { type: 'endTurn' });
      if (!end.ok) break;
    }
    return game;
  }
  const seen = new Set();
  let allReplayOk = true;
  let sampleActions = 0;
  [20261218, 424242, 996633].forEach((seed) => {
    const g = new Game({ p1: '小圆A', p2: '小圆B', deckP1: dots, deckP2: dots, seed, config: { interactive: true } });
    g.action('P1', { type: 'mulligan', cards: [] });
    g.action('P2', { type: 'mulligan', cards: [] });
    madokaDrive(g, 500);
    const rec = g.record();
    rec.actions.forEach((x) => seen.add(x.action.type));
    sampleActions += rec.actions.length;
    const back = replay(rec);
    if (back.fingerprint() !== rec.fingerprint || back.record().actions.length !== rec.actions.length) allReplayOk = false;
  });
  ok(sampleActions > 0, '小圆对局样本应有动作');
  ok(seen.has('repairPick'), '样本应覆盖沙耶香修复的 pending 动作');
  ok(seen.has('immediateAttackPick'), '样本应覆盖碎裂/巴麻美立即攻击的 pending 动作');
  ok(seen.has('handToGravePick') && seen.has('graveUnitPick'), '样本应覆盖奇迹与魔法两步 pending 动作');
  ok(allReplayOk, '含新 pending 动作的对局整局重放指纹与动作数应一致');
}

console.log(`对局回放断言：${pass} 条通过 / ${fails.length} 条失败`);
if (fails.length) {
  fails.forEach((m) => console.log('  ✗ ' + m));
  process.exit(1);
}
console.log('✅ 对局记录与回放测试全部通过');
