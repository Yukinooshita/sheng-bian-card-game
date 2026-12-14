'use strict';
/**
 * 指令风暴：把全部指令卡塞进手里，随机目标反复使用，抓异常
 * 用法： node test/commands_storm.js [轮数]
 */
const { Game } = require('../engine/engine');
const DB = require('../engine/cards');

const ROUNDS = Number(process.argv[2] || 40);
const CARDS = DB.cards;
const allCommands = Object.keys(CARDS).filter((cid) => CARDS[cid].type === 'command');
const allUnits = Object.keys(CARDS).filter((cid) => CARDS[cid].type === 'unit' && !CARDS[cid].token);
const errs = new Map();
const pick = (a) => a[Math.floor(Math.random() * a.length)];

function deckOf(units) {
  const u = {};
  units.forEach((cid) => { u[cid] = (u[cid] || 0) + 1; });
  return { id: 'x', name: 'x', units: Object.entries(u), commands: [], desc: '' };
}

for (let round = 0; round < ROUNDS; round++) {
  const g = new Game({
    p1: 'A', p2: 'B',
    deckP1: deckOf([pick(allUnits), pick(allUnits), pick(allUnits)]),
    deckP2: deckOf([pick(allUnits), pick(allUnits), pick(allUnits)]),
    config: {}
  });
  g.first = 'P1';
  g.active = 'P1';
  g.action('P1', { type: 'mulligan', cards: [] });
  g.action('P2', { type: 'mulligan', cards: [] });

  ['P1', 'P2'].forEach((pid) => {
    const p = g.me(pid);
    p.ap = 99;
    p.hp = 30;
    p.life = 30;
    for (let s = 0; s < 3; s++) {
      if (Math.random() < 0.8) {
        const u = g.makeUnit(pick(allUnits), pid);
        u.sick = false;
        p.field[s] = u;
      }
    }
    for (let i = 0; i < 6; i++) p.hand.push({ cid: pick(allCommands), uses: 0 });
  });
  g.recalcAll();

  for (let step = 0; step < 60 && g.phase !== 'over'; step++) {
    const pid = g.active;
    const p = g.me(pid);
    const foe = g.foe(pid);
    if (!p.hand.length) {
      g.action(pid, { type: 'endTurn' });
      continue;
    }
    const i = Math.floor(Math.random() * p.hand.length);
    const cid = p.hand[i].cid;
    const def = CARDS[cid];
    const a = { type: 'command', hand: i };
    if (def.target === 'enemyUnit') {
      const en = foe.field.filter(Boolean);
      if (en.length) a.target = { kind: 'unit', uid: pick(en).uid };
    } else if (def.target === 'allyUnit') {
      const own = p.field.filter(Boolean);
      if (own.length) a.target = { kind: 'unit', uid: pick(own).uid };
    } else if (def.target === 'unit') {
      const own = p.field.filter(Boolean);
      const en = foe.field.filter(Boolean);
      const useOwn = Math.random() < 0.5;
      if (useOwn && own.length) a.target = { kind: 'unit', uid: pick(own).uid, side: 'ally' };
      else if (en.length) a.target = { kind: 'unit', uid: pick(en).uid };
    }
    let r;
    try {
      r = g.action(pid, a);
    } catch (e) {
      errs.set(cid + ' | throw ' + e.message, 1);
      continue;
    }
    if (!r.ok && /Cannot read|is not a function|undefined/.test(r.error)) errs.set(cid + ' ' + def.name + ' | ' + r.error, 1);
    try { g.view('P1'); } catch (e) { errs.set(cid + ' | view ' + e.message, 1); }
  }
}

if (errs.size) {
  [...errs.keys()].forEach((k) => console.log('  ✗', k));
  console.log(`❌ ${errs.size} 个问题`);
  process.exit(1);
} else {
  console.log(`✅ ${ROUNDS} 轮指令风暴无异常`);
}