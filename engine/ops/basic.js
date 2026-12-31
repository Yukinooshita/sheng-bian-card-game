'use strict';
/**
 * engine/ops/basic.js — 基础效果：伤害 / 回血 / 加成 / 抽牌 / 关键词 / 基础弃牌
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle, shuffleThenTake, capNum } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    case 'damage': {
      // 伤害来源：指令按施放者算，其它按当前效果来源（没有来源则为空）
      const src = ctx.command ? { owner: pid } : (source || null);
      // “对己方随机一个单位造成伤害”改成由玩家自己挑，避免糊里糊涂打好自己人
      if (e.target === 'allyRandom' && !ctx.impact) {
        // 候选含己方装置与自己（古手梨花：来源自己也能被打）
        this.needAllyDamage(pid, this.r5(e.value), (source && source.name ? source.name : '效果') + '：选择一个己方单位承受 ' + this.r5(e.value) + ' 伤害', src, this.fieldUnits(pid));
        break;
      }
      const isImpact = !!(ctx.impact || e.impactCommand || ctx.impactCommand);
      const commandImpact = !!(e.impactCommand || ctx.impactCommand);
      const allyUnits = this.fieldUnits(pid);
      const vsSuppressed = !!ctx.impactVsSuppressed || allyUnits.some((u) => u && !u.dead && u.impactVsSuppressed);
      // 光环按“来源张数”计，不按光环覆盖的目标数重复累加
      let auraBonus = 0;
      let auraDraw = 0;
      allyUnits.forEach((u) => {
        const auras = (CARDS[u.cardId] && CARDS[u.cardId].aura) || [];
        auras.forEach((a) => {
          if (a.cond && !this.checkCond(pid, u, { cond: a.cond }, {})) return;
          auraBonus += Number(a.impactBonus) || 0;
          // 兼容旧接线里只有 impactBonus 的小智光环
          if (Number(a.impactDraw) > 0) auraDraw += Number(a.impactDraw);
          else if (u.cardId === 'x_kessoku_2' && Number(a.impactBonus) > 0 && a.impactDraw == null) auraDraw += 1;
        });
      });
      // 攻击附带冲击取攻击者身上的光环；指令「也算作冲击」取施放者全场的冲击光环
      const impactBonus = commandImpact ? auraBonus
        : (ctx.impactBonus != null ? Number(ctx.impactBonus) : auraBonus);
      // 每次冲击事件按每张小智光环抽 1 张，不按目标数翻倍
      const impactDraw = isImpact ? auraDraw : 0;
      t.units.forEach((u) => {
        let v = e.value;
        if (e.woundedValue && u.hp < u.hpMax) v = e.woundedValue;
        if (e.soleValue && this.isSoleOnField(u)) v = e.soleValue;
        // 冲击加成：(基础 + impactBonus) × impactMult，逐目标独立判定是否被压制
        if (isImpact) {
          v = (Number(v) || 0) + impactBonus;
          let mult = 1;
          if ((u.suppress || 0) > 0 && vsSuppressed) mult = 2;
          else if (e.target === 'attackTarget' && ctx.impactMult && ctx.impactMult !== 1) mult = ctx.impactMult;
          if (mult !== 1) v = v * mult;
        }
        // 己方装置造成的伤害 +N（柴郡猫）
        if (ctx.source && ctx.source.kw && ctx.source.kw.device) v = Number(v) + this.deviceDamageBonus(pid);
        this.damageUnit(u, v, { defer: true, command: !!ctx.command, source: src });
      });
      if (impactDraw > 0) this.draw(pid, impactDraw, '冲击');
      this.sweepDead();
      break;
    }
    case 'damagePlayer': {
      if (e.target === 'enemyPlayer') this.damagePlayer(otherOf(pid), e.value, source);
      else this.damagePlayer(pid, e.value, source);
      break;
    }
    // 毁坏：进入时选了敌方目标则对其造成 N 伤害（四皇等指令免疫跳过；目标已离场跳过）；
    // 进入时没选目标（敌方场上没有单位与装置）才让敌方失去 M 点生命
    case 'damageChosenOrFoeLife': {
      const had = !!(ctx && (ctx.chosenUnit || ctx.chosenUid));
      if (!had) {
        this.damagePlayer(otherOf(pid), e.lifeLoss == null ? 4 : e.lifeLoss, source);
        break;
      }
      // 目标已离场时暂停恢复只剩元信息占位对象（_pseudo），同样按“已离场跳过”处理
      const chosen = ctx.chosenUnit;
      const real = chosen && !chosen.dead && !chosen._pseudo;
      const list = real ? this.filterCommandTargets(pid, [chosen], ctx) : [];
      list.forEach((u) => {
        this.damageUnit(u, e.value == null ? 80 : e.value, { defer: true, command: !!ctx.command });
      });
      this.sweepDead();
      break;
    }
    case 'healFull': {
      t.units.forEach((u) => this.repairUnit(u));
      break;
    }
    case 'healPlayer': {
      const p = this.me(pid);
      p.life += Number(e.value) || 0;
      this.log(`${p.name} 回复 ${e.value} 点生命，现有 ${p.life}。`);
      break;
    }
    // 永久加攻/加血（走 atkMod / hpMod，光环重算时不会被冲掉）
    case 'buff': {
      const max = this.cfg && this.cfg.maxNumber != null ? this.cfg.maxNumber : 995;
      t.units.forEach((u) => {
        // carry：随牌实体跨区域保留（记在 permAtk/permHp，不被离场清掉）；否则仍走 atkMod/hpMod
        if (e.carry) {
          if (e.atk) { u.permAtk = capNum((u.permAtk || 0) + this.r5(e.atk), max); this.log(`${u.name} 永久攻击 +${e.atk}`); }
          if (e.hp) { u.permHp = capNum((u.permHp || 0) + e.hp, max); this.log(`${u.name} 永久血量 +${e.hp}`); }
        } else {
          if (e.atk) { u.atkMod += this.r5(e.atk); this.log(`${u.name} 永久攻击 +${e.atk}`); }
          if (e.hp) { u.hpMod += e.hp; this.log(`${u.name} 永久血量 +${e.hp}`); }
        }
        // 改等级同样受 995 上限约束；正数设为指定等级时装备提供的等级仍在其上累加
        if (e.level) {
          if (e.level > 0) {
            const eqLv = (u.equip || []).reduce((n, eq) => n + (Number(eq.levelBonus) || 0), 0);
            u.level = capNum(e.level + eqLv, max);
            u._equipLv = Math.max(0, u.level - e.level);
          } else {
            u.level = capNum(u.level + e.level, max);
          }
        } else if (e.levelAdd) {
          // 满开：当前等级 +N（不是设为某级；装备等级保留，累加后同样受 995 上限约束）
          u.level = capNum(u.level + Number(e.levelAdd), max);
        }
        // 满开标记：进入弃牌区时一次性触发永久账本（按这张牌的印刷等级命中己方全区域同等级单位牌）
        if (e.discardPenalty) {
          const printed = CARDS[u.cardId] ? CARDS[u.cardId].level : u.level;
          const dp = e.discardPenalty;
          u.discardPenalty = { level: printed, atk: Number(dp.atk) || 0, hp: Number(dp.hp) || 0 };
          this.log(`${u.name} 获得满开标记：进入弃牌区时己方等级 ${printed} 的单位永久 ${Number(dp.atk) || 0}/${Number(dp.hp) || 0}。`);
        }
      });
      this.recalcAll();
      break;
    }
    // 按百分比加（武装色：+50%/+50%）
    case 'buffPct': {
      t.units.forEach((u) => {
        const a = this.r5(u.atk * (e.atkPct || 0) / 100);
        const h = this.r5(u.hpMax * (e.hpPct || 0) / 100);
        u.atkMod += a;
        u.hpMod += h;
        this.log(`${u.name} 攻击 +${a}、血量 +${h}（${e.atkPct}%）`);
      });
      this.recalcAll();
      break;
    }
    case 'draw': this.draw(pid, e.value, '效果'); break;
    case 'kw': {
      t.units.forEach((u) => { u.kw[e.key] = e.value; });
      break;
    }
    case 'ready': {
      t.units.forEach((u) => { u.tapped = false; u.sick = false; u.attacksLeft = 1; });
      break;
    }
    case 'discardRandom': this.discardRandom(pid, e.value); break;
    // 随机弃牌，但弃掉的牌进阵亡区（“加入墓地”）：先洗牌再从顶顺序取
    case 'discardToGrave': {
      const p = this.me(pid);
      shuffleThenTake(p.hand, e.value || 1, this.rng).forEach((card) => {
        const i = p.hand.indexOf(card);
        if (i < 0) return;
        p.hand.splice(i, 1);
        // 手牌进阵亡区保留格挡/随牌永久加成
        this.toGrave(pid, card);
        this.log(`${p.name} 将 ${CARDS[card.cid].name} 放入阵亡区。`);
      });
      break;
    }
    // Another 特判「弃掉其余」：余下手牌进弃牌区，不触发「弃掉时」及相关效果
    case 'discardRestToDiscard': {
      const p = this.me(pid);
      p.hand.splice(0, p.hand.length).forEach((card) => this.toDiscard(pid, card, '弃掉其余'));
      break;
    }
    case 'gainAp': {
      this.me(pid).ap += Number(e.value) || 0;
      if (e.debt) this.me(pid).apDebt += Number(e.debt);
      break;
    }
    default:
      return false;
  }
  return true;
};
