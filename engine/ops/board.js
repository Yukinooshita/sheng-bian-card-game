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
        if (idx >= 0) {
          p.field[idx] = null;
          // 装备随宿主离场：按装备主人进弃牌区并保留格挡标记
          (u.equip || []).forEach((eq) => this.toDiscard(eq.owner || u.owner, eq.cid, '装备随主人离场', eq.block));
          u.equip = [];
          // 返回手牌保留格挡标记
          p.hand.push(handEntry(u.cardId, u.blockGranted));
          u.dead = true;
          this.log(`${u.name} 被返回手牌。`);
          this.recalcAll();
        }
      });
      break;
    }
    // 返回手牌 + 对手弃掉等于它等级的牌
    case 'bounceAndDiscard': {
      t.units.forEach((u) => {
        const owner = u.owner;
        const lv = u.level;
        const p = this.me(owner);
        const idx = p.field.findIndex((x) => x && x.uid === u.uid);
        if (idx < 0) return;
        p.field[idx] = null;
        // 装备随宿主离场：按装备主人进弃牌区并保留格挡标记
        (u.equip || []).forEach((eq) => this.toDiscard(eq.owner || u.owner, eq.cid, '装备随主人离场', eq.block));
        u.equip = [];
        // 返回手牌保留格挡标记
        p.hand.push(handEntry(u.cardId, u.blockGranted));
        u.dead = true;
        this.log(`${u.name} 被返回手牌。`);
        this.discardRandom(owner, lv, '被返回手牌');
        this.recalcAll();
      });
      break;
    }
    case 'discardOpponent': this.discardRandom(otherOf(pid), e.value, '指令'); break;
    case 'destroy': {
      t.units.forEach((u) => this.killUnit(u, true, { die: false }));
      break;
    }
    // 除外：下个回合开始时回到原槽位（结城友奈）
    case 'exileReturn': {
      let target = t.units[0];
      if (!target) {
        const list = this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx);
        target = list.length ? list[this.rng.int(list.length)] : null;
      }
      if (!target) break;
      const fp = this.me(target.owner);
      const slot = fp.field.findIndex((x) => x === target);
      if (slot < 0) break;
      fp.field[slot] = null;
      // 装备随宿主离场：按装备主人进弃牌区并保留格挡标记
      (target.equip || []).forEach((eq) => this.toDiscard(eq.owner || target.owner, eq.cid, '装备随主人离场', eq.block));
      target.equip = [];
      target.dead = true;
      this.returns = this.returns || [];
      // 返回队列记录格挡标记，下次入场时由 turn.js 赋给新单位的 blockGranted
      this.returns.push({
        owner: target.owner, cid: target.cardId, slot, turn: this.turn + 1,
        stun: target.level >= 4, block: !!target.blockGranted
      });
      this.log(`${target.name} 被除外，将在其主人下个回合开始时返回。`);
      this.recalcAll();
      break;
    }
    default:
      return false;
  }
  return true;
};
