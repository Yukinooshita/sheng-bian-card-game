'use strict';
/**
 * engine/ops/summon.js — 衍生物与回合：清场、额外攻击、行动点债务、等级与耐久
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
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
    default:
      return false;
  }
  return true;
};
