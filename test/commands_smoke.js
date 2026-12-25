'use strict';
/**
 * 全部卡组的指令卡 + 单位触发 冒烟扫描
 * 目的：任何一张指令卡在合法条件下使用都不应该抛异常
 * 用法： node test/commands_smoke.js
 */
const { Game } = require('../engine/engine');
const DB = require('../engine/cards');

const CARDS = DB.cards;
require('./legacy_cards').inject(['u_yan_1']);
let checked = 0;
const errors = [];
// 记录每张指令被扫描的次数，末尾核对指定指令确实覆盖到（见文件尾的孤独摇滚三条）
const attempted = new Map();

function deck(id, units, cmds) {
  return { id, name: id, units, commands: cmds || [], desc: '' };
}

function fresh() {
  const g = new Game({
    p1: 'A', p2: 'B',
    deckP1: deck('a', [['u_yan_1', 30]]),
    deckP2: deck('b', [['u_yan_1', 30]]),
    config: {}
  });
  g.first = 'P1';
  g.active = 'P1';
  g.action('P1', { type: 'mulligan', cards: [] });
  g.action('P2', { type: 'mulligan', cards: [] });
  return g;
}

function put(g, pid, cid, slot) {
  const u = g.makeUnit(cid, pid);
  u.sick = false;
  u.attacksLeft = u.maxAttacks;
  g.me(pid).field[slot] = u;
  g.recalcAll();
  return u;
}

// 场上摆一套「什么机制都可能有」的场景，让指令有目标可选
function scaffold(g, pid) {
  const me = g.me(pid);
  // 找每个等级各一张单位卡做靶子
  const byLevel = {};
  Object.entries(CARDS).forEach(([cid, d]) => {
    if (d.type === 'unit' && !d.token && !byLevel[d.level]) byLevel[d.level] = cid;
  });
  let slot = 0;
  // 高等级放前面：霸王色这类指令要求场上有 Ⅳ 级
  [5, 4, 2, 1, 3].forEach((lv) => {
    if (slot >= 3 || !byLevel[lv]) return;
    put(g, pid, byLevel[lv], slot++);
  });
  me.ap = 99;
  me.hp = 10;
  // 手牌给点东西，避免“手里没牌”分支崩
  for (let i = 0; i < 3; i++) me.hand.push({ cid: 'u_yan_1', uses: 0 });
  me.discard.push('u_yan_1', 'u_yan_1');
  me.grave.push('u_yan_1', 'u_yan_1');
}

// 目标必须满足卡面限制（不可压制 / 隐匿），否则冒烟会被“合法拒绝”误报成崩溃；
// 「不受敌方指令影响」的单位现在允许被选中（指令正常施放、只跳过它），不再从候选里排除
function validTargets(list, def, g, pid, foeSide) {
  const chosen = (def.effects || []).filter((e) => e.target === 'chosen');
  const suppressOnly = chosen.length > 0 && chosen.every((e) => String(e.op).indexOf('suppress') === 0);
  return list.filter((u) => {
    if (foeSide && !g.targetable(pid, u)) return false;
    if (suppressOnly && u.kw && u.kw.unsuppressible) return false;
    return true;
  });
}

function tryCommand(cid, targetMode) {
  const g = fresh();
  scaffold(g, 'P1');
  scaffold(g, 'P2');
  const p = g.me('P1');
  p.hand.push({ cid, uses: 0 });
  const idx = p.hand.length - 1;
  const def = CARDS[cid];
  const action = { type: 'command', hand: idx };
  if (targetMode === 'skip') {
    action.skipTarget = true;
  } else if (def.target === 'enemyUnit') {
    const foe = validTargets(g.me('P2').field.filter(Boolean), def, g, 'P1', true)[0];
    action.target = { kind: 'unit', uid: foe ? foe.uid : 'x' };
  } else if (def.target === 'allyUnit') {
    const own = validTargets(p.field.filter(Boolean), def, g, 'P1', false)[0];
    action.target = { kind: 'unit', uid: own ? own.uid : 'x' };
  } else if (def.target === 'unit') {
    if (targetMode === 'ally') {
      const own = validTargets(p.field.filter(Boolean), def, g, 'P1', false)[0];
      action.target = { kind: 'unit', uid: own ? own.uid : 'x', side: 'ally' };
    } else {
      const foe = validTargets(g.me('P2').field.filter(Boolean), def, g, 'P1', true)[0];
      action.target = { kind: 'unit', uid: foe ? foe.uid : 'x' };
    }
  }
  checked++;
  attempted.set(cid, (attempted.get(cid) || 0) + 1);
  let r;
  try {
    r = g.action('P1', action);
  } catch (e) {
    errors.push([cid, def.name, 'throw: ' + e.message]);
    return;
  }
  if (!r.ok) {
    errors.push([cid, def.name, 'fail: ' + r.error]);
    return;
  }
  // 用完之后状态还应当能被序列化（前端要读）
  try {
    g.view('P1');
    g.view('P2');
  } catch (e) {
    errors.push([cid, def.name, 'view throw: ' + e.message]);
  }
  // 继续把回合走完，检查遗留状态
  try {
    g.action('P1', { type: 'endTurn' });
    g.action('P2', { type: 'endTurn' });
  } catch (e) {
    errors.push([cid, def.name, 'endTurn throw: ' + e.message]);
  }
}

