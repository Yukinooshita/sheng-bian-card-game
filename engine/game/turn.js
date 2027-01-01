'use strict';
/**
 * engine/game/turn.js — 回合流转：开局、回合开始、回合结束（含抽弃与各类“回合结束”触发）
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5, cidOf, zoneEntry, handEntry, carryOf } = require('../shared');

module.exports = {

  /* ---------------- 回合 ---------------- */

  startPlay() {
    this.phase = 'play';
    this.turn = 0;
    this.active = this.first;
    this.beginTurn();
  },


  beginTurn() {
    this._inTurnStart = true;
    try {
      this._beginTurnBody();
    } finally {
      this._inTurnStart = false;
    }
  },


  _beginTurnBody() {
    const pid = this.active;
    const p = this.me(pid);
    this.turn += 1;
    if (this.soleAll && this.turn > this.soleAllUntil) this.soleAll = false;
    this.freeLevel2Pid = null;
    p.commandsUsedThisTurn = 0;
    p.ap = Math.max(0, this.cfg.actionPointsPerTurn + (p.nextAp || 0) - (p.apDebt || 0));
    if (p.nextAp) {
      this.log(`${p.name} 获得额外 ${p.nextAp} 点行动点。`);
      p.nextAp = 0;
    }
    if (p.apDebt) {
      this.log(`${p.name} 上回合预支了行动点，本回合少拿 ${p.apDebt} 点。`);
      p.apDebt = 0;
    }
    this.log(`——— 第 ${this.turn} 回合：${p.name} ———`);
    p.apSpentThisTurn = 0;
    p.deathsLastTurn = p.deathsThisTurn || 0;
    p.deathsThisTurn = 0;
    p.deathrattleCount = 0; p.deathrattleTimesLastTurn = p.deathrattleTimesThisTurn || 0; p.deathrattleTimesThisTurn = 0; // 回合开始保存上回合己方触发亡计次数并清零（十年后八月的重逢）
    // 限制解除！：持续期间每个己方回合 +1 行动点、多抽 2 张
    let extraDraw = 0;
    if (p.limitBreak && p.limitBreak.turns > 0) {
      p.ap += 1;
      extraDraw += 2;
      this.log(`限制解除：${p.name} 获得 1 点行动点，额外抽 2 张（剩 ${p.limitBreak.turns} 回合）。`);
    }
    // 大雪：双方回合开始时失去 1 点行动点
    if (this.ownHasKw('P1', 'apDrainBoth') || this.ownHasKw('P2', 'apDrainBoth')) {
      p.ap = Math.max(0, p.ap - 1);
      this.log(`${p.name} 因大雪失去 1 点行动点。`);
    }

    // 放逐召回步骤（早于除外返回、抽牌与耐久衰减）：从除外区回手牌，能部署则走完整部署流程
    const recallDue = this._takeDueRecalls();
    // 被“除外”的单位到点返回：从场外回到场上同样算入场，走统一入场事务
    //（先「部署时/部署前」，再入场重算，最后「部署后」与己方单位部署后）
    const due = (this.returns || []).filter((r) => r.owner === pid && this.turn >= r.turn);
    this.returns = (this.returns || []).filter((r) => !(r.owner === pid && this.turn >= r.turn));
    const recallRes = this._advanceRecalls(pid, recallDue, due, extraDraw);
    if (recallRes !== 'continue') return;
    if (this._advanceReturnDeploys(pid, due, extraDraw) !== 'continue') return;
    this._finishTurnStart(pid, extraDraw);
  },


  // 到点的待召回（放逐）条目：按玩家队列顺序取出并移出队列
  _takeDueRecalls() {
    const out = [];
    ['P1', 'P2'].forEach((q) => {
      const p = this.me(q);
      const list = p.pendingRecall || [];
      if (!list.length) return;
      const rest = [];
      list.forEach((r) => {
        if (!r) return;
        if (this.turn >= r.turn) {
          out.push(Object.assign({ owner: q, cid: r.cid, turn: r.turn, level: r.level, block: !!r.block }, carryOf(r)));
        } else {
          rest.push(r);
        }
      });
      p.pendingRecall = rest;
    });
    return out;
  },


  /* 放逐召回逐个结算：先从除外区移除并加入所有者手牌（保留格挡）→
   * 装置直接落装置区；非装置有空槽按通用选位选槽部署（真人 ≥2 空槽挂 slotPick），无空槽留手牌；
   * 部署不耗 AP、不看等级配方，走 beginDeploy 完整入场流程。被待选打断时把剩余召回与返回存入
   * 当前回合方 p.turnStartResume，待选完成后由 resumeDeploys → resumeTurnStart 续跑。 */
  _advanceRecalls(pid, due, returnDue, extraDraw) {
    for (let i = 0; i < (due || []).length; i++) {
      const r = due[i];
      const owner = r.owner || pid;
      const p = this.me(owner);
      const def = CARDS[r.cid];
      if (!def) continue;
      // 先从除外区移除（同 cid 多张时优先格挡标记一致的那张）
      const ex = p.exile || [];
      let ei = -1;
      for (let k = ex.length - 1; k >= 0; k--) {
        if (cidOf(ex[k]) !== r.cid) continue;
        if (ei < 0) ei = k;
        const rawBlock = !!(ex[k] && typeof ex[k] === 'object' && ex[k].block);
        if (rawBlock === !!r.block) { ei = k; break; }
      }
      if (ei < 0) {
        this.log(`${p.name} 的 ${def.name} 不在除外区，跳过放逐召回。`);
        continue;
      }
      const raw = ex.splice(ei, 1)[0];
      const block = !!(r.block || (raw && typeof raw === 'object' && raw.block));
      p.hand.push(handEntry(r, block));
      const handIdx = p.hand.length - 1;
      const isDev = !!(def.kw && def.kw.device);
      let slot = null;
      if (!isDev) {
        const free = this.emptySlotIdx(owner);
        if (!free.length) {
          this.log(`${p.name} 的 ${def.name} 结束放逐回到手牌（没有空部署槽）。`);
          continue;
        }
        if (free.length >= 2 && this.isHuman(owner)) {
          const card = p.hand.splice(handIdx, 1)[0];
          const item = {
            kind: 'slotPick',
            slots: free,
            reason: `放逐召回：选择 ${def.name} 的部署位置`,
            info: { type: 'exileRecall', card: JSON.parse(JSON.stringify(card)), level: r.level },
            deployResume: true
          };
          this.pushPending(owner, item);
          this.me(pid).turnStartResume = {
            pid, turn: this.turn, extraDraw: extraDraw || 0,
            recallDue: due.slice(i + 1), returnDue: returnDue || []
          };
          return 'suspended';
        }
        slot = free[0];
      }
      const card = p.hand.splice(handIdx, 1)[0];
      const unit = this.placeUnit(owner, card, card.cid);
      // 放逐前当前等级跨区保留；不眩晕
      if (r.level != null) unit.level = r.level;
      const log = isDev
        ? `${p.name} 放逐召回装置 ${def.name}（不占部署槽）。`
        : `${p.name} 放逐召回 ${def.name} 到第 ${slot + 1} 槽。`;
      this.beginDeploy(owner, unit, { slot: isDev ? undefined : slot, device: isDev, ascend: false, log });
      if ((p.deploySuspend || []).length) {
        this.me(pid).turnStartResume = {
          pid, turn: this.turn, extraDraw: extraDraw || 0,
          recallDue: due.slice(i + 1), returnDue: returnDue || []
        };
        return 'suspended';
      }
      // 召回入场触发“部署后结束回合”时，本次 beginTurn 立即收尾
      if (this.active !== pid) return 'ended';
    }
    return 'continue';
  },


  /* 到点返回的单位依次入场。被入场待选打断时把「同批剩余返回单位 + 回合开始余下步骤所需上下文」
   * 存进 p.turnStartResume（纯 JSON，随玩家状态进快照/回滚），待选完成后由 resumeDeploys → resumeTurnStart 续跑。
   * 返回 'suspended'（待选挂起）/ 'ended'（部署后结束回合，已切给对方）/ 'continue'（可继续回合开始余下步骤）。 */
  _advanceReturnDeploys(pid, due, extraDraw) {
    const p = this.me(pid);
    for (let di = 0; di < due.length; di++) {
      const r = due[di];
      // 效果入场落点：无空槽进弃牌区；真人有 ≥2 空槽挂 slotPick，选后由 applySlotPick 继续入场
      const pick = this.requestEffectSlot(pid, `除外返回：选择 ${CARDS[r.cid] ? CARDS[r.cid].name : r.cid} 的部署位置`, {
        type: 'return', cid: r.cid, block: !!r.block, ...carryOf(r)
      });
      if (pick.pending) {
        p.turnStartResume = { pid, turn: this.turn, extraDraw: extraDraw || 0, due: due.slice(di + 1) };
        return 'suspended';
      }
      if (pick.none) {
        this.toDiscard(pid, r, '除外后没有空槽可回', r.block);
        continue;
      }
      const slot = pick.slot;
      const unit = this.makeUnit(r.cid, pid);
      // 除外返回保留格挡与随牌永久加成（离场后恢复可用）
      if (r.block) unit.blockGranted = true; unit.permAtk = Number(r.permAtk) || 0; unit.permHp = Number(r.permHp) || 0;
      const log = `${unit.name} 结束除外，回到第 ${slot + 1} 槽。`;
      this.beginDeploy(pid, unit, { slot, device: false, ascend: false, log });
      if ((p.deploySuspend || []).length) {
        // 入场链被待选打断：本次返回由 deploySuspend 记住，同批其余返回单位与回合开始余下步骤暂存在
        // p.turnStartResume，待选完成后接着做（不能丢，也不能拖到下一个己方回合）
        p.turnStartResume = { pid, turn: this.turn, extraDraw: extraDraw || 0, due: due.slice(di + 1) };
        return 'suspended';
      }
      // afterDeploy 可能触发“部署后结束回合”（平泽唯）：回合已切给对方时本次 beginTurn 立即收尾，
      // 不再继续抽牌/耐久/回合开始效果，避免在对方回合里重复结算
      if (this.active !== pid) return 'ended';
    }
    return 'continue';
  },


  // 回合开始流程被入场待选打断后，续跑同批剩余召回/返回单位与回合开始余下步骤
  resumeTurnStart(pid) {
    const p = this.me(pid);
    const ctx = p.turnStartResume;
    if (!ctx) return;
    delete p.turnStartResume;
    if (ctx.turn !== this.turn || this.active !== pid) {
      // 回合已推进（例如挂起期间结束了回合）：剩余到点返回放回返回队列，剩余放逐召回放回各自队列
      if (ctx.due && ctx.due.length) this.returns = (this.returns || []).concat(ctx.due);
      if (ctx.returnDue && ctx.returnDue.length) this.returns = (this.returns || []).concat(ctx.returnDue);
      if (ctx.recallDue && ctx.recallDue.length) {
        ctx.recallDue.forEach((r) => {
          const qp = this.me(r.owner || pid);
          qp.pendingRecall = qp.pendingRecall || [];
          qp.pendingRecall.push(Object.assign({ cid: r.cid, turn: r.turn, level: r.level, block: !!r.block }, carryOf(r)));
        });
      }
      return;
    }
    this._inTurnStart = true;
    try {
      let res = 'continue';
      if (ctx.recallDue) res = this._advanceRecalls(pid, ctx.recallDue, ctx.returnDue || [], ctx.extraDraw || 0);
      if (res === 'continue') res = this._advanceReturnDeploys(pid, ctx.due || ctx.returnDue || [], ctx.extraDraw || 0);
      if (res === 'continue') this._finishTurnStart(pid, ctx.extraDraw || 0);
    } finally {
      this._inTurnStart = false;
    }
  },


  // 回合开始顺序（2026-12-18 确认）：基础抽牌 -> 同刻额外抽牌（独立事件） -> 耐久 -1 -> 回合开始时效果
  _finishTurnStart(pid, extraDraw) {
    const p = this.me(pid);
    if (this.turn >= this.cfg.drawStartFromTurn) {
      this.draw(pid, this.cfg.drawPerTurn, '回合开始');
      if (extraDraw > 0) this.draw(pid, extraDraw, '回合开始', { extra: true });
    }
    // 耐久结算 + 状态恢复（眩晕单位当回合不掉耐久）
    // 装置也是场上单位，排在同方槽位单位之后一起结算
    p.field.forEach((u) => {
      if (!u) return;
      if (!u.stunned) {
        u.dur -= this.cfg.durabilityDecayPerTurn;
        if (u.dur <= 0) {
          this.killUnit(u, !!u.kw.wither);
          return;
        }
      }
      u.tapped = false;
      u.sick = false;
      u.attacksLeft = u.maxAttacks;
      u.attacksUsedThisTurn = 0;
      u.inherentUsed = false;
    });
    if (p.devices.length) {
      p.devices.slice().forEach((d) => {
        if (!d || d.dead) return;
        // 眩晕装置在回合开始时不掉耐久
        if (d.stunned) return;
        this.loseDeviceDur(d, this.cfg.durabilityDecayPerTurn);
      });
    }

    this.recalcAll();

    // 回合开始效果（单位按槽序，装置按部署顺序）
    p.field.forEach((u) => {
      if (u) this.fire(u, 'onTurnStart', {});
    });
    p.devices.slice().forEach((d) => {
      if (d && !d.dead) this.fire(d, 'onTurnStart', {});
    });

    // 漫无止境的八月：双方回合开始后，场上单位回牌库顶，召回弃牌区顶等量牌，再弃等量牌
    if (this.endlessAugust && this.turn <= this.endlessAugust.until) this.applyEndlessAugust(pid);
    if (p.noDrawTurns > 0) p.noDrawTurns -= 1;
  },


  applyEndlessAugust(pid) {
    const p = this.me(pid);
    const units = p.field.filter(Boolean);
    const n = units.length;
    if (!n) return;
    units.forEach((u) => {
      p.field[p.field.findIndex((x) => x === u)] = null;
      // 装备按主人进弃牌区并保留格挡标记；单位进牌库保留格挡标记
      (u.equip || []).forEach((e) => this.toDiscard(e.owner || pid, e, '漫无止境的八月', e.block));
      u.equip = [];
      u.dead = true;
      this.clearDiscardPenalty(u);
      p.deck.push(zoneEntry(u));
    });
    for (let k = 0; k < n; k++) {
      const entry = p.discard.pop();
      if (!entry) break;
      p.hand.push(handEntry(entry));
    }
    this.discardRandom(pid, n);
    this.log(`漫无止境的八月：${p.name} 场上 ${n} 个单位回到牌库顶，召回并弃掉 ${n} 张。`);
    this.recalcAll();
  },


  endTurn(pid) {
    const p = this.me(pid);
    // “回合结束时”效果（先结算，再处理碎裂/行动点）
    p.field.forEach((u) => { if (u) this.fire(u, 'onTurnEnd', {}); });
    this.sweepDead();
    // 碎裂：本回合结束阵亡
    p.field.forEach((u) => {
      if (u && u.doomed) {
        this.log(`${u.name} 因“碎裂”阵亡。`);
        this.killUnit(u, true);
      }
    });
    if (this.cfg.drawPerUnusedAp && p.ap > 0) {
      const n = p.ap;
      p.ap = 0;
      this.draw(pid, n, '未使用行动点');
    }
    // 临时部署加成（滑滑蛋）：己方两个回合结束后失效（部署槽单位与装置一起撤）
    if (p.deployBuff) {
      p.deployBuff.left -= 1;
      if (p.deployBuff.left <= 0) {
        p.field.concat(p.devices || []).forEach((u) => {
          if (u && u.tempDeploy) {
            u.atkMod -= u.tempDeploy.atk;
            u.hpMod -= u.tempDeploy.hp;
            u.tempDeploy = null;
          }
        });
        p.deployBuff = null;
        this.log(`${p.name} 的临时部署加成结束。`);
        this.recalcAll();
      }
    }
    // 手牌累积加成只持续到本方回合结束
    p.hand.forEach((h) => { h.hAtk = 0; h.hHp = 0; h.hDeaths = 0; h.hSwift = false; });
    // 幻象：回合结束时除外（Little Busters）
    p.field.filter(Boolean).forEach((u) => {
      if (u.kw && u.kw.phantasm) {
        this.log(`${u.name} 的幻象到期，被除外。`);
        this.exileUnit(u);
      }
    });
    // 临时加成按“己方回合”倒计时
    p.field.filter(Boolean).forEach((u) => {
      if (!u.tempBuffs || !u.tempBuffs.length) return;
      u.tempBuffs = u.tempBuffs.filter((b) => {
        b.left -= 1;
        if (b.left > 0) return true;
        u.atkMod -= b.atk || 0;
        u.hpMod -= b.hp || 0;
        return false;
      });
    });
    if (p.limitBreak) {
      p.limitBreak.turns -= 1;
      if (p.limitBreak.turns <= 0) p.limitBreak = null;
    }
    // 不可视境界线：到点把召回的单位除外
    if (p.pendingExile && p.pendingExile.length) {
      p.pendingExile.slice().forEach((cid) => {
        const hi = p.hand.findIndex((h) => h.cid === cid);
        if (hi < 0) return;
        const h = p.hand.splice(hi, 1)[0];
        p.exile.push(zoneEntry(h));
        this.log(`${CARDS[cid] ? CARDS[cid].name : cid} 到点被除外。`);
      });
      p.pendingExile = [];
    }
    this.recalcAll();
    p.ap = 0;
    this.expireStatuses(this.turn);
    this.active = otherOf(pid);
    this.beginTurn();
  }
};
