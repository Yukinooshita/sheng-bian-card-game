'use strict';
/**
 * engine/ops/another.js — Another（三年三班）卡组专属 op 与配套待选解析：
 * 抽牌后返回 / 召回与「弃掉其余」、进墓地时敌方弃抽、部署弃牌与入场立即攻击标记
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect；
 * pending 解析入口在 engine/game/picks.js（doDrawGravePick / doHandToGravePick 按模式转发到这里）。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { fail, cidOf, zoneEntry, zoneEntryWithKw, handEntry } = require('../shared');

// 「弃掉其余」：刚抽的牌除选中外，其余送进弃牌区（只触发进入弃牌区时，不触发弃掉时与死亡主宰成长）
function discardRestDrawn(g, pid, item, skipIdx) {
  const p = g.me(pid);
  const start = Number(item.start) || 0;
  const cards = Array.isArray(item.cards) ? item.cards : [];
  const rest = cards.filter((c, i) => i !== skipIdx).map((c) => (c && c.cid) || c);
  const gone = [];
  rest.forEach((cid) => {
    for (let i = start; i < p.hand.length; i++) {
      if (p.hand[i] && p.hand[i].cid === cid) {
        gone.push(p.hand.splice(i, 1)[0]);
        break;
      }
    }
  });
  gone.forEach((card) => g.toDiscard(pid, card, '弃掉其余'));
}

// 樱木由加利：选中的 1 张返回卡组顶（保留格挡/随牌加成与装置关键词），其余「弃掉其余」
function returnRest(g, pid, item, idx) {
  const p = g.me(pid);
  const handIdx = (Number(item.start) || 0) + idx;
  const card = p.hand.splice(handIdx, 1)[0];
  p.deck.push(zoneEntryWithKw(card));
  g.log(`${p.name} 将 ${CARDS[card.cid] ? CARDS[card.cid].name : card.cid} 返回牌库顶（樱木由加利）。`);
  discardRestDrawn(g, pid, item, idx);
  return { ok: true };
}

// 召回一张手牌单位：装置直接进装置区；指令牌不能部署，留在手牌；
// 无空部署槽留在手牌；其余走效果入场选位与完整入场事务
function recallDeploy(g, pid, card) {
  const p = g.me(pid);
  const def = CARDS[card.cid];
  const name = def ? def.name : card.cid;
  const isDev = !!(def && def.kw && def.kw.device);
  const freeSlot = !!(def && def.kw && def.kw.freeSlot);
  if (!def || def.type !== 'unit') {
    p.hand.push(card);
    g.log(`${name} 不能部署，留在手牌。`);
    return;
  }
  if (!isDev && !freeSlot && !g.emptySlotIdx(pid).length) {
    p.hand.push(card);
    g.log(`没有空部署槽，召回的 ${name} 留在手牌。`);
    return;
  }
  const pick = isDev ? { slot: 0 } : g.requestEffectSlot(pid, `召回 ${name}：选择部署位置`, {
    type: 'freeDeploy', card: JSON.parse(JSON.stringify(card))
  });
  if (pick.pending) return;
  if (pick.none) {
    p.hand.push(card);
    g.log(`没有空部署槽，召回的 ${name} 留在手牌。`);
    return;
  }
  const unit = g.placeUnit(pid, card, card.cid);
  g.beginDeploy(pid, unit, { slot: pick.slot, device: isDev, ascend: false, log: `${g.me(pid).name} 召回 ${name} 并入场。` });
}

// 风见智彦：选中的 1 张召回（有空槽走通用选位部署，不耗行动点、不看配方；无空槽留在手牌），其余「弃掉其余」
function recallRest(g, pid, item, idx) {
  const p = g.me(pid);
  const handIdx = (Number(item.start) || 0) + idx;
  const card = p.hand.splice(handIdx, 1)[0];
  recallDeploy(g, pid, card);
  discardRestDrawn(g, pid, item, idx);
  return { ok: true };
}

// Another 手牌入墓地待选解析（kind=handToGravePick 的 mode=anotherGrave）：所选 1 张加入墓地，item.draw 时由该玩家自己补抽
function gravePick(g, pid, item, i) {
  const p = g.me(pid);
  const card = p.hand.splice(i, 1)[0];
  g.toGrave(pid, card);
  g.log(`${p.name} 将 ${CARDS[card.cid].name} 放入阵亡区。`);
  if (item.draw) g.draw(pid, item.draw, '效果');
  return { ok: true };
}

// 抽 N 张并记下刚抽到的牌（手牌区段起点与快照）：牌库不足时按洗牌后顺序抽取，仍不足按实际张数
function drawAndKeep(g, pid, n) {
  const p = g.me(pid);
  const start = p.hand.length;
  g.draw(pid, n, '效果');
  return { start, cards: p.hand.slice(start).map((c) => ({ cid: c.cid, block: !!c.block })) };
}

// 榊原恒一候选：双方场上单位与装置（含己方）；敌方按通用隐匿判定，排除「不受敌方指令影响」的单位
function bounceCandidates(g, pid) {
  const out = [];
  ['P1', 'P2'].forEach((q) => {
    g.fieldUnits(q).forEach((u) => {
      if (!u || u.dead) return;
      if (u.owner !== pid && !g.targetable(pid, u)) return;
      if (u.owner !== pid && u.kw && u.kw.immuneCmd) return;
      out.push(u);
    });
  });
  return out;
}

// 返回手牌：从部署槽或装置区移除、装备随宿主离场、保留格挡与随牌永久加成，其所有者抽 N 张（一次抽牌事件）
function bounceToHand(g, one, n) {
  const owner = one.owner;
  const p = g.me(owner);
  const fi = p.field.findIndex((x) => x === one);
  if (fi >= 0) p.field[fi] = null;
  else p.devices = p.devices.filter((d) => d !== one);
  (one.equip || []).forEach((eq) => g.toDiscard(eq.owner || owner, eq, '装备随主人离场', eq.block));
  one.equip = [];
  p.hand.push(handEntry(one));
  one.dead = true;
  g.clearDiscardPenalty(one);
  g.log(`${one.name} 被返回手牌，${p.name} 抽 ${n} 张。`);
  g.draw(owner, n, '单位被返回');
  g.recalcAll();
}

// 见崎鸣第③步单张：手牌加入墓地底（最老一端、数组开头），只触发进入阵亡区时、不触发弃掉时
function graveBottom(g, pid, card, who) {
  const p = g.me(pid);
  p.grave.unshift(zoneEntry(card));
  g.fireCard(pid, card.cid, 'onGrave');
  g.log(`${p.name} 将 ${CARDS[card.cid] ? CARDS[card.cid].name : card.cid} 加入墓地底（${who}）。`);
}

// 见崎鸣第③步驱动：手选 N 张手牌加入墓地底（不足弃光，空手跳过）；真人多候选挂待选逐张结算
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
  const card = p.hand.splice(i, 1)[0];
  graveBottom(g, pid, card, who);
  graveBottomStep(g, pid, left - 1, who);
}

// 见崎鸣第②步解析：从刚取回的牌里选 1 张召回，随后进入第③步弃牌
function recallGraveTop(g, pid, item, idx) {
  const p = g.me(pid);
  const handIdx = (Number(item.start) || 0) + idx;
  const card = p.hand.splice(handIdx, 1)[0];
  recallDeploy(g, pid, card);
  graveBottomStep(g, pid, Number(item.left) || 3, item.who || '效果');
  return { ok: true };
}

module.exports = function (pid, source, e, ctx, t) {
  switch (e.op) {

    // 樱木由加利：部署时抽 3，拥有者从刚抽的牌里选 1 张返回卡组顶，其余「弃掉其余」进弃牌区
    case 'drawThenReturnRest': {
      const drawn = drawAndKeep(this, pid, Number(e.value) || 3);
      if (!drawn.cards.length) { this.log('没有抽到牌，跳过返回。'); break; }
      if (this.isHuman(pid) && drawn.cards.length > 1) {
        this.pushPending(pid, {
          kind: 'drawGravePick', mode: 'returnRest', start: drawn.start,
          cards: drawn.cards,
          reason: `${source && source.name ? source.name : '效果'}：选择 1 张抽到的牌返回卡组顶`
        });
        break;
      }
      // 单候选自动 / 非交互随机
      const idx = drawn.cards.length === 1 ? 0 : this.rng.int(drawn.cards.length);
      returnRest(this, pid, drawn, idx);
      break;
    }

    // 樱木由加利：进入墓地时（任何来源进阵亡区），敌方手选 1 张手牌加入墓地，再由敌方抽 1 张；空手跳过弃牌仍抽
    case 'foeGraveDiscardDraw': {
      const fp = this.foe(pid);
      const n = Number(e.value) || 1;
      const who = source && source.name ? source.name : '效果';
      if (!fp.hand.length) {
        this.log(`${fp.name} 没有手牌，跳过加入墓地。`);
        this.draw(fp.id, n, '效果');
        break;
      }
      if (this.isHuman(fp.id) && fp.hand.length > 1) {
        // 敌方手选挂到敌方名下，选完后才由敌方抽牌（归属纠正：不是拥有者抽）
        this.pushPending(fp.id, {
          kind: 'handToGravePick', mode: 'anotherGrave', draw: n,
          reason: `${who}：选择 1 张手牌加入墓地`
        });
        break;
      }
      const i = fp.hand.length === 1 ? 0 : this.rng.int(fp.hand.length);
      const card = fp.hand.splice(i, 1)[0];
      this.toGrave(fp.id, card, who);
      this.draw(fp.id, n, '效果');
      break;
    }

    // 赤泽泉美：部署时由所有者选 1 张手牌加入墓地（阵亡区，不足弃光，空手跳过仍立即攻击）
    case 'discardChosenToGrave': {
      const p = this.me(pid);
      const n = Math.max(1, Number(e.value) || 1);
      if (!p.hand.length) { this.log(`${p.name} 没有手牌，跳过加入墓地。`); break; }
      if (this.isHuman(pid) && p.hand.length > n) {
        this.pushPending(pid, {
          kind: 'handToGravePick', mode: 'anotherGrave',
          reason: `${source && source.name ? source.name : '效果'}：选择 ${n} 张手牌加入墓地`
        });
        break;
      }
      for (let k = 0; k < Math.min(n, p.hand.length); k++) {
        const i = p.hand.length === 1 ? 0 : this.rng.int(p.hand.length);
        const card = p.hand.splice(i, 1)[0];
        this.toGrave(pid, card, source && source.name ? source.name : '效果');
      }
      break;
    }

    // 赤泽泉美：入场并重算后立即攻击 1 次（不耗行动点与普通攻击次数；由 enterDeployed 的 runDeployAttack 接手）
    case 'deployAttackMark': {
      if (source && !source.dead && source.uid) source.deployAttack = { level: 1, minLevel: 0 };
      break;
    }

    // 风见智彦：进入墓地时（任何来源进阵亡区）抽 3，拥有者从刚抽的牌里选 1 张召回，其余「弃掉其余」
    case 'drawThenRecallRest': {
      const drawn = drawAndKeep(this, pid, Number(e.value) || 3);
      if (!drawn.cards.length) { this.log('没有抽到牌，跳过召回。'); break; }
      if (this.isHuman(pid) && drawn.cards.length > 1) {
        this.pushPending(pid, {
          kind: 'drawGravePick', mode: 'recallRest', start: drawn.start,
          cards: drawn.cards,
          reason: `${source && source.name ? source.name : '效果'}：选择 1 张抽到的牌召回`
        });
        break;
      }
      const idx = drawn.cards.length === 1 ? 0 : this.rng.int(drawn.cards.length);
      recallRest(this, pid, drawn, idx);
      break;
    }

    // 榊原恒一：部署时由拥有者手选双方场上任意 1 张单位或装置（含己方）返回其所有者手牌、不可跳过，其所有者抽 2；无合法目标跳过
    case 'bounceAnyDraw': {
      const n = Number(e.value) || 2;
      const who = source && source.name ? source.name : '效果';
      const cand = bounceCandidates(this, pid);
      if (!cand.length) { this.log('场上没有可返回的单位或装置。'); break; }
      if (this.isHuman(pid) && cand.length > 1) {
        this.pushPending(pid, {
          kind: 'suppress', mode: 'anotherBounce', draw: n, who,
          uids: cand.map((u) => String(u.uid)),
          reason: `${who}：选择 1 张单位或装置返回手牌`
        });
        break;
      }
      const one = cand.length === 1 ? cand[0] : cand[this.rng.int(cand.length)];
      bounceToHand(this, one, n);
      break;
    }

    // 见崎鸣：部署时己方墓地顶 3 张（最近进入、含指令牌、顺序取不洗牌）加入手牌（非抽牌事件），
    // 再从这 3 张里手选 1 张召回，最后手选 3 张手牌加入墓地底；多步待选复用 deploySuspend 续跑
    case 'graveTopRecallDiscard': {
      const p = this.me(pid);
      const who = source && source.name ? source.name : '效果';
      const n = Number(e.value) || 3;
      const start = p.hand.length;
      const taken = [];
      for (let k = 0; k < n && p.grave.length; k++) {
        const raw = p.grave.pop();
        taken.push(raw);
        p.hand.push(handEntry(raw));
      }
      this.log(taken.length
        ? `${p.name} 从阵亡区顶取 ${taken.length} 张加入手牌（${who}）。`
        : '阵亡区没有卡牌，跳过召回。');
      const item = {
        start, who, left: n,
        cards: taken.map((raw) => ({ cid: cidOf(raw), block: !!(raw && raw.block) }))
      };
      if (item.cards.length) {
        if (this.isHuman(pid) && item.cards.length > 1) {
          this.pushPending(pid, {
            kind: 'drawGravePick', mode: 'recallGraveTop', start: item.start, who, left: item.left,
            cards: item.cards,
            reason: `${who}：从刚取回的牌里选择 1 张召回`
          });
          break;
        }
        const idx = item.cards.length === 1 ? 0 : this.rng.int(item.cards.length);
        recallGraveTop(this, pid, item, idx);
        break;
      }
      graveBottomStep(this, pid, n, who);
      break;
    }

    // 三神怜子：任何额外抽牌事件（一次抽 N 张算 1 次，回合开始与回合结束未用行动点抽牌不在此列）
    // 由实际抽牌的那一方手选 1 张手牌加入墓地；空手跳过；多张各自独立触发
    case 'extraDrawDiscard': {
      const drawer = ctx && ctx.drawer ? ctx.drawer : pid;
      const dp = this.me(drawer);
      const who = source && source.name ? source.name : '效果';
      if (!dp.hand.length) { this.log(`${dp.name} 没有手牌，跳过加入墓地。`); break; }
      if (this.isHuman(drawer) && dp.hand.length > 1) {
        this.pushPending(drawer, {
          kind: 'handToGravePick', mode: 'anotherGrave',
          reason: `${who}：额外抽牌，选择 1 张手牌加入墓地`
        });
        break;
      }
      const i = dp.hand.length === 1 ? 0 : this.rng.int(dp.hand.length);
      const card = dp.hand.splice(i, 1)[0];
      this.toGrave(drawer, card, who);
      break;
    }

    default:
      return false;
  }
  return true;
};

// 待选解析辅助：picks.js 按待选 mode 转发到这里
module.exports.returnRest = returnRest;
module.exports.recallRest = recallRest;
module.exports.gravePick = gravePick;

// 榊原恒一待选解析：把所选单位或装置返回其所有者手牌，其所有者抽 N（不可跳过）
function bouncePick(g, pid, item, a) {
  if (a.skip === true) fail('这个效果不能跳过');
  const uid = String(a.uid || '');
  const one = g.unitOnField(uid);
  if (!one || !Array.isArray(item.uids) || item.uids.indexOf(uid) < 0) fail('选择不合法');
  g.me(pid).pending = g.me(pid).pending.filter((x) => x !== item);
  bounceToHand(g, one, Number(item.draw) || 2);
  return { ok: true };
}

// 见崎鸣第③步待选解析：所选 1 张加入墓地底，按剩余张数继续挂起或收尾
function graveBottomPick(g, pid, item, i) {
  const p = g.me(pid);
  const card = p.hand.splice(i, 1)[0];
  graveBottom(g, pid, card, item.who || '效果');
  graveBottomStep(g, pid, (Number(item.left) || 1) - 1, item.who || '效果');
  return { ok: true };
}

module.exports.bouncePick = bouncePick;
module.exports.recallGraveTop = recallGraveTop;
module.exports.graveBottomPick = graveBottomPick;
