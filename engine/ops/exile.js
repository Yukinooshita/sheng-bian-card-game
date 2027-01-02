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

// 京子 / 结衣选完目标后的结算：返回选中那张；选中的是己方（含己方装置）时给来源加成并抽牌。
// self 可以是还没落位的部署中单位（非交互同步续跑直接用来源引用，交互续跑按 uid 从 deploySuspend 找）
function bounceAutoHit(game, pid, self, e, u) {
  if (!u || u.dead) return;
  const own = u.owner === pid;
  game.bounceUnit(u);
  if (!own) return;
  if (self && !self.dead) {
    if (e.allyAtk) self.atkMod += game.r5(e.allyAtk);
    if (e.allyHp) self.hpMod += e.allyHp;
    if (e.allyFlash) self.kw.flash = true;
    game.recalcAll();
  }
  if (e.draw) game.draw(pid, e.draw, '效果');
}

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
    // 岁纳京子 / 船见结衣：部署时手选双方场上任意 1 张当前等级 ≤ maxLevel 的单位或装置
    // （敌方隐匿不可选、可主动跳过、无合法目标自动跳过；非交互按 rng 选 1 张）；
    // 选己方（含己方装置）→ 来源自身 +allyAtk/+allyHp（持续到离场）、allyFlash 给闪击、draw 让拥有者抽 N 张；
    // 选敌方无加成不抽牌；返回统一走 bounceUnit（千岁改道牌库顶）。候选 uid 写进待选（纯数据，可进快照/回放）
    case 'bounceAuto': {
      const maxLv = e.maxLevel == null ? 99 : Number(e.maxLevel);
      const uids = [];
      [pid, otherOf(pid)].forEach((q) => {
        this.fieldUnits(q).forEach((u) => {
          if (!u || u.dead || u.level > maxLv) return;
          if (u.owner !== pid && !this.targetable(pid, u)) return;
          uids.push(String(u.uid));
        });
      });
      if (!uids.length) { this.log('没有可以返回的单位或装置。'); break; }
      const hit = {
        op: 'bounceAutoHit', uid: source && source.uid ? String(source.uid) : null,
        allyAtk: e.allyAtk, allyHp: e.allyHp, allyFlash: !!e.allyFlash, draw: e.draw || 0
      };
      // 非交互按 rng 选 1 张：此刻来源还没落位、也不在 deploySuspend 里（入场事务要等效果链跑完才挂起），
      // 所以直接拿传入的来源单位引用结算，保证选己方时加成/闪击/抽牌都生效
      if (!this.isHuman(pid)) {
        const list = this.fieldPickTargets(pid, { side: 'any', devices: true, uids });
        const chosen = list.length ? list[this.rng.int(list.length)] : null;
        if (chosen) this.log(`${me.name} 选择了 ${chosen.name}。`);
        else this.log(`${me.name} 没有可选的合法目标，跳过选择。`);
        bounceAutoHit(this, pid, source && source.uid && source.kw ? source : null, hit, chosen);
        this.sweepDead();
        break;
      }
      this.pushFieldPick(pid, {
        side: 'any', devices: true, skip: true, uids,
        src: { owner: pid, name: source && source.name ? source.name : '' },
        reason: '选择 1 张场上的单位或装置返回（可跳过）',
        pickEffect: [hit],
        skipEffect: []
      });
      break;
    }
    // 京子 / 结衣后续：返回选中的那张（ctx.chosenUnit）；选中的是己方（含己方装置）时再给来源加成——
    // 来源在待选期间可能还没落位（在 deploySuspend 里），所以按 uid 找；+atk/+hp 记在单位身上持续到离场
    case 'bounceAutoHit': {
      const u = ctx && ctx.chosenUnit;
      if (!u || u.dead) break;
      const self = e.uid != null ? this.deployOrFieldUnit(e.uid) : null;
      bounceAutoHit(this, pid, self, e, u);
      break;
    }
    // 大混战！：拥有者方先、对方后，按槽序→装置序逐张返回双方当前等级 ≤ maxLevel 的单位与装置
    //（跳过敌方「不受敌方指令影响」的单位，己方不受影响、隐匿不防；每张立即触发离场时并计 1 次返回，
    //  千岁改道牌库顶仍计 1 次）；返回张数为 N，全部返回后连续 N 次让施放者手选双方任意 1 张
    // 单位或装置 +buff/+buff（敌方隐匿不可选、可跳过、可重复、无目标自动跳过、持续到离场）；N=0 不挂起
    case 'bounceAllAtMost': {
      const maxLv = e.maxLevel == null ? 3 : Number(e.maxLevel);
      const buff = e.buff || 10;
      const uids = [];
      [pid, otherOf(pid)].forEach((q) => {
        this.filterCommandTargets(pid, this.fieldUnits(q), ctx).forEach((u) => {
          if (!u || u.dead || u.level > maxLv) return;
          uids.push(String(u.uid));
        });
      });
      let n = 0;
      uids.forEach((uid) => {
        const u = this.unitOnField(uid);
        if (u && !u.dead && this.bounceUnit(u)) n += 1;
      });
      this.log(`返回了 ${n} 张当前等级不大于Ⅲ的单位或装置。`);
      if (!n) break;
      this.applyEffect(pid, source, { op: 'bounceAllBuff', left: n, buff }, ctx);
      break;
    }
    // 大混战！加成续选：每次挂起场上目标手选（side=any、含装置、可跳过；每轮重算候选所以可重复选同一张），
    // 选中即给该单位或装置 +buff/+buff（记在 atkMod/hpMod，持续到离场）；剩余次数写在效果数据里（纯 JSON）；
    // 跳过或无候选也继续下一轮，全部选完即结束
    case 'bounceAllBuff': {
      const left = Number(e.left) || 0;
      if (left <= 0) break;
      const buff = e.buff || 10;
      const next = left > 1 ? [{ op: 'bounceAllBuff', left: left - 1, buff }] : [];
      this.pushFieldPick(pid, {
        side: 'any', devices: true, skip: true,
        reason: `大混战！：选择 1 张场上的单位或装置 +${buff}/+${buff}（还剩 ${left} 次，可跳过）`,
        pickEffect: [{ op: 'buff', atk: buff, hp: buff, target: 'chosen' }].concat(next),
        skipEffect: next
      });
      break;
    }
    // 返回至多 N 张己方单位并 +AP（Starlight）
    case 'bounceOwnGainAp': {
      let n = 0;
      me.field.filter((u) => u && u !== source).slice(0, e.value || 2).forEach((u) => {
        if (this.bounceUnit(u)) n += 1;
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
      this.bounceUnit(pick);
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
      if (!pick.dead) this.bounceUnit(pick);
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
