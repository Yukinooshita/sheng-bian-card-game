'use strict';
/**
 * engine/ops/finale.js — 收尾类：唯一加成、按等级行动点、返回与亡计召回
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle, zoneEntry, handEntry } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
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
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx);
      if (!list.length) { this.log('敌方没有单位。'); break; }
      this.bounceUnit(list[this.rng.int(list.length)], this.ownHasKw(pid, 'bounceToDeck'));
      break;
    }
    // 随机 1 张敌方手牌放回牌库底（杉浦绫乃离场）
    case 'bounceEnemyHand': {
      const fp = this.foe(pid);
      if (!fp.hand.length) break;
      const i = this.rng.int(fp.hand.length);
      const card = fp.hand.splice(i, 1)[0];
      // 手牌放回牌库底保留格挡/随牌永久加成
      fp.deck.unshift(zoneEntry(card));
      this.log(`${fp.name} 的 1 张手牌被返回牌库底（${CARDS[card.cid].name}）。`);
      break;
    }
    // 鹰白一夜亡计：除外墓地 25 张，召回千夜
    case 'deathrattleRecall': {
      const p = this.me(pid);
      if (p.grave.length < (e.cost || 25)) { this.log(`墓地不足 ${e.cost || 25} 张，无法召回。`); break; }
      // 阵亡区条目（可能是对象）直接移入除外区，保留格挡标记
      for (let k = 0; k < (e.cost || 25); k++) p.exile.push(p.grave.pop());
      p.hand.push(handEntry(e.cid || 'x_noesis_5'));
      this.log(`${p.name} 除外墓地 ${e.cost || 25} 张，召回鹰白千夜。`);
      break;
    }
    // 少女终末旅行：按本回合因效果失去的行动点结算
    // 千都（mode=discard）：每 1 点让敌方随机弃 value 张；尤莉（mode=dur）：改走 apDurPickNext 逐次手选削耐久
    case 'apSpentPunish': {
      const n = Math.max(0, me.apEffectLossThisTurn || 0);
      if (!n) { this.log('本回合没有失去行动点，不结算。'); break; }
      if (e.mode === 'dur') { this.applyEffect(pid, source, { op: 'apDurPickNext', left: n }, ctx); break; }
      for (let k = 0; k < n; k++) this.discardRandom(otherOf(pid), e.value || 2);
      this.log(`按本回合失去的 ${n} 点行动点结算 ${n} 次。`);
      break;
    }
    // 尤莉亡计续选：每次挂起场上目标手选（side=any、含装置、可跳过；每轮重算候选所以可重复选同一张），
    // 选中即对该目标耐久 -1（装置走损失耐久时与装置离场规则，单位归零按凋亡规则）；
    // 剩余次数写在效果数据里（纯 JSON，可随待选进快照/回放），跳过或无候选也继续下一轮
    case 'apDurPickNext': {
      const left = Number(e.left) || 0;
      if (left <= 0) break;
      const next = left > 1 ? [{ op: 'apDurPickNext', left: left - 1 }] : [];
      this.pushFieldPick(pid, {
        side: 'any', devices: true, skip: true,
        reason: `尤莉：选择 1 张场上单位或装置耐久 -1（还剩 ${left} 次，可跳过）`,
        pickEffect: [{ op: 'durMinus', value: 1, target: 'chosen' }].concat(next),
        skipEffect: next
      });
      break;
    }
    // 尤莉：拥有者先、对方后，双方部署槽（槽序）+装置（部署序）里耐久 ≤ N 的进其主人弃牌区
    // 部署槽走 killUnit(u,false)（触发进入弃牌区时、不触发阵亡时）；装置走 discardDevice（不算阵亡）
    case 'destroyLowDur': {
      const max = e.value == null ? 2 : Number(e.value);
      [pid, otherOf(pid)].forEach((q) => {
        this.fieldUnits(q).forEach((u) => {
          if (u.dead || u.dur > max) return;
          this.log(`${u.name} 耐久 ≤${max}，进入弃牌区。`);
          if (u.kw && u.kw.device) this.discardDevice(u); else this.killUnit(u, false);
        });
      });
      break;
    }
    case 'shuffleCardIn': {
      const qp = this.me(pid);
      qp.deck.push(e.cid);
      qp.deck = shuffle(qp.deck, this.rng);
      this.log(`${CARDS[e.cid] ? CARDS[e.cid].name : e.cid} 被洗入 ${qp.name} 的牌库。`);
      qp.field.forEach((u) => { if (u) this.fire(u, 'onShuffle', {}); });
      break;
    }
    default:
      return false;
  }
  return true;
};
