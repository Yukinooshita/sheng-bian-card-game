'use strict';
/**
 * ============================================================
 *  规则引擎（服务端权威）
 * ============================================================
 *  这里是“裁判”：所有操作都先在这里校验，再改状态，最后把
 *  各自可见的信息发给两边。客户端只负责画出来和收集点击。
 *
 *  想改“某个效果怎么算”，改下面的 applyEffect / attackUnit；
 *  想改“数值和配方”，改 config.js；
 *  想加卡，改 cards.js 就够了（不需要动这里）。
 * ============================================================
 */

const DB = require('./cards');
const DEFAULTS = require('./config');
const CARDS = DB.cards;

const otherOf = (pid) => (pid === 'P1' ? 'P2' : 'P1');
// 玩家能看懂的错误：抛出后不会被“结算异常”包装，也不会扣掉行动点
const fail = (msg) => {
  const e = new Error(msg);
  e.userFacing = true;
  throw e;
};

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

class Game {
  constructor(opts) {
    this.cfg = Object.assign({}, DEFAULTS, opts.config || {});
    this.nextUid = 1;
    this.logs = [];
    this.phase = 'mulligan';
    this.winner = null;
    this.turn = 0;
    this.returns = [];      // 被“除外”等待返回的单位
    this.soleAll = false;   // 所有单位视为“唯一单位”（下北泽的暑假）
    this.soleAllUntil = 0;
    this.first = Math.random() < 0.5 ? 'P1' : 'P2';
    this.active = this.first;
    this.players = {
      P1: this.makePlayer('P1', opts.p1, opts.deckP1),
      P2: this.makePlayer('P2', opts.p2, opts.deckP2)
    };
    this.log(`对局开始：${this.players[this.first].name} 先手（先手 ${this.cfg.firstDraw} 张，后手 ${this.cfg.secondDraw} 张）`);
    this.draw(this.first, this.cfg.firstDraw, '开局');
    this.draw(otherOf(this.first), this.cfg.secondDraw, '开局');
  }

  /* ---------------- 基础工具 ---------------- */

  r5(n) {
    n = Number(n) || 0;
    if (n <= 0) return 0;
    const step = this.cfg.roundStep;
    return Math.min(this.cfg.maxNumber, Math.ceil(n / step) * step);
  }

  // 己方场上“装置伤害 +N”的光环合计（柴郡猫）
  deviceDamageBonus(pid) {
    return this.me(pid).field.reduce((n, u) => n + (u && u.kw && u.kw.deviceDamageBonus ? u.kw.deviceDamageBonus : 0), 0);
  }

  log(text) {
    this.logs.push({ i: this.logs.length + 1, text });
    if (this.logs.length > 200) this.logs.shift();
  }

  makePlayer(id, name, deck) {
    const list = this.expandDeck(deck);
    shuffle(list);
    return {
      id,
      name: String(name || (id === 'P1' ? '玩家1' : '玩家2')),
      deckId: deck.id,
      life: this.cfg.startLife,
      ap: 0,
      deck: list,          // 数组末尾 = 牌库顶（pop 抽牌）
      hand: [],            // { cid, uses }
      discard: [],
      grave: [],
      exile: [],
      field: new Array(this.cfg.fieldSlots).fill(null),
      devices: [],          // 装置：不占部署槽、不能攻击、不吃光环、每回合掉耐久
      mullDone: false,
      totalDraw: 0,
      commandUses: {},      // 每张指令用过几次（跨“洗回牌库”累计，第 N 次后除外）
      commandsUsedThisTurn: 0, // 本回合已使用的指令张数（“第 2 张指令”类效果要用）
      apDebt: 0,            // 下回合要少拿的行动点
      nextAp: 0,            // 下回合额外拿的行动点
      extraSlots: 0,        // 本回合临时增加的部署槽
      noDrawTurns: 0,       // 下 N 个自己的回合无法抽牌（娱乐部）
      drawBlockTurns: 0,     // 同上，按“回合”计
      limitBreak: null,     // 限制解除：{turns}
      endlessAugust: null,  // 漫无止境的八月：{turns, owner}
      apSpentThisTurn: 0,   // 本回合花掉的行动点（少女终末旅行）
      deathsThisTurn: 0,    // 本回合己方阵亡数（里见莲 / 神明）
      deathsLastTurn: 0,
      deathrattleCount: 0,  // 本回合发动亡计次数（少女终末旅行）
      pendingExile: [],     // 到点要除外的牌（不可视境界线）
      immuneOwnDamageTurn: -1,
      nextDeploySwift: false, // 下一张部署的己方单位获得闪击
      drawToBlocked: 0,
      pending: []           // 待玩家做选择：{kind:'discard',n,reason} / {kind:'allyDamage',value,reason}
    };
  }

  expandDeck(deck) {
    if (!deck || !Array.isArray(deck.units)) fail('卡组数据不正确');
    const out = [];
    deck.units.forEach(([cid, n]) => {
      const def = CARDS[cid];
      if (!def) fail('卡组里有不存在的卡：' + cid);
      if (def.type !== 'unit') fail('units 里只能放单位卡：' + cid);
      for (let i = 0; i < n; i++) out.push(cid);
    });
    (deck.commands || []).forEach((cid) => {
      const def = CARDS[cid];
      if (!def) fail('卡组里有不存在的卡：' + cid);
      if (def.type !== 'command') fail('commands 里只能放指令卡：' + cid);
      out.push(cid);
    });
    return out;
  }

  me(pid) { return this.players[pid]; }
  foe(pid) { return this.players[otherOf(pid)]; }

  owUnit(pid, uid) {
    const p = this.me(pid);
    return p.field.find((u) => u && u.uid === uid && !u.dead) || null;
  }
  foeUnit(pid, uid) {
    const p = this.foe(pid);
    return p.field.find((u) => u && u.uid === uid && !u.dead) || null;
  }
  slotOf(p, unit) { return p.field.findIndex((u) => u === unit); }

  // 是不是“自己这边唯一的一个单位”（下北泽的暑假会让全场都算唯一）
  isSoleOnField(u) {
    if (this.soleAll) return true;
    return this.me(u.owner).field.filter(Boolean).length === 1;
  }

  makeUnit(cid, owner) {
    const def = CARDS[cid];
    if (!def) fail('未知卡：' + cid);
    const dur = def.dur == null ? this.cfg.defaultDurability : def.dur;
    const isDevice = !!(def.kw && def.kw.device);
    return {
      uid: 'u' + this.nextUid++,
      cardId: cid,
      name: def.name,
      owner,
      level: def.level,
      baseAtk: def.atk || 0,
      baseHp: def.hp || 0,
      atk: def.atk || 0,
      hp: def.hp || 0,
      hpMax: def.hp || 0,
      atkMod: 0,      // 永久加成（buff 效果累加）
      hpMod: 0,
      dmg: 0,          // 累计受到的伤害；血量 = hpMax - dmg
      defBonus: 0,     // 光环给的额外防御
      equip: [],       // 装备在它身上的卡（{cid, atk, hp}）
      dieToDiscard: false, // 光环：阵亡时进弃牌区而不是阵亡区
      cmdDiscount: false,  // 光环：己方每回合第 2 张指令少 1 消耗
      dur,
      kw: Object.assign({}, def.kw || {}),
      tapped: false,
      sick: !!this.cfg.summoningSickness,
      stunned: false,
      stunTurns: 0,
      suppress: 0,
      suppressTurns: 0,
      pressure: 0,
      impactUsed: false,
      maxAttacks: isDevice ? 0 : (def.kw && def.kw.double ? 2 : 1),
      attacksLeft: isDevice ? 0 : (def.kw && def.kw.double ? 2 : 1),
      attacksUsedThisTurn: 0,
      dead: false
    };
  }

  /* ---------------- 光环 / 重新计算数值 ---------------- */

