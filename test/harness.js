'use strict';
/**
 * 规则 / 机制断言公共夹具：断言计数、默认对局、摆单位与塞手牌。
 * 用法： const t = createHarness({ deckSize: 30 });
 */
const { Game } = require('../engine/engine');
const DB = require('../engine/cards');
require('./legacy_cards').inject();

function createHarness(opts) {
  const deckSize = (opts && opts.deckSize) || 30;
  let pass = 0;

  const ok = (cond, msg) => {
    if (!cond) throw new Error('断言失败：' + msg);
    pass++;
  };

  function deck(id, units, cmds) {
    return { id, name: id, units: units, commands: cmds || [], desc: '' };
  }

  function fresh(cfg) {
    const g = new Game({
      p1: 'A', p2: 'B',
      deckP1: deck('a', [['u_yan_1', deckSize]]),
      deckP2: deck('b', [['u_yan_1', deckSize]]),
      config: cfg || {}
    });
    g.first = 'P1';
    g.active = 'P1';
    g.action('P1', { type: 'mulligan', cards: [] });
    g.action('P2', { type: 'mulligan', cards: [] });
    return g;
  }

  function put(g, pid, cid, slot, hp) {
    const u = g.makeUnit(cid, pid);
    u.sick = false;
    u.attacksLeft = u.maxAttacks;
    if (hp) { u.baseHp = hp; u.hpMod = hp - (DB.cards[cid].hp || 0); }
    g.me(pid).field[slot] = u;
    g.recalcAll();
    return u;
  }

  function giveHand(g, pid, cid) {
    g.me(pid).hand.push({ cid, uses: 0 });
    return g.me(pid).hand.length - 1;
  }

  return { ok, deck, fresh, put, giveHand, DB, get pass() { return pass; } };
}

module.exports = { createHarness };
