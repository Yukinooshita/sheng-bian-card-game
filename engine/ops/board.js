'use strict';
/**
 * engine/ops/board.js — 场面控制：眩晕 / 压制 / 返回手牌 / 消灭 / 除外
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle, handEntry } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    case 'stun': {
      const n = e.value || 1;
      t.units.forEach((u) => {
        this.addStun(u, n, pid);
        this.log(`${u.name} 被眩晕 ${n} 回合。`);
      });
      break;
    }
    // 眩晕敌方等级 ≤ N 的单位
    case 'stunEnemyAtMost': {
      this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx).forEach((u) => {
        if (u.level <= (e.maxLevel || 2) && !(u.kw && u.kw.immuneStun)) {
          this.addStun(u, e.value || 1, pid);
          this.log(`${u.name} 被眩晕。`);
        }
      });
      break;
    }
    // 压制：加攻击消耗，2 层不能攻击
    case 'suppress': {
      t.units.forEach((u) => {
        if (u.kw && u.kw.unsuppressible) { this.log(`${u.name} 无法被压制。`); return; }
        this.addSuppress(u, e.value || 1, pid);
        this.log(`${u.name} 被压制 ${u.suppress} 层。`);
      });
      break;
    }
    case 'bounce': {
      t.units.forEach((u) => {
        const p = this.me(u.owner);
        const idx = p.field.findIndex((x) => x && x.uid === u.uid);
        const di = idx < 0 ? (p.devices || []).findIndex((d) => d && d.uid === u.uid) : -1;
        if (idx >= 0) p.field[idx] = null;
        else if (di >= 0) p.devices.splice(di, 1);
        else return;
        // 装备随宿主离场：按装备主人进弃牌区并保留格挡/随牌永久加成
        (u.equip || []).forEach((eq) => this.toDiscard(eq.owner || u.owner, eq, '装备随主人离场', eq.block));
        u.equip = [];
        // 返回手牌保留格挡/随牌永久加成与装置等固有关键词
        p.hand.push(handEntry(u));
        u.dead = true;
        this.clearDiscardPenalty(u);
        this.log(`${u.name} 被返回手牌。`);
        this.recalcAll();
      });
      break;
    }
    // 返回手牌 + 施放者的敌方弃掉等于它返回前当前等级的牌（装置从装置区回手）
    case 'bounceAndDiscard': {
      t.units.forEach((u) => {
        const owner = u.owner;
        const lv = u.level;
        const p = this.me(owner);
        const idx = p.field.findIndex((x) => x && x.uid === u.uid);
        if (idx >= 0) {
          p.field[idx] = null;
        } else {
          const di = (p.devices || []).findIndex((d) => d && d.uid === u.uid);
          if (di < 0) return;
          p.devices.splice(di, 1);
        }
        // 装备随宿主离场：按装备主人进弃牌区并保留格挡/随牌永久加成
        (u.equip || []).forEach((eq) => this.toDiscard(eq.owner || u.owner, eq, '装备随主人离场', eq.block));
        u.equip = [];
        // 返回手牌保留格挡/随牌永久加成
        p.hand.push(handEntry(u));
        u.dead = true;
        this.clearDiscardPenalty(u);
        this.log(`${u.name} 被返回手牌。`);
        this.discardRandom(otherOf(pid), lv, '被返回手牌');
        this.recalcAll();
      });
      break;
    }
    case 'discardOpponent': this.discardRandom(otherOf(pid), e.value, '指令'); break;
    case 'destroy': {
      t.units.forEach((u) => this.killUnit(u, true, { die: false }));
      break;
    }
    default:
      return false;
  }
  return true;
};
