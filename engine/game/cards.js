'use strict';
/**
 * engine/game/cards.js — 牌库 / 手牌 / 弃牌 / 阵亡 / 除外 的流动，以及“等玩家选”的 pending 队列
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


  /* ---------------- 抽牌 / 弃牌 / 死亡 ---------------- */

  // 抽牌封锁：某些单位会让某类抽牌失效
  drawBlocked(pid, reason) {
    const p = this.me(pid);
    const foe = this.foe(pid);
    const has = (list, key) => list.some((u) => u && u.kw && u.kw[key]);
    // 由宇：在场时封锁双方整个回合开始阶段的所有抽牌（含回合开始时卡牌效果抽牌）
    if (this._inTurnStart && (has(p.field, 'blockAllTurnStartDraw') || has(foe.field, 'blockAllTurnStartDraw'))) {
      return '由宇封锁了回合开始阶段的抽牌';
    }
    if (reason === '回合开始') {
      // 力量：己方回合结束时无法抽牌；由宇：双方回合开始时无法抽牌
      if (has(p.field, 'blockTurnStartDraw')) return '效果封锁了回合开始的抽牌';
      if (has(foe.field, 'blockFoeTurnStartDraw')) return '对方效果封锁了回合开始的抽牌';
      if (has(p.field, 'blockAllTurnStartDraw') || has(foe.field, 'blockAllTurnStartDraw')) return '由宇封锁了回合开始的抽牌';
    }
    if (reason === '未使用行动点' || reason === '回合结束后') {
      if (has(p.field, 'blockEndDraw')) return '效果封锁了回合结束的抽牌';
      if (has(foe.field, 'blockFoeEndDraw')) return '对方效果封锁了回合结束的抽牌';
    }
    return null;
  },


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
        p.deck = shuffle(p.discard.slice(), this.rng);
        p.discard = [];
        this.log(`${p.name} 的弃牌区洗回牌库。`);
        p.field.forEach((u) => { if (u) this.fire(u, 'onShuffle', {}); });
      }
      // 牌库条目可能是 cid 字符串，也可能是 { cid, block:true }：抽到后把格挡标记带进手牌条目
      const entry = p.deck.pop();
      p.hand.push(handEntry(cidOf(entry), entry && entry.block));
      p.totalDraw++;
    }
    if (reason && n > 0) this.log(`${p.name} 抽 ${n} 张（${reason}），手牌 ${p.hand.length} 张。`);
  },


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
  },


  // 把一张牌放进弃牌区，并触发它的“进入弃牌区”效果
  // 第 2 参兼容 cid 字符串或区域条目 { cid, block }；格挡标记优先第 4 参，其次条目自带
  toDiscard(pid, cidOrEntry, reason, block) {
    const p = this.me(pid);
    const cid = cidOf(cidOrEntry);
    const blk = block != null ? block : !!(cidOrEntry && typeof cidOrEntry === 'object' && cidOrEntry.block);
    p.discard.push(zoneEntry(cid, blk));
    this.fireCard(pid, cid, 'onDiscard');
    if (reason) this.log(`${p.name} 的 ${CARDS[cid] ? CARDS[cid].name : cid} 进入弃牌区（${reason}）。`);
  },


  // 把一张牌放进阵亡区（非阵亡，只触发“进入阵亡区时”；阵亡走 killUnit）
  toGrave(pid, cidOrEntry, reason, block) {
    const p = this.me(pid);
    const cid = cidOf(cidOrEntry);
    const blk = block != null ? block : !!(cidOrEntry && typeof cidOrEntry === 'object' && cidOrEntry.block);
    p.grave.push(zoneEntry(cid, blk));
    this.fireCard(pid, cid, 'onGrave');
    if (reason) this.log(`${p.name} 的 ${CARDS[cid] ? CARDS[cid].name : cid} 进入阵亡区（${reason}）。`);
  },


  // 满开标记：带标记的单位进入弃牌区时一次性触发永久账本（levelEq 按这张牌的印刷等级，己方全区域 -10/-10）
  triggerDiscardPenalty(u) {
    if (!u || !u.discardPenalty) return false;
    const mark = u.discardPenalty;
    u.discardPenalty = null;
    this.addPermRule(u.owner, { mode: 'levelEq', level: mark.level, atk: mark.atk, hp: mark.hp });
    this.log(`${u.name} 的满开标记：己方等级 ${mark.level} 的单位永久 ${mark.atk}/${mark.hp}。`);
    return true;
  },


  // 满开标记随离场消除（返回手牌 / 除外 / 放逐 / 装备化 / 进阵亡区：只要不进弃牌区就不触发）
  clearDiscardPenalty(u) {
    if (u && u.discardPenalty) u.discardPenalty = null;
  },


  // 触发“某张卡”的效果（没有实体单位时用，例如它已经在阵亡区/弃牌区了）
  // 不再用 _firing 抑制嵌套触发：嵌套触发按调用顺序同步结算（后发先至）。
  fireCard(pid, cid, hook, ctx) {
    cid = cidOf(cid);
    const def = CARDS[cid];
    const list = def && ((def.effects && def.effects[hook]) || (hook === 'onDiscarded' && def.discardEffects) || (hook === 'onExile' && def.exileEffects));
    if (!list) return;
    list.forEach((e) => {
      this.applyEffect(pid, { owner: pid, name: def.name, cardId: cid, level: def.level }, e, ctx || {});
    });
  },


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
  },


  // 带筛选条件的弃牌：合法牌只有 1 张时自动弃；0 张跳过；多张时真人自己选（不可跳过）
  discardFiltered(pid, n, reason, filter) {
    const p = this.me(pid);
    const legal = [];
    let targetExcluded = false;
    // 升变结算期间升变目标牌不算可弃手牌：构造候选时就排除它，自动弃 / 待选 / 随机三条分支一致
    p.hand.forEach((c, i) => {
      if (!c) return;
      if (this._upgradingCard && c === this._upgradingCard) {
        if (this.matchDiscardFilter(c.cid, filter)) targetExcluded = true;
        return;
      }
      if (this.matchDiscardFilter(c.cid, filter)) legal.push(i);
    });
    if (!legal.length) return 0;
    n = Math.min(Number(n) || 1, legal.length);
    // 目标牌原本也算一张候选：它已确定用于升变，仍按原交互挂起，让玩家从剩余合法牌里选
    if (this.isHuman(pid) && (legal.length > n || targetExcluded)) {
      this.pushPending(pid, { kind: 'discard', n, reason: reason || '弃牌', filter: filter || null });
      return 0;
    }
    if (legal.length <= n) return this.discardNow(pid, n, legal, reason);
    const idxs = [];
    const pool = legal.slice();
    for (let k = 0; k < n; k++) idxs.push(pool.splice(this.rng.int(pool.length), 1)[0]);
    return this.discardNow(pid, n, idxs, reason);
  },


  matchDiscardFilter(cid, filter) {
    if (!filter) return true;
    const d = CARDS[cid];
    if (!d) return false;
    if (filter.type && d.type !== filter.type) return false;
    if (filter.minLevel && !(d.level >= filter.minLevel)) return false;
    if (filter.maxLevel && !(d.level <= filter.maxLevel)) return false;
    return true;
  },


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
      for (let k = 0; k < n; k++) idxs.push(pool.splice(this.rng.int(pool.length), 1)[0]);
    }
    idxs.sort((a, b) => b - a);
    const gone = [];
    idxs.forEach((i) => {
      const card = p.hand.splice(i, 1)[0];
      if (!card) return;
      gone.push(card.cid);
      p.discard.push(zoneEntry(card.cid, card.block));
      this.fireCard(pid, card.cid, 'onDiscard');
      this.fireCard(pid, card.cid, 'onDiscarded');
      this.notifyDiscard(pid, card.cid);
    });
    if (gone.length) {
      this.log(`${p.name} 弃掉 ${gone.map((c) => (CARDS[c] ? CARDS[c].name : c)).join('、')}${reason ? '（' + reason + '）' : ''}。`);
    }
    return gone.length;
  },


  pushPending(pid, item) {
    const p = this.me(pid);
    // 入场事务被待选打断期间新挂起的待选，都算作该事务续跑前必须完成的选择
    if (['P1', 'P2'].some((q) => (this.me(q).deploySuspend || []).length)) item.deployResume = true;
    p.pending = p.pending || [];
    p.pending.push(item);
    this.log(`${p.name} 需要选择：${item.reason || (item.kind === 'discard' ? '弃牌' : '承受伤害的单位')}。`);
  },


  hasPending(pid) {
    const p = this.me(pid);
    return !!(p && p.pending && p.pending.length);
  },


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
  },


  /* 让玩家选一个己方单位承受伤害；候选缺省为部署槽单位，可传含装置的候选；单候选自动、无候选不结算；非交互时随机 */
  needAllyDamage(pid, value, reason, source, candidates) {
    const p = this.me(pid);
    const list = (Array.isArray(candidates) ? candidates : p.field.filter(Boolean)).filter((u) => u && !u.dead);
    if (!list.length) return;
    // 来源只存 {owner,name}：待选会进快照与回放，不能塞可变单位对象
    const src = source ? { owner: source.owner, name: source.name } : null;
    if (list.length === 1) {
      this.damageUnit(list[0], value, { defer: true, source: src });
      this.sweepDead();
      return;
    }
    if (this.isHuman(pid)) {
      this.pushPending(pid, {
        kind: 'allyDamage', value: Number(value) || 0, reason: reason || '己方单位受到伤害',
        source: src, uids: list.map((u) => u.uid)
      });
      return;
    }
    const one = list[this.rng.int(list.length)];
    this.damageUnit(one, value, { defer: true, source: src });
    this.sweepDead();
  },


  /* 可选的压制目标：双方场上单位与装置，排除已离场、不可压制与按通用隐匿判定不可选者 */
  suppressTargets(pid) {
    const all = [];
    ['P1', 'P2'].forEach((q) => {
      this.fieldUnits(q).forEach((u) => { if (u && !u.dead) all.push(u); });
    });
    return all.filter((u) => !(u.kw && u.kw.unsuppressible) && this.targetable(pid, u));
  },


  /* 挂起一次“选择要压制的单位”；followUp 表示选完后还要按血量判定是否再选一次 */
  pushSuppressPending(pid, sourceUid, selfHp, followUp, reason) {
    this.pushPending(pid, {
      kind: 'suppress',
      sourceUid: sourceUid || null,
      selfHp: Number(selfHp) || 0,
      followUp: !!followUp,
      reason: reason || '选择要压制的单位'
    });
  },


  /* 施加 1 次压制；返回目标当前血量是否低于来源（虹夏）当前血量 */
  applySuppressPick(pid, unit, selfHp) {
    this.addSuppress(unit, 1, pid);
    this.log(`${unit.name} 被压制。`);
    return unit.hp < selfHp;
  },


  /* 虹夏：从双方场上单位与装置中选择并压制 1 个；若其当前血量比虹夏低，再选择并压制 1 个（可重复选同一张）
   * 交互模式挂起 pending；机器人/测试模式从同一名单随机结算 */
  needSuppressPick(pid, source, reason) {
    const list = this.suppressTargets(pid);
    if (!list.length) { this.log('场上没有可压制的单位。'); return; }
    const sourceUid = source && source.uid ? source.uid : null;
    const selfHp = source && source.uid ? source.hp : 999;
    if (this.isHuman(pid)) {
      this.pushSuppressPending(pid, sourceUid, selfHp, true, reason);
      return;
    }
    const first = list[this.rng.int(list.length)] || list[0];
    if (!this.applySuppressPick(pid, first, selfHp)) return;
    const second = list[this.rng.int(list.length)] || list[0];
    this.applySuppressPick(pid, second, selfHp);
  }
};
