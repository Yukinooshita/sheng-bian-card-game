'use strict';
/**
 * engine/ops/exile.js — 除外与返回：整场除外、自动返回、返回换行动点
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle, zoneEntry } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    // 放逐：由玩家在双方场上单位与装置中选择 1 个放逐，下回合开始时召回并部署
    case 'exileRecall': {
      this.exileBanishPick(pid, source, ctx, e.reason);
      break;
    }
    // 结城友奈：部署时放逐场上 1 张单位（双方场上单位与装置、不含来源自身、敌方按隐匿），
    // 记下放逐前的当前等级；入场重算后若该等级 ≥ minLevel，在场上立即攻击 1 次
    case 'banishThenAttack': {
      const minLevel = e.minLevel == null ? 4 : e.minLevel;
      this.exileBanishPick(pid, source, ctx, e.reason, { attackMinLevel: minLevel });
      break;
    }
    // 勇者部：指令放逐（双方场上单位与装置里选 1 张；敌方四皇等“不受敌方指令影响”可选中但跳过放逐），
    // 放逐前当前等级写进 ctx.banishedLevel，供后续效果判断条件分支
    case 'banishPickCommand': {
      const list = this.banishTargets(pid, null);
      if (!list.length) { ctx.banishedLevel = 0; this.log('场上没有可以被放逐的单位。'); break; }
      if (this.isHuman(pid) && list.length > 1) {
        this._pause = { kind: 'exilePick', banishCommand: true, reason: e.reason || '勇者部：选择要放逐的单位' };
        break;
      }
      const pick = this.isHuman(pid) ? list[0] : list[this.rng.int(list.length)];
      ctx.banishedLevel = this.banishByCommand(pid, pick, ctx);
      break;
    }
    // 勇者部：放逐前当前等级 ≥ minLevel 时抽 N 张，再选己方场上 1 张非装置单位立即攻击 1 次
    //（本回合无法升变、回合结束阵亡，同碎裂口径）；没有己方单位时只抽牌
    case 'braveRitualDraw': {
      const minLevel = e.minLevel == null ? 4 : e.minLevel;
      if (!(Number(ctx.banishedLevel) >= minLevel)) {
        this.log('放逐目标的等级小于Ⅳ，勇者部后续效果不结算。');
        break;
      }
      this.draw(pid, e.draw == null ? 4 : e.draw, '勇者部');
      const allies = this.me(pid).field.filter((u) => u && !u.dead);
      if (!allies.length) { this.log('没有可以立即攻击的己方单位，跳过。'); break; }
      if (this.isHuman(pid)) {
        this._pause = { kind: 'ritualAllyPick', reason: '勇者部：选择要立即攻击的己方单位' };
        break;
      }
      const pick = allies[this.rng.int(allies.length)];
      this.markRitualUnit(pick);
      this.autoImmediateAttack(pid, pick, this.immediateAttackCount(pick));
      break;
    }
    case 'exileAllEnemy': {
      this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx).forEach((u) => {
        if (!(u.kw && u.kw.noExile)) this.exileUnit(u);
      });
      break;
    }
    // 放逐场上或手牌中的 1 张单位（先敌方场上，其次敌方手牌）
    case 'exileAnyUnit': {
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter((u) => u && !(u.kw && u.kw.noExile)), ctx);
      if (list.length) {
        this.exileUnit(list[this.rng.int(list.length)]);
        break;
      }
      const fp = this.foe(pid);
      const idx = fp.hand.findIndex((h) => CARDS[h.cid] && CARDS[h.cid].type === 'unit');
      if (idx >= 0) {
        const card = fp.hand.splice(idx, 1)[0];
        const cid = card.cid;
        // 手牌进除外区保留格挡/随牌永久加成
        fp.exile.push(zoneEntry(card));
        this.fireCard(fp.id, cid, 'onExile');
        this.log(`${fp.name} 手牌中的 ${CARDS[cid].name} 被除外。`);
      } else {
        this.log('没有可以被除外的单位。');
      }
      break;
    }
    // 自动返回：优先敌方等级 ≤ N 的单位，否则自己等级 ≤ N 的其它单位
    case 'bounceAuto': {
      const maxLv = e.maxLevel || 99;
      const foeList = this.filterCommandTargets(pid, this.foe(pid).field.filter((u) => u && u.level <= maxLv), ctx);
      const ownList = me.field.filter((u) => u && u !== source && u.level <= maxLv);
      let target = null;
      let own = false;
      if (foeList.length) target = foeList[this.rng.int(foeList.length)];
      else if (ownList.length) { target = ownList[this.rng.int(ownList.length)]; own = true; }
      if (!target) { this.log('没有可以返回的单位。'); break; }
      this.bounceUnit(target, this.ownHasKw(pid, 'bounceToDeck'));
      if (own && source && !source.dead) {
        if (e.allyAtk) source.atkMod += this.r5(e.allyAtk);
        if (e.allyHp) source.hpMod += e.allyHp;
        if (e.allyFlash) source.kw.flash = true;
        if (e.draw) this.draw(pid, e.draw, '效果');
        this.recalcAll();
      }
      break;
    }
    // 返回场上所有等级 ≤ N 的单位，每返回 1 张给随机己方单位 +10/+10
    case 'bounceAllAtMost': {
      const maxLv = e.maxLevel || 3;
      const list = ['P1', 'P2'].reduce((arr, q) => arr.concat(this.filterCommandTargets(pid, this.me(q).field.filter((u) => u && u.level <= maxLv), ctx)), []);
      const toDeck = this.ownHasKw(pid, 'bounceToDeck');
      list.forEach((u) => {
        if (this.bounceUnit(u, toDeck)) {
          const allies = me.field.filter(Boolean);
          if (allies.length) {
            const pick = allies[this.rng.int(allies.length)];
            pick.atkMod += this.r5(e.buff || 10);
            pick.hpMod += e.buff || 10;
          }
        }
      });
      this.recalcAll();
      break;
    }
    // 返回至多 N 张己方单位并 +AP（Starlight）
    case 'bounceOwnGainAp': {
      let n = 0;
      me.field.filter((u) => u && u !== source).slice(0, e.value || 2).forEach((u) => {
        if (this.bounceUnit(u, false)) n += 1;
      });
      if (n) {
        me.ap += (e.ap || 4);
        this.log(`${me.name} 返回 ${n} 张单位，获得 ${e.ap || 4} 点行动点。`);
      }
      break;
    }
    // 返回 1 张己方其它单位，+1 行动点，下一张部署获得闪击（星见纯那）
    case 'bounceAllyApSwift': {
      const list = me.field.filter((u) => u && u !== source);
      if (!list.length) { this.log('没有可以返回的己方单位。'); break; }
      const pick = list[this.rng.int(list.length)];
      this.bounceUnit(pick, this.ownHasKw(pid, 'bounceToDeck'));
      me.ap += 1;
      me.nextDeploySwift = true;
      this.log(`${me.name} 获得 1 点行动点，下一张部署的单位具有闪击。`);
      break;
    }
    // 让 1 张己方其它单位/装置立即攻击，然后返回手牌（爱城华恋）
    case 'allyAttackThenBounce': {
      const list = this.fieldUnits(pid).filter((u) => u && u !== source);
      if (!list.length) { this.log('没有可以攻击的己方单位。'); break; }
      const pick = list[this.rng.int(list.length)];
      this.forceAttack(pick);
      if (!pick.dead) this.bounceUnit(pick, this.ownHasKw(pid, 'bounceToDeck'));
      break;
    }
    // 恢复 1 张己方其它单位/装置的冲击并让它立即攻击（神乐光）
    case 'allyImpactAttack': {
      const list = this.fieldUnits(pid).filter((u) => u && u !== source);
      if (!list.length) { this.log('没有可以攻击的己方单位。'); break; }
      const pick = list[this.rng.int(list.length)];
      pick.impactUsed = false;
      pick.attacksLeft = Math.max(1, pick.attacksLeft);
      pick.tapped = false;
      this.forceAttack(pick);
      break;
    }
    default:
      return false;
  }
  return true;
};
