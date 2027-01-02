'use strict';
/**
 * engine/game/device.js — 装置耐久、装置销毁、装置部署后触发
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5, zoneEntry, handEntry } = require('../shared');

module.exports = {

  /* ---------------- 装置 ---------------- */

  // 装置掉耐久：先触发“损失耐久时”，耐久归零再按装置规则离场
  loseDeviceDur(dev, n) {
    if (!dev || dev.dead) return;
    const lost = Number(n) || 0;
    if (lost <= 0) return;
    dev.dur -= lost;
    this.log(`${dev.name} 耐久 -${lost}（剩 ${dev.dur}）。`);
    this.fire(dev, 'onDurLoss', { lost });
    if (dev.dur <= 0) this.destroyDevice(dev);
  },


  // 装置耐久耗尽 / 受到致命伤害离场：默认进阵亡区算阵亡（与 combat.js:killUnit 同口径）
  destroyDevice(dev) {
    const p = this.me(dev.owner);
    const idx = p.devices.findIndex((d) => d === dev);
    if (idx < 0) return;
    p.devices.splice(idx, 1);
    dev.dead = true;
    // 装置身上的装备按装备主人进弃牌区，并保留各自的格挡/随牌永久加成
    (dev.equip || []).forEach((e) => this.toDiscard(e.owner || dev.owner, e, '装备随装置离场', e.block));
    dev.equip = [];
    // 古兰吉涅尔：己方装置耐久耗尽时召回（替代去向，不算阵亡）
    const recaller = p.field.find((u) => u && !u.dead && u.kw && u.kw.recallDeviceOnDurLoss);
    if (recaller) {
      // 离场到非弃牌区（召回手牌）：满开标记消除，不触发
      this.clearDiscardPenalty(dev);
      p.hand.push(handEntry(dev));
      this.log(`${dev.name} 耐久耗尽，被 ${recaller.name} 召回手牌。`);
      this.leaveField(dev, -1, { death: false });
      return;
    }
    // 默认进阵亡区算阵亡：满开标记直接消除，不触发进入弃牌区时
    this.clearDiscardPenalty(dev);
    p.grave.push(zoneEntry(dev));
    this.log(`${dev.name} 耐久耗尽，阵亡，进入阵亡区。`);
    // doubleDeathrattle 只双倍亡计（commands.js:doDeathrattle），不双倍阵亡时 / 进入阵亡区时
    this.fireCard(dev.owner, dev.cardId, 'onDie');
    this.fireCard(dev.owner, dev.cardId, 'onGrave');
    this.leaveField(dev, -1, { death: true });
    this.notifyAllyDeath(dev.owner, dev);
    this.recalcAll();
  },


  // 效果把装置放进主人弃牌区：移除、装备进主人弃牌区、触发进入弃牌区时；
  // 不触发阵亡时 / 进入阵亡区时，不算阵亡（不记己方阵亡次数、不通知阵亡）
  discardDevice(dev) {
    if (!dev || dev.dead) return;
    const p = this.me(dev.owner);
    const idx = (p.devices || []).findIndex((d) => d === dev);
    if (idx < 0) return;
    p.devices.splice(idx, 1);
    dev.dead = true;
    (dev.equip || []).forEach((e) => this.toDiscard(e.owner || dev.owner, e, '装备随装置离场', e.block));
    dev.equip = [];
    p.discard.push(zoneEntry(dev));
    this.log(`${dev.name} 进入弃牌区（不算阵亡）。`);
    // 与 killUnit 进弃牌区同口径：先触发满开标记的永久账本，再结算牌面「进入弃牌区时」
    this.triggerDiscardPenalty(dev);
    this.fireCard(dev.owner, dev.cardId, 'onDiscard');
    this.leaveField(dev, -1, { death: false });
    this.recalcAll();
    this.settleEmptyFieldPicks();
  },


  // 装置部署时：通知己方场上单位（军警 / 白毛）
  afterDeviceDeploy(pid, dev) {
    this.me(pid).field.forEach((u) => {
      if (u && !u.dead) this.fire(u, 'onDeviceDeploy', { device: dev });
    });
  }
};