const all = Object.keys(CARDS).filter((cid) => CARDS[cid].type === 'command');
// 「消逝」这类卡本身没有使用效果，只有被除外/进弃牌时才触发（exileEffects / discardEffects），
// 从手里打出去什么都不该发生（服务器应当拒绝且不扣行动点）。这里单独核对它们确实带触发钩子。
const passive = [];
const commands = [];
all.forEach((cid) => {
  const def = CARDS[cid];
  const eff = Array.isArray(def.effects) ? def.effects : [];
  if (eff.length) commands.push(cid);
  else passive.push(cid);
});
commands.forEach((cid) => {
  const def = CARDS[cid];
  if (def.target === 'unit') {
    tryCommand(cid, 'foe');
    tryCommand(cid, 'ally');
  } else {
    tryCommand(cid, 'foe');
  }
});
// 有后续独立效果的指令：跳过选目标也应能正常结算
const skippable = commands.filter((cid) => {
  const def = CARDS[cid];
  const eff = Array.isArray(def.effects) ? def.effects : [];
  return def.target && eff.some((e) => e.target === 'chosen') && eff.some((e) => e.target !== 'chosen');
});
skippable.forEach((cid) => tryCommand(cid, 'skip'));
// 被动型指令：从手里打出去必须失败，且不消耗行动点
passive.forEach((cid) => {
  const def = CARDS[cid];
  if (!def.exileEffects && !def.discardEffects) {
    errors.push([cid, def.name, '没有使用效果，也没有除外/弃牌触发']);
    return;
  }
  const g = fresh();
  scaffold(g, 'P1');
  const p = g.me('P1');
  p.ap = 3;
  p.hand.push({ cid, uses: 0 });
  const r = g.action('P1', { type: 'command', hand: p.hand.length - 1 });
  if (r.ok) errors.push([cid, def.name, '被动型指令被打出却没有报错']);
  else if (p.ap !== 3) errors.push([cid, def.name, '被动型指令失败却扣了行动点']);
});

console.log(
  `扫描 ${checked} 次指令使用，涉及 ${commands.length} 张可主动使用的指令卡` +
    (passive.length ? `；另有 ${passive.length} 张被动触发的指令卡（${passive.map((c) => CARDS[c].name).join('、')}）核对为“打出不结算”` : '')
);
// 孤独摇滚三条指令必须真的被使用到：卡面没有 effects 的指令会落到 passive 分支，
// 这里显式核对，避免以后改动把它们悄悄变成「打出不结算」而冒烟仍然通过。
// 阴暗地爬行是“任意一方单位 + 跳过此效果”，要覆盖敌方目标、己方目标与跳过三种用法。
const mustCover = { c_boc_1: 3, c_boc_2: 1, c_boc_3: 1 };
Object.keys(mustCover).forEach((cid) => {
  const n = attempted.get(cid) || 0;
  console.log(`  · ${cid} ${CARDS[cid].name}：扫描 ${n} 次`);
  if (n < mustCover[cid]) {
    errors.push([cid, CARDS[cid].name, `应至少扫描 ${mustCover[cid]} 次，实际 ${n} 次`]);
  }
});
if (errors.length) {
  const uniq = [];
  const seen = new Set();
  errors.forEach((e) => {
    const k = e[0] + e[2];
    if (seen.has(k)) return;
    seen.add(k);
    uniq.push(e);
  });
  uniq.forEach((e) => console.log('  ✗', e[0], e[1], e[2]));
  console.log(`❌ 共 ${uniq.length} 个问题`);
  process.exit(1);
} else {
  console.log('✅ 全部指令卡使用无异常');
}