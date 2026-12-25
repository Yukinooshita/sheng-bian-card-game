'use strict';
/**
 * engine/game/units.js — 单位进场与离场：修复、返回手牌、除外、亡计通知、部署后处理
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5, zoneEntry, handEntry } = require('../shared');

module.exports = {

  // 修复一个单位：清伤害并触发“被修复时”效果（鹤间知利子）
  repairUnit(u) {
    if (!u || u.dead) return;
    u.dmg = 0;
    u.hp = u.hpMax;
    this.log(`${u.name} 被修复。`);
    // 鹤间知利子：己方单位被修复时 +20/+20
    this.me(u.owner).field.forEach((o) => {
      if (!o || o.dead || !(o.kw && o.kw.repairBuff)) return;
      u.atkMod += this.r5(o.kw.repairBuff);
      u.hpMod += o.kw.repairBuff;
      this.log(`${o.name} 的修复联动让 ${u.name} +${o.kw.repairBuff}/+${o.kw.repairBuff}。`);
    });
    this.fire(u, 'onRepair', {});
  },


  // 己方是否有某关键词（光环式全局标记）
  ownHasKw(pid, key) {
    return this.me(pid).field.some((u) => u && !u.dead && u.kw && u.kw[key]);
  },


  // 返回手牌 / 牌库顶：统一处理“离场”与“被返回”触发
  bounceUnit(u, toDeckTop) {
    if (!u || u.dead) return false;
    const p = this.me(u.owner);
    const idx = p.field.findIndex((x) => x && x.uid === u.uid);
    if (idx < 0) return false;
    p.field[idx] = null;
    (u.equip || []).forEach((e) => this.toDiscard(e.owner || u.owner, e.cid, '装备随主人离场', e.block));
    u.equip = [];
    u.dead = true;
    if (toDeckTop) {
      p.deck.push(zoneEntry(u.cardId, u.blockGranted));
      this.log(`${u.name} 被返回牌库顶。`);
    } else {
      p.hand.push(handEntry(u.cardId, u.blockGranted));
      this.log(`${u.name} 被返回手牌。`);
    }
    this.fire(u, 'onLeaveField', { toDeckTop: !!toDeckTop });
    this.notifyReturn(u.owner);
    this.recalcAll();
    return true;
  },


  // 有人被返回时：手牌里的“被返回成长”卡累积（杉浦绫乃）
  notifyReturn(pid) {
    ['P1', 'P2'].forEach((q) => {
      this.me(q).hand.forEach((h) => {
        const def = CARDS[h.cid];
        const v = def && def.kw && def.kw.handBuffOnReturn;
        if (!v) return;
        h.hAtk = (h.hAtk || 0) + v;
        h.hHp = (h.hHp || 0) + v;
        this.log(`${this.me(q).name} 手牌中的 ${def.name} 累计 +${h.hAtk}/+${h.hHp}（直到其回合结束）。`);
      });
    });
  },


  // 除外场上的一个单位：触发除外类效果，压进“返回队列”而不是直接消失
  exileUnit(u, opts = {}) {
    if (!u || u.dead) return false;
    const p = this.me(u.owner);
    const idx = p.field.findIndex((x) => x && x.uid === u.uid);
    if (idx < 0) return false;
    p.field[idx] = null;
    (u.equip || []).forEach((e) => this.toDiscard(e.owner || u.owner, e.cid, '装备随主人除外', e.block));
    u.equip = [];
    u.dead = true;
    p.exile.push(zoneEntry(u.cardId, u.blockGranted));
    this.fire(u, 'onExile', {});
    this.fireCard(u.owner, u.cardId, 'onExile');
    this.log(`${u.name} 被除外。`);
    if (opts.returnTurn) {
      this.returns = this.returns || [];
      // 返回队列记录格挡标记，下次入场时由 turn.js 赋给新单位的 blockGranted
      this.returns.push({ owner: u.owner, cid: u.cardId, slot: idx, turn: opts.returnTurn, block: !!u.blockGranted });
    }
    this.notifyOwnExile(u.owner, u);
    this.recalcAll();
    return true;
  },


  // 己方除外一张牌后：森夏抽牌 / 库洛成长 / 十花双倍
  notifyOwnExile(pid, unit) {
    const p = this.me(pid);
    const twice = this.ownHasKw(pid, 'doubleExile');
    const times = twice ? 2 : 1;
    for (let k = 0; k < times; k++) {
      p.field.forEach((u) => {
        if (u && !u.dead) this.fire(u, 'onOwnExile', { exiled: unit || null });
      });
    }
  },


  // 己方单位阵亡时：通知其它单位 / 手牌里的成长卡（男主、天童木更、里见莲）
  notifyAllyDeath(pid, deadUnit) {
    const p = this.me(pid);
    p.deathsThisTurn = (p.deathsThisTurn || 0) + 1;
    p.field.forEach((u) => {
      if (u && !u.dead) this.fire(u, 'onAllyDeath', { dead: deadUnit || null });
    });
    p.hand.forEach((h) => {
      const def = CARDS[h.cid];
      const v = def && def.kw && def.kw.handBuffOnAllyDeath;
      if (!v) return;
      h.hAtk = (h.hAtk || 0) + v;
      h.hHp = (h.hHp || 0) + (def.kw.handBuffHp || 0);
      h.hDeaths = (h.hDeaths || 0) + 1;
      if (h.hDeaths >= 3 && def.kw.handSwiftAt3) h.hSwift = true;
      this.log(`${p.name} 手牌中的 ${def.name} 累计 +${h.hAtk}/+${h.hHp}。`);
    });
  },


  // 把一张手牌放上场：处理手牌累积加成、临时部署加成、迅速/闪击条件
  placeUnit(pid, card, cid) {
    const unit = this.makeUnit(cid, pid);
    // 手牌条目带永久格挡标记时，新上场的单位恢复一层可用格挡（blockUsed 由 makeUnit 初始为 false）
    if (card && card.block) unit.blockGranted = true;
    if (card.hAtk) { unit.atkMod += card.hAtk; unit.hpMod += card.hHp || 0; }
    const db = this.me(pid).deployBuff;
    if (db) {
      unit.atkMod += db.atk;
      unit.hpMod += db.hp;
      unit.tempDeploy = { atk: db.atk, hp: db.hp };
    }
    const def = CARDS[cid];
    if (def.kw && def.kw.swiftIfTop && this.isUniqueTopLevel(pid, def.level)) unit.kw.swift = true;
    if (card.hSwift) {
      unit.kw.flash = true;
      this.log(`${unit.name} 因手牌成长获得闪击。`);
    }
    const p = this.me(pid);
    if (p.nextDeploySwift) {
      unit.kw.flash = true;
      p.nextDeploySwift = false;
      this.log(`${unit.name} 获得“下一张部署单位具有闪击”。`);
    }
    return unit;
  },


  // 部署/升变之后的公共收尾：己方其它单位的“己方单位部署后”效果 + 结束回合类
  //（入场事务 beginDeploy / enterDeployed 与续跑 resumeDeploys 在 engine/game/deploy.js）
  afterDeploy(pid, unit, def) {
    const p = this.me(pid);
    p.field.forEach((u) => {
      if (u && u.uid !== unit.uid && !u.dead) this.fire(u, 'onAllyDeploy', { deployed: unit });
    });
    this.sweepDead();
    if (def.kw && def.kw.endTurnAfterDeploy && !this.over) {
      this.log(`${def.name} 的效果让 ${p.name} 结束回合。`);
      this.endTurn(pid);
    }
  },


  // 己方场上这个等级是不是“唯一最高”（没有任何同级或更高的自己人）
  isUniqueTopLevel(pid, level) {
    return this.me(pid).field.filter(Boolean).every((u) => u.level < level);
  }
};
