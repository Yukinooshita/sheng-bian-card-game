'use strict';
/**
 * engine/game/turnend.js — 回合结束与被打断后的续跑：回合末触发队列、双方选牌推进、收尾换人
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上。
 * 回合末队列项是纯数据 { uid, own }（own 表示是否当前回合方），随玩家状态进快照与回滚。
 */
const CARDS = require('../cards').cards;
const { otherOf, zoneEntry, handEntry } = require('../shared');
const noesisOps = require('../ops/noesis'); // 小夜美攻击前弃牌流程在 engine/ops/noesis.js

module.exports = {

  /* ---------------- 待选打断后的续跑（回合结束 / 攻击前弃牌） ---------------- */

  // 双方任一玩家还有待选或入场事务没收尾：此时不能推进被打断流程的下一步
  choiceBusy() {
    return ['P1', 'P2'].some((q) => (this.me(q).pending || []).length) || this.deployBusy();
  },

  /* 候选全部离场的 fieldPick 待选（例如唯一候选的小夜美自己因致命伤阵亡）：立即按「无目标跳过」结算完，
   * 不能因为 skip=false 把玩家锁在待选里；skipEffect 可能再清空别的待选，所以扫到稳定为止 */
  settleEmptyFieldPicks() {
    if (this._settling) return;
    this._settling = true;
    try {
      let again = true;
      while (again && this.phase === 'play') {
        again = false;
        ['P1', 'P2'].forEach((q) => {
          const p = this.me(q);
          (p.pending || []).slice().forEach((item) => {
            if (!item || item.kind !== 'fieldPick' || this.fieldPickTargets(q, item).length) return;
            p.pending = p.pending.filter((x) => x !== item);
            this.log(`${p.name} 没有可选的合法目标，跳过选择。`);
            this.fieldPickRun(q, item, null);
            again = true;
          });
        });
      }
    } finally {
      this._settling = false;
    }
  },

  /* 待选清空后的续跑入口（commands.js 每次成功动作后调用）：
   * 先把候选已全部离场的 fieldPick 待选按无目标跳过结掉；回合结束被选牌打断（由羽 / 自动机械）→ 续跑剩余队列与收尾；
   * 攻击前弃牌被选牌打断（小夜美）→ 续跑本次攻击。双方都还有待选或入场事务没完时不续跑，等下一次动作再看 */
  afterPendingResume() {
    if (this.phase !== 'play') return;
    this.settleEmptyFieldPicks();
    if (this.choiceBusy()) return;
    ['P1', 'P2'].forEach((q) => {
      const p = this.me(q);
      const ec = p.endTurnResume;
      if (ec && ec.turn === this.turn && ec.pid === q && this.active === q) this.runEndTurn(q, ec);
      if (p.attackResume && p.attackResume.pid === q && this.active === q) noesisOps.resumeAttackFuel(this, q);
    });
  },

  /* 回合末队列：当前回合方部署槽单位（槽序，触发 onTurnEnd 再 onAnyTurnEnd）→ 对方部署槽单位（槽序，仅 onAnyTurnEnd）；
   * 装置不在部署槽里，照旧不触发 */
  _turnEndQueue(pid) {
    const mine = this.me(pid).field.filter(Boolean).map((u) => ({ uid: u.uid, own: true }));
    const theirs = this.foe(pid).field.filter(Boolean).map((u) => ({ uid: u.uid, own: false }));
    return mine.concat(theirs);
  },

  // 队列项 → 场上单位：按 own 到对应一方部署槽按 uid 找，已离场或已阵亡的不再触发
  _turnEndUnit(pid, item) {
    if (!item) return null;
    const owner = item.own ? pid : otherOf(pid);
    const u = this.me(owner).field.find((x) => x && String(x.uid) === String(item.uid));
    return u && !u.dead ? u : null;
  },

  /* 回合结束：按队列逐个触发（装置不触发，与旧行为一致）。
   * 由羽 / 鹰白一夜的选牌会挂起 handToGravePick，自动机械的双方弃牌会挂起 discard：
   * 把「剩余 { uid, own } 队列 + 双方选牌阶段」存进当前回合方 p.endTurnResume
   * （纯 JSON，随玩家状态进快照/回滚）后直接返回——不换人、其它动作被待选挡住，待选清空后由
   * afterPendingResume 以同一 ctx 续跑；全部触发完才 finishEndTurn 收尾换人；对局已结束（phase=over）不换人 */
  runEndTurn(pid, resume) {
    const p = this.me(pid);
    if (resume && (resume.pid !== pid || resume.turn !== this.turn || this.active !== pid)) {
      delete p.endTurnResume;
      return;
    }
    const ctx = resume
      ? { pid, turn: this.turn, queue: (resume.queue || []).slice(), both: resume.both || null }
      : { pid, turn: this.turn, queue: this._turnEndQueue(pid), both: null };
    delete p.endTurnResume;
    // 续跑时若上次挂着未结算完的双方选牌触发，先把它推进完再继续后面的单位
    while (ctx.both || ctx.queue.length) {
      if (!ctx.both) {
        const item = ctx.queue.shift();
        const u = this._turnEndUnit(pid, item);
        if (!u) continue;
        this._turnEndBoth = null;
        if (item.own) {
          this.fire(u, 'onTurnEnd', {});
          if (this.phase === 'over') return;
        }
        this.fire(u, 'onAnyTurnEnd', {});
        if (this.phase === 'over') return;
        ctx.both = this._turnEndBoth || null;
        this._turnEndBoth = null;
        if (!ctx.both) {
          if (!this.choiceBusy()) continue;
          // 只有待选（例如自动机械的交互弃牌）打断：存下剩余队列，待选清空后续跑
          p.endTurnResume = { pid, turn: this.turn, queue: ctx.queue, both: null };
          return;
        }
      }
      this.advanceTurnEndBoth(pid, ctx.both);
      if (this.phase === 'over') return;
      if (this.choiceBusy()) {
        p.endTurnResume = { pid, turn: this.turn, queue: ctx.queue, both: ctx.both };
        return;
      }
      ctx.both = null;
    }
    this.finishEndTurn(pid);
  },

  /* 回合末「双方各手选 pick 张入墓、选完拥有者生成 count 张 cid 入手牌」的推进（不抽牌）：
   * 由羽 pick=1/value=2，鹰白一夜 pick=3/value=6；拥有者先、对方后，空手跳过、不足 pick 张弃光；
   * st 为纯 JSON，可跨挂起保存在 endTurnResume；每步先把 stage 推到下一步，所以挂起回来直接从下一步续跑 */
  advanceTurnEndBoth(pid, st) {
    const pick = Math.max(1, Number(st.pick) || 1);
    const label = st.name || '由羽';
    while (st.stage !== 'done') {
      if (st.stage === 'owner') {
        st.stage = 'foe';
        this.pickHandToGrave(pid, pick, `${label}：${this.me(pid).name} 选择 ${pick} 张手牌加入墓地`);
      } else {
        st.stage = 'done';
        this.pickHandToGrave(otherOf(pid), pick, `${label}：${this.foe(pid).name} 选择 ${pick} 张手牌加入墓地`);
      }
      if (this.choiceBusy()) return st;
    }
    const p = this.me(pid);
    for (let k = 0; k < st.count; k++) p.hand.push(handEntry(st.cid));
    this.log(`${p.name} 获得 ${st.count} 张“${CARDS[st.cid] ? CARDS[st.cid].name : st.cid}”。`);
    return st;
  },

  /* 手选 pick 张手牌入墓：空手跳过；不足 pick 张弃光；真人多于 pick 张挂起（必须选满）；非交互按 rng 抽 pick 张 */
  pickHandToGrave(pid, pick, reason) {
    const p = this.me(pid);
    if (!p.hand.length) { this.log(`${p.name} 没有手牌，跳过。`); return; }
    this.handToGraveAny(pid, { exact: Math.max(1, Number(pick) || 1), reason });
  },

  /* 回合结束收尾：碎裂阵亡 → 未用行动点抽牌 → 临时部署加成到期 → 手牌累积加成清零 →
   * 幻象除外 → 临时加成倒计时 → 限制解除倒计时 → 不可视境界线到点 → 换人开对方回合 */
  finishEndTurn(pid) {
    const p = this.me(pid);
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
    // 娱乐部！：本回合（含上面的未用行动点换抽）都结算完才递减 noDrawTurns，
    // 所以被封锁的 N 个自己的回合里回合开始抽、效果抽、结束换抽全部被封，第 N+1 个自己的回合恢复
    if (p.noDrawTurns > 0) p.noDrawTurns -= 1;
    // 临时部署加成（滑滑蛋）：己方两个回合结束后失效（部署槽单位与装置一起撤）
    if (p.deployBuff) {
      p.deployBuff.left -= 1;
      if (p.deployBuff.left <= 0) {
        p.field.concat(p.devices || []).forEach((u) => {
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
        const h = p.hand.splice(hi, 1)[0];
        p.exile.push(zoneEntry(h));
        this.log(`${CARDS[cid] ? CARDS[cid].name : cid} 到点被除外。`);
      });
      p.pendingExile = [];
    }
    this.recalcAll();
    p.ap = 0;
    this.expireStatuses(this.turn);
    this.active = otherOf(pid);
    this.beginTurn();
  }
};
