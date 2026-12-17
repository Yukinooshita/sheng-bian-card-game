'use strict';
/**
 * engine/game/status.js — 状态持续时间：压制 / 遏制 / 眩晕
 *
 * 规则约定：未注明持续时间的效果默认持续 1 回合，即释放者另一方的回合结束时解除。
 * 释放者在己方回合释放 → 敌方回合结束时解除；在敌方回合释放 → 当前回合结束时解除。
 * 每层压制/遏制单独记录到期回合；眩晕是布尔状态，多次施加取最晚到期。
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 */
module.exports = {

  // 这次施加的状态会在哪个回合结束时到期
  statusExpireTurn(sourcePid) {
    const src = sourcePid || this.active;
    return this.turn + (src === this.active ? 1 : 0);
  },


  // 加压制层；返回实际加了几层（2 层封顶）
  addSuppress(unit, n, sourcePid) {
    if (!unit || unit.dead) return 0;
    if (unit.kw && unit.kw.unsuppressible) return 0;
    unit.suppressLayers = (unit.suppressLayers || []).filter((t) => t >= this.turn);
    const expireAt = this.statusExpireTurn(sourcePid);
    let added = 0;
    for (let k = 0; k < (Number(n) || 0); k++) {
      if (unit.suppressLayers.length >= 2) break;
      unit.suppressLayers.push(expireAt);
      added += 1;
    }
    unit.suppress = unit.suppressLayers.length;
    return added;
  },


  // 加遏制层；返回实际加了几层（2 层封顶）
  addPressure(unit, n, sourcePid) {
    if (!unit || unit.dead) return 0;
    unit.pressureLayers = (unit.pressureLayers || []).filter((t) => t >= this.turn);
    const expireAt = this.statusExpireTurn(sourcePid);
    let added = 0;
    for (let k = 0; k < (Number(n) || 0); k++) {
      if (unit.pressureLayers.length >= 2) break;
      unit.pressureLayers.push(expireAt);
      added += 1;
    }
    unit.pressure = unit.pressureLayers.length;
    return added;
  },


  // 眩晕 N 回合：N 按“释放者另一方的回合”计算，每多 1 回合跨 2 个全局回合
  addStun(unit, turns, sourcePid) {
    if (!unit || unit.dead) return;
    if (unit.kw && unit.kw.immuneStun) return;
    const n = Number(turns) || 1;
    const expireAt = this.statusExpireTurn(sourcePid) + (n - 1) * 2;
    unit.stunned = true;
    unit.stunUntil = Math.max(unit.stunUntil || 0, expireAt);
  },


  // 回合结束时清掉到期的层 / 眩晕；turn 为刚刚结束的回合号
  expireStatuses(turn) {
    ['P1', 'P2'].forEach((q) => {
      const p = this.me(q);
      p.field.concat(p.devices || []).forEach((u) => {
        if (!u) return;
        if (u.suppressLayers && u.suppressLayers.length) {
          u.suppressLayers = u.suppressLayers.filter((t) => t > turn);
          u.suppress = u.suppressLayers.length;
        }
        if (u.pressureLayers && u.pressureLayers.length) {
          u.pressureLayers = u.pressureLayers.filter((t) => t > turn);
          u.pressure = u.pressureLayers.length;
        }
        if (u.stunUntil > 0 && u.stunUntil <= turn) {
          u.stunned = false;
          u.stunUntil = 0;
        }
      });
    });
  }
};
