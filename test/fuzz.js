'use strict';
/**
 * 随机对局模糊测试：随机出牌（含指令、升变、攻击、亡计），抓异常
 * 用法： node test/fuzz.js [局数]
 */
const { Game } = require('../engine/engine');
const DB = require('../engine/cards');

const N = Number(process.argv[2] || 200);
const INTERACTIVE = process.env.INTERACTIVE === '1';
const CARDS = DB.cards;
const deckIds = DB.decks.map((d) => d.id);
const byId = new Map(DB.decks.map((d) => [d.id, d]));
const errs = new Map();

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function runGame(seedIdx) {
  const d1 = byId.get(pick(deckIds));
  const d2 = byId.get(pick(deckIds));
  const g = new Game({ p1: 'A', p2: 'B', deckP1: d1, deckP2: d2, config: { interactive: INTERACTIVE } });
  const autoPick = () => {
    let guard = 0;
    while (guard++ < 12 && g.phase !== 'over') {
      const q = ['P1', 'P2'].find((x) => g.hasPending(x));
      if (!q) return;
      const it = g.me(q).pending[0];
      if (it.kind === 'discard') {
        const idx = g.me(q).hand.map((c, i) => i).slice(0, it.n);
        const r0 = g.action(q, { type: 'discardPick', cards: idx });
        if (!r0.ok) errs.set('pending discard | ' + r0.error, 1);
      } else if (it.kind === 'suppress') {
        const list = g.foe(q).field.filter((u) => u && !(u.kw && u.kw.unsuppressible));
        const r0 = list.length
          ? g.action(q, { type: 'suppressPick', uid: list[0].uid })
          : g.action(q, { type: 'suppressPick', skip: true });
        if (!r0.ok) errs.set('pending suppress | ' + r0.error, 1);
      } else if (it.kind === 'harmOrLifePick') {
        const cand = g.fieldUnits(q).filter((u) => !Array.isArray(it.uids) || it.uids.indexOf(u.uid) >= 0);
        const act = Math.random() < 0.5 || !cand.length
          ? { type: 'harmOrLifePick', life: true }
          : { type: 'harmOrLifePick', uid: cand[0].uid };
        const r0 = g.action(q, act);
        if (!r0.ok) errs.set('pending harmOrLife | ' + r0.error, 1);
      } else {
        const u = g.fieldUnits(q).filter((x) => !Array.isArray(it.uids) || it.uids.indexOf(x.uid) >= 0)[0];
        if (!u) return;
        const r0 = g.action(q, { type: 'allyDamagePick', uid: u.uid });
        if (!r0.ok) errs.set('pending damage | ' + it.kind + ' | ' + r0.error, 1);
      }
    }
  };
  g.first = pick(['P1', 'P2']);
  g.active = g.first;
  const mp = () => {
    const n = 1 + Math.floor(Math.random() * 3);
    const list = [];
    for (let i = 0; i < n; i++) list.push(Math.floor(Math.random() * 5));
    return list;
  };
  g.action('P1', { type: 'mulligan', cards: mp() });
  g.action('P2', { type: 'mulligan', cards: mp() });
  if (g.phase === 'over') return;

  for (let step = 0; step < 400 && g.phase !== 'over'; step++) {
    const pid = g.active;
    const p = g.me(pid);
    const foe = g.foe(pid);
    const roll = Math.random();
    let a = null;
    const hand = p.hand;
    if (!hand.length) { a = { type: 'endTurn' }; }
    else if (roll < 0.45) {
      // 出单位 / 升变
      const i = Math.floor(Math.random() * hand.length);
      const def = CARDS[hand[i].cid];
      if (def.type === 'command') a = { type: 'command', hand: i };
      else if (def.level === 1) a = { type: 'deploy', hand: i, slot: Math.floor(Math.random() * 3) };
      else a = { type: 'upgrade', hand: i, mats: [] };
      if (a.type === 'command' && def.target) {
        const own = p.field.filter(Boolean);
        const en = foe.field.filter(Boolean);
        if (def.target === 'enemyUnit' && en.length) a.target = { kind: 'unit', uid: pick(en).uid };
        else if (def.target === 'allyUnit' && own.length) a.target = { kind: 'unit', uid: pick(own).uid };
        else if (def.target === 'unit') {
          const all = own.concat(en);
          if (all.length) a.target = { kind: 'unit', uid: pick(all).uid, side: own.includes(pick(all)) ? 'ally' : undefined };
        }
      }
    } else if (roll < 0.75) {
      const own = p.field.filter(Boolean);
      if (!own.length) { a = { type: 'endTurn' }; }
      else {
        const u = pick(own);
        const en = foe.field.filter(Boolean);
        a = Math.random() < 0.6 && en.length
          ? { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: pick(en).uid } }
          : { type: 'attack', uid: u.uid, target: { kind: 'player' } };
      }
    } else if (roll < 0.85) {
      // 亡计
      const grave = p.grave;
      if (grave.length) a = { type: 'deathrattle', grave: 0 };
      else a = { type: 'endTurn' };
    } else {
      a = { type: 'endTurn' };
    }
    try {
      const r = g.action(pid, a);
      if (r && !r.ok && r.error && /is not a function|undefined|Cannot read|TypeError/.test(r.error)) {
        const k = (a.type === 'command' ? hand[a.hand] && hand[a.hand].cid : a.type) + ' | ' + r.error;
        errs.set(k, (errs.get(k) || 0) + 1);
      }
    } catch (e) {
      const k = (a.type === 'command' ? (hand[a.hand] && hand[a.hand].cid) : a.type) + ' | throw ' + e.message;
      errs.set(k, (errs.get(k) || 0) + 1);
    }
    autoPick();
    if (g.phase !== 'over') { try { g.view('P1'); g.view('P2'); } catch (e) { errs.set('view | ' + e.message, 1); } }
  }
}

for (let i = 0; i < N; i++) runGame(i);
if (errs.size) {
  [...errs.entries()].forEach(([k, v]) => console.log('  ✗', v, k));
  console.log(`❌ ${errs.size} 类异常`);
  process.exit(1);
} else {
  console.log(`✅ ${N} 局随机对局无异常`);
}