'use strict';
/**
 * engine/game/view.js — 视图过滤：谁能看到什么（手牌只给自己）
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5, cidOf } = require('../shared');

module.exports = {

  /* ---------------- 视角 ---------------- */

  unitView(u) {
    if (!u) return null;
    // 关键词浅拷贝：卡面关键词区只在格挡真正可用时显示 block，消耗后立即消失，且不改动引擎内部 kw
    const kw = Object.assign({}, u.kw);
    delete kw.block;
    if (this.unitHasBlock(u)) kw.block = true;
    return {
      uid: u.uid, cardId: u.cardId, name: u.name, owner: u.owner,
      level: u.level, atk: u.atk, hp: u.hp, hpMax: u.hpMax,
      dur: u.dur, kw, tapped: u.tapped, sick: u.sick,
      stunned: u.stunned, suppress: u.suppress, pressure: u.pressure,
      attacksLeft: u.attacksLeft, maxAttacks: u.maxAttacks,
      inherentUsed: !!u.inherentUsed,
      doomed: !!u.doomed,
      noUpgrade: u.noUpgradeTurn === this.turn,
      equipCount: (u.equip || []).length,
      equips: (u.equip || []).map((e) => ({
        cid: e.cid,
        name: CARDS[e.cid] ? CARDS[e.cid].name : e.cid,
        atk: e.atk || 0,
        hp: e.hp || 0
      })),
      info: u.info || null
    };
  },


  playerView(p, own) {
    return {
      id: p.id,
      name: p.name,
      deckId: p.deckId,
      life: p.life,
      ap: p.ap,
      deckCount: p.deck.length,
      handCount: p.hand.length,
      hand: own ? p.hand.map((c) => ({ cid: c.cid, uses: c.uses, atkBuff: c.hAtk || 0, hpBuff: c.hHp || 0 })) : null,
      field: p.field.map((u) => this.unitView(u)),
      devices: p.devices.map((u) => this.unitView(u)),
      // 区域条目可能是 { cid, block } 对象：对外仍输出 cid 字符串数组，保持前端协议不变
      discard: p.discard.map(cidOf),
      grave: p.grave.map(cidOf),
      exile: p.exile.map(cidOf),
      mullDone: p.mullDone,
      // 需要玩家自己做选择的事（自己看得到，对手只知道“他在选”）
      pending: own ? (p.pending || []).slice() : (p.pending || []).length
    };
  },


  view(pid) {
    return {
      phase: this.phase,
      turn: this.turn,
      active: this.active,
      yourTurn: this.active === pid,
      first: this.first,
      winner: this.winner,
      slots: Math.max(this.cfg.fieldSlots, this.me(pid).field.length, this.foe(pid).field.length),
      freeLevel2: this.freeLevel2Pid === pid,
      soleAll: !!this.soleAll,
      me: this.playerView(this.me(pid), true),
      foe: this.playerView(this.foe(pid), false),
      log: this.logs.slice(-14)
    };
  },


  /* 观战视角：两家手牌都不公开，其余信息与牌桌上的公开信息一致 */
  specView() {
    const v = this.view('P1');
    v.me.hand = null;
    // 待选里可能带敌方手牌快照（查看手牌类 pending），观战视角一律清空
    v.me.pending = [];
    v.yourTurn = false;
    v.freeLevel2 = false;
    v.spectator = true;
    return v;
  }
};
