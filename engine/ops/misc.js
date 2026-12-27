'use strict';
/**
 * engine/ops/misc.js — 战斗与部署触发：连击、反击、压制、装备、弃牌惩罚
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle, cidOf, zoneEntry, handEntry } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    // 恢复冲击与攻击次数
    case 'resetImpact': {
      t.units.forEach((u) => {
        u.impactUsed = false;
        u.attacksLeft = u.maxAttacks;
        u.tapped = false;
        this.log(`${u.name} 的攻击次数与冲击已恢复。`);
      });
      break;
    }
    // 双方各将 N 张手牌放入阵亡区，再各抽 N 张
    case 'millBothDrawBoth': {
      const n = e.value || 1;
      ['P1', 'P2'].forEach((q) => {
        const qp = this.me(q);
        for (let k = 0; k < n; k++) {
          if (!qp.hand.length) break;
          const i = this.rng.int(qp.hand.length);
          const card = qp.hand.splice(i, 1)[0];
          // 手牌进阵亡区保留格挡标记
          this.toGrave(q, card.cid, null, card.block);
        }
        this.log(`${qp.name} 将 ${n} 张手牌放入阵亡区。`);
        this.draw(q, n, '效果');
      });
      break;
    }
    // 完全遏制（2 层遏制）双方场上等级最低的单位（暴走）：双方含装置取全局最低，跳过敌方指令免疫
    case 'pressureAllLowest': {
      const all = [];
      ['P1', 'P2'].forEach((q) => {
        this.fieldUnits(q).forEach((u) => { if (u && !u.dead) all.push(u); });
      });
      if (!all.length) break;
      const minLv = Math.min(...all.map((u) => u.level));
      all.filter((u) => u.level === minLv).forEach((u) => {
        if (!this.filterCommandTargets(pid, [u], ctx).length) return;
        this.addPressure(u, 2, pid);
        this.log(`${u.name} 被完全遏制。`);
      });
      break;
    }
    // 从几张候选里随机拿 1 张入手牌（GQuX 阴谋）
    case 'addOneOf': {
      const p = this.me(pid);
      const pool = (e.cids || []).filter((cid) => {
        if (!e.cap) return true;
        return p.hand.filter((h) => h.cid === cid).length < e.cap;
      });
      if (!pool.length) { this.log('没有可加入手牌的卡。'); break; }
      const cid = pool[this.rng.int(pool.length)];
      p.hand.push(handEntry(cid));
      this.log(`${p.name} 将 ${CARDS[cid] ? CARDS[cid].name : cid} 加入手牌。`);
      break;
    }
    // 从几张候选里由玩家选 1 张加入手牌（暴走：狂岩射手 或 由宇）；非交互走随机源
    // skip: true 表示这次选择可跳过（学院孤岛三选一），挂起时带 canSkip；非交互照旧随机拿 1 张
    case 'chooseOneOf': {
      const cids = (e.cids || []).slice();
      if (!cids.length) { this.log('没有可加入手牌的卡。'); break; }
      if (this.isHuman(pid) && (cids.length > 1 || e.skip === true)) {
        const item = {
          kind: 'addOneOfPick', cids, canSkip: e.skip === true,
          reason: e.reason || '选择 1 张加入手牌'
        };
        // 指令链路里挂起由 doCommand 转成 pending；非指令（如回合开始触发）直接进待选
        if (ctx && ctx.command) { this._pause = item; break; }
        this.pushPending(pid, item);
        break;
      }
      const cid = cids[this.rng.int(cids.length)];
      this.me(pid).hand.push(handEntry(cid));
      this.log(`${this.me(pid).name} 将 ${CARDS[cid] ? CARDS[cid].name : cid} 加入手牌。`);
      break;
    }
    // 从施放者阵亡区随机取 N 张单位牌作为装备挂到目标上（加攻与等级、不加血），并修复目标（小小鸟）
    case 'equipFromGrave': {
      const target = t.units.find((u) => u && !u.dead && u.level >= (e.minLevel || 4));
      if (!target) { this.log('没有等级足够的单位可以装备。'); break; }
      const p = this.me(pid);
      // 阵亡区条目可能是 cid 字符串或 { cid, block } 对象：读出时保留格挡标记
      const pool = p.grave.filter((raw) => {
        const cid = cidOf(raw);
        return CARDS[cid] && CARDS[cid].type === 'unit';
      });
      if (!pool.length) { this.log('阵亡区没有单位。'); break; }
      let n = 0;
      const take = Math.min(e.value || 2, pool.length);
      for (let k = 0; k < take; k++) {
        const raw = pool.splice(this.rng.int(pool.length), 1)[0];
        const gi = p.grave.indexOf(raw);
        if (gi < 0) continue;
        p.grave.splice(gi, 1);
        const cid = cidOf(raw);
        const d = CARDS[cid];
        target.equip.push({
          cid, atk: d.atk || 0, hp: 0, levelBonus: d.level, perm: true,
          owner: pid, block: !!(raw && raw.block)
        });
        n += 1;
        this.log(`${d.name} 作为装备挂到 ${target.name} 上（攻 +${d.atk || 0}）。`);
      }
      this.recalcAll();
      this.repairUnit(target);
      this.log(`${target.name} 被修复${n ? '，并继承 ' + n + ' 张装备' : ''}。`);
      break;
    }
    // 遏制：对目标逐个施加遏制（不检查不可压制；不可压制只免疫压制）
    case 'pressure': {
      t.units.forEach((u) => {
        if (!u || u.dead) return;
        this.addPressure(u, e.value || 1, pid);
        this.log(`${u.name} 被遏制 ${u.pressure} 层。`);
      });
      break;
    }
    // 遏制 1 张敌方单位（含装置），若没有则敌方弃 1 张（黑金锯手）
    case 'pressureOrDiscardFoe': {
      const other = otherOf(pid);
      const list = this.fieldUnits(other).filter((u) => u && !u.dead && this.targetable(pid, u));
      if (!list.length) {
        this.log('敌方没有可遏制的单位，改为弃牌。');
        this.discardRandom(other, e.value || 1);
        break;
      }
      if (this.isHuman(pid) && list.length > 1) {
        this.pushPending(pid, { kind: 'suppress', status: 'pressure', value: e.value || 1, reason: '黑金锯手：选择要遏制的敌方单位' });
        break;
      }
      const one = this.isHuman(pid) ? list[0] : list[this.rng.int(list.length)];
      this.addPressure(one, e.value || 1, pid);
      this.log(`${one.name} 被遏制 ${one.pressure} 层。`);
      break;
    }
    // 御灶神：失去 1 点生命，或让己方 1 个单位/装置承受伤害（无候选直接失 1 命）
    case 'damageOrLoseLife': {
      const list = this.fieldUnits(pid);
      const value = e.value || 20;
      // 指令伤害来源按施放者算（礼奈受己方御灶神伤害 +20/+20）
      const src = ctx && ctx.command ? { owner: pid, name: '御灶神' } : (source || null);
      if (!list.length) {
        this.damagePlayer(pid, 1, src);
        break;
      }
      if (this.isHuman(pid)) {
        this._pause = {
          kind: 'harmOrLifePick', value, source: src, uids: list.map((u) => u.uid),
          reason: '御灶神：失去 1 点生命，或让一个己方单位/装置承受 ' + value + ' 伤害'
        };
        break;
      }
      const one = list[this.rng.int(list.length)];
      this.damageUnit(one, value, { defer: true, source: src });
      this.sweepDead();
      break;
    }
    // 给“刚部署的那个单位”加成（小佐和）
    case 'buffDeployed': {
      const u = ctx && ctx.deployed;
      if (!u || u.dead) break;
      if (e.atk) { u.atkMod += this.r5(e.atk); this.log(`${u.name} 部署后攻击 +${e.atk}`); }
      if (e.hp) { u.hpMod += e.hp; this.log(`${u.name} 部署后血量 +${e.hp}`); }
      this.recalcAll();
      break;
    }
    // 结束回合由 doCommand 统一处理（避免效果中直接换人）
    case 'endTurn': break;
    // 双方各随机弃 N 张（北条沙都子）
    case 'discardBoth': {
      const n = e.value || 1;
      this.discardRandom(pid, n);
      this.discardRandom(otherOf(pid), n);
      break;
    }
    // 弃掉某一方/双方手里所有指定卡（御灶神）
    case 'purgeNamed': {
      const sides = e.side === 'both' ? ['P1', 'P2'] : [e.side === 'foe' ? otherOf(pid) : pid];
      sides.forEach((q) => {
        const qp = this.me(q);
        let n = 0;
        for (let i = qp.hand.length - 1; i >= 0; i--) {
          if (qp.hand[i].cid !== e.cid) continue;
          const card = qp.hand.splice(i, 1)[0];
          // 手牌进弃牌区保留格挡标记
          qp.discard.push(zoneEntry(card.cid, card.block));
          n += 1;
          this.fireCard(q, card.cid, 'onDiscard');
          this.fireCard(q, card.cid, 'onDiscarded');
          this.notifyDiscard(q);
        }
        this.log(`${qp.name} 弃掉 ${n} 张 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}。`);
      });
      break;
    }
    // 雏见泽症候群：双方弃掉所有御灶神，每弃 1 张其主人吃 20 伤害（没有单位就掉 1 血）
    case 'feast': {
      ['P1', 'P2'].forEach((q) => {
        const qp = this.me(q);
        let n = 0;
        for (let i = qp.hand.length - 1; i >= 0; i--) {
          if (qp.hand[i].cid !== e.cid) continue;
          const card = qp.hand.splice(i, 1)[0];
          // 手牌进弃牌区保留格挡标记
          qp.discard.push(zoneEntry(card.cid, card.block));
          n += 1;
          this.fireCard(q, card.cid, 'onDiscard');
          this.fireCard(q, card.cid, 'onDiscarded');
          this.notifyDiscard(q);
        }
        for (let k = 0; k < n; k++) {
          const list = this.filterCommandTargets(pid, qp.field.filter(Boolean), ctx);
          if (list.length) {
            const one = list[this.rng.int(list.length)];
            this.damageUnit(one, e.value || 20, { defer: true });
          } else {
            this.damagePlayer(q, 1, source);
          }
        }
        this.log(`${qp.name} 弃掉 ${n} 张 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}，结算 ${n} 次。`);
      });
      this.sweepDead();
      this.recalcAll();
      break;
    }
    // 对目标造成伤害，并压制它左右相邻的单位（惩罚）
    // 来源按指令施放者算；装置目标不压制；相邻不查隐匿（照压），跳过不可压制与对施放者不受敌方指令影响者
    case 'damageAndSuppressAdjacent': {
      const src = ctx && ctx.command ? { owner: pid } : (source || null);
      t.units.forEach((u) => {
        this.damageUnit(u, e.value || 50, { defer: true, source: src });
        const p = this.me(u.owner);
        // 装置没有部署槽相邻关系，不压制
        if ((p.devices || []).includes(u)) return;
        const idx = p.field.findIndex((x) => x === u);
        if (idx < 0) return;
        const nbs = this.filterCommandTargets(pid, [p.field[idx - 1], p.field[idx + 1]].filter((nb) => nb && !nb.dead), ctx);
        nbs.forEach((nb) => {
          if (nb.kw && nb.kw.unsuppressible) return;
          this.addSuppress(nb, 1, pid);
          this.log(`${nb.name} 被压制 ${nb.suppress} 层。`);
        });
      });
      break;
    }
    // 压制所有攻击力低于来源的敌方单位（秋山澪）
    case 'suppressLowerAtk': {
      const base = source && source.uid ? source.atk : 0;
      this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx).forEach((u) => {
        if (u.atk >= base || (u.kw && u.kw.unsuppressible)) return;
        this.addSuppress(u, 1, pid);
        this.log(`${u.name} 攻击低于 ${source ? source.name : '来源'}，被压制 ${u.suppress} 层。`);
      });
      break;
    }
    // 按己方场上“等级 ≥ N 的单位数”给目标乘算加成（平泽唯 / K-ON）
    case 'scaledBuff': {
      const n = this.me(pid).field.filter((u) => u && u.level >= (e.minLevel || 3) && !(e.excludeSelf && u === source)).length;
      if (!n) { this.log('没有满足等级条件的己方单位，加成不结算。'); break; }
      const add = (e.value || 10) * n;
      t.units.forEach((u) => { u.atkMod += add; u.hpMod += add; });
      this.recalcAll();
      this.log(`己方有 ${n} 张 ${e.minLevel || 3} 级及以上单位，${t.units.length} 个单位 +${add}/+${add}。`);
      break;
    }
    // 按“等级 ≥ N 的单位数”抽牌（律）
    case 'scaledDraw': {
      const n = this.me(pid).field.filter((u) => u && u.level >= (e.minLevel || 3) && !(e.excludeSelf && u === source)).length;
      if (!n) { this.log('没有满足等级条件的己方单位，不抽牌。'); break; }
      this.draw(pid, n * (e.per || 2), '效果');
      break;
    }
    // 之后部署的己方单位获得临时加成（滑滑蛋）
    case 'deployBuff': {
      const p = this.me(pid);
      p.deployBuff = { atk: e.atk || 20, hp: e.hp || 20, left: e.turns || 2 };
      this.log(`${p.name} 之后部署的单位 +${e.atk || 20}/+${e.hp || 20}（持续 ${e.turns || 2} 个己方回合）。`);
      break;
    }
    // 把指定卡洗进牌库（园崎诗音把魅音洗回牌库）
    // 若对方场上没有单位，对方失去生命（蠕动潜行而来）
    case 'damagePlayerIfEmpty': {
      const foe = this.foe(pid);
      if (!foe.field.some(Boolean)) this.damagePlayer(foe.id, e.value || 5, source);
      break;
    }
    // 眩晕双方等级 ≥ N 的单位（冬之钟）
    case 'stunLevelAtLeast': {
      ['P1', 'P2'].forEach((q) => {
        this.filterCommandTargets(pid, this.me(q).field.filter(Boolean), ctx).forEach((u) => {
          if (u.level >= (e.level || 3) && !(u.kw && u.kw.immuneStun)) {
            this.addStun(u, e.value || 1, pid);
            this.log(`${u.name} 被眩晕 ${e.value || 1} 回合。`);
          }
        });
      });
      break;
    }
    // 直接生成 1 张单位/装置并放上场（怀表、星空、红之惨剧）；装置进装置区，单位需选空槽
    case 'deployToken': {
      const d = CARDS[e.cid];
      if (!d) { this.log('未知的衍生物：' + e.cid); break; }
      const p = this.me(pid);
      if (d.kw && d.kw.device) {
        const u = this.makeUnit(e.cid, pid);
        this.beginDeploy(pid, u, { device: true, ascend: false, log: `${p.name} 部署装置 ${d.name}（不占部署槽）。` });
        break;
      }
      const pick = this.requestEffectSlot(pid, `衍生物 ${d.name} 入场：选择部署位置`, { type: 'token', cid: e.cid });
      if (pick.none) { this.log('没有空部署槽，衍生物无法部署。'); break; }
      if (pick.pending) break;
      const u = this.makeUnit(e.cid, pid);
      this.beginDeploy(pid, u, { slot: pick.slot, device: false, ascend: false, log: `${p.name} 部署 ${d.name} 到第 ${pick.slot + 1} 槽。` });
      break;
    }
    default:
      return false;
  }
  return true;
};
