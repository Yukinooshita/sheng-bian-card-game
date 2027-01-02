'use strict';
/**
 * engine/ops/summon.js — 衍生物与回合：清场、额外攻击、行动点债务、等级与耐久
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle, capNum, zoneEntry, carryOf } = require('../shared');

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
      this.recalcAll();
      break;
    }
    // 魔女之夜：双方场上所有单位 + 装置进弃牌区（装备随宿主），全部进完后按槽序
    // 收集触发并按后发先至（栈）逐个结算；然后双方各抽“全场被清掉的单位总数”
    case 'clearFieldDraw': {
      const sides = [pid, otherOf(pid)];
      const items = [];
      sides.forEach((q) => {
        const qp = this.me(q);
        qp.field.forEach((u, slot) => {
          if (!u) return;
          // 敌方指令清场跳过带「不受敌方指令影响」的单位（四皇）：留场、不计入抽牌总数、装备不跟随
          if (this.isCommandImmune(pid, u, ctx)) return;
          qp.field[slot] = null;
          u.dead = true;
          items.push({ owner: q, cid: u.cardId, kind: 'unit', block: !!u.blockGranted, penalty: u.discardPenalty || null, ...carryOf(u) });
          u.discardPenalty = null;
          // 装备按装备主人与自身格挡/随牌永久加成入弃牌区
          (u.equip || []).forEach((eq) => items.push({ owner: eq.owner || q, cid: eq.cid, kind: 'equip', block: !!eq.block, ...carryOf(eq) }));
          u.equip = [];
          this.leaveField(u, slot, { death: false });
        });
        // 装置视为位于槽 1..n 之后的额外部署槽队列
        qp.devices.slice().forEach((d) => {
          if (!d) return;
          if (this.isCommandImmune(pid, d, ctx)) return;
          d.dead = true;
          items.push({ owner: q, cid: d.cardId, kind: 'device', block: !!d.blockGranted, penalty: d.discardPenalty || null, ...carryOf(d) });
          d.discardPenalty = null;
          // 装置身上的装备同样按主人与格挡/随牌永久加成收进 items 并清空
          (d.equip || []).forEach((eq) => items.push({ owner: eq.owner || q, cid: eq.cid, kind: 'equip', block: !!eq.block, ...carryOf(eq) }));
          d.equip = [];
          this.leaveField(d, -1, { death: false });
        });
        qp.devices = [];
      });
      const total = items.filter((x) => x.kind !== 'equip').length;
      items.forEach((x) => { this.me(x.owner).discard.push(zoneEntry(x)); });
      sides.forEach((q) => { this.log(`${this.me(q).name} 场上单位被魔女之夜送入弃牌区。`); });
      this.recalcAll();
      // 后发先至：按收集顺序的逆序结算“进入弃牌区时”
      for (let i = items.length - 1; i >= 0; i--) {
        const x = items[i];
        // 满开标记随这条弃牌条目触发永久账本（装备条目没有标记）
        if (x.penalty) {
          this.addPermRule(x.owner, { mode: 'levelEq', level: x.penalty.level, atk: x.penalty.atk, hp: x.penalty.hp });
          this.log(`${CARDS[x.cid] ? CARDS[x.cid].name : x.cid} 的满开标记：${this.me(x.owner).name} 等级 ${x.penalty.level} 的单位永久 ${x.penalty.atk}/${x.penalty.hp}。`);
        }
        this.fireCard(x.owner, x.cid, 'onDiscard', { reason: '魔女之夜' });
      }
      if (total > 0) {
        this.draw(sides[0], total, '魔女之夜');
        this.draw(sides[1], total, '魔女之夜');
      } else {
        this.log('场上没有单位，魔女之夜不抽牌。');
      }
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
      const i = this.rng.int(fp.hand.length);
      const card = fp.hand.splice(i, 1)[0];
      // 放回牌库底保留格挡/随牌永久加成
      fp.deck.unshift(zoneEntry(card));
      this.log(`${fp.name} 的 1 张手牌被放回牌库底（${CARDS[card.cid].name}）。`);
      break;
    }
    // 下回合额外获得行动点（下北泽的暑假）
    case 'nextTurnAp': {
      const p = this.me(pid);
      p.nextAp = (p.nextAp || 0) + (Number(e.value) || 0);
      break;
    }
    // 完全压制：双方整体（场上单位 + 装置）按当前等级取全局最高，所有达到最高等级的单位各 2 层
    case 'suppressAllHighest': {
      const all = [];
      ['P1', 'P2'].forEach((q) => {
        this.fieldUnits(q).filter((u) => !u.dead).forEach((u) => all.push(u));
      });
      if (!all.length) break;
      const maxLv = Math.max(...all.map((u) => u.level));
      all.filter((u) => u.level === maxLv).forEach((u) => {
        if (u.kw && u.kw.unsuppressible) return;
        // 敌方「不受敌方指令影响」的单位跳过；对己方单位不生效
        if (!this.filterCommandTargets(pid, [u], ctx).length) return;
        this.addSuppress(u, 2, pid);
        this.log(`${u.name} 被完全压制。`);
      });
      break;
    }
    // 本回合施放者己方 Ⅱ 级单位部署/攻击不消耗行动点（贝斯笑话）
    case 'freeLevel2': {
      this.freeLevel2Pid = pid;
      this.log('本回合 Ⅱ 级单位的部署与攻击不消耗行动点。');
      break;
    }
    // 玩家选择压制 1 个场上单位；若其血量比来源低，再选择压制 1 个（虹夏）
    case 'suppressChosen': {
      this.needSuppressPick(pid, source, '虹夏：选择要压制的单位');
      break;
    }
    // 东乡美森：选择双方场上 1 个当前等级 ≤ N 的单位或装置（不含来源自身，敌方按隐匿）消灭进阵亡区
    // （不触发阵亡时，触发进入阵亡区时）；随后敌方弃 N 张（手牌所有者选，不足弃光、空手跳过）
    case 'destroyLowAny': {
      const maxLevel = e.maxLevel == null ? 2 : e.maxLevel;
      const discard = e.discard == null ? 2 : e.discard;
      const sourceUid = source && source.uid ? source.uid : null;
      const list = this.destroyLowTargets(pid, sourceUid, maxLevel);
      if (!list.length) {
        this.log('场上没有等级不大于Ⅱ的单位。');
        this.discardRandom(otherOf(pid), discard, '东乡美森');
        break;
      }
      if (this.isHuman(pid) && list.length > 1) {
        this.pushPending(pid, {
          kind: 'destroyLowPick',
          sourceUid,
          maxLevel,
          discard,
          reason: `${source && source.name ? source.name : '效果'}：选择要消灭的单位`
        });
        break;
      }
      const one = this.isHuman(pid) ? list[0] : list[this.rng.int(list.length)];
      this.log(`${one.name} 被消灭。`);
      this.destroyToGrave(one);
      this.discardRandom(otherOf(pid), discard, '东乡美森');
      break;
    }
    // 眩晕敌方全体（含敌方装置；跳过免疫眩晕与不受敌方指令影响的单位）
    case 'stunEnemyAll': {
      const fp = this.foe(pid);
      const list = fp.field.concat(fp.devices || []).filter((u) => u && !(u.kw && u.kw.immuneStun));
      this.filterCommandTargets(pid, list, ctx).forEach((u) => {
        this.addStun(u, e.value || 1, pid);
        this.log(`${u.name} 被眩晕 ${e.value || 1} 回合。`);
      });
      break;
    }
    // 加耐久（无明确上限时最高 cfg.maxNumber，默认 995）
    case 'durPlus': {
      const max = this.cfg && this.cfg.maxNumber != null ? this.cfg.maxNumber : 995;
      t.units.forEach((u) => {
        u.dur = capNum((Number(u.dur) || 0) + (Number(e.value) || 0), max);
        this.log(`${u.name} 耐久 +${e.value}`);
      });
      break;
    }
    // 自己眩晕（广井菊里：攻击后眩晕自身）
    case 'stunSelf': {
      t.units.forEach((u) => {
        this.addStun(u, e.value || 1, pid);
        this.log(`${u.name} 攻击后眩晕自身。`);
      });
      break;
    }
    // 按目标等级给玩家回血（碎裂）；等级按印刷基础等级
    case 'healPlayerByLevel': {
      const p = this.me(pid);
      const total = t.units.reduce((n, u) => {
        const lv = CARDS[u.cardId] ? CARDS[u.cardId].level : (u.level || 0);
        return n + lv;
      }, 0) * (e.value || 1);
      if (total > 0) {
        p.life += total;
        this.log(`${p.name} 回复 ${total} 点生命，现有 ${p.life}。`);
      }
      break;
    }
    // 召回并立即免费入场（滑滑蛋召回“忧”）：生成 N 张后立刻入场
    // 不耗行动点、不看等级配方、不耗手牌与牌库；不占槽的单位（忧）槽满也入场（requestEffectSlot 追加右侧）；
    // 走 placeUnit + beginDeploy 完整入场，因此保留临时部署加成、己方单位部署后联动（山中佐和子）与部署后效果
    case 'recallDeploy': {
      const d = CARDS[e.cid];
      if (!d) { this.log('未知的卡牌：' + e.cid); break; }
      const p = this.me(pid);
      const n = Math.max(1, Number(e.count || e.value) || 1);
      const isDev = !!(d.kw && d.kw.device);
      for (let k = 0; k < n; k++) {
        const card = { cid: e.cid, uses: 0 };
        let slot;
        if (!isDev) {
          const pick = this.requestEffectSlot(pid, `召回 ${d.name}：选择部署位置`, { type: 'freeDeploy', card });
          if (pick.pending) return true;
          if (pick.none) { this.log(`没有空部署槽，召回的 ${d.name} 无法入场。`); break; }
          slot = pick.slot;
        }
        const unit = this.placeUnit(pid, card, e.cid);
        this.beginDeploy(pid, unit, { slot, device: isDev, ascend: false, log: `${p.name} 召回 ${d.name} 并立即入场。` });
      }
      break;
    }
    default:
      return false;
  }
  return true;
};