  // 按“基础值 + 永久加成 + 装备”重新算一遍，再叠加所有光环。
  // 每次场上发生变化（部署、升变、阵亡、装备、返回）都要调一次。
  recalcAll() {
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((u) => {
        if (!u) return;
        u.atk = u.baseAtk + u.atkMod;
        u.hpMax = u.baseHp + u.hpMod;
        u.defBonus = 0;
        u.dieToDiscard = false;
        u.cmdDiscount = false;
        u.impactBonus = 0;
        u.impactVsSuppressed = false;
        u.counterDraw = false;
        u.equipDefBonus = 0;
        u.equipCounter = 0;
        // 光环给的关键词每次重算都要先撤掉（卡本身自带的除外）
        if (u._auraImmuneCmd) { delete u.kw.immuneCmd; u._auraImmuneCmd = false; }
        if (u._auraBlockEndDraw) { delete u.kw.blockEndDraw; u._auraBlockEndDraw = false; }
        if (u._auraKw) {
          const baseKw = CARDS[u.cardId] && CARDS[u.cardId].kw ? CARDS[u.cardId].kw : {};
          u._auraKw.forEach((k) => {
            if (baseKw[k] != null) u.kw[k] = baseKw[k];
            else delete u.kw[k];
          });
          u._auraKw = null;
        }
        (u.equip || []).forEach((e) => {
          u.atk += e.atk || 0;
          u.hpMax += e.hp || 0;
          if (e.defense) u.equipDefBonus += e.defense;
          if (e.counter) u.equipCounter += e.counter;
        });
      });
    });
    // 装置不吃光环，但自身的永久加成要跟着重算
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).devices.forEach((d) => {
        if (!d || d.dead) return;
        d.atk = d.baseAtk + (d.atkMod || 0);
        d.hpMax = d.baseHp + (d.hpMod || 0);
        d.hp = d.hpMax - (d.dmg || 0);
      });
    });
    // 限制解除！：持续期间己方 ≥Ⅳ 单位 +10/+10
    ['P1', 'P2'].forEach((pid) => {
      const p = this.me(pid);
      if (!p.limitBreak) return;
      p.field.forEach((u) => {
        if (u && u.level >= 4) { u.atk += 10; u.hpMax += 10; }
      });
    });
    // 光环：逐张扫场上的单位，把增益发给它影响的对象
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((src) => {
        if (!src || src.dead) return;
        const def = CARDS[src.cardId];
        if (!def || !def.aura) return;
        def.aura.forEach((a) => {
          if (a.cond && !this.checkCond(pid, src, { cond: a.cond }, {})) return;
          this.auraTargets(pid, src, a).forEach((t) => {
            t.atk += a.atk || 0;
            t.hpMax += a.hp || 0;
            if (a.defense) t.defBonus += a.defense;
            if (a.dieToDiscard) t.dieToDiscard = true;
            if (a.cmdDiscount) t.cmdDiscount = true;
            if (a.impactBonus) t.impactBonus += a.impactBonus;
            if (a.impactVsSuppressed) t.impactVsSuppressed = true;
            if (a.counterDraw) t.counterDraw = true;
            if (a.commandImmune) { t.kw.immuneCmd = true; t._auraImmuneCmd = true; }
            if (a.blockEndDraw) { t.kw.blockEndDraw = true; t._auraBlockEndDraw = true; }
            if (a.info) t.info = a.info;
          });
          // 光环只给“自己”的关键词（魔女：具有装备时迅速、隐匿）
          if (a.selfKw) {
            Object.keys(a.selfKw).forEach((k) => {
              src.kw[k] = a.selfKw[k];
              (src._auraKw = src._auraKw || []).push(k);
            });
          }
        });
      });
    });
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((u) => {
        if (!u) return;
        u.hp = u.hpMax - u.dmg;
      });
    });
    // 光环消失可能让某些单位血量掉到 0 以下，这里补一次收尸
    if (!this._inRecalc) {
      const dying = [];
      ['P1', 'P2'].forEach((pid) => {
        this.me(pid).field.forEach((u) => {
          if (u && !u.dead && u.hp <= 0) dying.push(u);
        });
      });
      if (dying.length) {
        this._inRecalc = true;
        try {
          dying.forEach((u) => this.killUnit(u, true));
        } finally {
          this._inRecalc = false;
        }
      }
    }
  }

  // 某张卡的光环作用对象
  auraTargets(pid, src, a) {
    const p = this.me(pid);
    const all = p.field.filter(Boolean);
    switch (a.scope) {
      case 'self':
        return [src];
      // 唯一单位：己方场上只剩它自己
      case 'selfIfSole':
        return all.length === 1 ? [src] : [];
      // 自己是己方唯一最高等级（没有任何同级或更高的自己人）：和
      case 'selfIfSoleHighest':
        return all.every((u) => u === src || u.level < src.level) ? [src] : [];
      // 相邻：同一条线上的左右槽位
      case 'adjacent': {
        const idx = p.field.findIndex((u) => u === src);
        return [p.field[idx - 1], p.field[idx + 1]].filter((u) => u && u !== src);
      }
      // 己方其它等级 ≥ N 的单位
      case 'allyAtLeast':
        return all.filter((u) => u !== src && u.level >= (a.level || 1));
      // 己方其它等级不同的单位：有几张就给几次
      case 'allyLevelDiff': {
        const n = all.filter((u) => u !== src && u.level !== src.level).length;
        const out = [];
        for (let i = 0; i < n; i++) out.push(src);
        return out;
      }
      // 自己：有几个相邻的己方单位，就叠加几次
      case 'selfPerAdjacent': {
        const idx = p.field.findIndex((u) => u === src);
        const n = [p.field[idx - 1], p.field[idx + 1]].filter((u) => u && u !== src).length;
        const out = [];
        for (let i = 0; i < n; i++) out.push(src);
        return out;
      }
      // 己方全体（含自己）
      case 'allAlly':
        return all;
      // 敌方全体（力量：敌方回合结束无法抽牌）
      case 'allEnemy':
        return this.foe(p.id).field.filter(Boolean);
      default:
        return [];
    }
  }


  /* ---------------- 抽牌 / 弃牌 / 死亡 ---------------- */

  // 抽牌封锁：某些单位会让某类抽牌失效
  drawBlocked(pid, reason) {
    const p = this.me(pid);
    const foe = this.foe(pid);
    const has = (list, key) => list.some((u) => u && u.kw && u.kw[key]);
    if (reason === '回合开始') {
      // 力量：己方回合结束时无法抽牌；由宇：双方回合开始时无法抽牌
      if (has(p.field, 'blockTurnStartDraw')) return '效果封锁了回合开始的抽牌';
      if (has(foe.field, 'blockFoeTurnStartDraw')) return '对方效果封锁了回合开始的抽牌';
      if (has(p.field, 'blockAllTurnStartDraw') || has(foe.field, 'blockAllTurnStartDraw')) return '由宇封锁了回合开始的抽牌';
    }
    if (reason === '未使用行动点') {
      if (has(p.field, 'blockEndDraw')) return '效果封锁了回合结束的抽牌';
      if (has(foe.field, 'blockFoeEndDraw')) return '对方效果封锁了回合结束的抽牌';
    }
    return null;
  }

  draw(pid, n, reason) {
    const p = this.me(pid);
    if (p.noDrawTurns > 0) {
      this.log(`${p.name} 本回合无法抽牌（娱乐部！）。`);
      return;
    }
    const blocked = this.drawBlocked(pid, reason);
    if (blocked) {
      this.log(`${p.name} 本回合无法抽牌（${blocked}）。`);
      return;
    }
    for (let k = 0; k < n; k++) {
      if (p.deck.length === 0) {
        if (p.discard.length === 0) {
          this.log(`${p.name} 牌库与弃牌区均为空，无牌可抽。`);
          break;
        }
        p.deck = shuffle(p.discard.slice());
        p.discard = [];
        this.log(`${p.name} 的弃牌区洗回牌库。`);
        p.field.forEach((u) => { if (u) this.fire(u, 'onShuffle', {}); });
      }
      const cid = p.deck.pop();
      p.hand.push({ cid, uses: 0 });
      p.totalDraw++;
    }
    if (reason && n > 0) this.log(`${p.name} 抽 ${n} 张（${reason}），手牌 ${p.hand.length} 张。`);
  }

  // 有人弃牌时，对面手牌里的“弃牌成长”卡累积加成（死亡主宰）
  notifyDiscard(pid) {
    const q = otherOf(pid);
    const qp = this.me(q);
    qp.hand.forEach((h) => {
      const def = CARDS[h.cid];
      const v = def && def.kw && def.kw.handBuffOnFoeDiscard;
      if (!v) return;
      h.hAtk = (h.hAtk || 0) + v;
      h.hHp = (h.hHp || 0) + v;
      this.log(`${qp.name} 手牌中的 ${def.name} 累计 +${h.hAtk}/+${h.hHp}（直到其回合结束）。`);
    });
  }

  // 把一张牌放进弃牌区，并触发它的“进入弃牌区”效果
  toDiscard(pid, cid, reason) {
    const p = this.me(pid);
    p.discard.push(cid);
    this.fireCard(pid, cid, 'onDiscard');
    if (reason) this.log(`${p.name} 的 ${CARDS[cid] ? CARDS[cid].name : cid} 进入弃牌区（${reason}）。`);
  }

  // 触发“某张卡”的效果（没有实体单位时用，例如它已经在阵亡区/弃牌区了）
  fireCard(pid, cid, hook, ctx) {
    const def = CARDS[cid];
    const list = def && ((def.effects && def.effects[hook]) || (hook === 'onDiscard' && def.discardEffects) || (hook === 'onExile' && def.exileEffects));
    if (!list) return;
    if (this._firing) return; // 防止连锁递归
    this._firing = true;
    try {
      list.forEach((e) => {
        this.applyEffect(pid, { owner: pid, name: def.name, cardId: cid, level: def.level }, e, ctx || {});
      });
    } finally {
      this._firing = false;
    }
  }

  killUnit(unit, toGrave) {
    if (!unit || unit.dead) return;
    const p = this.me(unit.owner);
    const idx = p.field.findIndex((u) => u && u.uid === unit.uid);
    if (idx < 0) return;
    p.field[idx] = null;
    unit.dead = true;
    // 装备跟着主人一起走
    (unit.equip || []).forEach((e) => this.toDiscard(unit.owner, e.cid, '装备随主人阵亡'));
    unit.equip = [];
    const goGrave = toGrave && !unit.dieToDiscard;
    if (goGrave) {
      p.grave.push(unit.cardId);
      this.log(`${p.name} 的 ${unit.name} 阵亡，进入阵亡区。`);
      const twice = this.ownHasKw(unit.owner, 'doubleDeathrattle');
      this.fireCard(unit.owner, unit.cardId, 'onGrave');
      if (twice) this.fireCard(unit.owner, unit.cardId, 'onGrave');
    } else {
      p.discard.push(unit.cardId);
      this.log(`${p.name} 的 ${unit.name} 耐久耗尽，进入弃牌区。`);
      this.fireCard(unit.owner, unit.cardId, 'onDiscard');
    }
    this.fire(unit, 'onLeaveField', { death: true });
    this.notifyAllyDeath(unit.owner, unit);
    this.recalcAll();
  }

  sweepDead() {
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((u) => {
        if (u && !u.dead && u.hp <= 0) this.killUnit(u, true);
      });
    });
  }

  /* ---------------- 装置 ---------------- */

  // 装置掉耐久：先触发“损失耐久时”，耐久归零再按装置规则离场
  loseDeviceDur(dev, n) {
    if (!dev || dev.dead) return;
    const lost = Number(n) || 0;
    if (lost <= 0) return;
    dev.dur -= lost;
    this.log(`${dev.name} 耐久 -${lost}（剩 ${dev.dur}）。`);
    this.fire(dev, 'onDurLoss', { lost });
    if (dev.dur <= 0) this.destroyDevice(dev);
  }

  destroyDevice(dev) {
    const p = this.me(dev.owner);
    const idx = p.devices.findIndex((d) => d === dev);
    if (idx < 0) return;
    p.devices.splice(idx, 1);
    dev.dead = true;
    // 古兰吉涅尔：己方装置耐久耗尽时召回
    const recaller = p.field.find((u) => u && !u.dead && u.kw && u.kw.recallDeviceOnDurLoss);
    if (recaller) {
      p.hand.push({ cid: dev.cardId, uses: 0 });
      this.log(`${dev.name} 耐久耗尽，被 ${recaller.name} 召回手牌。`);
      return;
    }
    p.discard.push(dev.cardId);
    this.log(`${dev.name} 耐久耗尽，进入弃牌区。`);
    this.fireCard(dev.owner, dev.cardId, 'onDiscard');
  }

  // 装置部署时：通知己方场上单位（军警 / 白毛）
  afterDeviceDeploy(pid, dev) {
    this.me(pid).field.forEach((u) => {
      if (u && !u.dead) this.fire(u, 'onDeviceDeploy', { device: dev });
    });
  }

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
  }

  // 己方是否有某关键词（光环式全局标记）
  ownHasKw(pid, key) {
    return this.me(pid).field.some((u) => u && !u.dead && u.kw && u.kw[key]);
  }

  // 返回手牌 / 牌库顶：统一处理“离场”与“被返回”触发
  bounceUnit(u, toDeckTop) {
    if (!u || u.dead) return false;
    const p = this.me(u.owner);
    const idx = p.field.findIndex((x) => x && x.uid === u.uid);
    if (idx < 0) return false;
    p.field[idx] = null;
    (u.equip || []).forEach((e) => this.toDiscard(u.owner, e.cid, '装备随主人离场'));
    u.equip = [];
    u.dead = true;
    if (toDeckTop) {
      p.deck.push(u.cardId);
      this.log(`${u.name} 被返回牌库顶。`);
    } else {
      p.hand.push({ cid: u.cardId, uses: 0 });
      this.log(`${u.name} 被返回手牌。`);
    }
    this.fire(u, 'onLeaveField', { toDeckTop: !!toDeckTop });
    this.notifyReturn(u.owner);
    this.recalcAll();
    return true;
  }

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
  }

  // 除外场上的一个单位：触发除外类效果，压进“返回队列”而不是直接消失
  exileUnit(u, opts = {}) {
    if (!u || u.dead) return false;
    const p = this.me(u.owner);
    const idx = p.field.findIndex((x) => x && x.uid === u.uid);
    if (idx < 0) return false;
    p.field[idx] = null;
    (u.equip || []).forEach((e) => this.toDiscard(u.owner, e.cid, '装备随主人除外'));
    u.equip = [];
    u.dead = true;
    p.exile.push(u.cardId);
    this.fire(u, 'onExile', {});
    this.fireCard(u.owner, u.cardId, 'onExile');
    this.log(`${u.name} 被除外。`);
    if (opts.returnTurn) {
      this.returns = this.returns || [];
      this.returns.push({ owner: u.owner, cid: u.cardId, slot: idx, turn: opts.returnTurn });
    }
    this.notifyOwnExile(u.owner, u);
    this.recalcAll();
    return true;
  }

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
  }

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
  }

  damageUnit(unit, amount, opts = {}) {
    if (!unit || unit.dead) return 0;
    const targetOwner = unit.owner;
    // 本间芽衣：本回合己方不再受到己方伤害
    if (opts.source && opts.source.owner === targetOwner && this.me(targetOwner).immuneOwnDamageTurn === this.turn) return 0;
    let dmg = this.r5(amount);
    // 安城鸣子：己方光环让“敌方受伤单位”多受 20
    const srcPid = opts.source && opts.source.owner;
    if (srcPid && srcPid !== targetOwner && unit.hp < unit.hpMax) {
      const extra = this.me(srcPid).field.reduce((n, u) => n + (u && !u.dead && u.kw && u.kw.woundedBonus ? u.kw.woundedBonus : 0), 0);
      if (extra) dmg += extra;
    }
    // 库洛：己方指令伤害 +10
    if (opts.command && srcPid) {
      const extra = this.me(srcPid).field.reduce((n, u) => n + (u && !u.dead && u.kw && u.kw.commandDamageBonus ? u.kw.commandDamageBonus : 0), 0);
      if (extra) dmg += extra;
    }
    const def = (unit.kw.defense || 0) + (unit.defBonus || 0) + (unit.equipDefBonus || 0);
    if (!opts.ignoreDefense && def) dmg = Math.max(0, dmg - def);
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
  }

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
  }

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
  }

  /* ---------------- 回合 ---------------- */

  startPlay() {
    this.phase = 'play';
    this.turn = 0;
    this.active = this.first;
    this.beginTurn();
  }

  beginTurn() {
    const pid = this.active;
    const p = this.me(pid);
    this.turn += 1;
    if (this.soleAll && this.turn > this.soleAllUntil) this.soleAll = false;
    this.freeLevel2 = false;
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
    due.forEach((r) => {
      const slot = p.field.findIndex((u) => !u);
      if (slot < 0) {
        this.toDiscard(pid, r.cid, '除外后没有空槽可回');
        return;
      }
      const unit = this.makeUnit(r.cid, pid);
      if (r.stun) { unit.stunned = true; unit.stunTurns = 1; }
      p.field[slot] = unit;
      this.log(`${unit.name} 结束除外，回到第 ${slot + 1} 槽${r.stun ? '（等级 ≥ Ⅳ，返回时眩晕）' : ''}。`);
    });

    // 耐久结算 + 状态恢复（眩晕单位当回合不掉耐久）
    p.field.forEach((u) => {
      if (!u) return;
      if (u.suppressTurns > 0) {
        u.suppressTurns -= 1;
        if (!u.suppressTurns) u.suppress = 0;
      }
      const wasStunned = u.stunned;
      if (wasStunned) {
        u.stunTurns = Math.max(0, (u.stunTurns || 1) - 1);
        if (!u.stunTurns) u.stunned = false;
      } else {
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
    });

    this.recalcAll();

    // 装置：不占槽、不攻击，但每回合掉耐久；掉耐久会触发“损失耐久时”
    if (p.devices.length) {
      p.devices.slice().forEach((d) => {
        if (!d || d.dead) return;
        this.loseDeviceDur(d, this.cfg.durabilityDecayPerTurn);
      });
    }

    // 回合开始效果
    p.field.forEach((u) => {
      if (u) this.fire(u, 'onTurnStart', {});
    });

    if (this.turn >= this.cfg.drawStartFromTurn) {
      this.draw(pid, this.cfg.drawPerTurn + extraDraw, '回合开始');
    }
    // 漫无止境的八月：双方回合开始后，场上单位回牌库顶，召回弃牌区顶等量牌，再弃等量牌
    if (this.endlessAugust && this.turn <= this.endlessAugust.until) this.applyEndlessAugust(pid);
    if (p.noDrawTurns > 0) p.noDrawTurns -= 1;
  }

  applyEndlessAugust(pid) {
    const p = this.me(pid);
    const units = p.field.filter(Boolean);
    const n = units.length;
    if (!n) return;
    units.forEach((u) => {
      p.field[p.field.findIndex((x) => x === u)] = null;
      (u.equip || []).forEach((e) => this.toDiscard(pid, e.cid, '漫无止境的八月'));
      u.dead = true;
      p.deck.push(u.cardId);
    });
    for (let k = 0; k < n; k++) {
      const cid = p.discard.pop();
      if (!cid) break;
      p.hand.push({ cid, uses: 0 });
    }
    this.discardRandom(pid, n);
    this.log(`漫无止境的八月：${p.name} 场上 ${n} 个单位回到牌库顶，召回并弃掉 ${n} 张。`);
    this.recalcAll();
  }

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
        p.hand.splice(hi, 1);
        p.exile.push(cid);
        this.log(`${CARDS[cid] ? CARDS[cid].name : cid} 到点被除外。`);
      });
      p.pendingExile = [];
    }
    this.recalcAll();
    p.ap = 0;
    this.active = otherOf(pid);
    this.beginTurn();
  }

  /* ---------------- 效果执行 ---------------- */

  fire(unit, hook, ctx) {
    if (!unit || unit.dead) return;
    const def = CARDS[unit.cardId];
    const list = def && def.effects && def.effects[hook];
    if (!list) return;
    list.forEach((e) => this.applyEffect(unit.owner, unit, e, Object.assign({}, ctx || {}, { source: (ctx && ctx.source) || unit })));
  }

  resolveTargets(pid, source, target, ctx, e) {
    const me = this.me(pid);
    const foe = this.foe(pid);
    switch (target) {
      case 'self': return { units: source && !source.dead && source.uid ? [source] : [] };
      case 'chosen': return { units: ctx.chosenUnit && !ctx.chosenUnit.dead ? [ctx.chosenUnit] : [] };
      case 'attackTarget': return { units: ctx.attackTarget && !ctx.attackTarget.dead ? [ctx.attackTarget] : [] };
      case 'allEnemyUnits': return { units: foe.field.filter(Boolean) };
      case 'allAllies': return { units: me.field.filter(Boolean) };
      // 刚部署的那台装置（军警 / 白毛）
      case 'deviceDeployed': return { units: ctx.device && !ctx.device.dead ? [ctx.device] : [] };
      case 'allOwnDevices': return { units: me.devices.filter(Boolean) };
      // 己方场上除自己以外的单位（古兰吉涅尔）
      case 'allAlliesExceptSelf': return { units: me.field.filter((u) => u && u !== source) };
      // 双方场上所有单位（“场上所有单位”类效果）
      case 'allUnits': return { units: me.field.concat(foe.field).filter(Boolean) };
      // 效果来源自己左右相邻的己方单位
      case 'sourceAdjacent': {
        if (!source || !source.uid) return { units: [] };
        const idx = me.field.findIndex((u) => u === source);
        if (idx < 0) return { units: [] };
        return { units: [me.field[idx - 1], me.field[idx + 1]].filter((u) => u && u !== source) };
      }
      // 己方等级刚好等于 N 的单位（N 写在 e.level）
      case 'allyLevelExactly': return { units: me.field.filter((u) => u && u.level === (e && e.level)) };
      // 己方随机一个单位
      case 'allyRandom': {
        const list = me.field.filter(Boolean);
        return { units: list.length ? [list[Math.floor(Math.random() * list.length)]] : [] };
      }
      // 己方等级 ≥ N 的单位（N 写在 e.level）
      case 'allyLevelAtLeast': return { units: me.field.filter((u) => u && u.level >= ((e && e.level) || 4)) };
      case 'enemyUnitRandom': {
        const list = foe.field.filter(Boolean);
        return { units: list.length ? [list[Math.floor(Math.random() * list.length)]] : [] };
      }
      // 己方受伤最重的单位（回血类效果用）
      case 'allyMostWounded': {
        const list = me.field.filter(Boolean);
        if (!list.length) return { units: [] };
        const worst = list.slice().sort((a, b) => (a.hpMax - a.hp) - (b.hpMax - b.hp))[list.length - 1];
        return { units: [worst] };
      }
      // 敌方等级 ≤ N 的单位
      // 双方场上除来源以外的所有单位（本间芽衣）
      case 'allUnitsExceptSelf': return { units: me.field.concat(foe.field).filter((u) => u && u !== source) };
      // 己方场上另一个随机单位（异名类效果的近似）
      case 'allyOtherRandom': {
        const list = me.field.filter((u) => u && u !== source);
        return { units: list.length ? [list[Math.floor(Math.random() * list.length)]] : [] };
      }
      case 'enemyLevelAtMost': return { units: foe.field.filter((u) => u && u.level <= ((e && e.level) || 2)) };
      case 'enemyLevelAtLeast': return { units: foe.field.filter((u) => u && u.level >= ((e && e.level) || 4)) };
      case 'enemyHighestLevel': {
        const list = foe.field.filter(Boolean);
        if (!list.length) return { units: [] };
        const max = Math.max(...list.map((u) => u.level));
        return { units: list.filter((u) => u.level === max) };
      }
      case 'enemyPlayer': return { player: foe.id };
      case 'selfPlayer': return { player: me.id };
      default: return { units: [] };
    }
  }

  /* 条件判断：写 { cond:{...} } 的效果只在条件满足时执行 */
  checkCond(pid, source, e, ctx) {
    const c = e.cond;
    if (!c) return true;
    const p = this.me(pid);
    const all = p.field.filter(Boolean);
    if (c.sole) return this.soleAll || all.length === 1;
    if (c.notSole) return !(this.soleAll || all.length === 1);
    if (c.handAtMost != null) return this.me(pid).hand.length <= c.handAtMost;
    // 己方“其它”等级 ≥ N 的单位至少 1 张（秋山澪）
    if (c.otherLevelAtLeast != null) {
      return all.some((u) => u !== source && u.level >= c.otherLevelAtLeast);
    }
    if (c.noOtherLevelAtLeast != null) {
      return !all.some((u) => u !== source && u.level >= c.noOtherLevelAtLeast);
    }
    // 己方等级 ≥ N 的单位数量 ≥ count（平泽唯的“若其数不小于 3”）
    if (c.levelAtLeastCount) {
      const n = all.filter((u) => u.level >= (c.levelAtLeastCount.level || 3)).length;
      return n >= (c.levelAtLeastCount.count || 3);
    }
    if (c.handAtLeast != null) return this.me(pid).hand.length >= c.handAtLeast;
    if (c.minTotalUnits) {
      const total = ['P1', 'P2'].reduce((n, q) => n + this.me(q).field.filter(Boolean).length, 0);
      return total >= c.minTotalUnits;
    }
    if (c.hasEquip) {
      if (!source || !source.uid) return false;
      return (source.equip || []).length > 0;
    }
    if (c.ownAtLeast) return all.length >= c.ownAtLeast;
    if (c.hasLevelAtLeast) return all.some((u) => u.level >= c.hasLevelAtLeast);
    if (c.notHasLevelAtLeast) return !all.some((u) => u.level >= c.notHasLevelAtLeast);
    // “己方唯一最高等级”：自己等级严格高于其它己方单位
    if (c.soleHighest) {
      if (!source || !source.uid) return false;
      return all.length === 1 || all.every((u) => u === source || u.level < source.level);
    }
    if (c.cmdIndexAtLeast) return (ctx.cmdIndex || 1) >= c.cmdIndexAtLeast;
    if (c.apAtLeast) return this.me(pid).ap >= c.apAtLeast;
    if (c.notSoleHighest) {
      if (!source || !source.uid) return true;
      return !all.every((u) => u === source || u.level < source.level);
    }
    // 这次伤害是不是“己方来源”（龙宫礼奈：己方伤害才 +20/+20）
    if (c.selfDamage) {
      if (!ctx || !ctx.source || !source) return false;
      return ctx.source.owner === source.owner;
    }
    if (c.enemyHasLevelAtLeast) {
      return this.foe(pid).field.some((u) => u && u.level >= c.enemyHasLevelAtLeast);
    }
    if (c.ownFieldEmpty) return this.me(pid).field.filter(Boolean).length === 0;
    if (c.handEmpty) return this.me(pid).hand.length === 0;
    if (c.ownTurn) return this.active === pid && this.phase === 'play';
    if (c.deathrattleCountAtLeast != null) return (this.me(pid).deathrattleCount || 0) >= c.deathrattleCountAtLeast;
    return true;
  }

  applyEffect(pid, source, e, ctx) {
    ctx = ctx || {};
    const me = this.me(pid);
    const foe = this.foe(pid);
    if (!this.checkCond(pid, source, e, ctx)) return;
    // 只在第 N 次攻击时触发的效果（例如巴麻美）
    if (e.whenAttackIndex && ctx.attackIndex !== e.whenAttackIndex) return;
    const t = this.resolveTargets(pid, source, e.target, ctx, e);
    switch (e.op) {
      case 'damage': {
        // “对己方随机一个单位造成伤害”改成由玩家自己挑，避免糊里糊涂打好自己人
        if (e.target === 'allyRandom' && !ctx.impact) {
          this.needAllyDamage(pid, this.r5(e.value), (source && source.name ? source.name : '效果') + '：选择一个己方单位承受 ' + this.r5(e.value) + ' 伤害');
          break;
        }
        t.units.forEach((u) => {
          let v = e.value;
          if (e.woundedValue && u.hp < u.hpMax) v = e.woundedValue;
          if (e.soleValue && this.isSoleOnField(u)) v = e.soleValue;
          // 冲击加成：己方光环（如“己方冲击伤害+10”）与“压制单位受冲击伤害+100%”
          if (ctx.impact && e.target === 'attackTarget') {
            v = (Number(v) || 0) + (ctx.impactBonus || 0);
            if (ctx.impactMult && ctx.impactMult !== 1) v = v * ctx.impactMult;
          }
          // 己方装置造成的伤害 +N（柴郡猫）
          if (ctx.source && ctx.source.kw && ctx.source.kw.device) v = Number(v) + this.deviceDamageBonus(pid);
          this.damageUnit(u, v, { ignoreDefense: true, defer: true, command: !!ctx.command });
        });
        this.sweepDead();
        break;
      }
      case 'damagePlayer': {
        if (e.target === 'enemyPlayer') this.damagePlayer(otherOf(pid), e.value, source);
        else this.damagePlayer(pid, e.value, source);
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
        t.units.forEach((u) => {
          if (e.atk) { u.atkMod += this.r5(e.atk); this.log(`${u.name} 永久攻击 +${e.atk}`); }
          if (e.hp) { u.hpMod += e.hp; this.log(`${u.name} 永久血量 +${e.hp}`); }
          if (e.level) { u.level = e.level > 0 ? e.level : u.level + e.level; }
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
      // 随机弃牌，但弃掉的牌进阵亡区（“加入墓地”）
      case 'discardToGrave': {
        const p = this.me(pid);
        for (let k = 0; k < (e.value || 1); k++) {
          if (!p.hand.length) break;
          const i = Math.floor(Math.random() * p.hand.length);
          const card = p.hand.splice(i, 1)[0];
          p.grave.push(card.cid);
          this.log(`${p.name} 将 ${CARDS[card.cid].name} 放入阵亡区。`);
        }
        break;
      }
      case 'gainAp': {
        this.me(pid).ap += Number(e.value) || 0;
        if (e.debt) this.me(pid).apDebt += Number(e.debt);
        break;
      }
      case 'stun': {
        const n = e.value || 1;
        t.units.forEach((u) => {
          u.stunned = true;
          u.stunTurns = Math.max(u.stunTurns || 0, n);
          this.log(`${u.name} 被眩晕 ${n} 回合。`);
        });
        break;
      }
      // 眩晕敌方等级 ≤ N 的单位
      case 'stunEnemyAtMost': {
        this.foe(pid).field.forEach((u) => {
          if (u && u.level <= (e.maxLevel || 2) && !(u.kw && u.kw.immuneStun)) {
            u.stunned = true;
            u.stunTurns = Math.max(u.stunTurns || 0, e.value || 1);
            this.log(`${u.name} 被眩晕。`);
          }
        });
        break;
      }
      // 压制：加攻击消耗，2 层不能攻击
      case 'suppress': {
        t.units.forEach((u) => {
          if (u.kw && u.kw.unsuppressible) { this.log(`${u.name} 无法被压制。`); return; }
          u.suppress = Math.min(2, (u.suppress || 0) + (e.value || 1));
          u.suppressTurns = 1;
          this.log(`${u.name} 被压制 ${u.suppress} 层。`);
        });
        break;
      }
      case 'bounce': {
        t.units.forEach((u) => {
          const p = this.me(u.owner);
          const idx = p.field.findIndex((x) => x && x.uid === u.uid);
          if (idx >= 0) {
            p.field[idx] = null;
            p.hand.push({ cid: u.cardId, uses: 0 });
            u.dead = true;
            this.log(`${u.name} 被返回手牌。`);
            this.recalcAll();
          }
        });
        break;
      }
      // 返回手牌 + 对手弃掉等于它等级的牌
      case 'bounceAndDiscard': {
        t.units.forEach((u) => {
          const owner = u.owner;
          const lv = u.level;
          const p = this.me(owner);
          const idx = p.field.findIndex((x) => x && x.uid === u.uid);
          if (idx < 0) return;
          p.field[idx] = null;
          p.hand.push({ cid: u.cardId, uses: 0 });
          u.dead = true;
          this.log(`${u.name} 被返回手牌。`);
          this.discardRandom(owner, lv, '被返回手牌');
          this.recalcAll();
        });
        break;
      }
      case 'discardOpponent': this.discardRandom(otherOf(pid), e.value, '指令'); break;
      case 'destroy': {
        t.units.forEach((u) => this.killUnit(u, true));
        break;
      }
      // 除外：下个回合开始时回到原槽位（结城友奈）
      case 'exileReturn': {
        let target = t.units[0];
        if (!target) {
          const list = this.foe(pid).field.filter(Boolean);
          target = list.length ? list[Math.floor(Math.random() * list.length)] : null;
        }
        if (!target) break;
        const fp = this.me(target.owner);
        const slot = fp.field.findIndex((x) => x === target);
        if (slot < 0) break;
        fp.field[slot] = null;
        target.dead = true;
        this.returns = this.returns || [];
        this.returns.push({ owner: target.owner, cid: target.cardId, slot, turn: this.turn + 1, stun: target.level >= 4 });
        this.log(`${target.name} 被除外，将在其主人下个回合开始时返回。`);
        this.recalcAll();
        break;
      }
      // 生成一张衍生物到手牌（慈）
      case 'addToken': {
        for (let k = 0; k < (e.value || 1); k++) {
          this.me(pid).hand.push({ cid: e.cid, uses: 0 });
        }
        this.log(`${this.me(pid).name} 获得 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}。`);
        break;
      }
      // 本回合与下回合所有单位都视为“唯一单位”
      case 'soleAll': {
        this.soleAll = true;
        this.soleAllUntil = this.turn + 1;
        break;
      }
      // 双方场上所有单位进弃牌区，各自抽等于“自己失去数量”的牌（魔女之夜）
      case 'clearFieldDraw': {
        ['P1', 'P2'].forEach((q) => {
          const qp = this.me(q);
          const n = qp.field.filter(Boolean).length;
          qp.field.forEach((u) => {
            if (u) {
              qp.discard.push(u.cardId);
              u.dead = true;
              this.fireCard(q, u.cardId, 'onDiscard');
            }
          });
          qp.field = new Array(Math.max(this.cfg.fieldSlots, qp.field.length)).fill(null);
          this.log(`${qp.name} 场上 ${n} 个单位进入弃牌区。`);
          if (n) this.draw(q, n, '魔女之夜');
        });
        this.recalcAll();
        break;
      }
      // 立即攻击一次，回合结束阵亡（碎裂）
      case 'doomedAttack': {
        t.units.forEach((u) => {
          u.tapped = false;
          u.sick = false;
          u.attacksLeft = 1;
          u.doomed = true;
          this.log(`${u.name} 获得一次额外攻击，本回合结束时阵亡。`);
        });
        break;
      }
      // 把对手 1 张手牌放回其牌库底（见闻色）
      case 'handToDeckBottom': {
        const fp = this.foe(pid);
        if (!fp.hand.length) break;
        const i = Math.floor(Math.random() * fp.hand.length);
        const card = fp.hand.splice(i, 1)[0];
        fp.deck.unshift(card.cid);
        this.log(`${fp.name} 的 1 张手牌被放回牌库底（${CARDS[card.cid].name}）。`);
        break;
      }
      // 下回合额外获得行动点（下北泽的暑假）
      case 'nextTurnAp': {
        const p = this.me(pid);
        p.nextAp = (p.nextAp || 0) + (Number(e.value) || 0);
        break;
      }
      // 压制双方场上等级最高的单位（完全压制）
      case 'suppressAllHighest': {
        ['P1', 'P2'].forEach((q) => {
          const list = this.me(q).field.filter(Boolean);
          if (!list.length) return;
          const maxLv = Math.max(...list.map((u) => u.level));
          list.filter((u) => u.level === maxLv).forEach((u) => {
            if (u.kw && u.kw.unsuppressible) return;
            u.suppress = 2;
            u.suppressTurns = 2;
            this.log(`${u.name} 被完全压制。`);
          });
        });
        break;
      }
      // 本回合 Ⅱ 级单位部署/攻击不消耗行动点（贝斯笑话）
      case 'freeLevel2': {
        this.freeLevel2 = true;
        this.log('本回合 Ⅱ 级单位的部署与攻击不消耗行动点。');
        break;
      }
      // 压制对方血最少的单位，若它比源头血少则再压制一个（虹夏）
      case 'suppressWeak': {
        const list = this.foe(pid).field.filter(Boolean).sort((a, b) => a.hp - b.hp);
        if (!list.length) break;
        const one = list[0];
        if (!(one.kw && one.kw.unsuppressible)) {
          one.suppress = Math.min(2, (one.suppress || 0) + 1);
          one.suppressTurns = 1;
          this.log(`${one.name} 被压制。`);
        }
        const selfHp = source && source.uid ? source.hp : 999;
        const inspector = source && source.uid ? source : null;
        if (one.hp < selfHp && list[1] && !(list[1].kw && list[1].kw.unsuppressible)) {
          list[1].suppress = Math.min(2, (list[1].suppress || 0) + 1);
          list[1].suppressTurns = 1;
          this.log(`${list[1].name} 血量更低，再被压制。`);
        }
        if (inspector) { /* 仅为可读性 */ }
        break;
      }
      // 消灭对方 1 个等级 ≤ N 的单位（东乡美森）
      case 'destroyLowEnemy': {
        const list = this.foe(pid).field.filter((u) => u && u.level <= (e.maxLevel || 2));
        if (!list.length) { this.log('敌方没有符合条件的单位。'); break; }
        const one = list[Math.floor(Math.random() * list.length)];
        this.log(`${one.name} 被消灭。`);
        this.killUnit(one, true);
        break;
      }
      // 眩晕敌方全体
      case 'stunEnemyAll': {
        this.foe(pid).field.forEach((u) => {
          if (!u || (u.kw && u.kw.immuneStun)) return;
          u.stunned = true;
          u.stunTurns = Math.max(u.stunTurns || 0, e.value || 1);
          this.log(`${u.name} 被眩晕 ${e.value || 1} 回合。`);
        });
        break;
      }
      // 加耐久
      case 'durPlus': {
        t.units.forEach((u) => { u.dur += Number(e.value) || 0; this.log(`${u.name} 耐久 +${e.value}`); });
        break;
      }
      // 自己眩晕（广井菊里：攻击后眩晕自身）
      case 'stunSelf': {
        t.units.forEach((u) => {
          u.stunned = true;
          u.stunTurns = Math.max(u.stunTurns || 0, e.value || 1);
          this.log(`${u.name} 攻击后眩晕自身。`);
        });
        break;
      }
      // 按目标等级给玩家回血（碎裂）
      case 'healPlayerByLevel': {
        const p = this.me(pid);
        const total = t.units.reduce((n, u) => n + (u.level || 0), 0) * (e.value || 1);
        if (total > 0) {
          p.life += total;
          this.log(`${p.name} 回复 ${total} 点生命，现有 ${p.life}。`);
        }
        break;
      }
      // 给关键词加数值（防御 +10、反击 +20 这类），可叠加
      case 'kwAdd': {
        t.units.forEach((u) => {
          u.kw[e.key] = (Number(u.kw[e.key]) || 0) + (Number(e.value) || 0);
        });
        this.recalcAll();
        this.log(`${e.key === 'defense' ? '防御' : (e.key === 'counter' ? '反击' : e.key)} ${e.value >= 0 ? '+' : ''}${e.value}。`);
        break;
      }
      // 耐久 -N（归零按凋亡规则进阵亡区/弃牌区）
      case 'durMinus': {
        t.units.forEach((u) => {
          u.dur -= Number(e.value) || 1;
          this.log(`${u.name} 耐久 -${e.value || 1}（剩 ${u.dur}）。`);
          if (u.dur <= 0) this.killUnit(u, !!u.kw.wither);
        });
        break;
      }
      // 随机一个敌方单位耐久 -1，并压制它左右相邻的敌方单位
      case 'drainSuppressAdjacent': {
        const fp = this.foe(pid);
        const list = fp.field.filter(Boolean);
        if (!list.length) { this.log('敌方场上没有单位。'); break; }
        const one = list[Math.floor(Math.random() * list.length)];
        const idx = fp.field.findIndex((u) => u === one);
        one.dur -= 1;
        this.log(`${one.name} 耐久 -1（剩 ${one.dur}）。`);
        if (one.dur <= 0) this.killUnit(one, !!one.kw.wither);
        [fp.field[idx - 1], fp.field[idx + 1]].filter((u) => u && !u.dead).forEach((u) => {
          if (u.kw && u.kw.unsuppressible) return;
          u.suppress = Math.min(2, (u.suppress || 0) + 1);
          u.suppressTurns = 1;
          this.log(`${u.name} 的相邻单位被压制。`);
        });
        break;
      }
      // 从墓地/弃牌区召回（默认回手牌）
      case 'recall': {
        const p = this.me(pid);
        const zone = e.from === 'discard' ? p.discard : p.grave;
        const pool = [];
        zone.forEach((cid, i) => {
          const d = CARDS[cid];
          if (!d || d.type !== 'unit') return;
          if (e.levelMax && d.level > e.levelMax) return;
          pool.push({ cid, i });
        });
        if (!pool.length) { this.log('没有可以召回的卡牌。'); break; }
        for (let k = 0; k < (e.value || 1) && pool.length; k++) {
          const pick = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
          const at = zone.indexOf(pick.cid);
          if (at < 0) continue;
          zone.splice(at, 1);
          p.hand.push({ cid: pick.cid, uses: 0 });
          this.log(`${p.name} 从${e.from === 'discard' ? '弃牌区' : '阵亡区'}召回 ${CARDS[pick.cid].name}。`);
        }
        break;
      }
      // 把指定卡放到某个区域（手牌/弃牌区/阵亡区/牌库顶）
      case 'addCard': {
        const sides = e.side === 'both' ? ['P1', 'P2'] : (e.side === 'foe' ? [otherOf(pid)] : [pid]);
        sides.forEach((q) => {
          const qp = this.me(q);
          for (let k = 0; k < (e.value || 1); k++) {
            if (e.to === 'discard') qp.discard.push(e.cid);
            else if (e.to === 'grave') qp.grave.push(e.cid);
            else if (e.to === 'deckTop') qp.deck.push(e.cid);
            else {
              // 手牌上限（茶：手牌最多 1 张）
              if (e.cap && qp.hand.filter((h) => h.cid === e.cid).length >= e.cap) {
                this.log(`${qp.name} 手牌里已有 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}，不再增加。`);
                continue;
              }
              qp.hand.push({ cid: e.cid, uses: 0 });
            }
          }
          this.log(`${qp.name} 获得 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}（${e.to === 'discard' ? '弃牌区' : e.to === 'grave' ? '阵亡区' : e.to === 'deckTop' ? '牌库顶' : '手牌'}）。`);
        });
        break;
      }
      // 对手随机弃 N 张，进阵亡区
      case 'discardToGraveFoe': {
        const fp = this.foe(pid);
        for (let k = 0; k < (e.value || 1); k++) {
          if (!fp.hand.length) break;
          const i = Math.floor(Math.random() * fp.hand.length);
          const card = fp.hand.splice(i, 1)[0];
          fp.grave.push(card.cid);
          this.log(`${fp.name} 将 ${CARDS[card.cid].name} 放入阵亡区。`);
        }
        break;
      }
      // 双方各抽 N 张
      case 'drawBoth': {
        this.draw(pid, e.value || 1, '效果');
        this.draw(otherOf(pid), e.value || 1, '效果');
        break;
      }
      // 随机弹回 1 个敌方单位，其主人抽 N 张
      case 'bounceEnemyDraw': {
        const fp = this.foe(pid);
        const list = fp.field.filter(Boolean);
        if (!list.length) { this.log('敌方场上没有单位。'); break; }
        const one = list[Math.floor(Math.random() * list.length)];
        const idx = fp.field.findIndex((u) => u === one);
        fp.field[idx] = null;
        fp.hand.push({ cid: one.cardId, uses: 0 });
        one.dead = true;
        this.log(`${one.name} 被返回手牌，${fp.name} 抽 ${e.value || 2} 张。`);
        this.draw(fp.id, e.value || 2, '单位被返回');
        this.recalcAll();
        break;
      }
      // 场上等级总和更低的一方失去生命
      case 'lowerFieldLevelLoseLife': {
        const sum = (q) => this.me(q).field.filter(Boolean).reduce((n, u) => n + u.level, 0);
        const a = sum('P1');
        const b = sum('P2');
        if (a === b) { this.log('双方场上等级总和相同，不结算。'); break; }
        const lose = a < b ? 'P1' : 'P2';
        this.damagePlayer(lose, e.value || 1, source);
        break;
      }
      // 消灭所有被压制/遏制的单位（默认双方）
      case 'destroySuppressed': {
        ['P1', 'P2'].forEach((q) => {
          this.me(q).field.filter(Boolean).forEach((u) => {
            if ((u.suppress || 0) > 0) this.killUnit(u, true);
          });
        });
        break;
      }
      // 除外 N 张手牌，抽 N 张，获得等于其等级之和的行动点
      case 'exileHandDrawAp': {
        const p = this.me(pid);
        let lv = 0;
        for (let k = 0; k < (e.value || 2); k++) {
          if (!p.hand.length) break;
          const i = Math.floor(Math.random() * p.hand.length);
          const card = p.hand.splice(i, 1)[0];
          p.exile.push(card.cid);
          lv += CARDS[card.cid].level || 0;
          this.fireCard(pid, card.cid, 'onExile');
          this.log(`${p.name} 除外 ${CARDS[card.cid].name}。`);
        }
        this.draw(pid, e.value || 2, '效果');
        if (lv > 0) {
          p.ap += lv;
          this.log(`${p.name} 获得 ${lv} 点行动点。`);
        }
        break;
      }
      // 攻击力 += 自身反击 + 防御（不登校）
      case 'atkFromCounterDefense': {
        t.units.forEach((u) => {
          const add = (u.kw.counter || 0) + (u.kw.defense || 0);
          if (add > 0) {
            u.atkMod += this.r5(add);
            this.log(`${u.name} 获得相当于反击+防御的 ${this.r5(add)} 攻击。`);
          }
        });
        this.recalcAll();
        break;
      }
      // 恢复冲击与攻击次数
      case 'resetImpact': {
        t.units.forEach((u) => {
          u.impactUsed = false;
          u.attacksLeft = u.maxAttacks;
          u.tapped = false;
          this.log(`${u.name} 的攻击次数与冲击已恢复。`);
        });
        break;
      }
      // 双方各将 N 张手牌放入阵亡区，再各抽 N 张
      case 'millBothDrawBoth': {
        const n = e.value || 1;
        ['P1', 'P2'].forEach((q) => {
          const qp = this.me(q);
          for (let k = 0; k < n; k++) {
            if (!qp.hand.length) break;
            const i = Math.floor(Math.random() * qp.hand.length);
            const card = qp.hand.splice(i, 1)[0];
            qp.grave.push(card.cid);
            this.fireCard(q, card.cid, 'onGrave');
          }
          this.log(`${qp.name} 将 ${n} 张手牌放入阵亡区。`);
          this.draw(q, n, '效果');
        });
        break;
      }
      // 完全遏制（压制 2 层）双方场上等级最低的单位（暴走）
      case 'suppressAllLowest': {
        ['P1', 'P2'].forEach((q) => {
          const list = this.me(q).field.filter(Boolean);
          if (!list.length) return;
          const minLv = Math.min(...list.map((u) => u.level));
          list.filter((u) => u.level === minLv).forEach((u) => {
            if (u.kw && u.kw.unsuppressible) return;
            u.suppress = 2;
            u.suppressTurns = 2;
            this.log(`${u.name} 被完全遏制。`);
          });
        });
        break;
      }
      // 从几张候选里随机拿 1 张入手牌（暴走：狂岩射手 或 由宇）
      case 'addOneOf': {
        const p = this.me(pid);
        const pool = (e.cids || []).filter((cid) => {
          if (!e.cap) return true;
          return p.hand.filter((h) => h.cid === cid).length < e.cap;
        });
        if (!pool.length) { this.log('没有可加入手牌的卡。'); break; }
        const cid = pool[Math.floor(Math.random() * pool.length)];
        p.hand.push({ cid, uses: 0 });
        this.log(`${p.name} 将 ${CARDS[cid] ? CARDS[cid].name : cid} 加入手牌。`);
        break;
      }
      // 从阵亡区把单位当装备挂到一张高等级单位身上，并修复它（小小鸟）
      case 'equipFromGrave': {
        const target = t.units.find((u) => u.level >= (e.minLevel || 4));
        if (!target) { this.log('没有等级足够的单位可以装备。'); break; }
        const p = this.me(target.owner);
        const pool = p.grave.filter((cid) => CARDS[cid] && CARDS[cid].type === 'unit');
        if (!pool.length) { this.log('阵亡区没有单位。'); break; }
        let n = 0;
        for (let k = 0; k < (e.value || 2) && pool.length; k++) {
          const cid = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
          const gi = p.grave.indexOf(cid);
          if (gi < 0) continue;
          p.grave.splice(gi, 1);
          const d = CARDS[cid];
          target.equip.push({ cid, atk: d.atk || 0, hp: d.hp || 0, level: d.level });
          n += 1;
          this.log(`${d.name} 作为装备挂到 ${target.name} 上（攻 +${d.atk || 0}）。`);
        }
        target.dmg = 0;
        this.recalcAll();
        this.log(`${target.name} 被修复${n ? '，并继承 ' + n + ' 张装备' : ''}。`);
        break;
      }
      // 遏制 1 张敌方单位，若没有则敌方弃 1 张（黑金锯手）
      case 'suppressOrDiscardFoe': {
        const list = this.foe(pid).field.filter((u) => u && !(u.kw && u.kw.unsuppressible));
        if (!list.length) {
          this.log('敌方没有可遏制的单位，改为弃牌。');
          this.discardRandom(otherOf(pid), e.value || 1);
          break;
        }
        const one = list[Math.floor(Math.random() * list.length)];
        one.suppress = Math.min(2, (one.suppress || 0) + 1);
        one.suppressTurns = 1;
        this.log(`${one.name} 被遏制 ${one.suppress} 层。`);
        break;
      }
      // 对己方随机单位造成伤害，若没有单位则失去 1 点生命（御灶神）
      case 'damageOrLoseLife': {
        const list = this.me(pid).field.filter(Boolean);
        if (list.length) {
          this.needAllyDamage(pid, e.value || 20, '御灶神：选择一个己方单位承受 ' + (e.value || 20) + ' 伤害');
          this.sweepDead();
        } else {
          this.damagePlayer(pid, 1, source);
        }
        break;
      }
      // 给“刚部署的那个单位”加成（小佐和）
      case 'buffDeployed': {
        const u = ctx && ctx.deployed;
        if (!u || u.dead) break;
        if (e.atk) { u.atkMod += this.r5(e.atk); this.log(`${u.name} 部署后攻击 +${e.atk}`); }
        if (e.hp) { u.hpMod += e.hp; this.log(`${u.name} 部署后血量 +${e.hp}`); }
        this.recalcAll();
        break;
      }
      // 结束回合由 doCommand 统一处理（避免效果中直接换人）
      case 'endTurn': break;
      // 双方各随机弃 N 张（北条沙都子）
      case 'discardBoth': {
        const n = e.value || 1;
        this.discardRandom(pid, n);
        this.discardRandom(otherOf(pid), n);
        break;
      }
      // 弃掉某一方/双方手里所有指定卡（御灶神）
      case 'purgeNamed': {
        const sides = e.side === 'both' ? ['P1', 'P2'] : [e.side === 'foe' ? otherOf(pid) : pid];
        sides.forEach((q) => {
          const qp = this.me(q);
          let n = 0;
          for (let i = qp.hand.length - 1; i >= 0; i--) {
            if (qp.hand[i].cid !== e.cid) continue;
            qp.hand.splice(i, 1);
            qp.discard.push(e.cid);
            n += 1;
            this.fireCard(q, e.cid, 'onDiscard');
            this.notifyDiscard(q);
          }
          this.log(`${qp.name} 弃掉 ${n} 张 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}。`);
        });
        break;
      }
      // 雏见泽症候群：双方弃掉所有御灶神，每弃 1 张其主人吃 20 伤害（没有单位就掉 1 血）
      case 'feast': {
        ['P1', 'P2'].forEach((q) => {
          const qp = this.me(q);
          let n = 0;
          for (let i = qp.hand.length - 1; i >= 0; i--) {
            if (qp.hand[i].cid !== e.cid) continue;
            qp.hand.splice(i, 1);
            qp.discard.push(e.cid);
            n += 1;
            this.fireCard(q, e.cid, 'onDiscard');
            this.notifyDiscard(q);
          }
          for (let k = 0; k < n; k++) {
            const list = qp.field.filter(Boolean);
            if (list.length) {
              const one = list[Math.floor(Math.random() * list.length)];
              this.damageUnit(one, e.value || 20, { defer: true });
            } else {
              this.damagePlayer(q, 1, source);
            }
          }
          this.log(`${qp.name} 弃掉 ${n} 张 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}，结算 ${n} 次。`);
        });
        this.sweepDead();
        this.recalcAll();
        break;
      }
      // 对目标造成伤害，并压制它左右相邻的单位（惩罚）
      case 'damageAndSuppressAdjacent': {
        t.units.forEach((u) => {
          this.damageUnit(u, e.value || 50, { defer: true });
          const p = this.me(u.owner);
          const idx = p.field.findIndex((x) => x === u);
          [p.field[idx - 1], p.field[idx + 1]].forEach((nb) => {
            if (!nb || nb.dead || (nb.kw && nb.kw.unsuppressible)) return;
            nb.suppress = Math.min(2, (nb.suppress || 0) + 1);
            nb.suppressTurns = 1;
            this.log(`${nb.name} 被压制 ${nb.suppress} 层。`);
          });
        });
        break;
      }
      // 压制所有攻击力低于来源的敌方单位（秋山澪）
      case 'suppressLowerAtk': {
        const base = source && source.uid ? source.atk : 0;
        this.foe(pid).field.filter(Boolean).forEach((u) => {
          if (u.atk >= base || (u.kw && u.kw.unsuppressible)) return;
          u.suppress = Math.min(2, (u.suppress || 0) + 1);
          u.suppressTurns = 1;
          this.log(`${u.name} 攻击低于 ${source ? source.name : '来源'}，被压制 ${u.suppress} 层。`);
        });
        break;
      }
      // 按己方场上“等级 ≥ N 的单位数”给目标乘算加成（平泽唯 / K-ON）
      case 'scaledBuff': {
        const n = this.me(pid).field.filter((u) => u && u.level >= (e.minLevel || 3) && !(e.excludeSelf && u === source)).length;
        if (!n) { this.log('没有满足等级条件的己方单位，加成不结算。'); break; }
        const add = (e.value || 10) * n;
        t.units.forEach((u) => { u.atkMod += add; u.hpMod += add; });
        this.recalcAll();
        this.log(`己方有 ${n} 张 ${e.minLevel || 3} 级及以上单位，${t.units.length} 个单位 +${add}/+${add}。`);
        break;
      }
      // 按“等级 ≥ N 的单位数”抽牌（律）
      case 'scaledDraw': {
        const n = this.me(pid).field.filter((u) => u && u.level >= (e.minLevel || 3) && !(e.excludeSelf && u === source)).length;
        if (!n) { this.log('没有满足等级条件的己方单位，不抽牌。'); break; }
        this.draw(pid, n * (e.per || 2), '效果');
        break;
      }
      // 之后部署的己方单位获得临时加成（滑滑蛋）
      case 'deployBuff': {
        const p = this.me(pid);
        p.deployBuff = { atk: e.atk || 20, hp: e.hp || 20, left: e.turns || 2 };
        this.log(`${p.name} 之后部署的单位 +${e.atk || 20}/+${e.hp || 20}（持续 ${e.turns || 2} 个己方回合）。`);
        break;
      }
      // 把指定卡洗进牌库（园崎诗音把魅音洗回牌库）
      // 若对方场上没有单位，对方失去生命（蠕动潜行而来）
      case 'damagePlayerIfEmpty': {
        const foe = this.foe(pid);
        if (!foe.field.some(Boolean)) this.damagePlayer(foe.id, e.value || 5, source);
        break;
      }
      // 眩晕双方等级 ≥ N 的单位（冬之钟）
      case 'stunLevelAtLeast': {
        ['P1', 'P2'].forEach((q) => {
          this.me(q).field.forEach((u) => {
            if (u && u.level >= (e.level || 3) && !(u.kw && u.kw.immuneStun)) {
              u.stunned = true;
              u.stunTurns = Math.max(u.stunTurns || 0, e.value || 1);
              this.log(`${u.name} 被眩晕 ${e.value || 1} 回合。`);
            }
          });
        });
        break;
      }
      // 直接生成 1 张单位/装置并放上场（怀表、星空、红之惨剧）
      case 'deployToken': {
        const d = CARDS[e.cid];
        if (!d) { this.log('未知的衍生物：' + e.cid); break; }
        const p = this.me(pid);
        const u = this.makeUnit(e.cid, pid);
        if (d.kw && d.kw.device) {
          p.devices.push(u);
          this.recalcAll();
          this.log(`${p.name} 部署装置 ${d.name}（不占部署槽）。`);
          this.fire(u, 'onDeploy', {});
          this.afterDeviceDeploy(pid, u);
        } else {
          const slot = p.field.findIndex((x) => !x);
          if (slot < 0) { this.log('没有空部署槽，衍生物无法部署。'); break; }
          p.field[slot] = u;
          this.recalcAll();
          this.log(`${p.name} 部署 ${d.name} 到第 ${slot + 1} 槽。`);
          this.fire(u, 'onDeploy', {});
        }
        break;
      }
      // 装置加攻/加血（军警、白毛）
      case 'buffDevices': {
        const p = this.me(pid);
        p.devices.forEach((d) => {
          if (!d || d.dead) return;
          d.atk = (d.atk || 0) + this.r5(e.atk || 0);
          d.hpMax = (d.hpMax || 0) + (e.hp || 0);
          d.hp = d.hpMax - (d.dmg || 0);
        });
        this.log('装置获得 +' + (e.atk || 0) + '/+' + (e.hp || 0) + '。');
        break;
      }
      // 从弃牌区召回指定装置（玛秋、发狂）
      case 'recallDevice': {
        const p = this.me(pid);
        let n = e.value || 1;
        for (let k = 0; k < n; k++) {
          const idx = p.discard.lastIndexOf(e.cid);
          if (idx < 0) break;
          p.discard.splice(idx, 1);
          p.hand.push({ cid: e.cid, uses: 0 });
          this.log(`${p.name} 从弃牌区召回 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}。`);
        }
        break;
      }
      // 除外手里 1 张装置并抽牌（首席哥）
      case 'exileHandDevice': {
        const p = this.me(pid);
        const idx = p.hand.findIndex((h) => CARDS[h.cid] && CARDS[h.cid].kw && CARDS[h.cid].kw.device);
        if (idx < 0) { this.log('手里没有装置可以除外。'); break; }
        const cid = p.hand.splice(idx, 1)[0].cid;
        p.exile.push(cid);
        this.log(`${p.name} 除外手牌中的 ${CARDS[cid].name}。`);
        this.draw(pid, e.value || 2, '首席哥');
        break;
      }
      // 装备场上 1 张单位的攻击与血量（紫毛、玛秋）
      case 'equipStats': {
        const me = this.me(pid);
        const pools = [];
        if (e.any) {
          me.field.concat(this.foe(pid).field).forEach((u) => {
            if (u && !u.dead && u !== source) pools.push(u);
          });
        } else {
          me.field.concat(this.foe(pid).field).forEach((u) => {
            if (u && !u.dead && u !== source && u.level <= (e.maxLevel || 3)) pools.push(u);
          });
        }
        if (!pools.length) { this.log('场上没有可以装备的单位。'); break; }
        const pick = pools.reduce((a, b) => (b.atk > a.atk ? b : a), pools[0]);
        const entry = { cid: pick.cardId, atk: pick.atk || 0, hp: pick.hp || 0, level: pick.level };
        source.equip.push(entry);
        if (pick.owner === pid) {
          if (e.allyAtk) source.atkMod += this.r5(e.allyAtk);
          if (e.allyHp) source.hpMod += e.allyHp;
          if (e.draw) this.draw(pid, e.draw, pick.name);
          this.log(`${source.name} 装备了己方 ${pick.name} 的攻击与血量。`);
        } else {
          this.log(`${source.name} 装备了 ${pick.name} 的攻击与血量。`);
        }
        if (e.inherit && pick.equip && pick.equip.length) {
          pick.equip.forEach((eq) => source.equip.push(eq));
        }
        this.recalcAll();
        break;
      }
      // 装备场上所有单位的血量（沙仑玫瑰）
      case 'equipSumHp': {
        const all = this.me(pid).field.concat(this.foe(pid).field).filter(Boolean);
        const sum = all.reduce((n, u) => n + Math.max(0, u.hp || 0), 0);
        t.units.forEach((u) => {
          u.equip.push({ cid: 'x_gqux_ct1', atk: 0, hp: sum });
          this.log(`${u.name} 装备了场上所有单位的血量（+${sum} 血）。`);
        });
        this.recalcAll();
        break;
      }
      // 己方场上每有 1 台装置就 +X/+X（小红帽）
      case 'buffPerDevice': {
        const n = this.me(pid).devices.length;
        t.units.forEach((u) => {
          if (!n) return;
          u.atkMod += this.r5((e.atk || 0) * n);
          u.hpMod += (e.hp || 0) * n;
          this.log(`${u.name} 因 ${n} 台装置获得 +${(e.atk || 0) * n}/+${(e.hp || 0) * n}。`);
        });
        this.recalcAll();
        break;
      }
      // 永久减攻（古兰吉涅尔、发狂）
      case 'debuff': {
        t.units.forEach((u) => {
          if (e.atk) { u.atkMod += Number(e.atk) || 0; this.log(`${u.name} 攻击 ${e.atk}。`); }
          if (e.hp) { u.hpMod += Number(e.hp) || 0; }
        });
        this.recalcAll();
        break;
      }
      /* ================= 第三批之后的通用动作 ================= */
      // 对除来源外的所有单位造成伤害（本间芽衣）
      case 'damageAllOther': {
        me.field.concat(foe.field).filter((u) => u && u !== source).forEach((u) => {
          this.damageUnit(u, e.value || 10, { ignoreDefense: true, defer: true, source });
        });
        this.sweepDead();
        break;
      }
      case 'damageAllUnits': {
        me.field.concat(foe.field).filter(Boolean).forEach((u) => {
          this.damageUnit(u, e.value || 20, { ignoreDefense: true, defer: true, source });
        });
        this.sweepDead();
        break;
      }
      // 除外弃牌区顶 N 张，并按被除外牌的等级把“妄想”加入手牌（中二病）
      case 'exileTopDiscard': {
        const p = this.me(pid);
        let n = e.value || 1;
        for (let k = 0; k < n; k++) {
          const cid = p.discard.pop();
          if (!cid) break;
          p.exile.push(cid);
          this.log(`${p.name} 除外弃牌区顶的 ${CARDS[cid] ? CARDS[cid].name : cid}。`);
          this.fireCard(pid, cid, 'onExile');
          if (e.vision) {
            const lv = (CARDS[cid] && CARDS[cid].level) || 1;
            for (let i = 0; i < lv; i++) p.hand.push({ cid: e.vision, uses: 0 });
            this.log(`按等级 ${lv} 加入 ${lv} 张“妄想”。`);
          }
        }
        this.notifyOwnExile(pid, null);
        break;
      }
      // 放逐 1 张敌方场上单位
      case 'exileRandomEnemyUnit': {
        const list = this.foe(pid).field.filter((u) => u && !(u.kw && u.kw.noExile));
        if (!list.length) { this.log('敌方没有可以被除外的单位。'); break; }
        this.exileUnit(list[Math.floor(Math.random() * list.length)], e.returnTurn ? { returnTurn: this.turn + e.returnTurn } : {});
        break;
      }
      case 'exileAllEnemy': {
        this.foe(pid).field.filter(Boolean).forEach((u) => {
          if (!(u.kw && u.kw.noExile)) this.exileUnit(u);
        });
        break;
      }
      // 放逐场上或手牌中的 1 张单位（先敌方场上，其次敌方手牌）
      case 'exileAnyUnit': {
        const list = this.foe(pid).field.filter((u) => u && !(u.kw && u.kw.noExile));
        if (list.length) {
          this.exileUnit(list[Math.floor(Math.random() * list.length)]);
          break;
        }
        const fp = this.foe(pid);
        const idx = fp.hand.findIndex((h) => CARDS[h.cid] && CARDS[h.cid].type === 'unit');
        if (idx >= 0) {
          const cid = fp.hand.splice(idx, 1)[0].cid;
          fp.exile.push(cid);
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
        const foeList = this.foe(pid).field.filter((u) => u && u.level <= maxLv);
        const ownList = me.field.filter((u) => u && u !== source && u.level <= maxLv);
        let target = null;
        let own = false;
        if (foeList.length) target = foeList[Math.floor(Math.random() * foeList.length)];
        else if (ownList.length) { target = ownList[Math.floor(Math.random() * ownList.length)]; own = true; }
        if (!target) { this.log('没有可以返回的单位。'); break; }
        this.bounceUnit(target, this.ownHasKw(pid, 'bounceToDeck'));
        if (own && source && !source.dead) {
          if (e.allyAtk) source.atkMod += this.r5(e.allyAtk);
          if (e.allyHp) source.hpMod += e.allyHp;
          if (e.allySwift) source.kw.swift = true;
          if (e.draw) this.draw(pid, e.draw, '效果');
          this.recalcAll();
        }
        break;
      }
      // 返回场上所有等级 ≤ N 的单位，每返回 1 张给随机己方单位 +10/+10
      case 'bounceAllAtMost': {
        const maxLv = e.maxLevel || 3;
        const list = ['P1', 'P2'].reduce((arr, q) => arr.concat(this.me(q).field.filter((u) => u && u.level <= maxLv)), []);
        const toDeck = this.ownHasKw(pid, 'bounceToDeck');
        list.forEach((u) => {
          if (this.bounceUnit(u, toDeck)) {
            const allies = me.field.filter(Boolean);
            if (allies.length) {
              const pick = allies[Math.floor(Math.random() * allies.length)];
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
        const pick = list[Math.floor(Math.random() * list.length)];
        this.bounceUnit(pick, this.ownHasKw(pid, 'bounceToDeck'));
        me.ap += 1;
        me.nextDeploySwift = true;
        this.log(`${me.name} 获得 1 点行动点，下一张部署的单位具有闪击。`);
        break;
      }
      // 让 1 张己方其它单位立即攻击，然后返回手牌（爱城华恋）
      case 'allyAttackThenBounce': {
        const list = me.field.filter((u) => u && u !== source);
        if (!list.length) { this.log('没有可以攻击的己方单位。'); break; }
        const pick = list[Math.floor(Math.random() * list.length)];
        this.forceAttack(pick);
        if (!pick.dead) this.bounceUnit(pick, this.ownHasKw(pid, 'bounceToDeck'));
        break;
      }
      // 恢复 1 张己方其它单位的冲击并让它立即攻击（神乐光）
      case 'allyImpactAttack': {
        const list = me.field.filter((u) => u && u !== source);
        if (!list.length) { this.log('没有可以攻击的己方单位。'); break; }
        const pick = list[Math.floor(Math.random() * list.length)];
        pick.impactUsed = false;
        pick.attacksLeft = Math.max(1, pick.attacksLeft);
        pick.tapped = false;
        this.forceAttack(pick);
        break;
      }
      // 阿卡林：返回 2 张敌方单位；自己场上没有单位时抽 2 张
      case 'bounceEnemyOrDraw': {
        const list = this.foe(pid).field.filter(Boolean);
        if (!list.length && me.field.filter(Boolean).length === 0) {
          this.draw(pid, e.value || 2, '阿卡林');
          break;
        }
        let n = 0;
        list.slice(0, 2).forEach((u) => { if (this.bounceUnit(u, this.ownHasKw(pid, 'bounceToDeck'))) n += 1; });
        this.log(`返回了 ${n} 张敌方单位。`);
        break;
      }
      // 娱乐部：返回 1 张单位，敌方下 2 回合无法抽牌
      case 'bounceAndBlockDraw': {
        const list = this.foe(pid).field.filter(Boolean);
        if (list.length) this.bounceUnit(list[Math.floor(Math.random() * list.length)], this.ownHasKw(pid, 'bounceToDeck'));
        this.foe(pid).noDrawTurns = Math.max(this.foe(pid).noDrawTurns || 0, e.value || 2);
        this.log(`${this.foe(pid).name} 下 ${e.value || 2} 个回合无法抽牌。`);
        break;
      }
      // 弃掉所有手牌（乙坂有宇 / 星之海学园）
      case 'discardAllHand': {
        const p = this.me(pid);
        const n = p.hand.length;
        for (let k = 0; k < n; k++) this.discardRandom(pid, 1);
        this.log(`${p.name} 弃掉全部 ${n} 张手牌。`);
        break;
      }
      // 双方弃掉所有手牌后各抽 N 张
      case 'discardAllBothDraw': {
        ['P1', 'P2'].forEach((q) => {
          const qp = this.me(q);
          const n = qp.hand.length;
          for (let k = 0; k < n; k++) this.discardRandom(q, 1);
          this.draw(q, e.value || 6, '效果');
        });
        break;
      }
      // 将手牌弃到只剩 N 张（进阵亡区，“加入墓地”）
      case 'discardToHandSize': {
        const sides = e.side === 'both' ? ['P1', 'P2'] : [pid];
        sides.forEach((q) => {
          const p = this.me(q);
          while (p.hand.length > (e.value || 2)) {
            const i = Math.floor(Math.random() * p.hand.length);
            const card = p.hand.splice(i, 1)[0];
            p.grave.push(card.cid);
            this.log(`${p.name} 将 ${CARDS[card.cid].name} 放入阵亡区。`);
          }
        });
        break;
      }
      // 抽到手牌达到 N 张
      case 'drawTo': {
        const p = this.me(pid);
        const n = (e.value || 6) - p.hand.length;
        if (n > 0) this.draw(pid, n, '效果');
        break;
      }
      // 将 N 张手牌放进阵亡区
      case 'millSelf': {
        const p = this.me(pid);
        for (let k = 0; k < (e.value || 1); k++) {
          if (!p.hand.length) break;
          const i = Math.floor(Math.random() * p.hand.length);
          const card = p.hand.splice(i, 1)[0];
          p.grave.push(card.cid);
          this.fireCard(pid, card.cid, 'onGrave');
          this.log(`${p.name} 将 ${CARDS[card.cid].name} 放入阵亡区。`);
        }
        break;
      }
      // 弃掉手里所有指令（大姐头）
      case 'discardCommands': {
        const p = this.me(pid);
        let n = 0;
        for (let i = p.hand.length - 1; i >= 0; i--) {
          const d = CARDS[p.hand[i].cid];
          if (d && d.type === 'command') {
            p.discard.push(p.hand.splice(i, 1)[0].cid);
            n += 1;
          }
        }
        this.log(`${p.name} 弃掉 ${n} 张指令。`);
        break;
      }
      // 加临时攻血（1 回合），到期自动扣回
      case 'buffTemp': {
        t.units.forEach((u) => {
          u.atkMod += this.r5(e.atk || 0);
          u.hpMod += e.hp || 0;
          u.tempBuffs = u.tempBuffs || [];
          u.tempBuffs.push({ atk: this.r5(e.atk || 0), hp: e.hp || 0, left: e.turns || 1 });
          this.log(`${u.name} 临时 +${e.atk || 0}/+${e.hp || 0}（${e.turns || 1} 回合）。`);
        });
        this.recalcAll();
        break;
      }
      // 下回合少拿行动点
      case 'apDebt': {
        const sides = e.side === 'both' ? ['P1', 'P2'] : [e.side === 'foe' ? otherOf(pid) : pid];
        sides.forEach((q) => {
          this.me(q).apDebt = (this.me(q).apDebt || 0) + (e.value || 1);
          this.log(`${this.me(q).name} 下回合少拿 ${e.value || 1} 点行动点。`);
        });
        break;
      }
      // 下 N 回合无法抽牌（敌方）
      case 'blockDraw': {
        const fp = this.foe(pid);
        fp.noDrawTurns = Math.max(fp.noDrawTurns || 0, e.value || 2);
        this.log(`${fp.name} 下 ${e.value || 2} 个回合无法抽牌。`);
        break;
      }
      // 额外攻击次数
      case 'extraAttack': {
        t.units.forEach((u) => {
          u.maxAttacks += e.value || 1;
          u.attacksLeft += e.value || 1;
          this.log(`${u.name} 攻击次数 +${e.value || 1}。`);
        });
        break;
      }
      // 获得幻象（回合结束时除外）
      case 'grantPhantasm': {
        t.units.forEach((u) => { u.kw.phantasm = true; this.log(`${u.name} 获得幻象。`); });
        break;
      }
      // 弃牌区洗回牌库，抽 N 张，并让来源获得幻象（女主 / 沙耶）
      case 'shuffleDiscardDraw': {
        const p = this.me(pid);
        p.deck = shuffle(p.deck.concat(p.discard));
        p.discard = [];
        this.log(`${p.name} 把弃牌区洗回牌库。`);
        this.draw(pid, e.value || 4, '效果');
        if (e.phantasm && source && !source.dead) {
          source.kw.phantasm = true;
          this.log(`${source.name} 获得幻象。`);
        }
        break;
      }
      // 从手牌免费部署 1 张 ≤Ⅰ 的单位（原肠生物）
      case 'deployFromHandFree': {
        const p = this.me(pid);
        const idx = p.hand.findIndex((h) => CARDS[h.cid] && CARDS[h.cid].type === 'unit' && CARDS[h.cid].level <= (e.levelMax || 1));
        if (idx < 0) { this.log('手牌里没有可以免费部署的低级单位。'); break; }
        const slot = p.field.findIndex((x) => !x);
        if (slot < 0) { this.log('没有空部署槽。'); break; }
        const card = p.hand.splice(idx, 1)[0];
        const def = CARDS[card.cid];
        const u = this.placeUnit(pid, card, card.cid);
        p.field[slot] = u;
        this.log(`${p.name} 免费部署 ${def.name} 到第 ${slot + 1} 槽。`);
        this.recalcAll();
        this.fire(u, 'onDeploy', {});
        this.afterDeploy(pid, u, def);
        break;
      }
      // 按名字召回（从阵亡区或弃牌区拿指定卡）
      case 'recallNamed': {
        const p = this.me(pid);
        const zone = e.from === 'discard' ? p.discard : p.grave;
        for (let k = 0; k < (e.value || 1); k++) {
          const pool = (e.cids || []).filter((cid) => zone.indexOf(cid) >= 0);
          if (!pool.length) { this.log('没有可以召回的指定卡。'); break; }
          const cid = pool[Math.floor(Math.random() * pool.length)];
          zone.splice(zone.indexOf(cid), 1);
          p.hand.push({ cid, uses: 0 });
          this.log(`${p.name} 召回 ${CARDS[cid].name}。`);
        }
        break;
      }
      // 复制敌方场上的装置（乙坂有宇 / 夺取）
      case 'copyEnemyDevices': {
        const fp = this.foe(pid);
        let n = 0;
        fp.devices.forEach((d) => {
          if (d && !d.dead) { this.me(pid).hand.push({ cid: d.cardId, uses: 0 }); n += 1; }
        });
        fp.field.filter(Boolean).forEach((u) => {
          if (u.kw && u.kw.device) { this.me(pid).hand.push({ cid: u.cardId, uses: 0 }); n += 1; }
        });
        this.log(`${this.me(pid).name} 复制了 ${n} 张装置。`);
        break;
      }
      // 消灭 1 张己方其它单位（阿虚 / 原肠生物 / 吐槽的近似）
      case 'destroyOwnOther': {
        const list = t.units.length ? t.units : me.field.filter((u) => u && u !== source);
        if (!list.length) { this.log('没有可以消灭的己方单位。'); break; }
        const pick = list[Math.floor(Math.random() * list.length)];
        this.log(`${pick.name} 被消灭（作为代价）。`);
        this.killUnit(pick, true);
        break;
      }
      // 触发场上所有己方单位的亡计（回忆）
      case 'triggerAllDeathrattle': {
        const p = this.me(pid);
        const myGrave = p.grave.slice();
        myGrave.forEach((cid) => {
          const def = CARDS[cid];
          if (def && def.effects && def.effects.onDeath) {
            this.log(`亡计触发：${def.name}。`);
            def.effects.onDeath.forEach((ef) => this.applyEffect(pid, { owner: pid, name: def.name }, ef, {}));
          }
        });
        this.sweepDead();
        break;
      }
      // 立即触发 1 张己方其它单位的部署效果（凉宫春日 / SOS团）
      case 'triggerRandomAllyDeploy': {
        const pool = me.field.filter((u) => u && u !== source && CARDS[u.cardId] && CARDS[u.cardId].effects && CARDS[u.cardId].effects.onDeploy);
        const list = pool.length ? pool : me.field.filter((u) => u && u !== source);
        if (!list.length) { this.log('没有可以触发效果的己方单位。'); break; }
        const pick = list[Math.floor(Math.random() * list.length)];
        this.log(`立即触发 ${pick.name} 的部署效果。`);
        this.fire(pick, 'onDeploy', {});
        if (e.attack) this.forceAttack(pick);
        break;
      }
      // 弃牌区顶的牌进入阵亡区（神明）
      case 'millTopDiscardToGrave': {
        const sides = e.side === 'both' ? ['P1', 'P2'] : [pid];
        sides.forEach((q) => {
          const p = this.me(q);
          for (let k = 0; k < (e.value || 1); k++) {
            const cid = p.discard.pop();
            if (!cid) break;
            p.grave.push(cid);
            this.log(`${p.name} 将弃牌区顶的 ${CARDS[cid] ? CARDS[cid].name : cid} 放入阵亡区。`);
          }
        });
        break;
      }
      // 除外所有手牌，每张给己方全体 +10/+10 并抽 1（五十海里的天空）
      case 'exileAllHandBuff': {
        const p = this.me(pid);
        const n = p.hand.length;
        for (let k = 0; k < n; k++) {
          const card = p.hand.pop();
          p.exile.push(card.cid);
          this.fireCard(pid, card.cid, 'onExile');
          this.log(`${p.name} 除外 ${CARDS[card.cid].name}。`);
          this.notifyOwnExile(pid, null);
          p.field.forEach((u) => { if (u) { u.atkMod += this.r5(e.atk || 10); u.hpMod += e.hp || 10; } });
          this.draw(pid, e.draw || 1, '效果');
        }
        this.recalcAll();
        break;
      }
      // 眩晕等级更低的敌方单位（天堂真矢）
      case 'stunLowerEnemy': {
        const list = this.foe(pid).field.filter((u) => u && u.level < (source ? source.level : 99));
        if (!list.length) { this.log('没有等级更低的敌方单位。'); break; }
        const pick = list[Math.floor(Math.random() * list.length)];
        pick.stunned = true;
        pick.stunTurns = Math.max(pick.stunTurns || 0, e.value || 1);
        this.log(`${pick.name} 被眩晕。`);
        break;
      }
      // 压制等级更高的敌方单位（克洛）
      case 'suppressHigherEnemy': {
        const list = this.foe(pid).field.filter((u) => u && u.level > (source ? source.level : 0) && !(u.kw && u.kw.unsuppressible));
        if (!list.length) { this.log('没有等级更高的敌方单位。'); break; }
        const pick = list[Math.floor(Math.random() * list.length)];
        pick.suppress = Math.min(2, (pick.suppress || 0) + (e.value || 1));
        pick.suppressTurns = 1;
        this.log(`${pick.name} 被压制 ${pick.suppress} 层。`);
        break;
      }
      // 对目标相邻单位造成伤害（克洛冲击）
      case 'damageAdjacent': {
        const target = ctx.attackTarget || t.units[0];
        if (!target) break;
        const p = this.me(target.owner);
        const idx = p.field.findIndex((x) => x === target);
        [p.field[idx - 1], p.field[idx + 1]].filter((u) => u && !u.dead).forEach((u) => {
          this.damageUnit(u, e.value || 20, { ignoreDefense: true, defer: true, source });
        });
        this.sweepDead();
        break;
      }
      // 神乐光离场：把 1 张“爱城华恋”加入手牌（近似“部署 1 张异名单位”）
      case 'addNamedAlly': {
        this.me(pid).hand.push({ cid: e.cid, uses: 0 });
        this.log(`${this.me(pid).name} 获得 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}。`);
        break;
      }
      // 限制解除！：3 回合内友方不占槽、≥Ⅳ +10/+10、回合开始 +1 AP 抽 2
      case 'limitBreak': {
        const p = this.me(pid);
        p.limitBreak = { turns: e.turns || 3 };
        this.recalcAll();
        this.log(`${p.name} 开启限制解除，持续 ${e.turns || 3} 个己方回合。`);
        break;
      }
      // 本回合己方不再受到己方伤害（本间芽衣亡计）
      case 'immuneOwnDamage': {
        const p = this.me(pid);
        p.immuneOwnDamageTurn = this.turn;
        this.log(`${p.name} 本回合不再受到己方伤害。`);
        break;
      }
      // 修复所有己方单位，每修复 1 张给全体 +10/+10、生命 +1（烟火）
      case 'repairAllBuff': {
        const p = this.me(pid);
        const list = p.field.filter(Boolean);
        const wounded = list.filter((u) => u.dmg > 0);
        wounded.forEach((u) => this.repairUnit(u));
        if (wounded.length) {
          list.forEach((u) => {
            u.atkMod += this.r5(e.value || 10);
            u.hpMod += e.value || 10;
          });
          p.life += wounded.length;
          this.log(`修复 ${wounded.length} 张单位：己方全体 +${(e.value || 10) * 1}/+${e.value || 10}，生命 +${wounded.length}。`);
          this.recalcAll();
        } else {
          this.log('没有受伤的己方单位，烟火不结算。');
        }
        break;
      }
      // 眩晕所有受伤单位，并按上回合亡计次数加“本间芽衣子”进弃牌区
      case 'stunWoundedAndAdd': {
        ['P1', 'P2'].forEach((q) => {
          this.me(q).field.filter(Boolean).forEach((u) => {
            if (u.hp < u.hpMax) {
              u.stunned = true;
              u.stunTurns = Math.max(u.stunTurns || 0, e.value || 1);
              this.log(`${u.name} 受伤且被眩晕。`);
            }
          });
        });
        const p = this.me(pid);
        const n = p.deathsLastTurn || 0;
        for (let k = 0; k < n; k++) p.discard.push(e.cid || 'x_anohana_1');
        this.log(`上回合触发 ${n} 次亡计，加入 ${n} 张本间芽衣子到弃牌区。`);
        break;
      }
      // 漫无止境的八月
      case 'endlessAugust': {
        this.endlessAugust = { until: this.turn + (e.turns || 8) };
        this.log(`漫无止境的八月：持续到第 ${this.endlessAugust.until} 回合。`);
        break;
      }
      // 单刀直入：消灭己方 1 张，再消灭敌方 1 张；没有敌方单位则按等级失去生命
      case 'tradeDestroy': {
        const own = me.field.filter((u) => u && u !== source);
        let lv = 1;
        if (own.length) {
          const pick = own[Math.floor(Math.random() * own.length)];
          lv = pick.level;
          this.log(`${pick.name} 被消灭（单刀直入）。`);
          this.killUnit(pick, true);
        }
        const foeList = this.foe(pid).field.filter(Boolean);
        if (foeList.length) {
          const target = foeList[Math.floor(Math.random() * foeList.length)];
          this.log(`${target.name} 被消灭（单刀直入）。`);
          this.killUnit(target, true);
        } else {
          this.damagePlayer(otherOf(pid), lv, source);
        }
        break;
      }
      // 腐蚀：造成伤害，若消灭则敌方失去 2 生命、弃 2 张
      case 'damageKillPunish': {
        const target = t.units[0];
        if (!target) break;
        this.damageUnit(target, e.value || 30, { defer: true, source });
        this.sweepDead();
        if (target.dead) {
          this.damagePlayer(otherOf(pid), e.life || 2, source);
          this.discardRandom(otherOf(pid), e.discard || 2);
        }
        break;
      }
      // 突围：放逐敌方 1 张单位，若没有则己方全体 +20/+10（1 回合）
      case 'exileAnyOrBuff': {
        const list = this.foe(pid).field.filter((u) => u && !(u.kw && u.kw.noExile));
        if (list.length) {
          this.exileUnit(list[Math.floor(Math.random() * list.length)]);
          break;
        }
        me.field.filter(Boolean).forEach((u) => {
          u.atkMod += this.r5(e.atk || 20);
          u.hpMod += e.hp || 10;
          u.tempBuffs = u.tempBuffs || [];
          u.tempBuffs.push({ atk: this.r5(e.atk || 20), hp: e.hp || 10, left: 1 });
        });
        this.recalcAll();
        this.log('敌方没有单位，己方全体 +20/+10（1 回合）。');
        break;
      }
      // 人偶进入墓地：抽 1，对己方单位 10 伤害换 1 生命，否则失去 1 生命
      case 'dollEffect': {
        this.draw(pid, 1, '人偶');
        const list = me.field.filter(Boolean);
        if (!list.length) {
          this.damagePlayer(pid, 1, source);
          break;
        }
        const one = list[Math.floor(Math.random() * list.length)];
        this.damageUnit(one, 10, { defer: true });
        this.sweepDead();
        this.me(pid).life += 1;
        this.log(`${me.name} 生命 +1（人偶）。`);
        break;
      }
      // 那由多：弃 N 张手牌，每张 +10/+10 并抽 1
      case 'handFuelBuff': {
        const p = this.me(pid);
        const n = Math.min(e.value || 2, p.hand.length);
        for (let k = 0; k < n; k++) {
          this.discardRandom(pid, 1);
          if (source && !source.dead) {
            source.atkMod += this.r5(e.atk || 10);
            source.hpMod += e.hp || 10;
          }
          this.draw(pid, 1, '那由多');
        }
        this.recalcAll();
        this.log(`那由多弃 ${n} 张手牌，获得 +${(e.atk || 10) * n}/+${(e.hp || 10) * n}。`);
        break;
      }
      // 红皮书：失去 2 生命，拿 2 张人偶，此前每用过 1 次再多 2 张
      case 'redBook': {
        const p = this.me(pid);
        this.damagePlayer(pid, 2, source);
        const used = p.commandUses['x_noesis_c1'] || 0;
        const n = 2 + used * 2;
        for (let k = 0; k < n; k++) p.hand.push({ cid: e.cid || 'x_noesis_6', uses: 0 });
        this.log(`${p.name} 获得 ${n} 张人偶。`);
        break;
      }
      // 屠杀：弃 N 张手牌，每张对所有单位 30；每阵亡 1 张，生命 +1、拿 2 人偶
      case 'massacre': {
        const p = this.me(pid);
        const n = Math.min(e.value || 3, p.hand.length);
        for (let k = 0; k < n; k++) this.discardRandom(pid, 1);
        const before = ['P1', 'P2'].reduce((s, q) => s + this.me(q).field.filter(Boolean).length, 0);
        for (let k = 0; k < n; k++) {
          me.field.concat(this.foe(pid).field).filter(Boolean).forEach((u) => {
            this.damageUnit(u, 30, { ignoreDefense: true, defer: true });
          });
          this.sweepDead();
        }
        const after = ['P1', 'P2'].reduce((s, q) => s + this.me(q).field.filter(Boolean).length, 0);
        const killed = Math.max(0, before - after);
        if (killed) {
          p.life += killed;
          for (let i = 0; i < killed * 2; i++) p.hand.push({ cid: e.cid || 'x_noesis_6', uses: 0 });
          this.log(`屠杀：弃 ${n} 张，${killed} 张单位阵亡，生命 +${killed}，拿 ${killed * 2} 张人偶。`);
        } else {
          this.log(`屠杀：弃 ${n} 张，没有单位阵亡。`);
        }
        break;
      }
      // 步未：弃掉时手牌 ≤6 则 +10/+10，否则再弃 1 张
      case 'discardStepBuff': {
        const p = this.me(pid);
        if (p.hand.length <= (e.hand || 6)) {
          const list = p.field.filter(Boolean);
          if (list.length) {
            const pick = list[Math.floor(Math.random() * list.length)];
            pick.atkMod += this.r5(10);
            pick.hpMod += 10;
            this.recalcAll();
            this.log(`${pick.name} +10/+10（步未）。`);
          }
        } else {
          this.discardRandom(pid, 1);
        }
        break;
      }
      // 友利奈绪：弃 2，放逐敌方 ≤Ⅱ，否则 +20/+20；手牌 ≤6 再 +30/+10 且可攻击 2 次
      case 'naoDeploy': {
        const p = this.me(pid);
        this.discardRandom(pid, 2);
        const list = this.foe(pid).field.filter((u) => u && u.level <= 2 && !(u.kw && u.kw.noExile));
        if (list.length) {
          this.exileUnit(list[Math.floor(Math.random() * list.length)]);
        } else if (source && !source.dead) {
          this.buffTempOn(source, 20, 20, 1);
        }
        if (p.hand.length <= 6 && source && !source.dead) {
          this.buffTempOn(source, 30, 10, 2);
          source.maxAttacks = Math.max(source.maxAttacks, 2);
          source.attacksLeft = Math.max(source.attacksLeft, 1);
          this.log(`${source.name} 手牌 ≤6：+30/+10，可攻击 2 次。`);
        }
        break;
      }
      // 有宇弃牌：对敌方 1 张单位 25，若没有敌方失去 1 生命
      case 'yuuDiscard': {
        const list = this.foe(pid).field.filter(Boolean);
        if (list.length) {
          const one = list[Math.floor(Math.random() * list.length)];
          this.damageUnit(one, e.value || 25, { defer: true });
          this.sweepDead();
        } else {
          this.damagePlayer(otherOf(pid), 1, source);
        }
        break;
      }
      // 星之海学园：双方弃光手牌抽 6，然后放逐敌方 ≤Ⅱ，否则己方 +10/+10
      case 'starAcademy': {
        ['P1', 'P2'].forEach((q) => {
          const qp = this.me(q);
          const n = qp.hand.length;
          for (let k = 0; k < n; k++) this.discardRandom(q, 1);
          this.draw(q, e.draw || 6, '星之海学园');
        });
        const list = this.foe(pid).field.filter((u) => u && u.level <= 2 && !(u.kw && u.kw.noExile));
        if (list.length) {
          this.exileUnit(list[Math.floor(Math.random() * list.length)]);
        } else {
          const allies = me.field.filter(Boolean);
          if (allies.length) {
            const pick = allies[Math.floor(Math.random() * allies.length)];
            pick.atkMod += 10;
            pick.hpMod += 10;
            this.recalcAll();
          }
        }
        break;
      }
      // 漆黑烈焰使：除外墓地 N 张，每 2 张抽 1 并打 25
      case 'exileGravePunish': {
        const p = this.me(pid);
        const n = e.value || 2;
        let pairs = 0;
        for (let k = 0; k < n; k++) {
          const cid = p.grave.pop();
          if (!cid) break;
          p.exile.push(cid);
          this.fireCard(pid, cid, 'onExile');
          if (k % 2 === 1) {
            pairs += 1;
            this.draw(pid, 1, '漆黑烈焰使');
            const list = this.foe(pid).field.filter(Boolean);
            if (list.length) this.damageUnit(list[Math.floor(Math.random() * list.length)], 25, { defer: true, source, command: true });
            else this.damagePlayer(otherOf(pid), 1, source);
          }
        }
        this.sweepDead();
        this.notifyOwnExile(pid, null);
        this.log(`漆黑烈焰使：除外 ${n} 张，结算 ${pairs} 次。`);
        break;
      }
      // 不可视境界线：召回 1 张被除外的单位，下回合结束时除外
      case 'recallExiledTemp': {
        const p = this.me(pid);
        const cid = p.exile.pop();
        if (!cid) { this.log('除外区没有可以召回的单位。'); break; }
        p.hand.push({ cid, uses: 0 });
        p.pendingExile.push(cid);
        this.log(`${p.name} 召回 ${CARDS[cid] ? CARDS[cid].name : cid}，下回合结束时除外。`);
        break;
      }
      // 闪耀：+30/+30（1 回合）；若具有己方唯一最高等级则 +60/+60
      case 'buffTempSole': {
        const all = me.field.filter(Boolean);
        const sole = source && source.uid && all.every((u) => u === source || u.level < source.level);
        const v = sole ? (e.soleValue || 60) : (e.value || 30);
        t.units.forEach((u) => this.buffTempOn(u, v, v, 1));
        this.log(`${sole ? '唯一最高等级' : '普通'}：闪耀 +${v}/+${v}（1 回合）。`);
        break;
      }
      // 己方场上每有 1 张 ≥Ⅴ 的单位，获得 1 点行动点
      case 'apPerLevel5': {
        const n = me.field.filter((u) => u && u.level >= 5).length;
        if (n) {
          me.ap += n;
          this.log(`${me.name} 获得 ${n} 点行动点（东京塔）。`);
        }
        break;
      }
      case 'bounceEnemyOne': {
        const list = this.foe(pid).field.filter(Boolean);
        if (!list.length) { this.log('敌方没有单位。'); break; }
        this.bounceUnit(list[Math.floor(Math.random() * list.length)], this.ownHasKw(pid, 'bounceToDeck'));
        break;
      }
      // 随机 1 张敌方手牌放回牌库底（杉浦绫乃离场）
      case 'bounceEnemyHand': {
        const fp = this.foe(pid);
        if (!fp.hand.length) break;
        const i = Math.floor(Math.random() * fp.hand.length);
        const card = fp.hand.splice(i, 1)[0];
        fp.deck.unshift(card.cid);
        this.log(`${fp.name} 的 1 张手牌被返回牌库底（${CARDS[card.cid].name}）。`);
        break;
      }
      // 鹰白一夜亡计：除外墓地 25 张，召回千夜
      case 'deathrattleRecall': {
        const p = this.me(pid);
        if (p.grave.length < (e.cost || 25)) { this.log(`墓地不足 ${e.cost || 25} 张，无法召回。`); break; }
        for (let k = 0; k < (e.cost || 25); k++) p.exile.push(p.grave.pop());
        p.hand.push({ cid: e.cid || 'x_noesis_5', uses: 0 });
        this.log(`${p.name} 除外墓地 ${e.cost || 25} 张，召回鹰白千夜。`);
        break;
      }
      // 少女终末旅行：按本回合花掉的行动点结算
      case 'apSpentPunish': {
        const n = Math.max(0, me.apSpentThisTurn || 0);
        if (!n) { this.log('本回合没有失去行动点，不结算。'); break; }
        for (let k = 0; k < n; k++) {
          if (e.mode === 'dur') {
            const list = ['P1', 'P2'].reduce((arr, q) => arr.concat(this.me(q).field.filter(Boolean)), []);
            if (!list.length) break;
            const pick = list[Math.floor(Math.random() * list.length)];
            pick.dur -= 1;
            if (pick.dur <= 0) this.killUnit(pick, !!pick.kw.wither);
          } else {
            this.discardRandom(otherOf(pid), e.value || 2);
          }
        }
        this.log(`按本回合失去的 ${n} 点行动点结算 ${n} 次。`);
        break;
      }
      // 尤莉：场上所有耐久 ≤ N 的单位进弃牌区
      case 'destroyLowDur': {
        ['P1', 'P2'].forEach((q) => {
          this.me(q).field.filter(Boolean).forEach((u) => {
            if (u.dur <= (e.value || 2)) {
              this.log(`${u.name} 耐久 ≤${e.value || 2}，进入弃牌区。`);
              this.killUnit(u, false);
            }
          });
        });
        break;
      }
      case 'shuffleCardIn': {
        const qp = this.me(pid);
        qp.deck.push(e.cid);
        qp.deck = shuffle(qp.deck);
        this.log(`${CARDS[e.cid] ? CARDS[e.cid].name : e.cid} 被洗入 ${qp.name} 的牌库。`);
        qp.field.forEach((u) => { if (u) this.fire(u, 'onShuffle', {}); });
        break;
      }
      default:
        this.log(`（未实现的效果类型：${e.op}）`);
    }
  }

  /* ---------------- 行动 ---------------- */

  action(pid, a) {
    if (!a || typeof a !== 'object') return { ok: false, error: '无效操作' };
    const snap = this.snapshot();
    try {
      if (this.phase === 'over') return { ok: false, error: '对局已结束' };

      if (a.type === 'mulligan') return this.doMulligan(pid, a);

      if (this.phase !== 'play') return { ok: false, error: '对局尚未开始' };

      // 有待选择的事（弃牌 / 扣己方血）时，先处理完才能继续操作
      if (a.type === 'discardPick' || a.type === 'allyDamagePick') {
        // 自己回合、对手回合都可以先把这个选择做完
        const r = a.type === 'discardPick' ? this.doDiscardPick(pid, a) : this.doAllyDamagePick(pid, a);
        return r;
      }
      if (this.hasPending(pid)) {
        return { ok: false, error: '请先完成选择：' + this.me(pid).pending[0].reason };
      }
      if (pid !== this.active) return { ok: false, error: '还没轮到你' };

      switch (a.type) {
        case 'deploy': return this.doDeploy(pid, a);
        case 'upgrade': return this.doUpgrade(pid, a);
        case 'equip': return this.doEquip(pid, a);
        case 'attach': return this.doAttach(pid, a);
        case 'attack': return this.doAttack(pid, a);
        case 'command': return this.doCommand(pid, a);
        case 'deathrattle': return this.doDeathrattle(pid, a);
        case 'endTurn': this.endTurn(pid); return { ok: true };
        default: return { ok: false, error: '未知操作' };
      }
    } catch (err) {
      // 任何意外都整局回滚，避免“扣了行动点但效果没发生”
      this.restore(snap);
      if (!err.userFacing) {
        console.error('[引擎] 结算异常，已回滚：', err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n') : err);
      }
      return { ok: false, error: err.userFacing ? err.message : '结算出错，本次操作已撤销（行动点不会扣除）' };
    }
  }

  /* 玩家选择要弃掉的牌：cards 为手牌下标 */
  doDiscardPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'discard');
    if (!item) fail('现在没有要弃的牌');
    const list = Array.isArray(a.cards) ? [...new Set(a.cards.map(Number))] : [];
    const need = Math.min(item.n, p.hand.length);
    if (list.length !== need) fail(`请选择 ${need} 张牌`);
    if (list.some((i) => !(i >= 0 && i < p.hand.length))) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    this.discardNow(pid, need, list, item.reason);
    return { ok: true };
  }

  /* 玩家选择哪个己方单位承受伤害 */
  doAllyDamagePick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'allyDamage');
    if (!item) fail('现在没有要结算的伤害');
    const u = this.owUnit(pid, String(a.uid));
    if (!u) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    this.damageUnit(u, item.value, { defer: true });
    this.sweepDead();
    this.recalcAll();
    return { ok: true };
  }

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
      if (card) p.discard.push(card.cid);
    });
    p.hand = p.hand.filter((c, i) => !uniq.includes(i));
    this.draw(pid, uniq.length, '换牌');
    p.mullDone = true;
    this.log(`${p.name} 换掉 ${uniq.length} 张牌。`);
    this.tryStart();
    return { ok: true };
  }

  tryStart() {
    if (this.players.P1.mullDone && this.players.P2.mullDone) this.startPlay();
  }

  payAp(p, cost) {
    if (p.ap < cost) fail(`行动点不足（需要 ${cost}，现有 ${p.ap}）`);
    p.ap -= cost;
    p.apSpentThisTurn = (p.apSpentThisTurn || 0) + cost;
  }

  /* ---------------- 快照 / 回滚 ----------------
   * 一次操作里如果结算到一半抛异常，就整局回滚，绝不会出现
   * “行动点被扣了但效果没生效”的半截状态。
   */
  snapshot() {
    return JSON.stringify({
      players: this.players,
      turn: this.turn,
      active: this.active,
      phase: this.phase,
      winner: this.winner,
      nextUid: this.nextUid,
      returns: this.returns,
      soleAll: this.soleAll,
      soleAllUntil: this.soleAllUntil,
      logs: this.logs.length,
      deckIds: this.deckIds || null
    });
  }

  restore(snap) {
    const s = JSON.parse(snap);
    this.players = s.players;
    this.turn = s.turn;
    this.active = s.active;
    this.phase = s.phase;
    this.winner = s.winner;
    this.nextUid = s.nextUid;
    this.returns = s.returns;
    this.soleAll = s.soleAll;
    this.soleAllUntil = s.soleAllUntil;
    this.logs = this.logs.slice(0, s.logs);
  }

  /* ---------------- 待玩家选择（弃牌 / 扣己方血） ----------------
   * 服务端权威 + 同步结算，所以不能中途“卡住等回复”。
   * 做法：把需要选择的事记进 p.pending，玩家的下一次操作前必须先
   * 用 discardPick / allyDamagePick 把它清掉；非交互（机器人、测试）
   * 直接随机结算。
   */
  isHuman(pid) {
    if (!this.cfg.interactive) return false;
    if (this.cfg.bot && this.cfg.bot[pid]) return false;
    return true;
  }

  hasPending(pid) {
    const p = this.me(pid);
    return !!(p && p.pending && p.pending.length);
  }

  pushPending(pid, item) {
    const p = this.me(pid);
    p.pending = p.pending || [];
    p.pending.push(item);
    this.log(`${p.name} 需要选择：${item.reason || (item.kind === 'discard' ? '弃牌' : '承受伤害的单位')}。`);
  }

  /* 随机弃牌（原有行为），交互模式下改成“等玩家选” */
  discardRandom(pid, n, reason) {
    n = Number(n) || 0;
    if (n <= 0) return 0;
    const p = this.me(pid);
    if (this.isHuman(pid) && p.hand.length) {
      const real = Math.min(n, p.hand.length);
      this.pushPending(pid, { kind: 'discard', n: real, reason: reason || '弃牌' });
      return 0;
    }
    return this.discardNow(pid, n, null, reason);
  }

  /* 立刻弃牌；indices 为空时随机挑 */
  discardNow(pid, n, indices, reason) {
    const p = this.me(pid);
    n = Math.min(Number(n) || 0, p.hand.length);
    if (n <= 0) return 0;
    let idxs;
    if (Array.isArray(indices) && indices.length === n) {
      idxs = indices.map(Number);
      const uniq = new Set(idxs);
      if (uniq.size !== idxs.length || idxs.some((i) => !(i >= 0 && i < p.hand.length))) return this.discardNow(pid, n, null, reason);
    } else {
      const pool = p.hand.map((c, i) => i);
      idxs = [];
      for (let k = 0; k < n; k++) idxs.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    idxs.sort((a, b) => b - a);
    const gone = [];
    idxs.forEach((i) => {
      const card = p.hand.splice(i, 1)[0];
      if (!card) return;
      gone.push(card.cid);
      p.discard.push(card.cid);
      this.fireCard(pid, card.cid, 'onDiscard');
      this.notifyDiscard(pid, card.cid);
    });
    if (gone.length) {
      this.log(`${p.name} 弃掉 ${gone.map((c) => (CARDS[c] ? CARDS[c].name : c)).join('、')}${reason ? '（' + reason + '）' : ''}。`);
    }
    return gone.length;
  }

  /* 让玩家选一个己方单位承受伤害；非交互时随机 */
  needAllyDamage(pid, value, reason) {
    const p = this.me(pid);
    const list = p.field.filter(Boolean);
    if (!list.length) return;
    if (this.isHuman(pid)) {
      this.pushPending(pid, { kind: 'allyDamage', value: Number(value) || 0, reason: reason || '己方单位受到伤害' });
      return;
    }
    const one = list[Math.floor(Math.random() * list.length)];
    this.damageUnit(one, value, { defer: true });
    this.sweepDead();
  }

  // 己方场上这个等级是不是“唯一最高”（没有任何同级或更高的自己人）
  isUniqueTopLevel(pid, level) {
    return this.me(pid).field.filter(Boolean).every((u) => u.level < level);
  }

  // 把一张手牌放上场：处理手牌累积加成、临时部署加成、迅捷条件
  placeUnit(pid, card, cid) {
    const unit = this.makeUnit(cid, pid);
    if (card.hAtk) { unit.atkMod += card.hAtk; unit.hpMod += card.hHp || 0; }
    const db = this.me(pid).deployBuff;
    if (db) {
      unit.atkMod += db.atk;
      unit.hpMod += db.hp;
      unit.tempDeploy = { atk: db.atk, hp: db.hp };
    }
    const def = CARDS[cid];
    if (def.kw && def.kw.swiftIfTop && this.isUniqueTopLevel(pid, def.level)) unit.sick = false;
    if (card.hSwift) {
      unit.kw.swift = true;
      unit.sick = false;
      this.log(`${unit.name} 因手牌成长获得闪击。`);
    }
    const p = this.me(pid);
    if (p.nextDeploySwift) {
      unit.kw.swift = true;
      unit.sick = false;
      p.nextDeploySwift = false;
      this.log(`${unit.name} 获得“下一张部署单位具有闪击”。`);
    }
    return unit;
  }

  // 部署/升变之后的公共收尾：己方其它单位的“己方单位部署后”效果 + 结束回合类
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
  }

  doDeploy(pid, a) {
    const p = this.me(pid);
    const i = Number(a.hand);
    let slot = Number(a.slot);
    const card = p.hand[i];
    if (!card) fail('手牌不存在');
    const def = CARDS[card.cid];
    if (def.type !== 'unit') fail('指令牌不能部署');
    const free = !!(def.kw && def.kw.freeSlot) || !!(p.limitBreak && p.limitBreak.turns > 0);
    const isDev = !!(def.kw && def.kw.device);
    // “可以直接部署”：不要求升变材料（和）；空场时也能出，避免手里只有 Ⅱ 级牌就动不了
    const directTop = !!(def.kw && def.kw.directDeploy);
    if (def.level !== 1 && !directTop && !free && !isDev) fail('只有 Ⅰ 级单位可以直接部署，Ⅱ 级及以上要升变');
    if (def.level !== 1 && isDev) fail('装置不能直接部署，请用升变把它放上场');
    if (isDev) {
      // 装置不占部署槽
    } else if (free) {
      // 不占部署槽：直接追加到最右边
      slot = p.field.length;
    } else if (!(slot >= 0 && slot <= p.field.length)) {
      fail('部署位置不合法');
    } else if (slot < p.field.length && p.field[slot]) {
      fail('这个部署槽已有单位');
    }
    let cost = def.kw && def.kw.immediate ? 0 : this.cfg.deployCost;
    if (this.freeLevel2 && def.level === 2) cost = 0;
    this.payAp(p, cost);
    p.hand.splice(i, 1);
    const unit = this.placeUnit(pid, card, card.cid);
    if (isDev) {
      p.devices.push(unit);
      this.log(`${p.name} 部署装置 ${def.name}（不占部署槽）。`);
      this.recalcAll();
      this.fire(unit, 'onDeploy', {});
      this.afterDeviceDeploy(pid, unit);
      this.afterDeploy(pid, unit, def);
      return { ok: true };
    }
    if (slot >= p.field.length) p.field.push(null);
    p.field[slot] = unit;
    this.log(`${p.name} 部署 ${def.name} 到第 ${slot + 1} 槽${free ? '（不占部署槽）' : ''}。`);
    this.recalcAll();
    this.fire(unit, 'onDeploy', {});
    this.afterDeploy(pid, unit, def);
    return { ok: true };
  }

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
  }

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
    if (mats.some((u) => u.pressure >= 2)) fail('逼制 2 层，无法升变');

    const rec = this.matchRecipe(def.level, mats);
    if (!rec) fail('材料等级不满足升变配方');
    if (def.kw && def.kw.noUpgradeFrom && mats.some((u) => u.level === def.kw.noUpgradeFrom)) {
      fail(`${def.name} 无法由 ${def.kw.noUpgradeFrom} 级单位升变`);
    }

    const extra = Math.max(0, ...mats.map((u) => u.pressure || 0));
    this.payAp(p, this.cfg.upgradeCost + extra);

    const slot = p.field.findIndex((u) => u && u.uid === mats[0].uid);
    if (slot < 0) fail('材料位置异常');
    const matNames = mats.map((u) => u.name).join(' + ');
    const inherited = [];
    mats.forEach((u) => {
      const idx = p.field.findIndex((x) => x && x.uid === u.uid);
      if (idx >= 0) {
        p.field[idx] = null;
        u.dead = true;
        u.equip.forEach((e) => inherited.push(e)); // 装备跟着新单位走
        this.toDiscard(pid, u.cardId, '升变材料');
      }
    });
    p.hand.splice(i, 1);
    const unit = this.placeUnit(pid, card, card.cid);
    unit.equip = inherited;
    if (def.kw && def.kw.device) {
      p.devices.push(unit);
      this.recalcAll();
      this.log(`${p.name} 以 ${matNames} 升变出装置 ${def.name}（不占部署槽）${inherited.length ? '，继承装备 ' + inherited.length + ' 件' : ''}。`);
      this.fire(unit, 'onDeploy', {});
      this.afterDeviceDeploy(pid, unit);
      this.afterDeploy(pid, unit, def);
      return { ok: true };
    }
    p.field[slot] = unit;
    this.recalcAll();
    this.log(`${p.name} 以 ${matNames} 升变出 ${def.name}（第 ${slot + 1} 槽）${inherited.length ? '，继承装备 ' + inherited.length + ' 件' : ''}。`);
    this.fire(unit, 'onDeploy', {});
    this.afterDeploy(pid, unit, def);
    return { ok: true };
  }

  /* 装备：把手牌里的“装备型”单位挂到己方 Ⅱ 级及以上单位身上 */
  doEquip(pid, a) {
    const p = this.me(pid);
    const i = Number(a.hand);
    const card = p.hand[i];
    if (!card) fail('手牌不存在');
    const def = CARDS[card.cid];
    if (def.type !== 'unit') fail('指令牌不能装备');
    if (!(def.kw && def.kw.equip)) fail('这张牌不能装备');
    const host = this.owUnit(pid, String(a.uid));
    if (!host) fail('装备目标不在己方场上');
    if (host.level < (def.kw.equipMinLevel || 2)) fail('装备目标等级不够（需要 ' + (def.kw.equipMinLevel || 2) + ' 级及以上）');
    this.payAp(p, this.cfg.equipCost == null ? 1 : this.cfg.equipCost);
    p.hand.splice(i, 1);
    host.equip.push({
      cid: card.cid, atk: def.atk || 0, hp: def.hp || 0,
      defense: (def.kw && def.kw.equipDefense) || 0
    });
    this.recalcAll();
    this.log(`${p.name} 把 ${def.name} 装备到 ${host.name}（+${def.atk || 0}/+${def.hp || 0}）。`);
    if (def.kw && def.kw.equipRepair) this.repairUnit(host);
    if (def.kw && def.kw.equipSwift) {
      host.kw.swift = true;
      host.dur -= 1;
      this.log(`${host.name} 获得迅速，耐久 -1（剩 ${host.dur}）。`);
      if (host.dur <= 0) this.killUnit(host, !!host.kw.wither);
    }
    return { ok: true };
  }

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
    const b = def.attachBonus || (def.kw && def.kw.attachBonus) || {};
    host.equip.push({
      cid: dev.cardId, atk: dev.atk || 0, hp: dev.hp || 0,
      defense: b.defense || 0, counter: b.counter || 0
    });
    this.recalcAll();
    this.log(`${p.name} 把装置 ${dev.name} 装备到 ${host.name}（+${dev.atk || 0}/+${dev.hp || 0}${b.defense ? '，+' + b.defense + ' 防御' : ''}${b.counter ? '，+' + b.counter + ' 反击' : ''}）。`);
    return { ok: true };
  }

  targetable(pid, unit) {
    if (!unit || unit.dead) return false;
    if (!unit.kw.stealth) return true;
    const own = this.me(unit.owner).field.filter(Boolean);
    return !own.some((u) => u !== unit && !u.kw.stealth);
  }

  doAttack(pid, a) {
    const p = this.me(pid);
    const foe = this.foe(pid);
    const atk = this.owUnit(pid, String(a.uid));
    if (!atk) fail('攻击单位不存在');
    if (atk.attacksLeft <= 0) fail('该单位本回合已经行动完了');
    if (atk.stunned) fail('眩晕单位无法攻击');
    if (atk.sick && !(atk.kw && atk.kw.swift)) fail('部署当回合不能攻击（需要“迅捷”）');
    if (atk.suppress >= 2) fail('压制 2 层，无法攻击');

    let cost = atk.kw && atk.kw.immediate ? 0 : this.cfg.attackCost + (atk.suppress || 0);
    if (this.freeLevel2 && atk.level === 2) cost = 0;

    // 先校验目标，再扣行动点，避免非法操作消耗资源
    const tgt = a.target || {};
    let def = null;
    if (tgt.kind === 'player') {
      const canBypass = atk.kw && atk.kw.bypassLower
        && foe.field.filter(Boolean).every((u) => u.level < atk.level);
      if (foe.field.some(Boolean) && this.cfg.playerAttackRequiresEmptyField && !canBypass) {
        fail('敌方场上还有单位，不能攻击玩家');
      }
      if (canBypass && foe.field.some(Boolean)) this.log(`${atk.name} 无视等级更低的单位，直接攻击玩家。`);
    } else {
      def = this.foeUnit(pid, String(tgt.uid));
      if (!def) fail('目标单位不存在');
      if (!this.targetable(pid, def)) fail('该单位处于隐匿状态，无法被攻击');
    }

    this.payAp(p, cost);
    atk.attacksLeft -= 1;
    atk.attacksUsedThisTurn += 1;
    atk.tapped = atk.attacksLeft <= 0;
    const attackIndex = atk.attacksUsedThisTurn;
    const actx = { attackIndex };

    if (tgt.kind === 'player') {
      this.log(`${atk.name} 攻击 ${foe.name}，造成 ${atk.level} 点生命伤害。`);
      this.damagePlayer(foe.id, atk.level, atk);
      this.draw(foe.id, this.cfg.drawWhenAttacked, '被攻击');
      this.fire(atk, 'onAttack', actx);
      this.sweepDead();
      return { ok: true };
    }
    const woundedBefore = def.hp < def.hpMax;
    const foeUidsBefore = new Set(foe.field.filter(Boolean).map((u) => u.uid));
    let atkVal = atk.atk;
    // 小夜美：攻击前弃手牌，每张 +30 伤害（自动最多弃 2 张）
    if (atk.kw.handFuel) {
      let n = 0;
      for (let k = 0; k < (atk.kw.handFuelMax || 2); k++) {
        if (!p.hand.length) break;
        this.discardRandom(pid, 1);
        n += 1;
      }
      if (n) {
        atkVal += 30 * n;
        this.log(`${atk.name} 弃掉 ${n} 张手牌，攻击 +${30 * n}。`);
      }
    }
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
      this.damageUnit(atk, cv, { ignoreDefense: true, defer: true });
      this.log(`${def.name} 反击 ${atk.name} ${cv}。`);
      // “己方触发反击时抽 1 张”
      if (def.counterDraw) this.draw(def.owner, 1, '反击');
    }

    this.sweepDead();
    // “每击杀 1 个单位”类效果
    if (!atk.dead) {
      const killed = [];
      foeUidsBefore.forEach((uid) => {
        if (!foe.field.some((u) => u && u.uid === uid)) killed.push(uid);
      });
      killed.forEach(() => this.fire(atk, 'onKill', {}));
    }
    // “己方单位攻击后”（忧）
    if (!atk.dead) {
      p.field.forEach((u) => { if (u && u.uid !== atk.uid && !u.dead) this.fire(u, 'onAllyAttack', {}); });
    }
    return { ok: true };
  }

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

  // 不消耗行动点的“立即攻击 1 次”（SOS 团 / 爱城华恋 / 神乐光）
  forceAttack(unit) {
    if (!unit || unit.dead || unit.stunned) return;
    const foe = this.foe(unit.owner);
    const list = foe.field.filter((u) => u && this.targetable(unit.owner, u));
    if (list.length) {
      const def = list[Math.floor(Math.random() * list.length)];
      this.log(`${unit.name} 立即攻击 ${def.name}（攻 ${unit.atk}）。`);
      this.damageUnit(def, unit.atk, { defer: true, source: unit });
      this.fire(unit, 'onAttack', { attackTarget: def, attackIndex: 1 });
      this.sweepDead();
      return;
    }
    this.log(`${unit.name} 立即攻击 ${foe.name}，造成 ${unit.level} 点生命伤害。`);
    this.damagePlayer(foe.id, unit.level, unit);
  }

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

    let chosenUnit = null;
    const tgt = a.target || {};
    if (def.target === 'enemyUnit' || def.target === 'unit') {
      if (tgt.side === 'ally' && def.target === 'unit') {
        chosenUnit = this.owUnit(pid, String(tgt.uid));
      } else {
        chosenUnit = this.foeUnit(pid, String(tgt.uid));
      }
      if (!chosenUnit) fail('需要选择一个单位');
      if (chosenUnit.owner !== pid) {
        if (!this.targetable(pid, chosenUnit)) fail('该单位处于隐匿状态');
        if (chosenUnit.kw && chosenUnit.kw.immuneCmd) fail(`${chosenUnit.name} 不受敌方指令影响`);
      }
    } else if (def.target === 'allyUnit') {
      chosenUnit = this.owUnit(pid, String(tgt.uid));
      if (!chosenUnit) fail('需要选择一个己方单位');
    }

    let cost = def.cost || 0;
    // 每使用过 1 次，消耗 +N（单刀直入）
    if (def.costPerUse) cost += (p.commandUses[card.cid] || 0) * def.costPerUse;
    // 动态费用：例如霸王色，场上有 Ⅴ 级时只花 1 点
    if (def.costIf && def.costIf.level && p.field.some((u) => u && u.level >= def.costIf.level)) {
      cost = def.costIf.cost;
    }
    if (def.kw && def.kw.immediate) cost = 0;
    // “每回合第 2 张指令 -1 消耗”（若狭悠里），不叠加
    const hasDiscount = p.field.some((u) => u && u.cmdDiscount);
    if (hasDiscount && p.commandsUsedThisTurn >= 1) cost = Math.max(0, cost - 1);

    // 先把效果表确认好再扣费：一张没有效果的指令不该扣掉行动点
    const effects = Array.isArray(def.effects) ? def.effects : [];
    if (!effects.length) fail(`【${def.name}】这张指令还没有可结算的效果`);

    this.payAp(p, cost);

    const cmdIndex = p.commandsUsedThisTurn + 1;
    const inst = p.hand.splice(i, 1)[0];
    p.commandsUsedThisTurn += 1;
    this.log(`${p.name} 使用指令 ${def.name}（第 ${cmdIndex} 张）。`);
    const twice = this.ownHasKw(pid, 'doubleZeroCommand') && (def.cost || 0) === 0;
    for (let k = 0; k < (twice ? 2 : 1); k++) {
      effects.forEach((e) => this.applyEffect(pid, chosenUnit, e, { chosenUnit, cmdIndex, command: true }));
    }
    this.sweepDead();

    inst.uses += 1;
    const used = (p.commandUses[inst.cid] = (p.commandUses[inst.cid] || 0) + 1);
    if (used >= this.cfg.commandUsesBeforeExile || def.once) {
      p.exile.push(inst.cid);
      this.fireCard(pid, inst.cid, 'onExile');
      this.log(`${def.name} ${def.once ? '一次性，使用后除外' : '第 ' + used + ' 次使用，除外'}。`);
    } else {
      p.discard.push(inst.cid);
    }
    // 指令附带“结束回合”（一切都会结束 / K-ON / 茶）
    if (effects.some((e) => e.endTurn) && !this.over) {
      this.log(`${def.name} 的效果让 ${p.name} 结束回合。`);
      this.endTurn(pid);
    }
    return { ok: true };
  }

  doDeathrattle(pid, a) {
    const p = this.me(pid);
    const i = Number(a.grave);
    const cid = p.grave[i];
    if (!cid) fail('阵亡区没有这张牌');
    const def = CARDS[cid];
    if (!def.effects || !def.effects.onDeath) fail('这张牌没有亡计');
    p.grave.splice(i, 1);
    this.log(`${p.name} 发动亡计：${def.name}。`);
    p.deathrattleCount = (p.deathrattleCount || 0) + 1;
    p.field.forEach((u) => { if (u && !u.dead) this.fire(u, 'onDeathrattle', { cardId: cid }); });
    const times = this.ownHasKw(pid, 'doubleDeathrattle') ? 2 : 1;
    for (let k = 0; k < times; k++) {
      def.effects.onDeath.forEach((e) => {
        this.applyEffect(pid, { owner: pid, name: def.name }, e, {});
      });
    }
    this.sweepDead();
    p.exile.push(cid);
    this.log(`${def.name} 发动后除外。`);
    return { ok: true };
  }

  /* ---------------- 视角 ---------------- */

  unitView(u) {
    if (!u) return null;
    return {
      uid: u.uid, cardId: u.cardId, name: u.name, owner: u.owner,
      level: u.level, atk: u.atk, hp: u.hp, hpMax: u.hpMax,
      dur: u.dur, kw: u.kw, tapped: u.tapped, sick: u.sick,
      stunned: u.stunned, suppress: u.suppress, pressure: u.pressure,
      attacksLeft: u.attacksLeft, maxAttacks: u.maxAttacks,
      equipCount: (u.equip || []).length, info: u.info || null
    };
  }

  playerView(p, own) {
    return {
      id: p.id,
      name: p.name,
      deckId: p.deckId,
      life: p.life,
      ap: p.ap,
      deckCount: p.deck.length,
      handCount: p.hand.length,
      hand: own ? p.hand.map((c) => ({ cid: c.cid, uses: c.uses, atkBuff: c.hAtk || 0, hpBuff: c.hHp || 0 })) : null,
      field: p.field.map((u) => this.unitView(u)),
      devices: p.devices.map((u) => this.unitView(u)),
      discard: p.discard.slice(),
      grave: p.grave.slice(),
      exile: p.exile.slice(),
      mullDone: p.mullDone,
      // 需要玩家自己做选择的事（自己看得到，对手只知道“他在选”）
      pending: own ? (p.pending || []).slice() : (p.pending || []).length
    };
  }

  view(pid) {
    return {
      phase: this.phase,
      turn: this.turn,
      active: this.active,
      yourTurn: this.active === pid,
      first: this.first,
      winner: this.winner,
      slots: Math.max(this.cfg.fieldSlots, this.me(pid).field.length, this.foe(pid).field.length),
      freeLevel2: !!this.freeLevel2,
      soleAll: !!this.soleAll,
      me: this.playerView(this.me(pid), true),
      foe: this.playerView(this.foe(pid), false),
      log: this.logs.slice(-14)
    };
  }

  /* 观战视角：两家手牌都不公开，其余信息与牌桌上的公开信息一致 */
  specView() {
    const v = this.view('P1');
    v.me.hand = null;
    v.yourTurn = false;
    v.spectator = true;
    return v;
  }
}

module.exports = { Game, CARDS, DECKS: DB.decks, KW_TEXT: DB.KW_TEXT };
