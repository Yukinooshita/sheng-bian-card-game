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
    // 阿卡林！：敌方 N 张手牌放回其牌库顶（02 共享待选：手牌所有者手选、不足全选、空手跳过、
    // 进其牌库顶、每张计 1 次被返回）；待选完成后由 after 独立判定：施放者场上没有单位
    //（带隐匿的单位不计入、装置计入）→ 施放者抽 N 张；敌方手牌不足 / 空手不影响这次判定
    case 'bounceEnemyOrDraw': {
      const n = e.value || 2;
      this.handToDeckTopAny(otherOf(pid), {
        value: n,
        reason: `阿卡林！：选择 ${n} 张手牌放回牌库顶（必须选满）`,
        after: [{ op: 'drawIfNoOwnUnit', value: n, forPid: pid }]
      });
      break;
    }
    // 阿卡林！续跑（纯数据 after 效果）：forPid 的场上没有单位时抽 N 张
    //（带隐匿的单位不计入、装置计入——与 checkCond 的 sole 同一口径）
    case 'drawIfNoOwnUnit': {
      const owner = e.forPid || pid;
      if (this.fieldUnits(owner).some((u) => !(u.kw && u.kw.stealth))) {
        this.log(`${this.me(owner).name} 场上有单位，不抽牌。`);
        break;
      }
      this.draw(owner, e.value || 2, '阿卡林');
      break;
    }
    // 娱乐部！：敌方接下来 N 个自己的回合内所有抽牌被封（重复施放刷新为 N、不叠加）；
    // 无论是否返回都封锁：先手选返回双方场上任意 1 张单位或装置（可跳过、敌方隐匿与
    // 「不受敌方指令影响」者不可选、无目标自动跳过；返回走 bounceUnit，千岁改道照常）
    case 'bounceAndBlockDraw': {
      const fp = this.foe(pid);
      const turns = e.value || 2;
      fp.noDrawTurns = Math.max(fp.noDrawTurns || 0, turns);
      this.log(`${fp.name} 下 ${turns} 个回合无法抽牌。`);
      const uids = [];
      [pid, otherOf(pid)].forEach((q) => {
        this.fieldUnits(q).forEach((u) => {
          if (!u || u.dead) return;
          if (u.owner !== pid && !this.targetable(pid, u)) return;
          if (this.isCommandImmune(pid, u, ctx)) return;
          uids.push(String(u.uid));
        });
      });
      if (!uids.length) { this.log('没有可以返回的单位或装置。'); break; }
      this.pushFieldPick(pid, {
        side: 'any', devices: true, skip: true, uids,
        reason: '娱乐部！：选择 1 张场上的单位或装置返回（可跳过）',
        pickEffect: [{ op: 'bounceAutoHit' }],
        skipEffect: []
      });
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
    // 终末：拥有者先、对方后，双方各自把手牌加入墓地直到只剩 N 张（进阵亡区、只触发进入阵亡区时）
    // 手牌 ≤N 或空手跳过；手牌多于 N 张的一方由手牌所有者手选、必须选满；非交互按 rng 选满；
    // 指令里用 _pause 挂起，双方都选完才由 picks 续跑收尾并累计指令次数
    case 'discardToHandSize': {
      const flow = { n: e.value == null ? 2 : Number(e.value), oi: 0, order: [pid, otherOf(pid)] };
      const res = downToStep(this, flow);
      if (!res.pause) break;
      const item = Object.assign({ forPid: res.forPid }, downToItem(flow, res.need));
      if (ctx && ctx.command) { this._pause = item; break; }
      this.pushPending(res.forPid, item);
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
        // 手牌进阵亡区保留格挡/随牌永久加成
        this.toGrave(pid, card);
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
          // 指令手牌进弃牌区保留格挡/随牌永久加成
          p.discard.push(zoneEntry(card));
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
// 终末待选条目：任意张模式的必须选满（exact）变体，带流程状态（纯数据，可随待选进快照/回放）
function downToItem(flow, need) {
  return {
    kind: 'handToGravePick', mode: 'shoujoendDownTo', any: true, exact: true, max: need, flow,
    reason: `终末：选择 ${need} 张手牌加入墓地（必须选满）`
  };
}
// 终末流程推进：按 order 逐方结算；手牌多于 n 张且是真人就挂起让手牌所有者手选，
// 非交互 / 机器人按 rng 取满（顺序取随机下标）；手牌 ≤n 或空手直接跳过这一方
function downToStep(g, flow) {
  while (flow.oi < flow.order.length) {
    const q = flow.order[flow.oi], qp = g.me(q);
    const need = qp.hand.length - flow.n;
    if (need <= 0) { flow.oi += 1; continue; }
    if (g.isHuman(q)) return { pause: true, forPid: q, need };
    const picks = [];
    for (let k = 0; k < need; k++) picks.push(g.rng.int(qp.hand.length - k));
    picks.sort((x, y) => y - x).forEach((i) => {
      const card = qp.hand.splice(i, 1)[0];
      if (card) g.toGrave(q, card);
    });
    g.log(`${qp.name} 将 ${need} 张手牌加入墓地（终末）。`);
    flow.oi += 1;
  }
  return { done: true };
}
// 终末待选解析：必须选满 max 张（不足或超张都拒绝），选中的手牌加入墓地，随后轮到对方或收尾指令
function downToPick(g, pid, item, a) {
  const p = g.me(pid);
  const need = Number(item.max) || 0;
  const picks = Array.isArray(a.cards) ? [...new Set(a.cards.map(Number))] : [];
  if (picks.some((i) => !(i >= 0 && i < p.hand.length))) fail('选择不合法');
  if (picks.length !== need) fail(`必须先选满 ${need} 张手牌加入墓地`);
  p.pending = p.pending.filter((x) => x !== item);
  picks.slice().sort((x, y) => y - x).forEach((i) => {
    const card = p.hand.splice(i, 1)[0];
    if (card) g.toGrave(pid, card);
  });
  g.log(`${p.name} 将 ${picks.length} 张手牌加入墓地（终末）。`);
  item.flow.oi += 1;
  const res = downToStep(g, item.flow);
  if (res.pause) {
    g.pushPending(res.forPid, Object.assign({}, item, downToItem(item.flow, res.need)));
    return { ok: true };
  }
  return g.resumeCommandFromItem((item.cmd && item.cmd.pid) || pid, item);
}
module.exports.downToPick = downToPick;
