'use strict';
/**
 * engine/game/core.js — 状态与单位：构造对局、玩家/单位的内存结构、光环重算（recalcAll）
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const DEFAULTS = require('../config');
const CARDS = DB.cards;
const DECKS = DB.decks;
const { otherOf, fail, shuffle, r5 } = require('../shared');

module.exports = {

  /* 构造函数在 engine.js（Game 的初始化只有一处，随机源与种子也在那里）。
     这里不要再写一份 constructor：两份初始化会出现两条不同的随机路径。 */


  /* ---------------- 基础工具 ---------------- */

  r5(n) {
    n = Number(n) || 0;
    if (n <= 0) return 0;
    const step = this.cfg.roundStep;
    return Math.min(this.cfg.maxNumber, Math.ceil(n / step) * step);
  },


  // 己方场上“装置伤害 +N”的光环合计（柴郡猫）
  deviceDamageBonus(pid) {
    return this.me(pid).field.reduce((n, u) => n + (u && u.kw && u.kw.deviceDamageBonus ? u.kw.deviceDamageBonus : 0), 0);
  },


  log(text) {
    this.logs.push({ i: this.logs.length + 1, text });
    if (this.logs.length > 200) this.logs.shift();
  },


  me(pid) { return this.players[pid]; },

  foe(pid) { return this.players[otherOf(pid)]; },


  owUnit(pid, uid) {
    const p = this.me(pid);
    return p.field.find((u) => u && u.uid === uid && !u.dead) || null;
  },

  foeUnit(pid, uid) {
    const p = this.foe(pid);
    return p.field.find((u) => u && u.uid === uid && !u.dead) || null;
  },

  slotOf(p, unit) { return p.field.findIndex((u) => u === unit); },


  // 是不是“自己这边唯一的一个单位”（下北泽的暑假会让全场都算唯一）
  isSoleOnField(u) {
    if (this.soleAll) return true;
    return this.me(u.owner).field.filter(Boolean).length === 1;
  },


  makePlayer(id, name, deck) {
    const list = this.expandDeck(deck);
    shuffle(list, this.rng);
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
      permRules: [],        // 永久效果账本：{mode:'levelEq'|'levelAtLeast', level, atk, hp}
      pending: []           // 待玩家做选择：{kind:'discard',n,reason} / {kind:'allyDamage',value,reason} / {kind:'suppress',sourceUid,selfHp,followUp,reason}
    };
  },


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
  },


  makeUnit(cid, owner) {
    const def = CARDS[cid];
    if (!def) fail('未知卡：' + cid);
    const dur = def.dur == null ? this.cfg.defaultDurability : def.dur;
    const isDevice = !!(def.kw && def.kw.device);
    const perm = this.permBonus(owner, cid);
    return {
      uid: 'u' + this.nextUid++,
      cardId: cid,
      name: def.name,
      owner,
      level: def.level,
      baseAtk: def.atk || 0,
      baseHp: def.hp || 0,
      atk: (def.atk || 0) + perm.atk,
      hp: (def.hp || 0) + perm.hp,
      hpMax: (def.hp || 0) + perm.hp,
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
      stunUntil: 0,
      suppress: 0,
      suppressLayers: [],
      pressure: 0,
      pressureLayers: [],
      impactUsed: false,
      maxAttacks: isDevice ? 0 : (def.kw && def.kw.double ? 2 : 1),
      attacksLeft: isDevice ? 0 : (def.kw && def.kw.double ? 2 : 1),
      attacksUsedThisTurn: 0,
      inherentUsed: false,
      dead: false
    };
  },


  /* ---------------- 光环 / 重新计算数值 ---------------- */

  // 永久账本：按印刷基础等级给己方（所有区域）的单位牌加成
  permBonus(pid, cid) {
    const p = this.me(pid);
    const d = CARDS[cid];
    const lv = d ? d.level : 0;
    let atk = 0;
    let hp = 0;
    (p.permRules || []).forEach((r) => {
      const hit = r.mode === 'levelEq' ? lv === r.level : lv >= r.level;
      if (hit) { atk += r.atk || 0; hp += r.hp || 0; }
    });
    return { atk, hp };
  },


  addPermRule(pid, rule) {
    const p = this.me(pid);
    p.permRules = p.permRules || [];
    p.permRules.push({
      mode: rule.mode === 'levelEq' ? 'levelEq' : 'levelAtLeast',
      level: Number(rule.level) || 0,
      atk: Number(rule.atk) || 0,
      hp: Number(rule.hp) || 0
    });
    this.recalcAll();
  },


  // 按“基础值 + 永久加成 + 装备”重新算一遍，再叠加所有光环。
  // 每次场上发生变化（部署、升变、阵亡、装备、返回）都要调一次。
  recalcAll() {
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((u) => {
        if (!u) return;
        const perm = this.permBonus(pid, u.cardId);
        u.atk = u.baseAtk + u.atkMod + perm.atk;
        u.hpMax = u.baseHp + u.hpMod + perm.hp;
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
          const ep = e.perm ? this.permBonus(pid, e.cid) : { atk: 0, hp: 0 };
          u.atk += (e.atk || 0) + ep.atk;
          u.hpMax += (e.hp || 0) + ep.hp;
          if (e.defense) u.equipDefBonus += e.defense;
          if (e.counter) u.equipCounter += e.counter;
        });
      });
    });
    // 装置不吃光环，但自身的永久加成要跟着重算
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).devices.forEach((d) => {
        if (!d || d.dead) return;
        const dp = this.permBonus(pid, d.cardId);
        d.atk = d.baseAtk + (d.atkMod || 0) + dp.atk;
        d.hpMax = d.baseHp + (d.hpMod || 0) + dp.hp;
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
  },


  // 某张卡的光环作用对象
  auraTargets(pid, src, a) {
    const p = this.me(pid);
    const all = p.field.filter(Boolean);
    switch (a.scope) {
      case 'self':
        return [src];
      // 唯一单位：己方场上只剩它自己（下北泽的暑假会让全场都算唯一）
      case 'selfIfSole':
        return this.isSoleOnField(src) ? [src] : [];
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
      // 己方场上印刷等级 ≥ N 的单位（可选是否含自己；鹿目圆）
      case 'ownFieldBaseLevelAtLeast':
        return all.filter((u) => {
          const d = CARDS[u.cardId];
          return d && d.level >= (a.level || 1) && (a.includeSelf || u !== src);
        });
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
};
