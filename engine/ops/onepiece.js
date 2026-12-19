'use strict';
/**
 * engine/ops/onepiece.js — 海贼王卡组专用：格挡授予、查看敌方手牌放牌库底、范围眩晕
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { zoneEntry } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    // 使目标单位获得格挡（不可叠加：已消耗后再获得可恢复一层）
    case 'grantBlock': {
      t.units.forEach((u) => {
        if (!u || u.dead) return;
        u.blockGranted = true;
        u.blockUsed = false;
        this.log(`${u.name} 获得格挡。`);
      });
      break;
    }
    // 查看敌方手牌，将其中 1 张加入其牌库底（交互模式挂起选择，可放弃此步）
    case 'inspectEnemyHandBottom': {
      const fp = this.foe(pid);
      if (!fp.hand.length) {
        this.log('敌方手牌为空，跳过查看手牌。');
        break;
      }
      if (this.isHuman(pid)) {
        this._pause = {
          kind: 'viewHandBottomPick',
          cards: fp.hand.map((c) => ({ cid: c.cid })),
          reason: '见闻色：查看敌方手牌，选择 1 张放回其牌库底（可放弃此步）'
        };
        break;
      }
      const i = this.rng.int(fp.hand.length);
      const card = fp.hand.splice(i, 1)[0];
      fp.deck.unshift(zoneEntry(card.cid, card.block));
      this.log(`${fp.name} 的 1 张手牌被放回牌库底（${CARDS[card.cid].name}）。`);
      break;
    }
    // 眩晕双方场上所有等级不大于 maxLevel 的单位与装置（跳过免疫眩晕）
    case 'stunAllAtMost': {
      const maxLevel = e.maxLevel || 2;
      const value = e.value || 2;
      const list = ['P1', 'P2'].reduce((arr, q) => {
        const pl = this.me(q);
        return arr.concat(pl.field.filter(Boolean), (pl.devices || []).filter((d) => d && !d.dead));
      }, []);
      this.filterCommandTargets(pid, list, ctx).forEach((u) => {
        if (u.level > maxLevel || (u.kw && u.kw.immuneStun)) return;
        this.addStun(u, value, pid);
        this.log(`${u.name} 被眩晕 ${value} 回合。`);
      });
      break;
    }
    default:
      return false;
  }
  return true;
};
