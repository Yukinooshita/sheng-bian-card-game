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


  destroyDevice(dev) {
    const p = this.me(dev.owner);
    const idx = p.devices.findIndex((d) => d === dev);
    if (idx < 0) return;
    p.devices.splice(idx, 1);
    dev.dead = true;
    // 装置身上的装备按装备主人进弃牌区，并保留各自的格挡标记
    (dev.equip || []).forEach((e) => this.toDiscard(e.owner || dev.owner, e.cid, '装备随装置离场', e.block));
    dev.equip = [];
    // 古兰吉涅尔：己方装置耐久耗尽时召回
    const recaller = p.field.find((u) => u && !u.dead && u.kw && u.kw.recallDeviceOnDurLoss);
    if (recaller) {
      // 离场到非弃牌区（召回手牌）：满开标记消除，不触发
      this.clearDiscardPenalty(dev);
      p.hand.push(handEntry(dev.cardId, dev.blockGranted));
      this.log(`${dev.name} 耐久耗尽，被 ${recaller.name} 召回手牌。`);
      return;
    }
    p.discard.push(zoneEntry(dev.cardId, dev.blockGranted));
    this.log(`${dev.name} 耐久耗尽，进入弃牌区。`);
    this.triggerDiscardPenalty(dev);
    this.fireCard(dev.owner, dev.cardId, 'onDiscard');
  },


  // 装置部署时：通知己方场上单位（军警 / 白毛）
  afterDeviceDeploy(pid, dev) {
    this.me(pid).field.forEach((u) => {
      if (u && !u.dead) this.fire(u, 'onDeviceDeploy', { device: dev });
    });
  }
};
