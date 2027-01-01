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
const { fail, shuffle, r5, zoneEntry, zoneEntryWithKw, handEntry, carryOf } = require('../shared');

module.exports = {

  // 修复一个单位：仅存活且实际受伤的目标才清伤害、回满血并触发修复联动（鹤见知利子 + onRepair）
  repairUnit(u) {
    if (!u || u.dead) return false;
    if (!((u.dmg || 0) > 0) && !(u.hp < u.hpMax)) return false;
    u.dmg = 0;
    u.hp = u.hpMax;
    this.log(`${u.name} 被修复。`);
    // 鹤见知利子：己方单位被修复时使其 +20/+20（多张各自独立结算，含被修复者自身）；重算后同步当前血量
    this.me(u.owner).field.forEach((o) => {
      if (!o || o.dead || !(o.kw && o.kw.repairBuff)) return;
      u.atkMod += this.r5(o.kw.repairBuff);
      u.hpMod += o.kw.repairBuff;
      this.log(`${o.name} 的修复联动让 ${u.name} +${o.kw.repairBuff}/+${o.kw.repairBuff}。`);
    });
    this.recalcAll();
    this.fire(u, 'onRepair', {});
    return true;
  },
  // 己方是否有某关键词（光环式全局标记）
  ownHasKw(pid, key) {
    return this.me(pid).field.some((u) => u && !u.dead && u.kw && u.kw[key]);
  },


  // 返回手牌 / 牌库顶：统一处理“离场”与“被返回”触发（含装置）
  bounceUnit(u, toDeckTop) {
    if (!u || u.dead) return false;
    const p = this.me(u.owner);
    const idx = p.field.findIndex((x) => x && x.uid === u.uid);
    const di = idx < 0 ? (p.devices || []).findIndex((d) => d && d.uid === u.uid) : -1;
    if (idx < 0 && di < 0) return false;
    if (idx >= 0) p.field[idx] = null; else p.devices.splice(di, 1);
    (u.equip || []).forEach((e) => this.toDiscard(e.owner || u.owner, e, '装备随主人离场', e.block));
    u.equip = [];
    u.dead = true;
    this.clearDiscardPenalty(u);
    if (toDeckTop) {
      p.deck.push(zoneEntryWithKw(u)); this.log(`${u.name} 被返回牌库顶。`);
    } else {
      p.hand.push(handEntry(u));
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
    (u.equip || []).forEach((e) => this.toDiscard(e.owner || u.owner, e, '装备随主人除外', e.block));
    u.equip = [];
    u.dead = true;
    this.clearDiscardPenalty(u);
    p.exile.push(zoneEntry(u));
    this.fire(u, 'onExile', {});
    this.fireCard(u.owner, u.cardId, 'onExile');
    this.log(`${u.name} 被除外。`);
    if (opts.returnTurn) {
      this.returns = this.returns || [];
      // 返回队列记录格挡与随牌永久加成，下次入场时由 turn.js 赋给新单位
      this.returns.push(Object.assign({ owner: u.owner, cid: u.cardId, slot: idx, turn: opts.returnTurn, block: !!u.blockGranted }, carryOf(u)));
    }
    this.notifyOwnExile(u.owner, u);
    this.recalcAll();
    return true;
  },


  // 放逐候选：双方场上单位与装置（不含来源自身；敌方按隐匿判定；排除 noExile）
  banishTargets(pid, sourceUid) {
    const all = [];
    ['P1', 'P2'].forEach((q) => {
      this.fieldUnits(q).forEach((u) => {
        if (!u || u.dead) return;
        if (u.kw && u.kw.noExile) return;
        if (sourceUid && String(u.uid) === String(sourceUid)) return;
        if (u.owner !== pid && !this.targetable(pid, u)) return;
        all.push(u);
      });
    });
    return all;
  },


  /* 放逐选择：交互模式真人从候选里选；非交互 / 机器人走随机源；有后续指令时用 _pause 挂起续跑。
   * opts.attackMinLevel：放逐前当前等级 ≥ 该值时，入场后立即攻击 1 次（结城友奈） */
  exileBanishPick(pid, source, ctx, reason, opts) {
    const sourceUid = source && source.uid ? source.uid : null;
    const list = this.banishTargets(pid, sourceUid);
    if (!list.length) { this.log('场上没有可以被放逐的单位。'); return false; }
    const extra = {};
    if (opts && opts.attackMinLevel != null && sourceUid) {
      extra.attackUnitUid = sourceUid;
      extra.attackMinLevel = opts.attackMinLevel;
    }
    if (this.isHuman(pid) && list.length > 1) {
      const item = Object.assign({ kind: 'exilePick', sourceUid, reason: reason || '选择要放逐的单位' }, extra);
      if (ctx && ctx.command) { this._pause = item; return true; }
      this.pushPending(pid, item);
      return true;
    }
    const pick = this.isHuman(pid) ? list[0] : list[this.rng.int(list.length)];
    const lv = this.banishUnit(pick);
    if (extra.attackUnitUid) this.markDeployAttack(source, lv, extra.attackMinLevel);
    return true;
  },


  /* 放逐一个场上单位或装置：移出场上、装备归主人弃牌区、进所有者除外区并触发除外类效果；
   * 记下放逐前当前等级与格挡，登记在「当前回合号 + 1」开始的回合召回 */
  banishUnit(u) {
    if (!u || u.dead) return false;
    const owner = u.owner;
    const p = this.me(owner);
    let removed = false;
    const idx = p.field.findIndex((x) => x && x.uid === u.uid);
    if (idx >= 0) {
      p.field[idx] = null;
      removed = true;
    }
    if (!removed) {
      const di = (p.devices || []).findIndex((d) => d && d.uid === u.uid);
      if (di < 0) return false;
      p.devices.splice(di, 1);
    }
    const level = u.level;
    (u.equip || []).forEach((e) => this.toDiscard(e.owner || owner, e, '装备随主人被放逐', e.block));
    u.equip = [];
    u.dead = true;
    this.clearDiscardPenalty(u);
    p.exile.push(zoneEntry(u));
    this.fireCard(owner, u.cardId, 'onExile');
    this.log(`${u.name} 被放逐，将在第 ${this.turn + 1} 回合开始时召回。`);
    p.pendingRecall = p.pendingRecall || [];
    p.pendingRecall.push(Object.assign({ cid: u.cardId, turn: this.turn + 1, level, block: !!u.blockGranted }, carryOf(u)));
    this.notifyOwnExile(owner, u);
    this.recalcAll();
    return level;
  },


  // 消灭候选：双方场上当前等级 ≤ maxLevel 的单位与装置（不含来源自身；敌方按隐匿判定）
  destroyLowTargets(pid, sourceUid, maxLevel) {
    const out = [];
    ['P1', 'P2'].forEach((q) => {
      this.fieldUnits(q).forEach((u) => {
        if (!u || u.dead) return;
        if (u.level > maxLevel) return;
        if (sourceUid && String(u.uid) === String(sourceUid)) return;
        if (u.owner !== pid && !this.targetable(pid, u)) return;
        out.push(u);
      });
    });
    return out;
  },


  /* 消灭 1 个场上单位或装置：移出场上、装备归主人弃牌区、进所有者阵亡区；
   * 不触发阵亡时（onDie），只触发进入阵亡区时（onGrave） */
  destroyToGrave(u) {
    if (!u || u.dead) return false;
    const owner = u.owner;
    const p = this.me(owner);
    const idx = p.field.findIndex((x) => x && x.uid === u.uid);
    if (idx >= 0) { this.killUnit(u, true, { die: false }); return true; }
    const di = (p.devices || []).findIndex((d) => d && d.uid === u.uid);
    if (di < 0) return false;
    p.devices.splice(di, 1);
    (u.equip || []).forEach((e) => this.toDiscard(e.owner || owner, e, '装备随主人离场', e.block));
    u.equip = [];
    u.dead = true;
    this.clearDiscardPenalty(u);
    p.grave.push(zoneEntry(u));
    this.log(`${u.name} 被消灭，进入阵亡区。`);
    this.fireCard(owner, u.cardId, 'onGrave');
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
    // 手牌条目带永久格挡/随牌永久加成时，新上场的单位一并带入（blockUsed 由 makeUnit 初始为 false）
    if (card && card.block) unit.blockGranted = true; unit.permAtk = (card && Number(card.permAtk)) || 0; unit.permHp = (card && Number(card.permHp)) || 0;
    if (card && card.kw) Object.assign(unit.kw, card.kw); // 返回手牌保留装置与固有关键词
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
      this.forcedEndTurn(pid);
    }
  },


  // 己方场上这个等级是不是“唯一最高”（没有任何同级或更高的自己人/装置，含装置）
  isUniqueTopLevel(pid, level) {
    return this.fieldUnits(pid).every((u) => u.level < level);
  },


  /* ---------------- 部署位置选择 ---------------- */

  // 当前的空部署槽下标（按槽序）
  emptySlotIdx(pid) {
    const p = this.me(pid);
    const out = [];
    p.field.forEach((u, i) => { if (!u) out.push(i); });
    return out;
  },


  // 升变后可选的落点：现有空槽 + 材料离场后腾出的槽（按槽序）
  upgradeSlotIdx(pid, mats) {
    const p = this.me(pid);
    const freed = new Set();
    mats.forEach((u) => {
      const idx = p.field.findIndex((x) => x && x.uid === u.uid);
      if (idx >= 0) freed.add(idx);
    });
    const out = [];
    for (let i = 0; i < p.field.length; i++) {
      if (!p.field[i] || freed.has(i)) out.push(i);
    }
    return out;
  },


  /* 升变落槽校验：传了 slot 必须在可选范围内（含材料腾出的槽）；
   * 未传时非交互取第一个空槽，真人必须自己选。 */
  pickUpgradeSlot(pid, mats, raw) {
    const p = this.me(pid);
    const slots = this.upgradeSlotIdx(pid, mats);
    if (raw == null || raw === '') {
      if (this.isHuman(pid)) fail('请选择升变后的部署位置');
      return slots[0];
    }
    const slot = Number(raw);
    if (!Number.isInteger(slot) || slot < 0 || slot > p.field.length) fail('部署位置不合法');
    if (slot < p.field.length && slots.indexOf(slot) < 0) fail('这个部署槽不可用');
    return slot;
  },


  /* 效果入场（衍生物 / 免费部署 / 除外返回）先定落点：
   * 无空槽 → { none: true }（调用方跳过放置）；
   * 真人且有 ≥2 个空槽 → 挂 pending slotPick，选后由 applySlotPick 继续入场，返回 { pending: true }；
   * 其余（仅 1 个空槽 / 机器人 / 非交互）→ 自动第一个空槽，返回 { slot }。 */
  requestEffectSlot(pid, reason, info) {
    const p = this.me(pid), cid = info && (info.cid || (info.card && info.card.cid)), targetDef = cid ? CARDS[cid] : null;
    if (targetDef && targetDef.kw && targetDef.kw.freeSlot) return { slot: p.field.length }; // 不占槽单位（忧）效果部署追加右侧
    const free = this.emptySlotIdx(pid);
    if (!free.length) return { none: true };
    if (free.length >= 2 && this.isHuman(pid)) {
      this.pushPending(pid, { kind: 'slotPick', slots: free, reason: reason || '选择单位部署位置', info });
      return { pending: true };
    }
    return { slot: free[0] };
  },


  // 选槽完成后继续入场：按 info.type 区分衍生物 / 手牌免费部署 / 除外返回
  applySlotPick(pid, info, slot) {
    const p = this.me(pid);
    if (!info || !(slot >= 0)) return;
    if (info.type === 'token') {
      const d = CARDS[info.cid];
      if (!d) return;
      const u = this.makeUnit(info.cid, pid);
      this.beginDeploy(pid, u, { slot, device: false, ascend: false, log: `${p.name} 部署 ${d.name} 到第 ${slot + 1} 槽。` });
      return;
    }
    if (info.type === 'freeDeploy') {
      const card = info.card || {};
      const def = CARDS[card.cid];
      if (!def) return;
      const u = this.placeUnit(pid, card, card.cid);
      this.beginDeploy(pid, u, { slot, device: false, ascend: false, log: `${p.name} 免费部署 ${def.name} 到第 ${slot + 1} 槽。` });
      return;
    }
    if (info.type === 'return') {
      const unit = this.makeUnit(info.cid, pid);
      // 除外返回保留格挡与随牌永久加成（已不再有“等级 ≥ Ⅳ 返回即眩晕”）
      if (info.block) unit.blockGranted = true; unit.permAtk = Number(info.permAtk) || 0; unit.permHp = Number(info.permHp) || 0;
      const log = `${unit.name} 结束除外，回到第 ${slot + 1} 槽。`;
      this.beginDeploy(pid, unit, { slot, device: false, ascend: false, log });
      return;
    }
    if (info.type === 'exileRecall') {
      const card = info.card || {};
      const def = CARDS[card.cid];
      if (!def) return;
      const unit = this.placeUnit(pid, card, card.cid);
      // 放逐召回保留放逐前当前等级与格挡；返回不眩晕
      if (info.level != null) unit.level = info.level;
      this.beginDeploy(pid, unit, { slot, device: false, ascend: false, log: `${p.name} 放逐召回 ${def.name} 到第 ${slot + 1} 槽。` });
    }
  }
};

Object.assign(module.exports, require('./banish'));
