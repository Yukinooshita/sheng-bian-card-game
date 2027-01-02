'use strict';
/**
 * engine/ops/zones.js — 牌库 / 墓地 / 手牌流动：召回、加卡、双向弃抽
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, shuffle, shuffleThenTake, cidOf, zoneEntry, zoneEntryWithKw, handEntry } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    // 给关键词加数值（防御 +10、反击 +20 这类），可叠加
    case 'kwAdd': {
      t.units.forEach((u) => {
        u.kw[e.key] = (Number(u.kw[e.key]) || 0) + (Number(e.value) || 0);
      });
      this.recalcAll();
      this.log(`${e.key === 'defense' ? '防御' : (e.key === 'counter' ? '反击' : e.key)} ${e.value >= 0 ? '+' : ''}${e.value}。`);
      break;
    }
    // 耐久 -N（装置走损失耐久时与装置离场规则；普通单位归零按凋亡规则进阵亡区/弃牌区）
    case 'durMinus': {
      const minus = Number(e.value) || 1;
      t.units.forEach((u) => {
        if (u.kw && u.kw.device) { this.loseDeviceDur(u, minus); return; }
        u.dur -= minus;
        this.log(`${u.name} 耐久 -${minus}（剩 ${u.dur}）。`);
        if (u.dur <= 0) this.killUnit(u, !!u.kw.wither);
      });
      break;
    }
    // 随机一个敌方单位耐久 -1，并压制它左右相邻的敌方单位
    case 'drainSuppressAdjacent': {
      const fp = this.foe(pid);
      const list = this.filterCommandTargets(pid, fp.field.filter(Boolean), ctx);
      if (!list.length) { this.log('敌方场上没有单位。'); break; }
      const one = list[this.rng.int(list.length)];
      const idx = fp.field.findIndex((u) => u === one);
      one.dur -= 1;
      this.log(`${one.name} 耐久 -1（剩 ${one.dur}）。`);
      if (one.dur <= 0) this.killUnit(one, !!one.kw.wither);
      const nbs = this.filterCommandTargets(pid, [fp.field[idx - 1], fp.field[idx + 1]].filter((u) => u && !u.dead), ctx);
      nbs.forEach((u) => {
        if (u.kw && u.kw.unsuppressible) return;
        this.addSuppress(u, 1, pid);
        this.log(`${u.name} 的相邻单位被压制。`);
      });
      break;
    }
    // 从墓地/弃牌区召回（默认回手牌）：按区域顶底顺序从顶取，不洗牌
    case 'recall': {
      const p = this.me(pid);
      const zone = e.from === 'discard' ? p.discard : p.grave;
      const picks = [];
      // 区域条目可能是 cid 字符串或 { cid, block } 对象；顶=最近进入（数组末尾）
      for (let i = zone.length - 1; i >= 0 && picks.length < (e.value || 1); i--) {
        const raw = zone[i];
        const cid = cidOf(raw);
        const d = CARDS[cid];
        if (!d || d.type !== 'unit') continue;
        if (e.levelMax && d.level > e.levelMax) continue;
        picks.push({ i, raw });
      }
      if (!picks.length) { this.log('没有可以召回的卡牌。'); break; }
      // 索引从大到小移除，保证顶先取且后续索引不偏移
      picks.forEach((pick) => {
        zone.splice(pick.i, 1);
        p.hand.push(handEntry(pick.raw));
        this.log(`${p.name} 从${e.from === 'discard' ? '弃牌区' : '阵亡区'}召回 ${CARDS[cidOf(pick.raw)].name}。`);
      });
      break;
    }
    // 手牌「返回」：加入卡组顶（不洗牌、不去牌库底）
    case 'returnHandToDeckTop': {
      const p = this.me(pid);
      const n = Math.min(e.value || 1, p.hand.length);
      for (let k = 0; k < n; k++) {
        const card = p.hand.pop();
        p.deck.push(zoneEntryWithKw(card));
        this.log(`${p.name} 将 ${CARDS[card.cid] ? CARDS[card.cid].name : card.cid} 返回牌库顶。`);
      }
      break;
    }
    // 把指定卡放到某个区域（手牌/弃牌区/阵亡区/牌库顶）
    case 'addCard': {
      const sides = e.side === 'both' ? ['P1', 'P2'] : (e.side === 'foe' ? [otherOf(pid)] : [pid]);
      sides.forEach((q) => {
        const qp = this.me(q);
        for (let k = 0; k < (e.value || 1); k++) {
          if (e.to === 'discard') qp.discard.push(e.cid);
          else if (e.to === 'grave') qp.grave.push(e.cid);
          else if (e.to === 'graveBottom') qp.grave.unshift(e.cid);
          else if (e.to === 'deckTop') qp.deck.push(e.cid);
          else {
            // 手牌上限（茶：手牌最多 1 张）
            if (e.cap && qp.hand.filter((h) => h.cid === e.cid).length >= e.cap) {
              this.log(`${qp.name} 手牌里已有 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}，不再增加。`);
              continue;
            }
            qp.hand.push({ cid: e.cid, uses: 0 });
          }
        }
        this.log(`${qp.name} 获得 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}（${e.to === 'discard' ? '弃牌区' : e.to === 'grave' ? '阵亡区' : e.to === 'deckTop' ? '牌库顶' : '手牌'}）。`);
      });
      break;
    }
    // 对手随机弃 N 张，进阵亡区：先洗牌再从顶顺序取
    case 'discardToGraveFoe': {
      const fp = this.foe(pid);
      shuffleThenTake(fp.hand, e.value || 1, this.rng).forEach((card) => {
        const i = fp.hand.indexOf(card);
        if (i < 0) return;
        fp.hand.splice(i, 1);
        // 手牌进阵亡区保留格挡/随牌永久加成
        this.toGrave(fp.id, card);
        this.log(`${fp.name} 将 ${CARDS[card.cid].name} 放入阵亡区。`);
      });
      break;
    }
    // 犬吠埼风：抽 N 张，再由玩家从抽到的牌里选 1 张放入阵亡区（保留格挡，只触发进入阵亡区时）
    case 'drawThenGravePick': {
      const p = this.me(pid);
      const before = p.hand.length;
      this.draw(pid, Number(e.value) || 4, '效果');
      const drawn = p.hand.slice(before);
      if (!drawn.length) { this.log('没有抽到牌，跳过加入墓地。'); break; }
      if (this.isHuman(pid) && drawn.length > 1) {
        this.pushPending(pid, {
          kind: 'drawGravePick',
          start: before,
          cards: drawn.map((c) => ({ cid: c.cid, block: !!c.block })),
          reason: `${source && source.name ? source.name : '效果'}：选择 1 张抽到的牌放入墓地`
        });
        break;
      }
      const pick = drawn.length === 1 ? drawn[0] : drawn[this.rng.int(drawn.length)];
      const handIdx = p.hand.indexOf(pick);
      if (handIdx >= 0) p.hand.splice(handIdx, 1);
      this.toGrave(pid, pick);
      this.log(`${p.name} 将 ${CARDS[pick.cid].name} 放入阵亡区。`);
      break;
    }
    // 双方各抽 N 张
    case 'drawBoth': {
      this.draw(pid, e.value || 1, '效果');
      this.draw(otherOf(pid), e.value || 1, '效果');
      break;
    }
    // 随机弹回 1 个敌方单位，其主人抽 N 张（走 bounceUnit：离场时触发、被返回计数与千岁改道一致）
    case 'bounceEnemyDraw': {
      const fp = this.foe(pid);
      const list = this.filterCommandTargets(pid, fp.field.filter(Boolean), ctx);
      if (!list.length) { this.log('敌方场上没有单位。'); break; }
      const one = list[this.rng.int(list.length)];
      if (!this.bounceUnit(one, false)) break;
      this.log(`${fp.name} 抽 ${e.value || 2} 张。`);
      this.draw(fp.id, e.value || 2, '单位被返回');
      break;
    }
    // 场上等级总和更低的一方失去生命
    case 'lowerFieldLevelLoseLife': {
      const sum = (q) => this.me(q).field.filter(Boolean).reduce((n, u) => n + u.level, 0);
      const a = sum('P1');
      const b = sum('P2');
      if (a === b) { this.log('双方场上等级总和相同，不结算。'); break; }
      const lose = a < b ? 'P1' : 'P2';
      this.damagePlayer(lose, e.value || 1, source);
      break;
    }
    // 消灭所有被压制/遏制的单位（默认双方）
    case 'destroySuppressed': {
      ['P1', 'P2'].forEach((q) => {
        this.filterCommandTargets(pid, this.me(q).field.filter(Boolean), ctx).forEach((u) => {
          if ((u.suppress || 0) > 0) this.killUnit(u, true, { die: false });
        });
      });
      break;
    }
    // 除外 N 张手牌，抽 N 张，获得等于其等级之和的行动点
    case 'exileHandDrawAp': {
      const p = this.me(pid);
      let lv = 0;
      for (let k = 0; k < (e.value || 2); k++) {
        if (!p.hand.length) break;
        const i = this.rng.int(p.hand.length);
        const card = p.hand.splice(i, 1)[0];
        // 手牌进除外区保留格挡/随牌永久加成
        p.exile.push(zoneEntry(card));
        lv += CARDS[card.cid].level || 0;
        this.fireCard(pid, card.cid, 'onExile');
        this.log(`${p.name} 除外 ${CARDS[card.cid].name}。`);
      }
      this.draw(pid, e.value || 2, '效果');
      if (lv > 0) {
        p.ap += lv;
        this.log(`${p.name} 获得 ${lv} 点行动点。`);
      }
      break;
    }
    // 攻击力 += 自身当前面板反击 + 当前防御（含光环与装备；不登校）
    case 'atkFromCounterDefense': {
      this.recalcAll();
      t.units.forEach((u) => {
        const counter = (u.kw.counter || 0) + (u.equipCounter || 0);
        const def = (u.kw.defense || 0) + (u.defBonus || 0) + (u.equipDefBonus || 0);
        const add = this.r5(counter + def);
        if (add > 0) {
          u.atkMod += add;
          this.log(`${u.name} 获得相当于反击+防御的 ${add} 攻击。`);
        }
      });
      this.recalcAll();
      break;
    }
    // 手牌放回牌库顶：手牌所有者手选 N 张（必选满、不足全选、空手跳过；非交互 rng），
    // 逐张进其牌库顶，每张计 1 次被返回；side='foe' 时选的是敌方手牌，after 为续跑效果
    case 'handToDeckTop': {
      const who = e.side === 'foe' ? otherOf(pid) : pid;
      this.handToDeckTopAny(who, {
        value: e.value == null ? 1 : Number(e.value),
        after: e.after || [],
        reason: e.reason || '',
        src: { owner: pid, name: source && source.name ? source.name : '' }
      });
      break;
    }
    default:
      return false;
  }
  return true;
};
