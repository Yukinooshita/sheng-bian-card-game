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
      freeLevel2Pid: this.freeLevel2Pid,
      logs: this.logs.length,
      deckIds: this.deckIds || null,
      seed: this.seed,
      rngState: this.rng.state()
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
    this.freeLevel2Pid = s.freeLevel2Pid || null;
    this.logs = this.logs.slice(0, s.logs);
    // 随机状态必须一起回滚，否则失败的行动已经消耗掉随机数，后续结算就和没点过一样对不上
    if (s.rngState != null) this.rng.restore(s.rngState);
  },


  /* 状态指纹：同种子 + 同动作序列必须得到同一个值。
     sim 用它判断“这一局重放后是不是真的走了一样的路”，回放/悔棋也靠它比对。 */
  fingerprint() {
    const text = this.snapshot();
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }
};
