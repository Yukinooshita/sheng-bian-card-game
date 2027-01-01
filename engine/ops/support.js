'use strict';
/**
 * engine/ops/support.js — 支援类：受伤连招、互毁、击杀惩罚
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    // 眩晕双方场上所有受伤单位与装置（1 回合），并按施放者上回合己方触发亡计的次数加“本间芽衣子”进弃牌区
    case 'stunWoundedAndAdd': {
      ['P1', 'P2'].forEach((q) => {
        this.filterCommandTargets(pid, this.fieldUnits(q), ctx).forEach((u) => {
          if (u && !u.dead && u.hp < u.hpMax) {
            this.addStun(u, e.value || 1, pid);
            this.log(`${u.name} 受伤且被眩晕。`);
          }
        });
      });
      const p = this.me(pid);
      const n = p.deathrattleTimesLastTurn || 0;
      for (let k = 0; k < n; k++) p.discard.push(e.cid || 'x_anohana_1');
      this.log(`上回合触发 ${n} 次亡计，加入 ${n} 张本间芽衣子到弃牌区。`);
      break;
    }
    // 漫无止境的八月
    case 'endlessAugust': {
      this.endlessAugust = { until: this.turn + (e.turns || 8) };
      this.log(`漫无止境的八月：持续到第 ${this.endlessAugust.until} 回合。`);
      break;
    }
    // 单刀直入：消灭己方 1 张，再消灭敌方 1 张；没有敌方单位则按等级失去生命
    case 'tradeDestroy': {
      const own = me.field.filter((u) => u && u !== source);
      let lv = 1;
      if (own.length) {
        const pick = own[this.rng.int(own.length)];
        lv = pick.level;
        this.log(`${pick.name} 被消灭（单刀直入）。`);
        this.killUnit(pick, true, { die: false });
      }
      const foeList = this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx);
      if (foeList.length) {
        const target = foeList[this.rng.int(foeList.length)];
        this.log(`${target.name} 被消灭（单刀直入）。`);
        this.killUnit(target, true, { die: false });
      } else {
        this.damagePlayer(otherOf(pid), lv, source);
      }
      break;
    }
    // 腐蚀：造成伤害，若消灭则敌方失去 2 生命、弃 2 张
    case 'damageKillPunish': {
      const target = t.units[0];
      if (!target) break;
      this.damageUnit(target, e.value || 30, { defer: true, source });
      this.sweepDead();
      if (target.dead) {
        this.damagePlayer(otherOf(pid), e.life || 2, source);
        this.discardRandom(otherOf(pid), e.discard || 2);
      }
      break;
    }
    default:
      return false;
  }
  return true;
};
