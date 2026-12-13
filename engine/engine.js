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
const fail = (msg) => { throw new Error(msg); };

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
      extraSlots: 0         // 本回合临时增加的部署槽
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

  discardRandom(pid, n) {
    const p = this.me(pid);
    for (let k = 0; k < n; k++) {
      if (p.hand.length === 0) return;
      const i = Math.floor(Math.random() * p.hand.length);
      const card = p.hand.splice(i, 1)[0];
      p.discard.push(card.cid);
      this.log(`${p.name} 弃掉 ${CARDS[card.cid].name}。`);
      this.fireCard(pid, card.cid, 'onDiscard');
      this.notifyDiscard(pid);
    }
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
    const list = def && ((def.effects && def.effects[hook]) || (hook === 'onDiscard' && def.discardEffects));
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
      this.fireCard(unit.owner, unit.cardId, 'onGrave');
    } else {
      p.discard.push(unit.cardId);
      this.log(`${p.name} 的 ${unit.name} 耐久耗尽，进入弃牌区。`);
      this.fireCard(unit.owner, unit.cardId, 'onDiscard');
    }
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

  damageUnit(unit, amount, opts = {}) {
    if (!unit || unit.dead) return 0;
    let dmg = this.r5(amount);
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
    const lost = Number(amount) || 0;
    p.life -= lost;
    this.log(`${p.name} 失去 ${amount} 点生命，剩余 ${p.life}。`);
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
      this.draw(pid, this.cfg.drawPerTurn, '回合开始');
    }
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
    p.hand.forEach((h) => { h.hAtk = 0; h.hHp = 0; });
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
    return true;
  }

  applyEffect(pid, source, e, ctx) {
    ctx = ctx || {};
    if (!this.checkCond(pid, source, e, ctx)) return;
    // 只在第 N 次攻击时触发的效果（例如巴麻美）
    if (e.whenAttackIndex && ctx.attackIndex !== e.whenAttackIndex) return;
    const t = this.resolveTargets(pid, source, e.target, ctx, e);
    switch (e.op) {
      case 'damage': {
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
          this.damageUnit(u, v, { ignoreDefense: true, defer: true });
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
        t.units.forEach((u) => { u.dmg = 0; u.hp = u.hpMax; this.log(`${u.name} 被修复。`); });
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
          const one = list[Math.floor(Math.random() * list.length)];
          this.damageUnit(one, e.value || 20, { defer: true, source });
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
    try {
      if (this.phase === 'over') return { ok: false, error: '对局已结束' };

      if (a.type === 'mulligan') return this.doMulligan(pid, a);

      if (this.phase !== 'play') return { ok: false, error: '对局尚未开始' };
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
      return { ok: false, error: err.message };
    }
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
    const free = !!(def.kw && def.kw.freeSlot);
    const isDev = !!(def.kw && def.kw.device);
    const directTop = !!(def.kw && def.kw.directDeployIfNotTop) && !this.isUniqueTopLevel(pid, def.level);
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
    host.equip.push({ cid: card.cid, atk: def.atk || 0, hp: def.hp || 0 });
    this.recalcAll();
    this.log(`${p.name} 把 ${def.name} 装备到 ${host.name}（+${def.atk || 0}/+${def.hp || 0}）。`);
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
      if (foe.field.some(Boolean) && this.cfg.playerAttackRequiresEmptyField) {
        fail('敌方场上还有单位，不能攻击玩家');
      }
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
    // 动态费用：例如霸王色，场上有 Ⅴ 级时只花 1 点
    if (def.costIf && def.costIf.level && p.field.some((u) => u && u.level >= def.costIf.level)) {
      cost = def.costIf.cost;
    }
    if (def.kw && def.kw.immediate) cost = 0;
    // “每回合第 2 张指令 -1 消耗”（若狭悠里），不叠加
    const hasDiscount = p.field.some((u) => u && u.cmdDiscount);
    if (hasDiscount && p.commandsUsedThisTurn >= 1) cost = Math.max(0, cost - 1);
    this.payAp(p, cost);

    const cmdIndex = p.commandsUsedThisTurn + 1;
    const inst = p.hand.splice(i, 1)[0];
    p.commandsUsedThisTurn += 1;
    this.log(`${p.name} 使用指令 ${def.name}（第 ${cmdIndex} 张）。`);
    def.effects.forEach((e) => this.applyEffect(pid, chosenUnit, e, { chosenUnit, cmdIndex }));
    this.sweepDead();

    inst.uses += 1;
    const used = (p.commandUses[inst.cid] = (p.commandUses[inst.cid] || 0) + 1);
    if (used >= this.cfg.commandUsesBeforeExile || def.once) {
      p.exile.push(inst.cid);
      this.log(`${def.name} ${def.once ? '一次性，使用后除外' : '第 ' + used + ' 次使用，除外'}。`);
    } else {
      p.discard.push(inst.cid);
    }
    // 指令附带“结束回合”（一切都会结束 / K-ON / 茶）
    if (def.effects.some((e) => e.endTurn) && !this.over) {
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
    def.effects.onDeath.forEach((e) => {
      this.applyEffect(pid, { owner: pid, name: def.name }, e, {});
    });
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
      mullDone: p.mullDone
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
