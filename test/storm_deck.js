'use strict';
/**
 * 指定卡组的内战压力测试：两个玩家都用同一套牌，随机出牌/攻击/指令
 * 用法： node test/storm_deck.js [deckId] [局数]
 */
const { Game } = require('../engine/engine');
const DB = require('../engine/cards');

const deckId = process.argv[2] || 'higurashi';
const N = Number(process.argv[3] || 40);
const deck = DB.decks.find((d) => d.id === deckId);
if (!deck) throw new Error('没有这个卡组：' + deckId);
const CARDS = DB.cards;
const errs = new Map();
const pick = (a) => a[Math.floor(Math.random() * a.length)];

for (let n = 0; n < N; n++) {
  const g = new Game({ p1: 'A', p2: 'B', deckP1: deck, deckP2: deck, config: {} });
  g.first = pick(['P1', 'P2']);
  g.active = g.first;
  const mull = () => [0, 1, 2].filter(() => Math.random() < 0.3);
  g.action('P1', { type: 'mulligan', cards: mull() });
  g.action('P2', { type: 'mulligan', cards: mull() });

  for (let step = 0; step < 300 && g.phase !== 'over'; step++) {
    const pid = g.active;
    const p = g.me(pid);
    const foe = g.foe(pid);
    const hand = p.hand;
    let a;
    const roll = Math.random();
    if (!hand.length) a = { type: 'endTurn' };
    else if (roll < 0.5) {
      const i = Math.floor(Math.random() * hand.length);
      const def = CARDS[hand[i].cid];
      if (def.type === 'command') {
        a = { type: 'command', hand: i };
        if (def.target === 'unit' || def.target === 'enemyUnit') {
          const en = foe.field.filter(Boolean);
          const own = p.field.filter(Boolean);
          if (def.target === 'enemyUnit') { if (en.length) a.target = { kind: 'unit', uid: pick(en).uid }; }
          else if (own.length && Math.random() < 0.5) a.target = { kind: 'unit', uid: pick(own).uid, side: 'ally' };
          else if (en.length) a.target = { kind: 'unit', uid: pick(en).uid };
        } else if (def.target === 'allyUnit') {
          const own = p.field.filter(Boolean);
          if (own.length) a.target = { kind: 'unit', uid: pick(own).uid };
        }
      } else if (def.level === 1) a = { type: 'deploy', hand: i, slot: Math.floor(Math.random() * 3) };
      else a = { type: 'upgrade', hand: i, mats: [] };
    } else if (roll < 0.85) {
      const own = p.field.filter(Boolean);
      if (!own.length) a = { type: 'endTurn' };
      else {
        const u = pick(own);
        const en = foe.field.filter(Boolean);
        a = en.length && Math.random() < 0.7
          ? { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: pick(en).uid } }
          : { type: 'attack', uid: u.uid, target: { kind: 'player' } };
      }
    } else if (p.grave.length && Math.random() < 0.6) {
      a = { type: 'deathrattle', grave: 0 };
    } else a = { type: 'endTurn' };

    try {
      const r = g.action(pid, a);
      if (r && !r.ok && /Cannot read|is not a function|undefined/.test(r.error || '')) {
        errs.set((a.type === 'command' ? hand[a.hand].cid : a.type) + ' | ' + r.error, 1);
      }
    } catch (e) {
      errs.set((a.type === 'command' ? hand[a.hand].cid : a.type) + ' | throw ' + e.message, 1);
    }
  }
}

if (errs.size) {
  [...errs.keys()].forEach((k) => console.log('  ✗', k));
  console.log(`❌ ${errs.size} 个问题`);
  process.exit(1);
}
console.log(`✅ ${deckId} 内战 ${N} 局无异常`);