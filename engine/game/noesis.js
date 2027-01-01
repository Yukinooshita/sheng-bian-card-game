'use strict';
/**
 * engine/game/noesis.js — 共享待选：手选任意张手牌入墓（handToGravePick 的 any 模式）
 * 与场上目标手选待选（fieldPick）；以及被待选打断后需要续跑的流程（回合结束 / 攻击前弃牌）
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上。
 * 待选条目会进快照与回放，所以里面只放纯数据（不塞可变单位对象）。
 */
const CARDS = require('../cards').cards;
const { fail, otherOf, cidOf, zoneEntry, handEntry } = require('../shared');
const anotherOps = require('../ops/another'); // Another（樱木/赤泽/风见）待选解析在 engine/ops/another.js
const noesisOps = require('../ops/noesis'); // 小夜美攻击前弃牌流程在 engine/ops/noesis.js

// 待选条目里只存纯数据来源 { owner, name }，执行效果时再交给 applyEffect
function srcOf(o) {
  const s = o && o.src;
  if (s && s.owner) return { owner: s.owner, name: s.name || '' };
  return null;
}

function pickSource(item, pid) {
  return (item && item.src) || { owner: pid, name: '' };
}

module.exports = {

  /* ---------------- 手选加入墓地待选（单张 / 任意张） ---------------- */

  /* 奇迹与魔法第 1 步：选 1 张手牌放入墓地；mode=anotherGrave（樱木/赤泽）只入墓地并按需补抽；
   * any=true 是任意张模式（0~max 张、下标数组、可 0 张），由 doHandToGraveAny 解析 */
  doHandToGravePick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'handToGravePick');
    if (!item) fail('现在没有要放进墓地的手牌');
    if (item.any) return this.doHandToGraveAny(pid, item, a);
    const i = Number(a.hand);
    if (!(i >= 0 && i < p.hand.length)) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    if (item.mode === 'anotherGrave') return anotherOps.gravePick(this, pid, item, i);
    if (item.mode === 'anotherGraveBottom') return anotherOps.graveBottomPick(this, pid, item, i); // 见崎鸣：墓地底
    const card = p.hand.splice(i, 1)[0];
    this.toGrave(pid, card);
    this.log(`${p.name} 将 ${CARDS[card.cid].name} 放入墓地（奇迹与魔法）。`);
    // 阵亡区条目可能是 cid 字符串或 { cid, block } 对象
    const hasUnit = p.grave.some((raw) => {
      const cid = cidOf(raw);
      return CARDS[cid] && CARDS[cid].type === 'unit';
    });
    if (!hasUnit) {
      this.log('己方墓地没有单位牌，奇迹与魔法后半跳过。');
      return this.finishCommandCard(pid, item.cmd);
    }
    this.pushPending(pid, {
      kind: 'graveUnitPick',
      reason: '奇迹与魔法：从己方阵亡区选择 1 张单位加入手牌',
      cmd: item.cmd
    });
    return { ok: true };
  },

  /* 开一次「手选任意张手牌（0~max 张，可 0 张）加入墓地」：
   * 真人挂起 handToGravePick（any）待选；空手或 max=0 不挂起、按 0 张续跑；
   * 非交互用 rng 取张数（0..limit）再逐张随机取下标，同一 seed 结果一致；
   * 传 exact: N 时表示必须恰好选 N 张（不足按手牌数全取）：真人手牌正好全被选走时直选不挂起，
   * 非交互直接按 rng 取满 N 张（由羽选牌用） */
  handToGraveAny(pid, opts) {
    const o = opts || {};
    const p = this.me(pid);
    const exact = o.exact != null;
    const cap = exact ? Math.max(0, Number(o.exact) || 0)
      : (o.max == null ? p.hand.length : Math.max(0, Number(o.max) || 0));
    const limit = Math.min(cap, p.hand.length);
    const item = {
      kind: 'handToGravePick', any: true, max: limit,
      reason: o.reason || (exact ? `选择 ${limit} 张手牌加入墓地（必须选满）` : `选择任意张手牌加入墓地（最多 ${limit} 张，可不选）`),
      after: Array.isArray(o.after) ? o.after : [],
      src: srcOf(o)
    };
    if (exact) item.exact = true;
    if (limit <= 0) {
      this.log(`${p.name} 没有可加入墓地的手牌，跳过。`);
      return this.handToGraveRun(pid, item, []);
    }
    // 恰好全部手牌都要进墓时没有选择余地，真人也直选（只剩 1 张的由羽不挂起）
    if (this.isHuman(pid) && !(exact && limit === p.hand.length)) {
      this.pushPending(pid, item);
      return { ok: true };
    }
    const pool = p.hand.map((_, i) => i);
    const picks = [];
    const n = exact ? limit : this.rng.int(limit + 1);
    for (let k = 0; k < n; k++) picks.push(pool.splice(this.rng.int(pool.length), 1)[0]);
    return this.handToGraveRun(pid, item, picks);
  },

  /* 任意张模式提交：cards 为手牌下标数组（可为空，即 0 张）；越界、超过上限或 exact 没选满都拒绝 */
  doHandToGraveAny(pid, item, a) {
    const p = this.me(pid);
    const picks = Array.isArray(a.cards) ? [...new Set(a.cards.map(Number))] : [];
    const limit = item.max == null ? p.hand.length : Number(item.max);
    if (picks.some((i) => !(i >= 0 && i < p.hand.length))) fail('选择不合法');
    if (picks.length > limit) fail(`最多只能选择 ${limit} 张手牌`);
    if (item.exact && picks.length !== limit) fail(`必须选择 ${limit} 张手牌`);
    p.pending = p.pending.filter((x) => x !== item);
    return this.handToGraveRun(pid, item, picks);
  },

  /* 逐张加入墓地（降序取下标，进墓触发的加手牌不会挪动还没取的下标），再按 after 纯数据效果续跑 */
  handToGraveRun(pid, item, picks) {
    const p = this.me(pid);
    const list = (picks || []).slice().sort((x, y) => y - x);
    list.forEach((i) => {
      const card = p.hand.splice(i, 1)[0];
      if (card) this.toGrave(pid, card);
    });
    if (list.length) this.log(`${p.name} 将 ${list.length} 张手牌加入墓地。`);
    const src = pickSource(item, pid);
    // 续跑效果可能要看“加入了几张”（每加入 1 张 +N 之类）
    const ctx = { handToGraveCount: list.length };
    (Array.isArray(item.after) ? item.after : []).forEach((e) => this.applyEffect(pid, src, e, ctx));
    this.sweepDead();
    return { ok: true };
  },

  /* ---------------- 场上目标手选待选（fieldPick） ---------------- */

  /* 当前待选的全部合法目标：候选 = fieldUnits（部署槽 + 装置）；
   * 给了 uids 就只认 uids，否则按 side（ally/any）、devices（是否含装置）与敌方隐匿（targetable）过滤；
   * suppressible=true 时按「可压制候选」过滤：排除不可压制单位，双方都过通用 targetable（小夜美） */
  fieldPickTargets(pid, item) {
    const sides = item.side === 'ally' ? [pid] : [pid, otherOf(pid)];
    const uids = Array.isArray(item.uids) && item.uids.length ? item.uids.map(String) : null;
    const out = [];
    sides.forEach((q) => {
      this.fieldUnits(q).forEach((u) => {
        if (!u || u.dead) return;
        if (uids) { if (uids.indexOf(String(u.uid)) >= 0) out.push(u); return; }
        if (!item.devices && u.kw && u.kw.device) return;
        if (item.suppressible) {
          if ((u.kw && u.kw.unsuppressible) || !this.targetable(pid, u)) return;
        } else if (q !== pid && !this.targetable(pid, u)) return;
        out.push(u);
      });
    });
    return out;
  },

  /* 开一次场上目标手选：有候选时真人挂起 fieldPick 待选，非交互按 rng 选 1 张（不跳过）；
   * 没有候选不挂起、直接按 skipEffect 续跑；每轮调用都重算候选（所以可以连续选到同一张） */
  pushFieldPick(pid, opts) {
    const o = opts || {};
    const item = {
      kind: 'fieldPick',
      side: o.side === 'ally' ? 'ally' : 'any',
      devices: !!o.devices,
      skip: !!o.skip,
      reason: o.reason || '选择场上的目标',
      pickEffect: Array.isArray(o.pickEffect) ? o.pickEffect : [],
      skipEffect: Array.isArray(o.skipEffect) ? o.skipEffect : [],
      src: srcOf(o)
    };
    if (o.suppressible) item.suppressible = true;
    if (Array.isArray(o.uids) && o.uids.length) item.uids = o.uids.map(String);
    const list = this.fieldPickTargets(pid, item);
    if (!list.length) {
      this.log(`${this.me(pid).name} 没有可选的合法目标，跳过选择。`);
      return this.fieldPickRun(pid, item, null);
    }
    if (this.isHuman(pid)) {
      this.pushPending(pid, item);
      return { ok: true };
    }
    return this.fieldPickRun(pid, item, list[this.rng.int(list.length)]);
  },

  /* 场上目标待选提交：uid 必须是当前合法候选之一；skip 只在允许跳过时可用。
   * 候选在答复前全部离场（例如唯一候选的小夜美自己因致命伤阵亡）时按无目标跳过处理——
   * 即使这个效果写的是不可跳过（skip=false），也不能把玩家永久锁在待选里 */
  doFieldPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'fieldPick');
    if (!item) fail('现在没有要选择的场上目标');
    if (!this.fieldPickTargets(pid, item).length) {
      p.pending = p.pending.filter((x) => x !== item);
      this.log(`${p.name} 没有可选的合法目标，跳过选择。`);
      return this.fieldPickRun(pid, item, null);
    }
    if (a.skip === true) {
      if (!item.skip) fail('这个效果不能跳过');
      p.pending = p.pending.filter((x) => x !== item);
      this.log(`${p.name} 跳过了这次选择。`);
      return this.fieldPickRun(pid, item, null);
    }
    const uid = String(a.uid == null ? '' : a.uid);
    const chosen = this.fieldPickTargets(pid, item).find((u) => String(u.uid) === uid);
    if (!chosen) fail('需要选择一个合法的场上目标');
    p.pending = p.pending.filter((x) => x !== item);
    this.log(`${p.name} 选择了 ${chosen.name}。`);
    return this.fieldPickRun(pid, item, chosen);
  },

  /* 以所选单位为 chosenUnit 执行 pickEffect；跳过或没有候选时执行 skipEffect（都是纯数据效果） */
  fieldPickRun(pid, item, unit) {
    const src = pickSource(item, pid);
    const ctx = { chosenUnit: unit || null, chosenUid: unit ? unit.uid : null };
    const list = unit ? item.pickEffect : item.skipEffect;
    (Array.isArray(list) ? list : []).forEach((e) => this.applyEffect(pid, src, e, ctx));
    this.sweepDead();
    return { ok: true };
  },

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
   * 先把候选已全部离场的 fieldPick 待选按无目标跳过结掉；回合结束被选牌打断（由羽）→ 续跑剩余 onTurnEnd 与收尾；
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

  /* 回合结束（原 turn.js endTurn 主体）：己方部署槽单位按槽序逐个触发 onTurnEnd（装置不触发，与旧行为一致）。
   * 由羽 / 鹰白一夜的选牌会挂起 handToGravePick：把「剩余 uid 队列 + 双方选牌阶段」存进当前回合方 p.endTurnResume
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
      : { pid, turn: this.turn, queue: p.field.filter(Boolean).map((u) => u.uid), both: null };
    delete p.endTurnResume;
    // 续跑时若上次挂着未结算完的双方选牌触发，先把它推进完再继续后面的单位
    while (ctx.both || ctx.queue.length) {
      if (!ctx.both) {
        const u = this.unitOnField(ctx.queue.shift());
        if (!u || u.dead || u.owner !== pid) continue;
        this._turnEndBoth = null;
        this.fire(u, 'onTurnEnd', {});
        if (this.phase === 'over') return;
        ctx.both = this._turnEndBoth || null;
        this._turnEndBoth = null;
        if (!ctx.both) continue;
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

  /* 回合结束收尾（原 turn.js endTurn 尾段）：碎裂阵亡 → 未用行动点抽牌 → 临时部署加成到期 → 手牌累积加成清零 →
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
