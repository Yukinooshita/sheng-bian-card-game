'use strict';
/**
 * engine/game/effects.js — 触发与结算入口：fire / resolveTargets / checkCond，op 由 engine/ops/* 派发
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5, zoneEntry } = require('../shared');
const deviceRules = require('./device');

// 效果注册表：每个模块导出一个按 op 分组的处理器，applyEffect 依次询问
const OP_GROUPS = [
  require('../ops/basic'),
  require('../ops/board'),
  require('../ops/summon'),
  require('../ops/zones'),
  require('../ops/misc'),
  require('../ops/device'),
  require('../ops/exile'),
  require('../ops/hand'),
  require('../ops/recover'),
  require('../ops/support'),
  require('../ops/archetype'),
  require('../ops/finale'),
  require('../ops/madoka'),
  require('../ops/onepiece'),
  require('../ops/another')
];

module.exports = {

  /* ---------------- 效果执行 ---------------- */

  fire(unit, hook, ctx) {
    if (!unit || unit.dead) return;
    const def = CARDS[unit.cardId];
    const list = def && def.effects && def.effects[hook];
    if (!list) return;
    // 显式带 source 键（含 null）时原样保留，不回落为自身；没带才默认来源是单位本身
    const c = ctx || {};
    const src = Object.prototype.hasOwnProperty.call(c, 'source') ? c.source : unit;
    list.forEach((e) => this.applyEffect(unit.owner, unit, e, Object.assign({}, c, { source: src })));
  },


  // 装置耐久耗尽离场：带凋亡的装置按凋亡规则阵亡进阵亡区（并触发阵亡时/进入阵亡区时）；
  // 其余装置（以及被「耐久耗尽召回」的装置）仍走 device.js 原流程
  destroyDevice(dev) {
    if (!dev || dev.dead || !(dev.kw && dev.kw.wither)) return deviceRules.destroyDevice.call(this, dev);
    const p = this.me(dev.owner);
    const idx = p.devices.findIndex((d) => d === dev);
    if (idx < 0) return;
    if (p.field.some((u) => u && !u.dead && u.kw && u.kw.recallDeviceOnDurLoss)) {
      return deviceRules.destroyDevice.call(this, dev);
    }
    p.devices.splice(idx, 1);
    dev.dead = true;
    // 装置身上的装备按装备主人进弃牌区，并保留各自的格挡/随牌永久加成
    (dev.equip || []).forEach((e) => this.toDiscard(e.owner || dev.owner, e, '装备随装置离场', e.block));
    dev.equip = [];
    // 满开标记直接消除，不触发
    this.clearDiscardPenalty(dev);
    p.grave.push(zoneEntry(dev));
    this.log(`${dev.name} 耐久耗尽，阵亡，进入阵亡区。`);
    const twice = this.ownHasKw(dev.owner, 'doubleDeathrattle');
    this.fireCard(dev.owner, dev.cardId, 'onDie');
    if (twice) this.fireCard(dev.owner, dev.cardId, 'onDie');
    this.fireCard(dev.owner, dev.cardId, 'onGrave');
    if (twice) this.fireCard(dev.owner, dev.cardId, 'onGrave');
  },


  // 抽牌事件与「额外抽牌时」钩子：双方场上单位与装置各自独立触发，连锁按栈结算
  fireDrawEvents(pid, count, extra) {
    const ctx = { drawer: pid, count: Number(count) || 0 };
    const units = ['P1', 'P2'].reduce((all, q) => all.concat(this.fieldUnits(q)), []);
    units.forEach((u) => {
      if (!u || u.dead) return;
      this.fire(u, 'onDraw', ctx);
      if (extra) this.fire(u, 'onExtraDraw', ctx);
    });
  },


  resolveTargets(pid, source, target, ctx, e) {
    const me = this.me(pid);
    const foe = this.foe(pid);
    switch (target) {
      case 'self': return { units: source && !source.dead && source.uid ? [source] : [] };
      case 'chosen': return { units: ctx.chosenUnit && (!ctx.chosenUnit.dead || (e && e.keepDead)) ? [ctx.chosenUnit] : [] };
      case 'attackTarget': return { units: ctx.attackTarget && !ctx.attackTarget.dead ? [ctx.attackTarget] : [] };
      case 'allEnemyUnits': return { units: foe.field.filter(Boolean) };
      case 'allAllies': return { units: me.field.filter(Boolean) };
      // 己方部署槽全部单位 + 己方装置
      case 'allAlliesWithDevices': return { units: this.fieldUnits(pid) };
      // 敌方部署槽全部单位 + 敌方装置（与 allAlliesWithDevices 对称）
      case 'allEnemyUnitsWithDevices': return { units: this.fieldUnits(otherOf(pid)) };
      // 刚部署的那台装置（军警 / 白毛）
      case 'deviceDeployed': return { units: ctx.device && !ctx.device.dead ? [ctx.device] : [] };
      case 'allOwnDevices': return { units: me.devices.filter(Boolean) };
      // 己方场上除自己以外的单位（古兰吉涅尔）
      case 'allAlliesExceptSelf': return { units: me.field.filter((u) => u && u !== source) };
      // 双方场上所有单位（“场上所有单位”类效果）
      case 'allUnits': return { units: me.field.concat(foe.field).filter(Boolean) };
      // 效果来源自己左右相邻的己方单位
      case 'sourceAdjacent': {
        if (!source || !source.uid) return { units: [] };
        const idx = me.field.findIndex((u) => u === source);
        if (idx < 0) return { units: [] };
        return { units: [me.field[idx - 1], me.field[idx + 1]].filter((u) => u && u !== source) };
      }
      // 己方等级刚好等于 N 的单位（N 写在 e.level）
      case 'allyLevelExactly': return { units: me.field.filter((u) => u && u.level === (e && e.level)) };
      // 己方随机一个单位
      case 'allyRandom': {
        const list = me.field.filter(Boolean);
        return { units: list.length ? [list[this.rng.int(list.length)]] : [] };
      }
      // 己方等级 ≥ N 的单位（N 写在 e.level）
      case 'allyLevelAtLeast': return { units: me.field.filter((u) => u && u.level >= ((e && e.level) || 4)) };
      case 'enemyUnitRandom': {
        const list = foe.field.filter(Boolean);
        return { units: list.length ? [list[this.rng.int(list.length)]] : [] };
      }
      // 己方受伤最重的单位（回血类效果用）
      case 'allyMostWounded': {
        const list = me.field.filter(Boolean);
        if (!list.length) return { units: [] };
        const worst = list.slice().sort((a, b) => (a.hpMax - a.hp) - (b.hpMax - b.hp))[list.length - 1];
        return { units: [worst] };
      }
      // 敌方等级 ≤ N 的单位
      // 双方场上除来源以外的所有单位（本间芽衣）
      case 'allUnitsExceptSelf': return { units: me.field.concat(foe.field).filter((u) => u && u !== source) };
      // 己方场上另一个随机单位（异名类效果的近似）
      case 'allyOtherRandom': {
        const list = me.field.filter((u) => u && u !== source);
        return { units: list.length ? [list[this.rng.int(list.length)]] : [] };
      }
      case 'enemyLevelAtMost': return { units: foe.field.filter((u) => u && u.level <= ((e && e.level) || 2)) };
      case 'enemyLevelAtLeast': return { units: foe.field.filter((u) => u && u.level >= ((e && e.level) || 4)) };
      case 'enemyHighestLevel': {
        const list = foe.field.filter(Boolean);
        if (!list.length) return { units: [] };
        const max = Math.max(...list.map((u) => u.level));
        return { units: list.filter((u) => u.level === max) };
      }
      case 'enemyPlayer': return { player: foe.id };
      case 'selfPlayer': return { player: me.id };
      default: return { units: [] };
    }
  },


  /* 条件判断：写 { cond:{...} } 的效果只在条件满足时执行 */
  checkCond(pid, source, e, ctx) {
    const c = e.cond;
    if (!c) return true;
    const all = this.fieldUnits(pid);
    // 唯一己方单位：装置算己方单位，其它带隐匿的单位不计入（BRT效果描述语法 三·7）
    if (c.sole || c.notSole) {
      const sole = this.soleAll || (source
        ? !all.some((u) => u !== source && !(u.kw && u.kw.stealth))
        : all.filter((u) => !(u.kw && u.kw.stealth)).length <= 1);
      return c.sole ? sole : !sole;
    }
    if (c.handAtMost != null) return this.me(pid).hand.length <= c.handAtMost;
    // 己方“其它”等级 ≥ N 的单位至少 1 张（秋山澪）
    if (c.otherLevelAtLeast != null) {
      return all.some((u) => u !== source && u.level >= c.otherLevelAtLeast);
    }
    if (c.noOtherLevelAtLeast != null) {
      return !all.some((u) => u !== source && u.level >= c.noOtherLevelAtLeast);
    }
    // 己方等级 ≥ N 的单位数量 ≥ count（平泽唯的“若其数不小于 3”）
    if (c.levelAtLeastCount) {
      const n = all.filter((u) => u.level >= (c.levelAtLeastCount.level || 3)).length;
      return n >= (c.levelAtLeastCount.count || 3);
    }
    if (c.handAtLeast != null) return this.me(pid).hand.length >= c.handAtLeast;
    if (c.minTotalUnits) {
      const total = ['P1', 'P2'].reduce((n, q) => n + this.fieldUnits(q).length, 0);
      return total >= c.minTotalUnits;
    }
    if (c.hasEquip) {
      if (!source || !source.uid) return false;
      return (source.equip || []).length > 0;
    }
    if (c.ownAtLeast) return all.length >= c.ownAtLeast;
    if (c.hasLevelAtLeast) return all.some((u) => u.level >= c.hasLevelAtLeast);
    if (c.notHasLevelAtLeast) return !all.some((u) => u.level >= c.notHasLevelAtLeast);
    // “己方唯一最高等级”：自己等级严格高于己方场上全部单位与装置（按当前等级；空场算满足）
    if (c.soleHighest) {
      if (!source || !source.uid) return false;
      return all.every((u) => u === source || u.level < source.level);
    }
    if (c.cmdIndexAtLeast) return (ctx.cmdIndex || 1) >= c.cmdIndexAtLeast;
    // 恰好第 N 张指令（ctx.cmdIndex 只在本回合指令效果结算时才有）
    if (c.cmdIndexEq != null) return (ctx.cmdIndex || 1) === c.cmdIndexEq;
    if (c.apAtLeast) return this.me(pid).ap >= c.apAtLeast;
    if (c.notSoleHighest) {
      if (!source || !source.uid) return true;
      return !all.every((u) => u === source || u.level < source.level);
    }
    // 这次伤害是不是“己方来源”（龙宫礼奈：己方伤害才 +20/+20）
    if (c.selfDamage) {
      if (!ctx || !ctx.source || !source) return false;
      return ctx.source.owner === source.owner;
    }
    if (c.enemyHasLevelAtLeast) {
      return this.fieldUnits(this.foe(pid).id).some((u) => u.level >= c.enemyHasLevelAtLeast);
    }
    if (c.ownFieldEmpty) return this.fieldUnits(pid).length === 0;
    if (c.handEmpty) return this.me(pid).hand.length === 0;
    if (c.ownTurn) return this.active === pid && this.phase === 'play';
    if (c.deathrattleCountAtLeast != null) return (this.me(pid).deathrattleCount || 0) >= c.deathrattleCountAtLeast;
    // 仅在对单位发起攻击的 onAttack 上下文成立（攻击玩家分支无 attackTarget）
    if (c.hasAttackTarget) return !!(ctx && ctx.attackTarget);
    // 己方场上存在当前等级 ≥ level 且当前面板攻击力 ≥ atk 的单位（晓美焰的“若Ⅴ攻击力不小于 120”）
    // 等级按当前等级（被改过等级的单位按改后的等级；未改过即卡面等级），攻击力按当前面板 u.atk
    if (c.ownFieldBaseLevelAtkAtLeast) {
      const need = c.ownFieldBaseLevelAtkAtLeast;
      return all.some((u) => u.level >= (need.level || 5) && u.atk >= (need.atk || 0));
    }
    return true;
  },


  // 「……，然后若……」的后半段：等当前顶层动作的全部结算（含引发的效果）完成后再判定
  queueThen(pid, source, list, ctx) {
    if (!list || !list.length) return;
    this._thenQueue = this._thenQueue || [];
    const c = {};
    if (ctx) {
      if (ctx.chosenUnit) c.chosenUid = ctx.chosenUnit.uid;
      if (ctx.attackTarget) c.attackUid = ctx.attackTarget.uid;
      ['cmdIndex', 'command', 'impact', 'impactBonus', 'impactMult', 'impactCommand', 'impactVsSuppressed', 'impactDraw', 'skipTarget'].forEach((k) => {
        if (ctx[k] != null) c[k] = ctx[k];
      });
    }
    this._thenQueue.push({
      pid,
      source: source ? { owner: source.owner, name: source.name, cardId: source.cardId, level: source.level } : null,
      list: JSON.parse(JSON.stringify(list)),
      ctx: c
    });
  },


  drainThen() {
    const q = this._thenQueue;
    if (!q || !q.length) return;
    while (q.length) {
      const task = q.pop();
      if (!task || !task.list) continue;
      const ctx = {};
      if (task.ctx) {
        ['cmdIndex', 'command', 'impact', 'impactBonus', 'impactMult', 'impactCommand', 'impactVsSuppressed', 'impactDraw', 'skipTarget'].forEach((k) => {
          if (task.ctx[k] != null) ctx[k] = task.ctx[k];
        });
      }
      if (task.ctx && task.ctx.chosenUid) {
        const uid = task.ctx.chosenUid;
        ctx.chosenUnit = this.unitOnField(uid);
      }
      task.list.forEach((e) => this.applyEffect(task.pid, task.source, e, ctx));
    }
  },


  // 「不受敌方指令影响」：仅当本次结算是指令卡效果（ctx.command）且目标属于对方、在场并带 kw.immuneCmd
  isCommandImmune(pid, unit, ctx) {
    return !!(ctx && ctx.command && unit && !unit.dead && unit.owner !== pid && unit.kw && unit.kw.immuneCmd);
  },


  // 过滤掉敌方不受指令影响的单位（非指令结算原样返回）
  filterCommandTargets(pid, units, ctx) {
    if (!ctx || !ctx.command) return units || [];
    return (units || []).filter((u) => !this.isCommandImmune(pid, u, ctx));
  },


  // 勇者部：被选中的友方单位本回合无法升变、回合结束阵亡（与碎裂同一套标记）
  markRitualUnit(unit) {
    if (!unit || unit.dead) return;
    this.applyEffect(unit.owner, unit, { op: 'markNoUpgrade', target: 'self' }, {});
    this.applyEffect(unit.owner, unit, { op: 'markDoomed', target: 'self' }, {});
  },


  // 手选压制候选：双方部署槽与装置区，排除不可压制单位与按通用隐匿判定不可选者；
  // 传 maxAtk 时只保留当前攻击力严格低于该值的单位（中野梓）
  suppressPickTargets(pid, maxAtk) {
    const all = [];
    ['P1', 'P2'].forEach((q) => {
      this.fieldUnits(q).forEach((u) => { if (u && !u.dead) all.push(u); });
    });
    return all.filter((u) => !(u.kw && u.kw.unsuppressible) && this.targetable(pid, u)
      && (maxAtk == null || u.atk < maxAtk));
  },


  // 手选压制：交互模式挂起 suppressPick 待选，自动模式从同一候选池随机选
  resolveSuppressPick(pid, source, e) {
    const maxAtk = e && e.lowerAtk ? (source && source.atk != null ? source.atk : 0)
      : (e && e.maxAtk != null ? Number(e.maxAtk) : null);
    const list = this.suppressPickTargets(pid, maxAtk);
    if (!list.length) { this.log('场上没有可压制的单位。'); return; }
    const selfHp = source && source.uid ? source.hp : 999;
    if (this.isHuman(pid)) {
      const item = {
        kind: 'suppress',
        sourceUid: source && source.uid ? source.uid : null,
        selfHp,
        followUp: false,
        reason: (e && e.reason) || '选择要压制的单位'
      };
      if (maxAtk != null) item.maxAtk = maxAtk;
      this.pushPending(pid, item);
      return;
    }
    const pick = list[this.rng.int(list.length)];
    this.applySuppressPick(pid, pick, selfHp);
  },


  applyEffect(pid, source, e, ctx) {
    ctx = ctx || {};
    if (!this.checkCond(pid, source, e, ctx)) return;
    // 只在第 N 次攻击时触发的效果（例如巴麻美）
    if (e.whenAttackIndex && ctx.attackIndex !== e.whenAttackIndex) return;
    // 「也算作冲击」的指令伤害：把标记带进本次效果上下文，不写 impactUsed / 不触发 onAttack
    if (e.impactCommand) ctx = Object.assign({}, ctx, { impactCommand: true, impact: true });
    // 安和昴 / 手选压制（含攻击上限，中野梓）：走 suppressPick 候选池（双方单位与装置）
    if (e.op === 'suppressPick'
      || (source && source.cardId === 'x_kessoku_3' && e.op === 'suppress' && e.target === 'enemyUnitRandom')
      || (e.op === 'suppress' && (e.lowerAtk || e.pick))) {
      this.resolveSuppressPick(pid, source, e);
      return;
    }
    const t = this.resolveTargets(pid, source, e.target, ctx, e);
    if (ctx.command && t && Array.isArray(t.units)) t.units = this.filterCommandTargets(pid, t.units, ctx);
    let done = false;
    for (const group of OP_GROUPS) {
      if (group.call(this, pid, source, e, ctx, t)) { done = true; break; }
    }
    if (!done) { this.log(`（未实现的效果类型：${e.op}）`); return; }
    if (e.then) this.queueThen(pid, source, e.then, ctx);
  }
};
