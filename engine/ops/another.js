'use strict';
/** engine/ops/another.js — Another（三年三班）卡组专属 op 与配套待选解析 */
const DB = require('../cards');
const CARDS = DB.cards;
const { fail, cidOf, zoneEntry, zoneEntryWithKw, handEntry, otherOf } = require('../shared');
const cname = (cid) => (CARDS[cid] ? CARDS[cid].name : cid);
const clevel = (cid) => { const d = CARDS[cid]; return d && d.level ? Number(d.level) || 0 : 0; };
// 续跑待选时原样带回的指令元信息（暂停的指令靠它们 resumeCommandFromItem）
function carry(item, extra) {
  const out = Object.assign({}, extra);
  ['cmd', 'rest', 'chosenUid', 'chosenLevel', 'chosenCardId', 'chosenName', 'deployResume']
    .forEach((k) => { if (item[k] !== undefined) out[k] = item[k]; });
  return out;
}
// 「弃掉其余」：余下牌进弃牌区，只触发进入弃牌区时，不触发弃掉时与死亡主宰成长
function discardRestDrawn(g, pid, item, skipIdx) {
  const p = g.me(pid), start = Number(item.start) || 0, gone = [];
  const cards = Array.isArray(item.cards) ? item.cards : [];
  const rest = cards.filter((c, i) => i !== skipIdx).map((c) => (c && c.cid) || c);
  rest.forEach((cid) => {
    for (let i = start; i < p.hand.length; i++) {
      if (p.hand[i] && p.hand[i].cid === cid) { gone.push(p.hand.splice(i, 1)[0]); break; }
    }
  });
  gone.forEach((card) => g.toDiscard(pid, card, '弃掉其余'));
}
// 樱木由加利：选中的 1 张返回卡组顶（保留格挡/随牌加成与装置关键词），其余「弃掉其余」
function returnRest(g, pid, item, idx) {
  const p = g.me(pid), card = p.hand.splice((Number(item.start) || 0) + idx, 1)[0];
  p.deck.push(zoneEntryWithKw(card));
  g.log(`${p.name} 将 ${cname(card.cid)} 返回牌库顶（樱木由加利）。`);
  discardRestDrawn(g, pid, item, idx);
  return { ok: true };
}
// 召回一张手牌单位：装置直接进装置区；指令牌/无空槽留在手牌；其余走效果入场选位与完整入场事务
function recallDeploy(g, pid, card) {
  const p = g.me(pid), def = CARDS[card.cid], name = def ? def.name : card.cid;
  const isDev = !!(def && def.kw && def.kw.device), freeSlot = !!(def && def.kw && def.kw.freeSlot);
  const stay = (msg) => { p.hand.push(card); g.log(msg); };
  if (!def || def.type !== 'unit') { stay(`${name} 不能部署，留在手牌。`); return; }
  if (!isDev && !freeSlot && !g.emptySlotIdx(pid).length) { stay(`没有空部署槽，召回的 ${name} 留在手牌。`); return; }
  const pick = isDev ? { slot: 0 } : g.requestEffectSlot(pid, `召回 ${name}：选择部署位置`, {
    type: 'freeDeploy', card: JSON.parse(JSON.stringify(card))
  });
  if (pick.pending) return;
  if (pick.none) { stay(`没有空部署槽，召回的 ${name} 留在手牌。`); return; }
  g.beginDeploy(pid, g.placeUnit(pid, card, card.cid), {
    slot: pick.slot, device: isDev, ascend: false, log: `${g.me(pid).name} 召回 ${name} 并入场。`
  });
}
// 风见智彦：选中的 1 张召回，其余「弃掉其余」
function recallRest(g, pid, item, idx) {
  recallDeploy(g, pid, g.me(pid).hand.splice((Number(item.start) || 0) + idx, 1)[0]);
  discardRestDrawn(g, pid, item, idx);
  return { ok: true };
}
// 依次将手牌加入墓地：真人多候选时返回 { pause:true, left } 由待选续跑；否则随机/自动弃完
function discardToGraveStep(g, pid, left, who) {
  const p = g.me(pid);
  if (!p.hand.length && left > 0) g.log(`${p.name} 没有手牌，跳过加入墓地。`);
  while (left > 0 && p.hand.length) {
    if (g.isHuman(pid) && p.hand.length > 1) return { pause: true, left };
    const i = p.hand.length === 1 ? 0 : g.rng.int(p.hand.length);
    const card = p.hand.splice(i, 1)[0];
    g.toGrave(pid, card); left -= 1;
    g.log(`${p.name} 将 ${cname(card.cid)} 加入墓地（${who}）。`);
  }
  return { pause: false, left };
}
// 合宿：双方按顺序各手选 n 张加入墓地（不足弃光），再各按实弃数一次性抽牌
function millEqualStep(g, flow) {
  while (flow.oi < flow.order.length) {
    const q = flow.order[flow.oi], qp = g.me(q);
    while (flow.left > 0 && qp.hand.length) {
      if (g.isHuman(q) && qp.hand.length > 1) return { pause: true, forPid: q };
      const i = qp.hand.length === 1 ? 0 : g.rng.int(qp.hand.length);
      const card = qp.hand.splice(i, 1)[0];
      g.toGrave(q, card); flow.discarded[q] += 1; flow.left -= 1;
      g.log(`${qp.name} 将 ${cname(card.cid)} 加入墓地（${flow.who}）。`);
    }
    if (flow.left > 0) g.log(`${qp.name} 手牌不足 n 张，已弃光。`);
    flow.oi += 1; flow.left = flow.n;
  }
  flow.order.forEach((q) => { const m = flow.discarded[q] || 0; if (m > 0) g.draw(q, m, '效果'); });
  return { done: true };
}
// 不存在的人：按隐匿数快照重复 1+N 轮；每轮双方各弃 1 抽 2 并比较本轮入墓地牌等级
function c2Step(g, flow) {
  while (flow.round <= flow.total) {
    if (g.phase === 'over') return { done: true };
    for (let oi = 0; oi < flow.order.length; oi++) {
      const q = flow.order[oi];
      if (flow.picked[q]) continue;
      const qp = g.me(q);
      if (!qp.hand.length) {
        flow.levels[q] = 0; flow.picked[q] = true;
        g.log(`${qp.name} 没有手牌，跳过加入墓地（${flow.who}）。`);
        continue;
      }
      if (g.isHuman(q) && qp.hand.length > 1) return { pause: true, forPid: q };
      const i = qp.hand.length === 1 ? 0 : g.rng.int(qp.hand.length);
      const card = qp.hand.splice(i, 1)[0];
      flow.levels[q] = clevel(card.cid); flow.picked[q] = true;
      g.toGrave(q, card);
      g.log(`${qp.name} 将 ${cname(card.cid)} 加入墓地（${flow.who}）。`);
    }
    flow.order.forEach((q) => g.draw(q, 2, '效果'));
    const a = flow.levels.P1 || 0, b = flow.levels.P2 || 0;
    if (a !== b) {
      const lose = a < b ? 'P1' : 'P2';
      g.log(`本轮入墓地牌等级 ${a} 对 ${b}，等级更低的一方失去 1 点生命（${flow.who}）。`);
      g.damagePlayer(lose, 1, null);
    } else g.log(`双方本轮入墓地牌等级相同（${a}），不扣生命（${flow.who}）。`);
    flow.round += 1; flow.levels = { P1: null, P2: null }; flow.picked = { P1: false, P2: false };
  }
  return { done: true };
}
// 榊原恒一候选：双方场上单位与装置（含己方）；敌方按通用隐匿判定，排除「不受敌方指令影响」的单位
function bounceCandidates(g, pid) {
  const out = [];
  ['P1', 'P2'].forEach((q) => g.fieldUnits(q).forEach((u) => {
    if (!u || u.dead) return;
    if (u.owner !== pid && (!g.targetable(pid, u) || (u.kw && u.kw.immuneCmd))) return;
    out.push(u);
  }));
  return out;
}
// 返回手牌：保留格挡与随牌永久加成，其所有者抽 N 张（一次抽牌事件）
function bounceToHand(g, one, n) {
  const owner = one.owner, p = g.me(owner), fi = p.field.findIndex((x) => x === one);
  if (fi >= 0) p.field[fi] = null; else p.devices = p.devices.filter((d) => d !== one);
  (one.equip || []).forEach((eq) => g.toDiscard(eq.owner || owner, eq, '装备随主人离场', eq.block));
  one.equip = []; p.hand.push(handEntry(one)); one.dead = true;
  g.clearDiscardPenalty(one);
  g.log(`${one.name} 被返回手牌，${p.name} 抽 ${n} 张。`);
  g.draw(owner, n, '单位被返回'); g.recalcAll();
}
// 见崎鸣第③步：手牌加入墓地底（最老一端），只触发进入阵亡区时
function graveBottom(g, pid, card, who) {
  g.me(pid).grave.unshift(zoneEntry(card));
  g.fireCard(pid, card.cid, 'onGrave');
  g.log(`${g.me(pid).name} 将 ${cname(card.cid)} 加入墓地底（${who}）。`);
}
// 见崎鸣第③步驱动：手选 N 张手牌加入墓地底（不足弃光，空手跳过）
function graveBottomStep(g, pid, left, who) {
  const p = g.me(pid);
  if (left <= 0 || !p.hand.length) return;
  if (g.isHuman(pid) && p.hand.length > 1) {
    g.pushPending(pid, {
      kind: 'handToGravePick', mode: 'anotherGraveBottom', left, who,
      reason: `${who}：选择 1 张手牌加入墓地底（还需 ${left} 张）`
    });
    return;
  }
  const i = p.hand.length === 1 ? 0 : g.rng.int(p.hand.length);
  graveBottom(g, pid, p.hand.splice(i, 1)[0], who);
  graveBottomStep(g, pid, left - 1, who);
}
// 见崎鸣第②步解析：从刚取回的牌里选 1 张召回，随后进入第③步弃牌
function recallGraveTop(g, pid, item, idx) {
  recallDeploy(g, pid, g.me(pid).hand.splice((Number(item.start) || 0) + idx, 1)[0]);
  graveBottomStep(g, pid, Number(item.left) || 3, item.who || '效果');
  return { ok: true };
}
// 抽 N 张并记下刚抽到的牌（手牌区段起点与快照）
function drawAndKeep(g, pid, n) {
  const p = g.me(pid), start = p.hand.length;
  g.draw(pid, n, '效果');
  return { start, cards: p.hand.slice(start).map((c) => ({ cid: c.cid, block: !!c.block })) };
}
// 手牌入墓地待选解析（kind=handToGravePick mode=anotherGrave）：按附带状态续跑多张/多轮/指令
function gravePick(g, pid, item, i) {
  const p = g.me(pid), card = p.hand.splice(i, 1)[0], flow = item.flow, who = item.who || '效果';
  g.toGrave(pid, card);
  g.log(`${p.name} 将 ${cname(card.cid)} 放入阵亡区。`);
  const next = (res, extra) => {
    if (!res.pause) return null;
    g.pushPending(res.forPid || pid, carry(item, Object.assign({
      kind: 'handToGravePick', mode: 'anotherGrave', flow, who, reason: `${who}：选择 1 张手牌加入墓地`
    }, extra || {})));
    return { ok: true };
  };
  const done = () => g.resumeCommandFromItem((item.cmd && item.cmd.pid) || pid, item);
  if (flow && flow.kind === 'c2') {
    flow.levels[pid] = clevel(card.cid); flow.picked[pid] = true;
    return next(c2Step(g, flow)) || done();
  }
  if (flow && flow.kind === 'millEqual') {
    flow.discarded[pid] += 1; flow.left -= 1;
    return next(millEqualStep(g, flow)) || done();
  }
  if (item.dleft != null) {
    const res = discardToGraveStep(g, pid, Math.max(0, Number(item.dleft) - 1), who);
    return next(res, { dleft: res.left, flow: undefined }) || done();
  }
  if (item.draw) g.draw(pid, item.draw, '效果');
  return g.resumeCommandFromItem(pid, item);
}
module.exports = function (pid, source, e, ctx, t) {
  const srcName = (s) => (source && source.name ? source.name : s);
  switch (e.op) {
    // 樱木由加利：部署时抽 3，拥有者从刚抽的牌里选 1 张返回卡组顶，其余「弃掉其余」
    case 'drawThenReturnRest': {
      const drawn = drawAndKeep(this, pid, Number(e.value) || 3);
      if (!drawn.cards.length) { this.log('没有抽到牌，跳过返回。'); break; }
      if (this.isHuman(pid) && drawn.cards.length > 1) {
        this.pushPending(pid, {
          kind: 'drawGravePick', mode: 'returnRest', start: drawn.start, cards: drawn.cards,
          reason: `${srcName('效果')}：选择 1 张抽到的牌返回卡组顶`
        });
        break;
      }
      returnRest(this, pid, drawn, drawn.cards.length === 1 ? 0 : this.rng.int(drawn.cards.length));
      break;
    }
    // 樱木由加利：进入墓地时，敌方手选 1 张手牌加入墓地，再由敌方抽 1 张；空手跳过弃牌仍抽
    case 'foeGraveDiscardDraw': {
      const fp = this.foe(pid), n = Number(e.value) || 1, who = srcName('效果');
      if (!fp.hand.length) { this.log(`${fp.name} 没有手牌，跳过加入墓地。`); this.draw(fp.id, n, '效果'); break; }
      if (this.isHuman(fp.id) && fp.hand.length > 1) {
        this.pushPending(fp.id, {
          kind: 'handToGravePick', mode: 'anotherGrave', draw: n, who, reason: `${who}：选择 1 张手牌加入墓地`
        });
        break;
      }
      const i = fp.hand.length === 1 ? 0 : this.rng.int(fp.hand.length);
      this.toGrave(fp.id, fp.hand.splice(i, 1)[0], who);
      this.draw(fp.id, n, '效果');
      break;
    }
    // 赤泽泉美 / 意外：手选 N 张手牌加入墓地（不足弃光，空手跳过）；指令里用 _pause 续跑后续效果
    case 'discardChosenToGrave': {
      const who = srcName('效果');
      const res = discardToGraveStep(this, pid, Math.max(1, Number(e.value) || 1), who);
      if (res.pause) {
        const item = { kind: 'handToGravePick', mode: 'anotherGrave', dleft: res.left, who, reason: `${who}：选择 1 张手牌加入墓地` };
        if (ctx && ctx.command) { this._pause = item; break; }
        this.pushPending(pid, item);
      }
      break;
    }
    // 赤泽泉美：入场并重算后立即攻击 1 次（由 enterDeployed 的 runDeployAttack 接手）
    case 'deployAttackMark': {
      if (source && !source.dead && source.uid) source.deployAttack = { level: 1, minLevel: 0 };
      break;
    }
    // 意外：被选中的己方单位或装置立即攻击 1 次（含装置，不耗 AP 与普通次数）
    case 'immediateAttackChosen': {
      const unit = (t && t.units && t.units[0]) || (ctx && ctx.chosenUnit) || null;
      if (!unit || unit.dead) break;
      const count = this.immediateAttackCount(unit);
      if (this.isHuman(pid)) {
        this._pause = {
          kind: 'immediateAttackPick', unitUid: unit.uid, remaining: count,
          reason: `${cname(unit.cardId) || unit.name}：选择立即攻击的目标`
        };
        break;
      }
      for (let k = 0; k < count; k++) {
        const live = this.immediateUnit(pid, unit.uid);
        if (!live || live.dead) break;
        const cand = this.immediateTargets(pid);
        if (cand.units.length) this.resolveImmediateAttack(pid, live, { kind: 'unit', uid: cand.units[this.rng.int(cand.units.length)].uid });
        else if (cand.canPlayer) this.resolveImmediateAttack(pid, live, { kind: 'player' });
        else break;
      }
      break;
    }
    // 风见智彦：进入墓地时抽 3，拥有者从刚抽的牌里选 1 张召回，其余「弃掉其余」
    case 'drawThenRecallRest': {
      const drawn = drawAndKeep(this, pid, Number(e.value) || 3);
      if (!drawn.cards.length) { this.log('没有抽到牌，跳过召回。'); break; }
      if (this.isHuman(pid) && drawn.cards.length > 1) {
        this.pushPending(pid, {
          kind: 'drawGravePick', mode: 'recallRest', start: drawn.start, cards: drawn.cards,
          reason: `${srcName('效果')}：选择 1 张抽到的牌召回`
        });
        break;
      }
      recallRest(this, pid, drawn, drawn.cards.length === 1 ? 0 : this.rng.int(drawn.cards.length));
      break;
    }
    // 榊原恒一：部署时手选双方场上任意 1 张单位或装置（含己方）返回其所有者手牌、不可跳过，其所有者抽 2
    case 'bounceAnyDraw': {
      const n = Number(e.value) || 2, who = srcName('效果'), cand = bounceCandidates(this, pid);
      if (!cand.length) { this.log('场上没有可返回的单位或装置。'); break; }
      if (this.isHuman(pid) && cand.length > 1) {
        this.pushPending(pid, {
          kind: 'suppress', mode: 'anotherBounce', draw: n, who, uids: cand.map((u) => String(u.uid)),
          reason: `${who}：选择 1 张单位或装置返回手牌`
        });
        break;
      }
      bounceToHand(this, cand.length === 1 ? cand[0] : cand[this.rng.int(cand.length)], n);
      break;
    }
    // 见崎鸣：部署时墓地顶 3 张加入手牌（非抽牌事件），从中手选 1 张召回，再手选 3 张手牌加入墓地底
    case 'graveTopRecallDiscard': {
      const p = this.me(pid), who = srcName('效果'), n = Number(e.value) || 3, start = p.hand.length, taken = [];
      for (let k = 0; k < n && p.grave.length; k++) { const raw = p.grave.pop(); taken.push(raw); p.hand.push(handEntry(raw)); }
      this.log(taken.length ? `${p.name} 从阵亡区顶取 ${taken.length} 张加入手牌（${who}）。` : '阵亡区没有卡牌，跳过召回。');
      const item = { start, who, left: n, cards: taken.map((raw) => ({ cid: cidOf(raw), block: !!(raw && raw.block) })) };
      if (item.cards.length) {
        if (this.isHuman(pid) && item.cards.length > 1) {
          this.pushPending(pid, {
            kind: 'drawGravePick', mode: 'recallGraveTop', start: item.start, who, left: item.left,
            cards: item.cards, reason: `${who}：从刚取回的牌里选择 1 张召回`
          });
          break;
        }
        recallGraveTop(this, pid, item, item.cards.length === 1 ? 0 : this.rng.int(item.cards.length));
        break;
      }
      graveBottomStep(this, pid, n, who);
      break;
    }
    // 三神怜子：任何额外抽牌事件时由实际抽牌方手选 1 张手牌加入墓地；空手跳过；多张各自独立触发
    case 'extraDrawDiscard': {
      const drawer = ctx && ctx.drawer ? ctx.drawer : pid, dp = this.me(drawer), who = srcName('效果');
      if (!dp.hand.length) { this.log(`${dp.name} 没有手牌，跳过加入墓地。`); break; }
      if (this.isHuman(drawer) && dp.hand.length > 1) {
        this.pushPending(drawer, {
          kind: 'handToGravePick', mode: 'anotherGrave', who, reason: `${who}：额外抽牌，选择 1 张手牌加入墓地`
        });
        break;
      }
      const i = dp.hand.length === 1 ? 0 : this.rng.int(dp.hand.length);
      this.toGrave(drawer, dp.hand.splice(i, 1)[0], who);
      break;
    }
    // 不存在的人：结算开始时取双方场上带隐匿单位与装置数 N 快照（不看 targetable），共重复 1+N 轮
    case 'repeatWithStealthSnapshot': {
      const who = srcName('效果');
      const n = ['P1', 'P2'].reduce((s, q) => s
        + this.fieldUnits(q).filter((u) => u && !u.dead && u.kw && u.kw.stealth).length, 0);
      const flow = {
        kind: 'c2', round: 1, total: 1 + n, levels: { P1: null, P2: null },
        picked: { P1: false, P2: false }, order: [pid, otherOf(pid)], who
      };
      const res = c2Step(this, flow);
      if (res.pause) {
        const item = { kind: 'handToGravePick', mode: 'anotherGrave', flow, who, reason: `${who}：选择 1 张手牌加入墓地` };
        if (ctx && ctx.command) { this._pause = Object.assign({ forPid: res.forPid }, item); break; }
        this.pushPending(res.forPid, item);
      }
      break;
    }
    // 合宿：双方场上所有单位与装置永久获得凋亡（含装置）
    case 'witherAllWithDevices': {
      let n = 0;
      ['P1', 'P2'].forEach((q) => this.fieldUnits(q).forEach((u) => {
        if (!u || u.dead) return;
        u.kw.wither = true; n += 1;
      }));
      this.recalcAll();
      this.log(`${srcName('效果')}：双方场上 ${n} 张单位与装置永久获得凋亡。`);
      break;
    }
    // 合宿：施放时双方场上单位总数（含装置）为 n；各手选 n 张入墓地（不足弃光），再按实弃数各抽一次
    case 'millEqualDrawEqual': {
      const who = srcName('效果');
      const n = ['P1', 'P2'].reduce((s, q) => s + this.fieldUnits(q).filter((u) => u && !u.dead).length, 0);
      const flow = { kind: 'millEqual', n, order: [pid, otherOf(pid)], oi: 0, left: n, discarded: { P1: 0, P2: 0 }, who };
      const res = millEqualStep(this, flow);
      if (res.pause) {
        const item = { kind: 'handToGravePick', mode: 'anotherGrave', flow, who, reason: `${who}：选择 1 张手牌加入墓地` };
        if (ctx && ctx.command) { this._pause = Object.assign({ forPid: res.forPid }, item); break; }
        this.pushPending(res.forPid, item);
      }
      break;
    }
    default:
      return false;
  }
  return true;
};
// 榊原恒一待选解析：把所选单位或装置返回其所有者手牌，其所有者抽 N（不可跳过）
function bouncePick(g, pid, item, a) {
  if (a.skip === true) fail('这个效果不能跳过');
  const uid = String(a.uid || ''), one = g.unitOnField(uid);
  if (!one || !Array.isArray(item.uids) || item.uids.indexOf(uid) < 0) fail('选择不合法');
  g.me(pid).pending = g.me(pid).pending.filter((x) => x !== item);
  bounceToHand(g, one, Number(item.draw) || 2);
  return { ok: true };
}
// 见崎鸣第③步待选解析：所选 1 张加入墓地底，按剩余张数继续挂起或收尾
function graveBottomPick(g, pid, item, i) {
  graveBottom(g, pid, g.me(pid).hand.splice(i, 1)[0], item.who || '效果');
  graveBottomStep(g, pid, (Number(item.left) || 1) - 1, item.who || '效果');
  return { ok: true };
}
module.exports.returnRest = returnRest;
module.exports.recallRest = recallRest;
module.exports.gravePick = gravePick;
module.exports.bouncePick = bouncePick;
module.exports.recallGraveTop = recallGraveTop;
module.exports.graveBottomPick = graveBottomPick;
