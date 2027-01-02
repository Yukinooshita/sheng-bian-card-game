'use strict';
/**
 * engine/game/noesis.js — 共享待选：手选任意张手牌入墓（handToGravePick 的 any 模式）、
 * 手选放回牌库顶（handToDeckPick）
 * 与场上目标手选待选（fieldPick）；回合结束与续跑流程在 engine/game/turnend.js
 *
 * 这些方法会被 engine.js 装配到 Game.prototype 上。
 * 待选条目会进快照与回放，所以里面只放纯数据（不塞可变单位对象）。
 */
const CARDS = require('../cards').cards;
const { fail, otherOf, cidOf, handEntry, zoneEntryWithKw } = require('../shared');
const anotherOps = require('../ops/another'); // Another（樱木/赤泽/风见）待选解析在 engine/ops/another.js
const handOps = require('../ops/hand'); // 终末（shoujoendDownTo）手选入墓待选解析在 engine/ops/hand.js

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
   * any=true 是任意张模式（0~max 张、下标数组、可 0 张），由 doHandToGraveAny 解析；
   * mode=shoujoendDownTo（终末）必须选满 max 张并续跑双人流程，解析在 ops/hand.js */
  doHandToGravePick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'handToGravePick');
    if (!item) fail('现在没有要放进墓地的手牌');
    if (item.mode === 'shoujoendDownTo') return handOps.downToPick(this, pid, item, a);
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

  /* ---------------- 手选放回牌库顶待选（手牌 → 牌库顶） ---------------- */

  /* 开一次「手牌所有者手选 N 张放回其牌库顶」：必选满、不足全选、空手跳过；
   * 真人挂起 handToDeckPick 待选（手牌全都要放回时没有选择余地，直接放）；非交互按 rng 取满；
   * after 是纯数据续跑效果，拿到 ctx.handToDeckCount（放回了几张） */
  handToDeckTopAny(pid, opts) {
    const o = opts || {};
    const p = this.me(pid);
    const want = Math.max(0, o.value == null ? 1 : Number(o.value) || 0);
    const limit = Math.min(want, p.hand.length);
    const item = {
      kind: 'handToDeckPick', exact: true, max: limit,
      reason: o.reason || `选择 ${limit} 张手牌放回牌库顶（必须选满）`,
      after: Array.isArray(o.after) ? o.after : [],
      src: srcOf(o)
    };
    if (limit <= 0) {
      this.log(`${p.name} 没有手牌，跳过放回牌库顶。`);
      return this.handToDeckTopRun(pid, item, []);
    }
    if (this.isHuman(pid) && limit < p.hand.length) {
      this.pushPending(pid, item);
      return { ok: true };
    }
    const pool = p.hand.map((_, i) => i);
    const picks = [];
    for (let k = 0; k < limit; k++) picks.push(pool.splice(this.rng.int(pool.length), 1)[0]);
    return this.handToDeckTopRun(pid, item, picks);
  },

  /* 放回牌库顶待选提交：cards 为手牌下标数组，必须选满 max 张 */
  doHandToDeckPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'handToDeckPick');
    if (!item) fail('现在没有要放回牌库顶的手牌');
    const picks = Array.isArray(a.cards) ? [...new Set(a.cards.map(Number))] : [];
    const limit = item.max == null ? p.hand.length : Number(item.max);
    if (picks.some((i) => !(i >= 0 && i < p.hand.length))) fail('选择不合法');
    if (item.exact && picks.length !== limit) fail(`必须选择 ${limit} 张手牌`);
    p.pending = p.pending.filter((x) => x !== item);
    return this.handToDeckTopRun(pid, item, picks);
  },

  /* 逐张放到牌库顶（降序取下标，多张按手牌原序、靠前者在顶），每张计 1 次被返回，再按 after 续跑 */
  handToDeckTopRun(pid, item, picks) {
    const p = this.me(pid);
    const list = (picks || []).slice().sort((x, y) => y - x);
    list.forEach((i) => {
      const card = p.hand.splice(i, 1)[0];
      if (card) p.deck.push(zoneEntryWithKw(card));
    });
    if (list.length) {
      this.log(`${p.name} 将 ${list.length} 张手牌放回牌库顶。`);
      this.notifyReturn(pid, list.length);
    }
    const src = pickSource(item, pid);
    const ctx = { handToDeckCount: list.length };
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

};
