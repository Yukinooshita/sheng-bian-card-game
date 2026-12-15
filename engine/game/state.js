'use strict';
/**
 * engine/game/state.js — 快照与回滚：任何结算异常都整局恢复，行动点不扣
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5 } = require('../shared');

module.exports = {

  /* ---------------- 快照 / 回滚 ----------------
   * 一次操作里如果结算到一半抛异常，就整局回滚，绝不会出现
   * “行动点被扣了但效果没生效”的半截状态。
   */
  snapshot() {
    return JSON.stringify({
      players: this.players,
      turn: this.turn,
      active: this.active,
      phase: this.phase,
      winner: this.winner,
      nextUid: this.nextUid,
      returns: this.returns,
      soleAll: this.soleAll,
      soleAllUntil: this.soleAllUntil,
      logs: this.logs.length,
      deckIds: this.deckIds || null
    });
  },


  restore(snap) {
    const s = JSON.parse(snap);
    this.players = s.players;
    this.turn = s.turn;
    this.active = s.active;
    this.phase = s.phase;
    this.winner = s.winner;
    this.nextUid = s.nextUid;
    this.returns = s.returns;
    this.soleAll = s.soleAll;
    this.soleAllUntil = s.soleAllUntil;
    this.logs = this.logs.slice(0, s.logs);
  }
};
