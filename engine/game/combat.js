'use strict';
/**
 * engine/game/combat.js — 伤害、阵亡、攻击（含连击 / 冲击 / 格挡）、临时加成
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5, zoneEntry } = require('../shared');
const noesisOps = require('../ops/noesis'); // 小夜美攻击前手选弃牌（beginAttackFuel）

module.exports = {

  damageUnit(unit, amount, opts = {}) {
    if (!unit || unit.dead) return 0;
    // 格挡：任意来源的一次伤害事件（结算为 0 也算）最先被抵消并消耗，不叠加
    if (this.unitHasBlock(unit)) {
      unit.blockUsed = true;
      this.log(`${unit.name} 的格挡抵消了这次伤害。`);
      return 0;
    }
    const targetOwner = unit.owner;
    // 本间芽衣：本回合己方不再受到己方伤害
    if (opts.source && opts.source.owner === targetOwner && this.me(targetOwner).immuneOwnDamageTurn === this.turn) return 0;
    let dmg = this.r5(amount);
    const srcPid = opts.source && opts.source.owner;
    // 安城鸣子：敌方已受伤单位（含装置）受到的任意来源伤害 +20，多张叠加
    if (unit.hp < unit.hpMax) {
      const extra = this.fieldUnits(otherOf(targetOwner))
        .reduce((n, u) => n + (u && !u.dead && u.kw && u.kw.woundedBonus ? u.kw.woundedBonus : 0), 0);
      if (extra) dmg += extra;
    }
    // 库洛：己方指令伤害 +10
    if (opts.command && srcPid) {
      const extra = this.me(srcPid).field.reduce((n, u) => n + (u && !u.dead && u.kw && u.kw.commandDamageBonus ? u.kw.commandDamageBonus : 0), 0);
      if (extra) dmg += extra;
    }
    const def = (unit.kw.defense || 0) + (unit.defBonus || 0) + (unit.equipDefBonus || 0);
    if (def) dmg = Math.max(0, dmg - def);
    unit.dmg += dmg;
    unit.hp = unit.hpMax - unit.dmg;
    // “受到伤害时”触发：同一次伤害只触发一次，且限制递归层数，避免互伤死循环
    if (dmg > 0 && !unit._dmgFiring && (this._dmgDepth || 0) < 4) {
      unit._dmgFiring = true;
      this._dmgDepth = (this._dmgDepth || 0) + 1;
      try {
        this.fire(unit, 'onDamaged', { amount: dmg, source: opts.source || null });
      } finally {
        this._dmgDepth -= 1;
        unit._dmgFiring = false;
      }
    }
    if (!opts.defer && unit.hp <= 0) this.killUnit(unit, true);
    return dmg;
  },

  damagePlayer(pid, amount, source) {
    const p = this.me(pid);
    let lost = Number(amount) || 0;
    // 天童木更：双方失去生命 +1
    const plus = ['P1', 'P2'].some((q) => this.me(q).field.some((u) => u && !u.dead && u.kw && u.kw.lifeLossPlus));
    if (plus && lost > 0) lost += 1;
    p.life -= lost;
    this.log(`${p.name} 失去 ${lost} 点生命，剩余 ${p.life}。`);
    if (lost > 0) p.field.forEach((u) => { if (u) this.fire(u, 'onLoseLife', {}); });
    this.checkWin();
  },

  checkWin() {
    if (this.phase === 'over') return;
    const dead = ['P1', 'P2'].filter((pid) => this.players[pid].life <= 0);
    if (dead.length) {
      if (dead.length === 2) {
        this.winner = 'draw';
        this.log('双方生命同时归零，平局。');
      } else {
        this.winner = otherOf(dead[0]);
        this.log(`${this.players[this.winner].name} 获胜！`);
      }
      this.phase = 'over';
    }
  },

  killUnit(unit, toGrave, opts) {
    if (!unit || unit.dead) return;
    opts = opts || {};
    const p = this.me(unit.owner);
    const idx = p.field.findIndex((u) => u && u.uid === unit.uid);
    if (idx < 0) {
      // 装置不在部署槽：受到致命伤害按装置规则离场（进阵亡区并触发阵亡时）
      if ((p.devices || []).some((d) => d === unit)) this.destroyDevice(unit);
      return;
    }
    p.field[idx] = null;
    unit.dead = true;
    // 默认 toGrave=true 视为阵亡；直接送进阵亡区的“消灭”类传入 { die:false }
    const die = opts.die != null ? !!opts.die : !!toGrave;
    // 装备回到装备主人的弃牌区，并保留装备自身的格挡/随牌永久加成
    (unit.equip || []).forEach((e) => this.toDiscard(e.owner || unit.owner, e, '装备随主人阵亡', e.block));
    unit.equip = [];
    const redirect = die && unit.dieToDiscard;
    const goGrave = toGrave && !redirect;
    // doubleDeathrattle 只双倍亡计（commands.js:doDeathrattle），不双倍阵亡时 / 进入阵亡区时
    if (goGrave) {
      // 阵亡进阵亡区：满开标记直接消除，不触发
      this.clearDiscardPenalty(unit);
      p.grave.push(zoneEntry(unit));
      this.log(`${p.name} 的 ${unit.name} ${die ? '阵亡' : '进入阵亡区'}，进入阵亡区。`);
      if (die) this.fireCard(unit.owner, unit.cardId, 'onDie');
      this.fireCard(unit.owner, unit.cardId, 'onGrave');
    } else {
      p.discard.push(zoneEntry(unit));
      this.log(`${p.name} 的 ${unit.name} ${die ? '阵亡，进入弃牌区' : '耐久耗尽，进入弃牌区'}。`);
      if (die) this.fireCard(unit.owner, unit.cardId, 'onDie');
      // 进入弃牌区：先触发满开标记的永久账本，再结算牌面“进入弃牌区时”（两者都生效）
      this.triggerDiscardPenalty(unit);
      this.fireCard(unit.owner, unit.cardId, 'onDiscard');
    }
    this.fire(unit, 'onLeaveField', { death: true });
    this.notifyAllyDeath(unit.owner, unit);
    this.recalcAll();
    // 单位离场可能让已挂起的场上目标待选失去全部候选（如小夜美自己就是唯一候选）：按无目标跳过结掉
    this.settleEmptyFieldPicks();
  },

  sweepDead() {
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((u) => {
        if (u && !u.dead && u.hp <= 0) this.killUnit(u, true);
      });
      // 装置受到致命伤害同样按装置规则离场（先拷贝，destroyDevice 会改动 devices）
      this.me(pid).devices.slice().forEach((d) => {
        if (d && !d.dead && d.hp <= 0) this.destroyDevice(d);
      });
    });
    // 装置离场同样可能清空待选候选
    this.settleEmptyFieldPicks();
  },


  doAttack(pid, a) {
    const p = this.me(pid);
    const foe = this.foe(pid);
    const atk = this.owUnit(pid, String(a.uid));
    if (!atk) fail('攻击单位不存在');
    if (atk.attacksLeft <= 0) fail('该单位本回合已经行动完了');
    if (atk.stunned) fail('眩晕单位无法攻击');
    if (atk.suppress >= 2) fail('压制 2 层，无法攻击');

    let cost = atk.kw && atk.kw.immediate ? 0 : this.cfg.attackCost + (atk.suppress || 0);
    if (this.freeLevel2Pid === pid && atk.level === 2) cost = 0;
    // 压制加耗：即时/免费的这次攻击不花行动点，也就不算因效果失去
    const extra = cost > 0 ? (atk.suppress || 0) : 0;

    // 先校验目标，再扣行动点，避免非法操作消耗资源
    const tgt = a.target || {};
    const isPlayerTarget = tgt.kind === 'player';
    let def = null;
    if (isPlayerTarget) {
      // 基本规则：敌方场上存在单位时，任何单位都不能攻击敌方玩家
      if (foe.field.some(Boolean) && this.cfg.playerAttackRequiresEmptyField) {
        fail('敌方场上还有单位，不能攻击玩家');
      }
    } else {
      def = this.foeUnit(pid, String(tgt.uid));
      if (!def) fail('目标单位不存在');
      if (!this.targetable(pid, def)) fail('该单位处于隐匿状态，无法被攻击');
    }

    // 部署当回合限制：迅速只能攻击敌方单位，闪击还能攻击玩家
    if (atk.sick) {
      const swift = !!(atk.kw && atk.kw.swift);
      const flash = !!(atk.kw && atk.kw.flash);
      if (isPlayerTarget && !flash) {
        fail(swift ? '迅速单位部署当回合不能攻击玩家（需要“闪击”）' : '部署当回合不能攻击玩家');
      }
      if (!isPlayerTarget && !swift && !flash) {
        fail('部署当回合不能攻击（需要“迅速”或“闪击”）');
      }
    }

    this.payAp(p, cost, extra);
    atk.attacksLeft -= 1;
    atk.attacksUsedThisTurn += 1;
    atk.tapped = atk.attacksLeft <= 0;
    const attackIndex = atk.attacksUsedThisTurn;
    // 小夜美：攻击单位前手选任意张手牌入墓（每张本次 +N 伤害）；选牌挂起时等 game/noesis.js 续跑
    if (!isPlayerTarget && noesisOps.beginAttackFuel(this, pid, atk, def, attackIndex)) return { ok: true };
    this.finishAttack(pid, atk, isPlayerTarget ? { kind: 'player' } : { kind: 'unit', unit: def }, { attackIndex });
    return { ok: true };
  },


  /* 一次攻击的完整落地：先结算伤害/反击，再做攻击后的闪击自晕（广井菊里：仅部署当回合一次、被反击致死不结算）。
   * 普通攻击与「攻击前弃牌」挂起后的续跑（ops/noesis.js: resumeAttackFuel）共用 */
  finishAttack(pid, atk, target, opts) {
    this.resolveAttack(pid, atk, target, opts);
    const atkDef = CARDS[atk.cardId];
    if (atkDef && atkDef.flashSelfStun && atk.sick && !atk.flashSelfStunUsed && !atk.dead) {
      atk.flashSelfStunUsed = true;
      this.addStun(atk, 1, pid);
      this.log(`${atk.name} 攻击后眩晕自身。`);
    }
  },


  // 一次完整攻击的结算（AP 与攻击次数由调用方处理；普通攻击与“立即攻击”共用）
  resolveAttack(pid, atk, target, opts) {
    opts = opts || {};
    const p = this.me(pid);
    const foe = this.foe(pid);
    const attackIndex = opts.attackIndex != null ? opts.attackIndex : (atk.attacksUsedThisTurn || 1);
    if (target.kind === 'player') {
      this.log(`${atk.name} 攻击 ${foe.name}，造成 ${atk.level} 点生命伤害。`);
      this.damagePlayer(foe.id, atk.level, atk);
      this.draw(foe.id, this.cfg.drawWhenAttacked, '被攻击');
      this.fire(atk, 'onAttack', { attackIndex });
      this.sweepDead();
      // “己方单位攻击后”（忧）：攻击玩家后同样触发（含攻击者自己；阵亡的忧不触发）
      this.fieldUnits(pid).forEach((u) => { if (u && !u.dead) this.fire(u, 'onAllyAttack', {}); });
      return;
    }
    const def = target.unit;
    const woundedBefore = def.hp < def.hpMax;
    const foeUidsBefore = new Set(foe.field.filter(Boolean).map((u) => u.uid));
    let atkVal = atk.atk;
    // 攻击前手选弃牌（小夜美）：每张本次 +N，只在本次攻击生效（不写进 atk 的永久修正）
    if (opts.bonus) atkVal += opts.bonus;
    // “对压制/遏制的单位 +N 攻击”
    if (atk.kw.bonusVsSuppressed && (def.suppress || 0) > 0) {
      atkVal += atk.kw.bonusVsSuppressed;
      this.log(`${atk.name} 攻击被压制的单位，攻击 +${atk.kw.bonusVsSuppressed}。`);
    }
    this.log(`${atk.name}（攻 ${atkVal}）攻击 ${def.name}（血 ${def.hp}）。`);

    // 基础伤害
    this.damageUnit(def, atkVal, { defer: true, source: atk });

    // 冲击 / 追击：决定是否触发 onAttack 效果
    const def_card = CARDS[atk.cardId];
    const hasOnAttack = !!(def_card.effects && def_card.effects.onAttack);
    let fireOnAttack = hasOnAttack;
    if (hasOnAttack && atk.kw.impact) {
      if (atk.impactUsed) fireOnAttack = false;
      else atk.impactUsed = true;
    }
    if (hasOnAttack && atk.kw.pursuit && !woundedBefore) fireOnAttack = false;
    if (fireOnAttack) {
      const actx = { attackTarget: def, attackIndex };
      if (atk.kw.impact) {
        actx.impact = true;
        actx.impactBonus = atk.impactBonus || 0;
        actx.impactVsSuppressed = !!atk.impactVsSuppressed;
        if ((def.suppress || 0) > 0 && atk.impactVsSuppressed) actx.impactMult = 2;
      }
      this.fire(atk, 'onAttack', actx);
    }

    // 群攻 / 弹射：对其它敌方单位溅射
    if (atk.kw.cleave) {
      foe.field.forEach((u) => {
        if (u && u !== def) this.damageUnit(u, atk.atk, { defer: true });
      });
      this.log(`${atk.name} 触发群攻。`);
    }
    if (atk.kw.ricochet) {
      const count = Math.max(1, foe.field.filter(Boolean).length);
      const per = Math.ceil(atk.atk / count / this.cfg.roundStep) * this.cfg.roundStep;
      foe.field.forEach((u) => {
        if (u && u !== def) this.damageUnit(u, per, { defer: true });
      });
      this.log(`${atk.name} 触发弹射，每个其它敌方单位受到 ${per}。`);
    }

    // 反击
    if ((def.kw.counter || def.equipCounter) && !def.dead) {
      const cv = (def.kw.counter || 0) + (def.equipCounter || 0);
      const dealt = this.damageUnit(atk, cv, { defer: true });
      this.log(`${def.name} 反击 ${atk.name} ${cv}。`);
      // 桃香光环：每次实际反击事件 × 在场每张光环各抽 1 张
      const draws = def.counterDraw && cv > 0 && dealt > 0
        ? this.fieldUnits(foe.id).reduce((n, u) => n + ((CARDS[u.cardId] && CARDS[u.cardId].aura) || []).filter((a) => a.counterDraw).length, 0)
        : 0;
      if (draws > 0) this.draw(foe.id, draws, '反击');
    }

    this.sweepDead();
    // “每击杀 1 个单位”类效果：本次攻击中敌方阵亡逐个触发，同归于尽（攻击者已阵亡）也触发
    const killed = [];
    foeUidsBefore.forEach((uid) => {
      if (!foe.field.some((u) => u && u.uid === uid)) killed.push(uid);
    });
    killed.forEach(() => this.fireCard(atk.owner, atk.cardId, 'onKill', {}));
    // “己方单位攻击后”（忧）：含攻击者自己；攻击者同归于尽阵亡仍触发（只要忧仍在场）；阵亡的忧不触发
    p.field.forEach((u) => { if (u && !u.dead) this.fire(u, 'onAllyAttack', {}); });
  },


  // 立即攻击：不耗 AP、不耗攻击次数、无视限制；每次独立选目标
  immediateAttackCount(unit) {
    return 1 + (unit && unit.kw && unit.kw.immediateExtra ? 1 : 0);
  },


  // 立即攻击的攻击者/目标查询：部署槽单位与装置共用（按 uid 找己方在场单位）
  immediateUnit(pid, uid) {
    const p = this.me(pid), key = String(uid);
    return p.field.concat(p.devices || []).find((u) => u && !u.dead && String(u.uid) === key) || null;
  },


  // 立即攻击的合法目标（交互 UI 与自动选择共用；含装置与隐匿判定）
  immediateTargets(pid) {
    const foe = this.foe(pid);
    const units = this.fieldUnits(foe.id).filter((u) => u && !u.dead && this.targetable(pid, u));
    const canPlayer = !this.fieldUnits(foe.id).length || !this.cfg.playerAttackRequiresEmptyField;
    return { units, canPlayer };
  },


  // 结算一次“立即攻击”的已选目标
  resolveImmediateAttack(pid, unit, target) {
    if (!unit || unit.dead) return { ok: false, error: '单位已离场' };
    const foe = this.foe(pid);
    if (target && target.kind === 'player') {
      if (this.fieldUnits(foe.id).length && this.cfg.playerAttackRequiresEmptyField) {
        return { ok: false, error: '敌方场上还有单位，不能攻击玩家' };
      }
      this.resolveAttack(pid, unit, { kind: 'player' }, { attackIndex: (unit.attacksUsedThisTurn || 0) + 1 });
      return { ok: true };
    }
    const def = target ? this.immediateUnit(foe.id, target.uid) : null;
    if (!def) return { ok: false, error: '目标单位不存在' };
    if (!this.targetable(pid, def)) return { ok: false, error: '该单位处于隐匿状态，无法被攻击' };
    this.resolveAttack(pid, unit, { kind: 'unit', unit: def }, { attackIndex: (unit.attacksUsedThisTurn || 0) + 1 });
    return { ok: true };
  },


  // 自动立即攻击（机器人 / 非交互）：每次从合法目标里按随机源选，敌方空场（或无可选单位）则攻击玩家
  autoImmediateAttack(pid, unit, count) {
    const n = Number(count) || 1;
    for (let k = 0; k < n; k++) {
      const live = this.immediateUnit(pid, unit.uid);
      if (!live || live.dead) break;
      const cand = this.immediateTargets(pid);
      if (cand.units.length) {
        const pick = cand.units[this.rng.int(cand.units.length)];
        this.resolveImmediateAttack(pid, live, { kind: 'unit', uid: pick.uid });
      } else if (cand.canPlayer) {
        this.resolveImmediateAttack(pid, live, { kind: 'player' });
      } else break;
    }
  },


  // 不消耗行动点的“立即攻击 1 次”：无视无法攻击（含装置、眩晕、次数耗尽），走普通攻击结算
  forceAttack(unit) {
    if (!unit || unit.dead) return;
    const pid = unit.owner, foe = this.foe(pid);
    const list = this.fieldUnits(foe.id).filter((u) => u && !u.dead && this.targetable(pid, u));
    if (list.length) {
      const def = list[this.rng.int(list.length)];
      this.log(`${unit.name} 立即攻击 ${def.name}（攻 ${unit.atk}）。`);
      this.resolveAttack(pid, unit, { kind: 'unit', unit: def }, { attackIndex: 1 });
      return;
    }
    this.log(`${unit.name} 立即攻击 ${foe.name}，造成 ${unit.level} 点生命伤害。`);
    this.resolveAttack(pid, unit, { kind: 'player' }, { attackIndex: 1 });
  },


  targetable(pid, unit) {
    if (!unit || unit.dead) return false;
    if (!unit.kw.stealth) return true;
    const own = this.fieldUnits(unit.owner);
    return !own.some((u) => u !== unit && !(u.kw && u.kw.stealth));
  },


  // 临时攻血（到期在 endTurn 里扣回）
  buffTempOn(u, atk, hp, turns) {
    if (!u || u.dead) return;
    const a = this.r5(atk || 0);
    const h = hp || 0;
    u.atkMod += a;
    u.hpMod += h;
    u.tempBuffs = u.tempBuffs || [];
    u.tempBuffs.push({ atk: a, hp: h, left: turns || 1 });
    this.log(`${u.name} 临时 +${a}/+${h}（${turns || 1} 回合）。`);
    this.recalcAll();
  }
};
