'use strict';
/**
 * engine/game/core.js — 状态与单位：玩家/单位的内存结构、基础工具与单位构造
 * （永久账本与光环重算已拆到 engine/game/recalc.js，避免本文件超过 400 行）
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


  // 己方在场单位：部署槽里的单位 + 装置区里未离场的装置（装置算在场单位）
  fieldUnits(pid) {
    const p = this.me(pid);
    return p.field.filter(Boolean).concat((p.devices || []).filter((d) => d && !d.dead));
  },

  // 在双方在场单位（field + devices）中按 uid 找一个未离场的单位
  unitOnField(uid) {
    const key = String(uid);
    for (const q of ['P1', 'P2']) {
      const p = this.me(q);
      const u = p.field.filter(Boolean).concat(p.devices || []).find((x) => x && !x.dead && String(x.uid) === key);
      if (u) return u;
    }
    return null;
  },


  // 格挡是否可用：未离场、本次在场还没消耗过，且（牌面/手牌带来的永久格挡 或 光环条件提供的格挡）
  unitHasBlock(u) {
    return !u || u.dead ? false : (!u.blockUsed && !!(u.blockGranted || u._auraBlock));
  },


  // 是不是“自己这边唯一的一个单位”：装置算己方单位、其它带隐匿的单位不计入（下北泽的暑假会让全场都算唯一）
  isSoleOnField(u) {
    if (this.soleAll) return true;
    return !this.fieldUnits(u.owner).some((x) => x !== u && !(x.kw && x.kw.stealth));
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
      devices: [],          // 装置：不占部署槽、不能攻击、每回合掉耐久（可成为光环目标）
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
      apEffectLossThisTurn: 0, // 本回合因效果额外失去的行动点（少女终末旅行：行动点债/大雪/压制/遏制）
      deathsThisTurn: 0,    // 本回合己方阵亡数（里见莲 / 神明）
      deathsLastTurn: 0,
      deathrattleCount: 0,  // 本回合发动亡计次数（少女终末旅行）
      deathrattleTimesThisTurn: 0,  // 本回合己方触发亡计的次数（双倍按 2 次计）
      deathrattleTimesLastTurn: 0,  // 上一个己方回合触发亡计的次数（十年后八月的重逢）
      pendingExile: [],     // 到点要除外的牌（不可视境界线）
      pendingRecall: [],    // 被放逐的牌：{ cid, turn, level, block }，到指定回合开始召回展开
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
    // 新单位还未被改过等级，永久账本按卡面等级算（不传 liveLevel）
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
      permAtk: 0,     // 随牌实体跨区域的永久加成（carry buff）
      permHp: 0,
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
      blockGranted: false, // 牌面/手牌带来的格挡（跟牌跨区域保留，离场后恢复可用）
      blockUsed: false,    // 本次在场是否已消耗过格挡
      _auraBlock: false,   // 光环条件提供的格挡（recalcAll 维护，不写进 kw）
      dead: false
    };
  }
};
