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
const { otherOf, fail, shuffle, r5, cidOf, zoneEntry, handEntry } = require('../shared');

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
    p.deathrattleCount = 0;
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

    // 被“除外”的单位到点返回
    const due = (this.returns || []).filter((r) => r.owner === pid && this.turn >= r.turn);
    this.returns = (this.returns || []).filter((r) => !(r.owner === pid && this.turn >= r.turn));
    const returned = [];
    due.forEach((r) => {
      const slot = p.field.findIndex((u) => !u);
      if (slot < 0) {
        this.toDiscard(pid, r.cid, '除外后没有空槽可回', r.block);
        return;
      }
      const unit = this.makeUnit(r.cid, pid);
      // 除外返回保留格挡标记（离场后恢复可用）
      if (r.block) unit.blockGranted = true;
      if (r.stun) this.addStun(unit, 1, otherOf(pid));
      p.field[slot] = unit;
      returned.push(unit);
      this.log(`${unit.name} 结束除外，回到第 ${slot + 1} 槽${r.stun ? '（等级 ≥ Ⅳ，返回时眩晕）' : ''}。`);
    });
    // 从场外回到场上同样算部署：先重算，再按 doDeploy/doUpgrade 的顺序触发部署时与部署后
    if (returned.length) {
      this.recalcAll();
      for (const unit of returned) {
        this.fire(unit, 'onDeploy', {});
        this.afterDeploy(pid, unit, CARDS[unit.cardId]);
        // afterDeploy 可能触发“部署后结束回合”（平泽唯）：回合已切给对方时本次 beginTurn 立即收尾，
        // 不再继续抽牌/耐久/回合开始效果，避免在对方回合里重复结算
        if (this.active !== pid) return;
      }
    }

    // 回合开始顺序（2026-12-18 确认）：抽牌 -> 耐久 -1 -> 回合开始时效果
    if (this.turn >= this.cfg.drawStartFromTurn) {
      this.draw(pid, this.cfg.drawPerTurn + extraDraw, '回合开始');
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
      (u.equip || []).forEach((e) => this.toDiscard(e.owner || pid, e.cid, '漫无止境的八月', e.block));
      u.equip = [];
      u.dead = true;
      p.deck.push(zoneEntry(u.cardId, u.blockGranted));
    });
    for (let k = 0; k < n; k++) {
      const entry = p.discard.pop();
      if (!entry) break;
      p.hand.push(handEntry(cidOf(entry), entry && entry.block));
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
    // 临时部署加成（滑滑蛋）：己方两个回合结束后失效
    if (p.deployBuff) {
      p.deployBuff.left -= 1;
      if (p.deployBuff.left <= 0) {
        p.field.forEach((u) => {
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
        p.exile.push(zoneEntry(h.cid, h.block));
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
