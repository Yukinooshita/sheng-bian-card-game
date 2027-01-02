'use strict';
/**
 * engine/game/deploy.js — 部署 / 升变 / 装备：费用与配方校验在这里
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5, carryOf } = require('../shared');

module.exports = {

  /* ---------------- 入场事务 ----------------
   * 所有入场路径（部署 / 升变 / 特殊升变 / 衍生物 / 免费部署 / 除外返回）统一走这里：
   * 先结算卡面「部署时/部署前/战吼」效果及连锁（期间该单位不在场，不计入己方场上/光环/条件/计数/目标），
   * 效果链需要玩家待选时，把未入场单位与落点存进 p.deploySuspend，待选完成后再续跑；
   * 链完才入场并重算，最后触发「部署后」(onAfterDeploy) 与己方单位部署后。
   */
  beginDeploy(pid, unit, place) {
    const p = this.me(pid), pl = place || {}, before = {};
    ['P1', 'P2'].forEach((q) => { before[q] = (this.me(q).pending || []).length; });
    // 升变时的触发仍与原先一致：先升变时，再部署时；onDeploy 带“手牌直出”标记，直出另触发 onDirectDeploy
    if (pl.ascend) this.fire(unit, 'onAscend', {});
    const swiftDef = CARDS[unit.cardId]; if (swiftDef && swiftDef.kw && swiftDef.kw.swiftIfTop && unit.kw.swift !== true && this.isUniqueTopLevel(unit.owner, swiftDef.level)) unit.kw.swift = true; // 唯一最高迅速：部署时点判定一次
    this.fire(unit, 'onDeploy', { direct: !!pl.direct });
    if (pl.direct) this.fire(unit, 'onDirectDeploy', {});
    // 本次效果链里新挂起的待选都记在入场事务名下，等它们全部完成才续跑
    let interrupted = false;
    ['P1', 'P2'].forEach((q) => {
      const list = this.me(q).pending || [];
      for (let i = before[q]; i < list.length; i++) {
        if (!list[i]) continue;
        list[i].deployResume = true;
        interrupted = true;
      }
    });
    if (!interrupted && (p.pending || []).length) interrupted = true;
    if (interrupted) {
      p.deploySuspend = p.deploySuspend || [];
      // 延迟上下文必须是纯 JSON（快照/回放/回滚都会序列化 players）
      p.deploySuspend.push({ unit, place: JSON.parse(JSON.stringify(pl)) });
      return { ok: true };
    }
    this.enterDeployed(pid, unit, place);
    return { ok: true };
  },


  // 入场：落位 / 重算 / 「部署后」 / 装置部署后通知 / 己方单位部署后
  enterDeployed(pid, unit, place) {
    const p = this.me(pid);
    const pl = place || {};
    const def = CARDS[unit.cardId] || {};
    const isDev = !!pl.device;
    if (isDev) {
      p.devices.push(unit);
    } else {
      let slot = def.kw && def.kw.freeSlot ? p.field.length : Number(pl.slot); // 不占槽单位（忧）追加右侧
      // 落点被占用（例如等待待选期间槽位被改写）时顺延到第一个空槽，避免覆盖其它单位
      if (!(slot >= 0) || (slot < p.field.length && p.field[slot])) {
        const free = p.field.findIndex((x) => !x);
        slot = free >= 0 ? free : p.field.length;
      }
      if (slot >= p.field.length) p.field.push(null);
      p.field[slot] = unit;
    }
    this.recalcAll();
    this.log(pl.log || `${p.name} 部署 ${def.name || unit.name}${isDev ? '（不占部署槽）' : '到第 ' + (Number(pl.slot) + 1) + ' 槽'}。`);
    // 入场后立即攻击（结城友奈）：部署时放逐的牌放逐前当前等级 ≥ minLevel 时，入场重算后先在场攻击 1 次
    if (this.runDeployAttack(pid, unit)) return;
    this.fire(unit, 'onAfterDeploy', {});
    if (isDev) this.afterDeviceDeploy(pid, unit);
    this.afterDeploy(pid, unit, def);
  },


  // 入场事务是否还在等选择：该玩家自己的待选，或本次入场链挂起的待选（含对面的弃牌选择）没做完
  deployBlocked(pid) {
    if ((this.me(pid).pending || []).length) return true;
    return ['P1', 'P2'].some((q) => (this.me(q).pending || []).some((x) => x && x.deployResume));
  },


  // 任一方留有延迟入场（deploySuspend），或入场链挂起的待选（可能挂在对身上）没做完：
  // 此时任何玩家的选择以外动作（结束回合 / 部署 / 升变 / 攻击等）都要等它收尾，
  // 避免回合被切走或落点被别的部署抢占。
  deployBusy() {
    return ['P1', 'P2'].some((q) => {
      const p = this.me(q);
      return (p.deploySuspend || []).length > 0
        || (p.pending || []).some((x) => x && x.deployResume);
    });
  },


  // 待选完成后续跑入场事务：链完的继续入场，顺序保持不变
  resumeDeploys() {
    ['P1', 'P2'].forEach((pid) => {
      const p = this.me(pid);
      let guard = 0;
      while ((p.deploySuspend || []).length && guard++ < 16) {
        if (this.deployBlocked(pid)) break;
        const ctx = p.deploySuspend.shift();
        this.enterDeployed(pid, ctx.unit, ctx.place);
      }
      if (p.deploySuspend && !p.deploySuspend.length) delete p.deploySuspend;
      // 回合开始的除外返回被待选打断：入场事务收尾后继续该回合余下的回合开始步骤（剩余返回/抽牌/耐久/回合开始时）
      if (!(p.deploySuspend || []).length && !this.deployBlocked(pid) && p.turnStartResume) {
        this.resumeTurnStart(pid);
      }
    });
  },


  doDeploy(pid, a) {
    const p = this.me(pid);
    const i = Number(a.hand);
    let slot = Number(a.slot);
    const card = p.hand[i];
    if (!card) fail('手牌不存在');
    const def = CARDS[card.cid];
    if (def.type !== 'unit') fail('指令牌不能部署');
    const freeSlot = !!(def.kw && def.kw.freeSlot), limitFree = !!(p.limitBreak && p.limitBreak.turns > 0), noSlot = freeSlot || limitFree;
    const isDev = !!(def.kw && def.kw.device);
    // “可以直接部署”：不要求升变材料（和）
    // “唯一时可直出”（山田凉）／“不具有唯一最高等级时可直出”（真锅和：部署时点己方在场有当前等级不小于它的）
    const soleNow = this.soleAll || !this.fieldUnits(pid).some((u) => !(u.kw && u.kw.stealth));
    const notTopNow = this.fieldUnits(pid).some((u) => u.level >= def.level);
    const directTop = !!(def.kw && def.kw.directDeploy) || (!!(def.kw && def.kw.directDeployIfSole) && soleNow)
      || (!!(def.kw && def.kw.directDeployIfNotSoleHighest) && notTopNow);
    if (def.level !== 1 && !directTop && !limitFree && !isDev) {
      fail(def.kw && def.kw.directDeployIfSole ? `${def.name} 只有在己方场上没有其它单位时才能直接部署，否则请用升变`
        : def.kw && def.kw.directDeployIfNotSoleHighest ? `${def.name} 只有在己方场上存在等级不小于 ${def.level} 的其它单位或装置时才能直接部署，否则请用升变` : freeSlot ? `${def.name} 不能从手牌直接部署，请用升变或效果部署` : '只有 Ⅰ 级单位可以直接部署，Ⅱ 级及以上要升变');
    }
    if (isDev) {
      // 装置按卡面 kw.device 回装置区，不占部署槽（返回手牌后可直接再部署）
    } else if (noSlot) {
      // 不占部署槽：直接追加到最右边
      slot = p.field.length;
    } else if (!(slot >= 0 && slot <= p.field.length)) {
      fail('部署位置不合法');
    } else if (slot < p.field.length && p.field[slot]) {
      fail('这个部署槽已有单位');
    }
    let cost = def.kw && def.kw.immediate ? 0 : this.cfg.deployCost;
    if (this.freeLevel2Pid === pid && def.level === 2) cost = 0;
    this.payAp(p, cost);
    p.hand.splice(i, 1);
    const unit = this.placeUnit(pid, card, card.cid);
    const log = isDev
      ? `${p.name} 部署装置 ${def.name}（不占部署槽）。`
      : `${p.name} 部署 ${def.name} 到第 ${slot + 1} 槽${noSlot ? '（不占部署槽）' : ''}。`;
    // 统一走入场事务：先「部署时/部署前」，再入场重算，最后「部署后」与己方单位部署后
    return this.beginDeploy(pid, unit, { slot, device: isDev, ascend: false, direct: directTop, log });
  },


  matchRecipe(level, materials) {
    const recipes = this.cfg.upgradeRecipes[level] || [];
    const got = materials.map((u) => u.level).sort();
    return recipes.find((rec) => {
      const need = [];
      Object.keys(rec).forEach((lv) => {
        for (let k = 0; k < rec[lv]; k++) need.push(Number(lv));
      });
      need.sort();
      return need.length === got.length && need.every((v, idx) => v === got[idx]);
    }) || null;
  },


  doUpgrade(pid, a) {
    const p = this.me(pid);
    const i = Number(a.hand);
    const card = p.hand[i];
    if (!card) fail('手牌不存在');
    const def = CARDS[card.cid];
    if (def.type !== 'unit') fail('指令牌不能升变');
    if (def.level <= 1) fail('只有 Ⅱ 级及以上单位需要升变');

    const uids = (a.materials || []).map(String);
    if (!uids.length) fail('没有选择升变材料');
    const mats = uids.map((uid) => {
      const u = this.owUnit(pid, uid);
      if (!u) fail('升变材料不在己方场上');
      return u;
    });
    if (new Set(mats.map((u) => u.uid)).size !== mats.length) fail('材料重复');
    if (mats.some((u) => u.stunned)) fail('眩晕单位无法升变');
    if (mats.some((u) => u.pressure >= 2)) fail('遏制 2 层，无法升变');
    if (mats.some((u) => u.noUpgradeTurn === this.turn)) {
      fail('该单位本回合无法参与升变');
    }

    const rec = this.matchRecipe(def.level, mats);
    if (!rec) fail('材料等级不满足升变配方');
    if (def.kw && def.kw.noUpgradeFrom && mats.some((u) => u.level === def.kw.noUpgradeFrom)) {
      fail(`${def.name} 无法由 ${def.kw.noUpgradeFrom} 级单位升变`);
    }

    const extra = Math.max(0, ...mats.map((u) => u.pressure || 0));
    const isDev = !!(def.kw && def.kw.device);
    // 落点在新单位入场时定：材料先离场，空出的槽也可选；装置直接进装置区不选槽；不占槽单位追加右侧（真人必须传 slot）
    const slot = isDev ? this.upgradeSlotIdx(pid, mats)[0] : (def.kw && def.kw.freeSlot ? p.field.length : this.pickUpgradeSlot(pid, mats, a.slot));
    this.payAp(p, this.cfg.upgradeCost + extra, extra);

    const matNames = mats.map((u) => u.name).join(' + ');
    const inherited = [];
    // 标记升变目标牌：材料效果结算期间它不算可弃手牌，避免随机弃牌选到目标牌本身
    const prevUpgrading = this._upgradingCard;
    this._upgradingCard = card;
    try {
      mats.forEach((u) => {
        const idx = p.field.findIndex((x) => x && x.uid === u.uid);
        if (idx >= 0) {
          p.field[idx] = null;
          u.dead = true;
          // 只有卡面带「升变时，继承装备」描述（inheritEquipOnUpgrade）的材料才把装备交给新单位；
          // 其余材料的装备逐件退回装备主人的弃牌区并保留格挡标记
          const mdef = CARDS[u.cardId];
          if (mdef && mdef.inheritEquipOnUpgrade) (u.equip || []).forEach((e) => inherited.push(e));
          else (u.equip || []).forEach((e) => this.toDiscard(e.owner || pid, e, '升变材料装备', e.block));
          u.equip = [];
          // 材料卡进弃牌区：先触发满开标记的永久账本，再落弃牌区并保留它的格挡与随牌永久加成
          this.triggerDiscardPenalty(u);
          this.toDiscard(pid, u, '升变材料'); this.leaveField(u, idx, { death: false });
          this.fireCard(pid, u.cardId, 'onUpgradeMaterial', { upgradeTo: card.cid });
        }
      });
    } finally {
      this._upgradingCard = prevUpgrading;
    }
    p.hand.splice(i, 1);
    const unit = this.placeUnit(pid, card, card.cid);
    unit.equip = inherited;
    const log = isDev
      ? `${p.name} 以 ${matNames} 升变出装置 ${def.name}（不占部署槽）${inherited.length ? '，继承装备 ' + inherited.length + ' 件' : ''}。`
      : `${p.name} 以 ${matNames} 升变出 ${def.name}（第 ${slot + 1} 槽）${inherited.length ? '，继承装备 ' + inherited.length + ' 件' : ''}。`;
    // 统一走入场事务：先升变时/部署时，再入场重算，最后「部署后」与己方单位部署后
    return this.beginDeploy(pid, unit, { slot, device: isDev, ascend: true, log });
  },


  /* 特殊升变（超新星）：消耗卡面写的行动点 + 遏制层数，把自身变为手牌中指定等级的 1 张单位牌 */
  doSpecialUpgrade(pid, a) {
    const p = this.me(pid);
    const u = this.owUnit(pid, String(a.uid));
    if (!u) fail('升变单位不在己方场上');
    const def = CARDS[u.cardId];
    const su = def && def.specialUpgrade;
    if (!su) fail(`${def ? def.name : '该单位'} 没有特殊升变`);
    if (u.stunned) fail('眩晕单位无法升变');
    if (u.pressure >= 2) fail('遏制 2 层，无法升变');
    if (u.noUpgradeTurn === this.turn) fail('该单位本回合无法参与升变');
    const hi = Number(a.hand);
    const card = p.hand[hi];
    if (!card) fail('手牌不存在');
    const tdef = CARDS[card.cid];
    if (!tdef || tdef.type !== 'unit') fail('特殊升变目标必须是单位牌');
    if (tdef.level !== su.level) fail(`特殊升变需要选择 ${su.level} 级单位`);
    const srcSlot = p.field.findIndex((x) => x && x.uid === u.uid);
    if (srcSlot < 0) fail('升变单位位置异常');
    const isDev = !!(tdef.kw && tdef.kw.device);
    // 装置直接进装置区不选槽；普通单位由玩家选落点（原单位先离场，原槽也可选）
    const slot = isDev ? srcSlot : this.pickUpgradeSlot(pid, [u], a.slot);

    const pressureExtra = Math.max(0, u.pressure || 0);
    this.payAp(p, (Number(su.cost) || 0) + pressureExtra, pressureExtra);

    const matName = u.name;
    const inherited = [];
    const prevUpgrading = this._upgradingCard;
    this._upgradingCard = card;
    try {
      p.field[srcSlot] = null;
      u.dead = true;
      // 带「升变时，继承装备」描述的牌把装备交给新单位；其余逐件退回装备主人弃牌区
      if (def.inheritEquipOnUpgrade) (u.equip || []).forEach((e) => inherited.push(e));
      else (u.equip || []).forEach((e) => this.toDiscard(e.owner || pid, e, '升变材料装备', e.block));
      u.equip = [];
      this.triggerDiscardPenalty(u);
      this.toDiscard(pid, u, '升变材料'); this.leaveField(u, srcSlot, { death: false });
      this.fireCard(pid, u.cardId, 'onUpgradeMaterial', { upgradeTo: card.cid });
    } finally {
      this._upgradingCard = prevUpgrading;
    }
    p.hand.splice(hi, 1);
    const unit = this.placeUnit(pid, card, card.cid);
    unit.equip = inherited;
    const log = isDev
      ? `${p.name} 以 ${matName} 特殊升变出装置 ${tdef.name}（不占部署槽）${inherited.length ? '，继承装备 ' + inherited.length + ' 件' : ''}。`
      : `${p.name} 以 ${matName} 特殊升变出 ${tdef.name}（第 ${slot + 1} 槽）${inherited.length ? '，继承装备 ' + inherited.length + ' 件' : ''}。`;
    return this.beginDeploy(pid, unit, { slot, device: isDev, ascend: true, log });
  },


  /* 装备：把己方场上的“装备型”单位压到另一个符合条件的宿主下（不消耗行动点）
   * 默认只找己方场上单位（LB 黄毛/紫毛）；卡面带 kw.equipAnySide 时可装备给双方场上单位与双方装置（排除自己） */
  doEquip(pid, a) {
    const p = this.me(pid);
    const src = this.owUnit(pid, String(a.uid));
    if (!src) fail('要装备的单位不在己方场上');
    const def = CARDS[src.cardId];
    if (!(def && def.kw && def.kw.equip)) fail(`${src.name} 不能作为装备`);
    if (src.stunned) fail(`${src.name} 眩晕中，无法装备`);
    const hostUid = String(a.host);
    let host = null;
    if (def.kw.equipAnySide) {
      const all = [];
      ['P1', 'P2'].forEach((q) => {
        const pl = this.me(q);
        pl.field.forEach((u) => { if (u && !u.dead) all.push(u); });
        pl.devices.forEach((d) => { if (d && !d.dead) all.push(d); });
      });
      host = all.find((u) => String(u.uid) === hostUid) || null;
      if (!host) fail('装备目标不在场上');
    } else {
      host = this.owUnit(pid, hostUid);
      if (!host) fail('装备目标不在己方场上');
    }
    if (host.uid === src.uid) fail('不能把单位装备到自己身上');
    const minLv = def.kw.equipMinLevel || 2;
    // 目标等级按宿主的当前等级（被 buff 改过等级时以当前为准）
    if (host.level < minLv) fail(`${host.name} 等级不够（需要 ${minLv} 级及以上）`);
    const slot = p.field.findIndex((u) => u && u.uid === src.uid);
    if (slot < 0) fail('装备单位位置异常');

    p.field[slot] = null;
    src.dead = true;
    this.clearDiscardPenalty(src);
    // 源单位身上原有的装备随它离场：按装备主人进弃牌区并保留格挡/随牌永久加成
    (src.equip || []).forEach((e) => this.toDiscard(e.owner || pid, e, '装备随主人离场', e.block));
    src.equip = [];
    host.equip.push({
      cid: src.cardId, atk: def.atk || 0, hp: def.hp || 0, perm: true,
      owner: pid, block: !!src.blockGranted,
      defense: (def.kw && def.kw.equipDefense) || 0, ...carryOf(src)
    });
    this.leaveField(src, slot, { death: false }); this.recalcAll();
    this.log(`${p.name} 把 ${src.name} 装备到 ${host.name}（+${def.atk || 0}/+${def.hp || 0}）。`);
    if (def.kw && def.kw.equipRepair) this.repairUnit(host);
    if (def.kw && def.kw.equipSwift) {
      host.kw.swift = true;
      host.dur -= 1;
      this.log(`${host.name} 获得迅速，耐久 -1（剩 ${host.dur}）。`);
      if (host.dur <= 0) this.killUnit(host, !!host.kw.wither);
    }
    return { ok: true };
  },


  /* 装置装备：把场上的装置挂到己方单位身下（攻击/血量照加，GQuX 还加防御与反击） */
  doAttach(pid, a) {
    const p = this.me(pid);
    const dev = p.devices.find((d) => d && !d.dead && d.uid === String(a.uid));
    if (!dev) fail('装置不在场上');
    const def = CARDS[dev.cardId];
    if (!(def.kw && def.kw.attach)) fail('这个装置不能装备');
    const host = this.owUnit(pid, String(a.host));
    if (!host) fail('装备目标不在己方场上');
    this.payAp(p, this.cfg.equipCost == null ? 1 : this.cfg.equipCost);
    p.devices = p.devices.filter((d) => d !== dev);
    dev.dead = true;
    this.clearDiscardPenalty(dev);
    // 装置身上可能挂有装备（如 equipAnySide 的新人）：装置作为装备离场时按主人退回弃牌区并保留格挡标记
    (dev.equip || []).forEach((e) => this.toDiscard(e.owner || dev.owner, e, '装备随装置离场', e.block));
    dev.equip = [];
    const b = def.attachBonus || (def.kw && def.kw.attachBonus) || {};
    host.equip.push({
      cid: dev.cardId, atk: dev.atk || 0, hp: dev.hp || 0,
      owner: pid, block: !!dev.blockGranted,
      defense: b.defense || 0, counter: b.counter || 0, ...carryOf(dev)
    });
    this.leaveField(dev, -1, { death: false }); this.recalcAll();
    this.log(`${p.name} 把装置 ${dev.name} 装备到 ${host.name}（+${dev.atk || 0}/+${dev.hp || 0}${b.defense ? '，+' + b.defense + ' 防御' : ''}${b.counter ? '，+' + b.counter + ' 反击' : ''}）。`);
    return { ok: true };
  },

  /* 强制结束回合（茶 / K-ON / 平泽唯）：按己方 fieldUnits 顺序结算 onTurnForcedEnd，真人手选挂 pending 时不换人，
   * 选完/跳过后带剩余 uid 队列再入续跑，全部触发完才调 endTurn 常规收尾；钩子链里对局已结束（phase=over）立即返回不换人。 */
  forcedEndTurn(pid, queue) {
    const p = this.me(pid);
    if (this.phase === 'over' || this.active !== pid) return 'done';
    const q = queue || this.fieldUnits(pid).filter((u) => u && !u.dead).map((u) => u.uid);
    const busy = () => ['P1', 'P2'].some((x) => (this.me(x).pending || []).length) || this.deployBusy();
    if (busy()) { p.forcedEndResume = { pid, turn: this.turn, queue: q }; return 'suspended'; }
    for (let i = 0; i < q.length; i++) {
      const u = this.unitOnField(q[i]); if (!u || u.dead || u.owner !== pid) continue;
      this.fire(u, 'onTurnForcedEnd', {});
      if (this.phase === 'over') { delete p.forcedEndResume; return 'done'; }
      if (busy()) { p.forcedEndResume = { pid, turn: this.turn, queue: q.slice(i + 1) }; return 'suspended'; }
    }
    delete p.forcedEndResume;
    if (this.phase !== 'over') this.endTurn(pid); return 'done';
  }
};
