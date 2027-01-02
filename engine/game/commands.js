'use strict';
/**
 * engine/game/commands.js — 客户端动作入口：轮次、费用、pending 拦截、指令卡使用
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5, cidOf, zoneEntry } = require('../shared');
module.exports = {
  /* ---------------- 行动 ---------------- */
  action(pid, a) {
    if (!a || typeof a !== 'object') return { ok: false, error: '无效操作' };
    const snap = this.snapshot();
    let result;
    try {
      if (this.phase === 'over') return { ok: false, error: '对局已结束' };
      if (a.type === 'mulligan') {
        result = this.doMulligan(pid, a);
      } else if (this.phase !== 'play') {
        return { ok: false, error: '对局尚未开始' };
      } else if (a.type === 'discardPick' || a.type === 'allyDamagePick' || a.type === 'suppressPick'
        || a.type === 'repairPick' || a.type === 'immediateAttackPick'
        || a.type === 'handToGravePick' || a.type === 'handToDeckPick' || a.type === 'graveUnitPick'
        || a.type === 'viewHandBottomPick' || a.type === 'addOneOfPick' || a.type === 'slotPick'
        || a.type === 'exilePick' || a.type === 'drawGravePick' || a.type === 'destroyLowPick'
        || a.type === 'ritualAllyPick' || a.type === 'harmOrLifePick' || a.type === 'feastPick'
        || a.type === 'fieldPick') {
        // 自己回合、对手回合都可以先把这个选择做完
        result = a.type === 'discardPick' ? this.doDiscardPick(pid, a)
          : a.type === 'allyDamagePick' ? this.doAllyDamagePick(pid, a)
          : a.type === 'suppressPick' ? this.doSuppressPick(pid, a)
          : a.type === 'repairPick' ? this.doRepairPick(pid, a)
          : a.type === 'immediateAttackPick' ? this.doImmediateAttackPick(pid, a)
          : a.type === 'handToGravePick' ? this.doHandToGravePick(pid, a) : a.type === 'handToDeckPick' ? this.doHandToDeckPick(pid, a)
          : a.type === 'graveUnitPick' ? this.doGraveUnitPick(pid, a)
          : a.type === 'slotPick' ? this.doSlotPick(pid, a)
          : a.type === 'addOneOfPick' ? this.doAddOneOfPick(pid, a)
          : a.type === 'exilePick' ? this.doExilePick(pid, a)
          : a.type === 'drawGravePick' ? this.doDrawGravePick(pid, a)
          : a.type === 'destroyLowPick' ? this.doDestroyLowPick(pid, a)
          : a.type === 'ritualAllyPick' ? this.doRitualAllyPick(pid, a)
          : a.type === 'harmOrLifePick' ? this.doHarmOrLifePick(pid, a)
          : a.type === 'feastPick' ? this.doFeastPick(pid, a)
          : a.type === 'fieldPick' ? this.doFieldPick(pid, a)
          : this.doViewHandBottomPick(pid, a);
      } else if (this.hasPending(pid)) {
        return { ok: false, error: '请先完成选择：' + this.me(pid).pending[0].reason };
      } else if (['P1', 'P2'].some((q) => (this.me(q).pending || []).some((x) => x && x.kind === 'feastPick'))) {
        return { ok: false, error: '请先完成雏见泽症候群的选择' };
      } else if (this.deployBusy()) {
        return { ok: false, error: '入场事务的待选尚未完成，请先完成选择' };
      } else if (['P1', 'P2'].some((q) => this.me(q).endTurnResume || this.me(q).attackResume)) {
        // 由羽的回合结束选牌 / 小夜美的攻击前选牌挂起中：双方都不能再做其它动作
        return { ok: false, error: '待选尚未完成，请先完成选择' };
      } else if (pid !== this.active) {
        return { ok: false, error: '还没轮到你' };
      } else {
        switch (a.type) {
          case 'deploy': result = this.doDeploy(pid, a); break;
          case 'upgrade': this.assertNoWitherUpgrade(pid, a); result = this.doUpgrade(pid, a); break;
          case 'specialUpgrade': this.assertNoWitherUpgrade(pid, a); result = this.doSpecialUpgrade(pid, a); break;
          case 'equip': result = this.doEquip(pid, a); break;
          case 'attach': result = this.doAttach(pid, a); break;
          case 'inherent': result = this.doInherent(pid, a); break;
          case 'attack': result = this.doAttack(pid, a); break;
          case 'command': result = this.doCommand(pid, a); break;
          case 'deathrattle': result = this.doDeathrattle(pid, a); break;
          case 'endTurn': this.endTurn(pid); result = { ok: true }; break;
          default: return { ok: false, error: '未知操作' };
        }
      }
      if (result && result.ok) {
        this.drainThen();
        // 入场事务被待选打断后，待选完成的这一步继续把没入场的单位送入场
        this.resumeDeploys();
        // 强制结束回合被待选打断：待选清零后带剩余 uid 队列续跑 onTurnForcedEnd（仍待选/入场未收尾时先不动）
        ['P1', 'P2'].forEach((q) => {
          const p = this.me(q), ctx = p.forcedEndResume;
          if (!ctx || ctx.pid !== q || ctx.turn !== this.turn || this.active !== q) return;
          if ((this.me('P1').pending || []).length || (this.me('P2').pending || []).length || this.deployBusy()) return;
          delete p.forcedEndResume;
          this.forcedEndTurn(q, ctx.queue || []);
        });
        // 待选清空后继续被打断的流程：由羽的回合结束（endTurnResume）/ 小夜美的攻击前弃牌（attackResume）
        this.afterPendingResume();
      }
    } catch (err) {
      // 任何意外都整局回滚，避免“扣了行动点但效果没发生”
      this.restore(snap);
      if (!err.userFacing) {
        console.error('[引擎] 结算异常，已回滚：', err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n') : err);
      }
      return { ok: false, error: err.userFacing ? err.message : '结算出错，本次操作已撤销（行动点不会扣除）' };
    }
    // 只有成功落地的动作才进记录：回放照着再跑一遍就能得到同一状态。
    // 立刻深拷贝一份：调用方之后复用/改动这个对象也不会污染记录。
    if (result && result.ok) this.history.push({ pid, action: JSON.parse(JSON.stringify(a)) });
    return result;
  },

  // 凋亡单位无法升变：既不能作升变/特殊升变的材料，也不能作为特殊升变的单位（同时检查 a.uid 与 a.materials）
  assertNoWitherUpgrade(pid, a) {
    const uids = [];
    if (a.uid != null) uids.push(String(a.uid));
    if (Array.isArray(a.materials)) a.materials.forEach((m) => uids.push(String(m)));
    if (uids.some((uid) => { const u = this.owUnit(pid, uid); return !!(u && u.kw && u.kw.wither); })) {
      fail('凋亡单位无法升变');
    }
  },

  /* 玩家选择要弃掉的牌：cards 为手牌下标 */
  doDiscardPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'discard');
    if (!item) fail('现在没有要弃的牌');
    const list = Array.isArray(a.cards) ? [...new Set(a.cards.map(Number))] : [];
    const need = Math.min(item.n, p.hand.length);
    if (list.length !== need) fail(`请选择 ${need} 张牌`);
    if (list.some((i) => !(i >= 0 && i < p.hand.length))) fail('选择不合法');
    if (item.filter && list.some((i) => !this.matchDiscardFilter(p.hand[i] && p.hand[i].cid, item.filter))) {
      fail('选择的牌不符合条件');
    }
    p.pending = p.pending.filter((x) => x !== item);
    this.discardNow(pid, need, list, item.reason);
    // 被暂停的指令后续（毁坏：弃牌之后还有伤害/失血分支）等选完再续跑
    if (item.rest) {
      this.sweepDead();
      return this.resumeCommandFromItem(pid, item);
    }
    return { ok: true };
  },

  /* 玩家选择哪个己方单位（含装置）承受伤害；候选有 uids 时只能从中选 */
  doAllyDamagePick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'allyDamage');
    if (!item) fail('现在没有要结算的伤害');
    const u = this.fieldUnits(pid).find((x) => x && !x.dead && String(x.uid) === String(a.uid));
    if (!u || (Array.isArray(item.uids) && item.uids.indexOf(String(u.uid)) < 0)) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    this.damageUnit(u, item.value, { defer: true, source: item.source || null });
    this.sweepDead(); this.recalcAll();
    return { ok: true };
  },

  doMulligan(pid, a) {
    if (this.phase !== 'mulligan') return { ok: false, error: '现在不能换牌' };
    const p = this.me(pid);
    if (p.mullDone) return { ok: false, error: '已经换过牌了' };
    const cfg = this.cfg;
    if (!cfg.mulliganEnabled) {
      p.mullDone = true;
      this.tryStart();
      return { ok: true };
    }
    const back = Array.isArray(a.cards) ? a.cards.slice() : [];
    const uniq = [...new Set(back.map(Number))];
    uniq.forEach((i) => {
      if (!(i >= 0 && i < p.hand.length)) fail('换牌选择不合法');
    });
    uniq.forEach((i) => {
      const card = p.hand[i];
      // 换掉的手牌进弃牌区时保留格挡标记与随牌永久加成
      if (card) p.discard.push(zoneEntry(card));
    });
    p.hand = p.hand.filter((c, i) => !uniq.includes(i));
    this.draw(pid, uniq.length, '换牌');
    p.mullDone = true;
    this.log(`${p.name} 换掉 ${uniq.length} 张牌。`);
    this.tryStart();
    return { ok: true };
  },

  tryStart() {
    if (this.players.P1.mullDone && this.players.P2.mullDone) this.startPlay();
  },

  payAp(p, cost, extra) {
    if (p.ap < cost) fail(`行动点不足（需要 ${cost}，现有 ${p.ap}）`);
    p.ap -= cost;
    p.apEffectLossThisTurn = (p.apEffectLossThisTurn || 0) + Math.max(0, Number(extra) || 0); // 只计 extra（压制/遏制加耗），普通消耗不计
  },

  /* 这张卡的选中目标效果是否全是压制类；是的话“不可压制”目标不能选 */
  commandTargetBlock(def, unit) {
    if (!unit) return '';
    const chosen = (Array.isArray(def.effects) ? def.effects : []).filter((e) => e.target === 'chosen');
    const suppressOnly = chosen.length > 0 && chosen.every((e) => String(e.op).indexOf('suppress') === 0);
    if (suppressOnly && unit.kw && unit.kw.unsuppressible) return `${unit.name} 不可被压制`;
    return '';
  },

  /* 跳过选目标：卡顶层显式标 allowSkipTarget 的直接放行；否则至少还要有一个不依赖所选目标的独立效果 */
  canSkipCommandTarget(def) {
    const effects = Array.isArray(def.effects) ? def.effects : [];
    return !!(def && def.allowSkipTarget) || (effects.some((e) => e.target === 'chosen') && effects.some((e) => e.target !== 'chosen'));
  },

  /* 解析指令目标；skipTarget 时返回空目标，由调用方继续结算其它效果
   * deviceTargets 为真时，目标可在场上单位或装置（field + devices）中查找 */
  resolveCommandTarget(pid, def, a) {
    const skipTarget = a.skipTarget === true;
    if (skipTarget) {
      // 只有“选了目标之外还有独立结算”的卡才允许跳过，避免白花费用
      if (!this.canSkipCommandTarget(def)) fail('这个效果没有可跳过的后续结算');
      return { skipTarget: true, chosenUnit: null };
    }
    const tgt = a.target || {};
    const findIn = (owner, uid, withDevices) => {
      const pl = this.me(owner);
      const u = pl.field.find((x) => x && !x.dead && String(x.uid) === String(uid)) || null;
      if (u || !withDevices) return u;
      return (pl.devices || []).find((d) => d && !d.dead && String(d.uid) === String(uid)) || null;
    };
    let chosenUnit = null;
    if (def.target === 'enemyUnit' || def.target === 'unit') {
      const wantAlly = def.target === 'unit' && tgt.side === 'ally';
      chosenUnit = findIn(wantAlly ? pid : otherOf(pid), tgt.uid, !!def.deviceTargets);
      // 敌方场上没有任何单位与装置时可不选目标直接打出（毁坏）；有单位则必须选 1 个目标
      if (!chosenUnit && def.optionalTargetIfNone && !wantAlly && !tgt.uid && !this.fieldUnits(otherOf(pid)).length) return { skipTarget: false, chosenUnit: null };
      if (!chosenUnit) fail('需要选择一个单位');
      if (chosenUnit.owner !== pid) {
        if (!this.targetable(pid, chosenUnit)) fail('该单位处于隐匿状态');
      }
      const blocked = this.commandTargetBlock(def, chosenUnit);
      if (blocked) fail(blocked);
    } else if (def.target === 'allyUnit') {
      chosenUnit = findIn(pid, tgt.uid, !!def.deviceTargets);
      if (!chosenUnit && !tgt.uid && !this.fieldUnits(pid).length) return { skipTarget: false, chosenUnit: null }; // 己方无单位/装置：跳过目标部分
      if (!chosenUnit) fail('需要选择一个己方单位');
      const blocked = this.commandTargetBlock(def, chosenUnit);
      if (blocked) fail(blocked);
    }
    if (chosenUnit && def.targetMinLevel && chosenUnit.level < def.targetMinLevel) {
      fail(`${chosenUnit.name} 等级不足（需要 ${def.targetMinLevel} 级及以上）`);
    }
    return { skipTarget: false, chosenUnit };
  },

  doCommand(pid, a) {
    const p = this.me(pid);
    const i = Number(a.hand);
    const card = p.hand[i];
    if (!card) fail('手牌不存在');
    const def = CARDS[card.cid];
    if (def.type !== 'command') fail('这不是指令牌');
    if (def.maxUses && (p.commandUses[card.cid] || 0) >= def.maxUses) {
      fail(`${def.name} 一副牌只能使用 ${def.maxUses} 次`);
    }
    // 指令自己写的使用条件（例如“仅当 Ⅳ 级及以上单位在场时可用”）
    if (def.require && def.require.ownHasLevelAtLeast) {
      if (!p.field.some((u) => u && u.level >= def.require.ownHasLevelAtLeast)) {
        fail(`需要己方有 ${def.require.ownHasLevelAtLeast} 级及以上单位在场才能使用`);
      }
    }
    // 己方阵亡区至少 N 张单位牌才能使用（小小鸟）
    if (def.require && def.require.graveUnitsAtLeast) {
      const need = def.require.graveUnitsAtLeast;
      const have = p.grave.filter((raw) => {
        const d = CARDS[cidOf(raw)];
        return d && d.type === 'unit';
      }).length;
      if (have < need) fail(`需要己方阵亡区至少 ${need} 张单位牌才能使用`);
    }
    // 场上至少要有 1 张可放逐的单位或装置才能使用（勇者部）
    if (def.require && def.require.banishTarget && !this.banishTargets(pid, null).length) {
      fail('场上没有可以被放逐的单位或装置');
    }
    const targetInfo = this.resolveCommandTarget(pid, def, a);
    const skipTarget = targetInfo.skipTarget;
    const chosenUnit = targetInfo.chosenUnit;
    let cost = def.cost || 0;
    // 每使用过 1 次，消耗 +N（单刀直入）
    if (def.costPerUse) cost += (p.commandUses[card.cid] || 0) * def.costPerUse;
    // 动态费用：例如霸王色，场上有 Ⅴ 级时只花 1 点
    if (def.costIf && def.costIf.level && p.field.some((u) => u && u.level >= def.costIf.level)) {
      cost = def.costIf.cost;
    }
    // 动态减费（霸王色：己方场上当前等级 ≥ N 的单位或装置在场时 -minus；被眩晕仍算，手牌不算，不叠加）
    if (def.costMinusIf && def.costMinusIf.level) {
      const need = def.costMinusIf.level;
      const has = p.field.some((u) => u && !u.dead && u.level >= need)
        || (p.devices || []).some((d) => d && !d.dead && d.level >= need);
      if (has) cost = Math.max(0, cost - (Number(def.costMinusIf.minus) || 1));
    }
    if (def.kw && def.kw.immediate) cost = 0;
    // “恰好第 2 张指令 -N 消耗”（若狭悠里）：按己方场上/装置 cmdDiscount 计数最大值叠加
    const discount = this.cmdDiscountCount(pid);
    if (discount && p.commandsUsedThisTurn === 1) cost = Math.max(0, cost - discount);
    // 先把效果表确认好再扣费：一张没有效果的指令不该扣掉行动点
    const effects = Array.isArray(def.effects) ? def.effects : [];
    if (!effects.length) fail(`【${def.name}】这张指令还没有可结算的效果`);
    this.payAp(p, cost);
    const cmdIndex = p.commandsUsedThisTurn + 1;
    const inst = p.hand.splice(i, 1)[0];
    p.commandsUsedThisTurn += 1;
    this.log(`${p.name} 使用指令 ${def.name}（第 ${cmdIndex} 张）。`);
    if (skipTarget) this.log(`${p.name} 跳过 ${def.name} 的选目标效果。`);
    const twice = this.ownHasKw(pid, 'doubleZeroCommand') && (def.cost || 0) === 0;
    // 指令元信息带上格挡标记、施放者与结束回合标记，暂停恢复后 finishCommandCard 才能正确收尾
    const cmdMeta = { cid: inst.cid, name: def.name, cmdIndex, skipTarget, block: !!inst.block, pid, endTurn: effects.some((e) => e.endTurn) };
    let paused = false;
    const loops = twice ? 2 : 1;
    // 同一张指令的各段效果共用一份结算上下文（例如放逐记录的 banishedLevel 要传给后续效果）
    const cmdCtx = { chosenUnit, chosenUid: chosenUnit ? chosenUnit.uid : null, cmdIndex, command: true };
    // 「也算作冲击」的指令（熙熙攘攘）：冲击光环与翻倍按施放者全场结算
    if (def.impactCommand || card.cid === 'x_kessoku_c3') cmdCtx.impactCommand = true;
    outer:
    for (let k = 0; k < loops; k++) {
      for (let ei = 0; ei < effects.length; ei++) {
        this.applyEffect(pid, chosenUnit, effects[ei], cmdCtx);
        if (this._pause) {
          const pauser = this._pause;
          this._pause = null;
          const lvl = chosenUnit
            ? (CARDS[chosenUnit.cardId] ? CARDS[chosenUnit.cardId].level : chosenUnit.level)
            : 0;
          const item = Object.assign({
            reason: pauser.reason || '选择',
            cmd: cmdMeta,
            rest: effects.slice(ei + 1),
            chosenUid: chosenUnit ? chosenUnit.uid : null,
            chosenLevel: lvl,
            chosenCardId: chosenUnit ? chosenUnit.cardId : null,
            chosenName: chosenUnit ? chosenUnit.name : ''
          }, pauser);
          this.pushPending(pauser.forPid || pid, item);
          paused = true;
          break outer;
        }
      }
    }
    if (paused) return { ok: true };
    this.sweepDead();
    return this.finishCommandCard(pid, cmdMeta);
  },

  /* 固有：手动发动场上带 kw.inherent 的单位能力（每张每回合 1 次） */
  doInherent(pid, a) {
    const p = this.me(pid);
    const u = this.owUnit(pid, String(a.uid));
    if (!u) fail('固有单位不在己方场上');
    const def = CARDS[u.cardId];
    if (!(def.kw && def.kw.inherent)) fail(`${def.name} 没有固有`);
    if (u.inherentUsed) fail(`${def.name} 本回合已经发动过固有`);
    if (u.stunned) fail('眩晕单位无法发动固有');
    const req = def.activateReq;
    if (req === 'otherAlly') {
      if (!p.field.some((x) => x && !x.dead && x.uid !== u.uid)) fail('需要己方场上另有 1 张单位才能发动固有');
    } else if (req === 'handDevice') {
      if (!p.hand.some((h) => CARDS[h.cid] && CARDS[h.cid].kw && CARDS[h.cid].kw.device)) fail('手牌里没有装置可以除外');
    } else if (req === 'handCard') {
      if (!p.hand.length) fail('手牌里没有牌可以加入墓地');
    } else if (req === 'discardCard') {
      if (!p.discard.length) fail('弃牌区没有牌可以除外');
    }
    const cost = Number(def.inherentCost) || 0;
    this.payAp(p, cost);
    u.inherentUsed = true;
    this.log(`${p.name} 发动 ${u.name} 的固有${cost ? '（消耗 ' + cost + ' 点行动点）' : ''}。`);
    this.fire(u, 'onActivate', {});
    this.sweepDead();
    return { ok: true };
  },

  doDeathrattle(pid, a) {
    const p = this.me(pid);
    const i = Number(a.grave);
    // 阵亡区条目可能是 cid 字符串或 { cid, block } 对象
    const raw = p.grave[i];
    const cid = cidOf(raw);
    if (!cid) fail('阵亡区没有这张牌');
    const def = CARDS[cid];
    if (!def.effects || !def.effects.onDeath) fail('这张牌没有亡计');
    // 亡计要求「先离墓后墓地仍不少于 N 张」的牌（鹰白一夜，效果带 graveMin）：不足时整次拒绝，
    // 这张牌留在阵亡区、墓地与亡计计数都不动
    const need = def.effects.onDeath.reduce((m, e) => Math.max(m, Number(e.graveMin) || 0), 0);
    if (need && p.grave.length - 1 < need) fail(`墓地不足 ${need} 张，无法发动亡计`);
    p.grave.splice(i, 1);
    this.log(`${p.name} 发动亡计：${def.name}。`);
    p.deathrattleCount = (p.deathrattleCount || 0) + 1;
    p.field.forEach((u) => { if (u && !u.dead) this.fire(u, 'onDeathrattle', { cardId: cid }); });
    const times = this.ownHasKw(pid, 'doubleDeathrattle') ? 2 : 1;
    p.deathrattleTimesThisTurn = (p.deathrattleTimesThisTurn || 0) + times;
    for (let k = 0; k < times; k++) {
      def.effects.onDeath.forEach((e) => {
        this.applyEffect(pid, { owner: pid, name: def.name }, e, {});
      });
    }
    this.sweepDead();
    p.exile.push(zoneEntry(raw));
    this.log(`${def.name} 发动后除外。`);
    return { ok: true };
  }
};
