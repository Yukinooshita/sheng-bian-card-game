'use strict';
/**
 * engine/ops/hand.js — 手牌上限 / 抽牌封锁 / 临时加成
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle, zoneEntry } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    // 阿卡林：返回 2 张敌方单位；自己场上没有单位时抽 2 张
    case 'bounceEnemyOrDraw': {
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx);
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
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx);
      if (list.length) this.bounceUnit(list[this.rng.int(list.length)], this.ownHasKw(pid, 'bounceToDeck'));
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
          const i = this.rng.int(p.hand.length);
          const card = p.hand.splice(i, 1)[0];
          // 手牌进阵亡区保留格挡标记
          this.toGrave(q, card.cid, null, card.block);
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
        const i = this.rng.int(p.hand.length);
        const card = p.hand.splice(i, 1)[0];
        // 手牌进阵亡区保留格挡标记
        this.toGrave(pid, card.cid, null, card.block);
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
          const card = p.hand.splice(i, 1)[0];
          // 指令手牌进弃牌区保留格挡标记
          p.discard.push(zoneEntry(card.cid, card.block));
          n += 1;
          this.fireCard(pid, card.cid, 'onDiscard');
          this.fireCard(pid, card.cid, 'onDiscarded');
          this.notifyDiscard(pid);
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
    // 由手牌所有者自己挑 N 张弃掉（真人暂停指令后续效果，选完再续跑；机器人/非交互随机弃）；
    // 不足弃光、空手跳过（毁坏）
    case 'discardChoice': {
      const n = Number(e.value) || 0;
      if (n <= 0 || !me.hand.length) { this.log('没有可弃的手牌，跳过弃牌。'); break; }
      if (this.isHuman(pid)) {
        this._pause = { kind: 'discard', n: Math.min(n, me.hand.length), reason: e.reason || '选择弃牌' };
        break;
      }
      this.discardNow(pid, n, null, e.reason || '效果弃牌');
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
    default:
      return false;
  }
  return true;
};
