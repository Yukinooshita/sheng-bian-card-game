'use strict';
/**
 * engine/game/banish.js — 放逐相关的结算辅助：指令放逐、放逐后入场立即攻击、入场事务被立即攻击打断后的收尾
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上（由 units.js 合并导出，engine.js 不需要改）。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const CARDS = DB.cards;

module.exports = {

  // 指令效果放逐：敌方“不受敌方指令影响”的单位（四皇）可被选中，但放逐整段跳过，返回 0 级
  banishByCommand(pid, u, ctx) {
    if (!u || u.dead) return 0;
    if (this.isCommandImmune(pid, u, ctx || { command: true })) {
      this.log(`${u.name} 不受敌方指令影响，放逐被跳过。`);
      return 0;
    }
    return this.banishUnit(u);
  },


  // 待选期间找“正在入场”的单位（还没落位时在 deploySuspend 里，已落位时在场上）
  deployOrFieldUnit(uid) {
    const u = this.unitOnField(uid);
    if (u) return u;
    for (const q of ['P1', 'P2']) {
      const list = this.me(q).deploySuspend || [];
      for (const item of list) {
        if (item && item.unit && String(item.unit.uid) === String(uid)) return item.unit;
      }
    }
    return null;
  },


  // 放逐前当前等级记在入场单位上：入场后 ≥ minLevel 才立即攻击（由 enterDeployed 接手）
  markDeployAttack(unit, level, minLevel) {
    if (!unit || !unit.uid) return;
    unit.deployAttack = { level: Number(level) || 0, minLevel: minLevel == null ? 4 : minLevel };
  },


  /* 入场后立即攻击（结城友奈）：入场重算后在场上立即攻击 1 次（不耗 AP 与次数，可被反击/阵亡）；
   * 真人的目标选择挂 immediateAttackPick，部署后/己方部署后顺延到选完再结算；
   * 返回 true 表示已挂起待选（入场事务先不收尾）；机器人/非交互当场随机结算并返回 false */
  runDeployAttack(pid, unit) {
    const da = unit && unit.deployAttack;
    if (!da) return false;
    delete unit.deployAttack;
    if (!(Number(da.level) >= da.minLevel) || unit.dead) return false;
    const count = this.immediateAttackCount(unit);
    if (this.isHuman(pid)) {
      this.pushPending(pid, {
        kind: 'immediateAttackPick',
        reason: `${unit.name}：选择立即攻击的目标`,
        unitUid: unit.uid,
        remaining: count,
        afterEntry: { pid, uid: unit.uid, cardId: unit.cardId }
      });
      return true;
    }
    this.autoImmediateAttack(pid, unit, count);
    return false;
  },


  // 入场事务被“入场后立即攻击”的待选打断：选完目标再补上部署后 / 装置部署后 / 己方单位部署后
  resumeEntryAfterAttack(info) {
    if (!info) return { ok: true };
    const unit = this.immediateUnit(info.pid, String(info.uid));
    const def = CARDS[info.cardId || (unit && unit.cardId)] || {};
    const alive = !!(unit && !unit.dead);
    if (alive) {
      this.fire(unit, 'onAfterDeploy', {});
      if (def.kw && def.kw.device) this.afterDeviceDeploy(info.pid, unit);
    }
    // 单位可能在立即攻击中阵亡：己方“单位部署后”仍按入场事务顺序通知；自身体已离场则不再触发部署后结束回合
    this.afterDeploy(info.pid, alive ? unit : { uid: info.uid, cardId: info.cardId, dead: true }, alive ? def : {});
    return { ok: true };
  }
};
