'use strict';
/**
 * engine/ops/archetype.js — 卡组专属连招：除外换身材、人偶、红书、屠杀、星见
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
    // 突围：放逐敌方 1 张单位，若没有则己方全体 +20/+10（1 回合）
    case 'exileAnyOrBuff': {
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter((u) => u && !(u.kw && u.kw.noExile)), ctx);
      if (list.length) {
        this.exileUnit(list[this.rng.int(list.length)]);
        break;
      }
      me.field.filter(Boolean).forEach((u) => {
        u.atkMod += this.r5(e.atk || 20);
        u.hpMod += e.hp || 10;
        u.tempBuffs = u.tempBuffs || [];
        u.tempBuffs.push({ atk: this.r5(e.atk || 20), hp: e.hp || 10, left: 1 });
      });
      this.recalcAll();
      this.log('敌方没有单位，己方全体 +20/+10（1 回合）。');
      break;
    }
    // 人偶进入墓地：抽 1，对己方单位 10 伤害换 1 生命，否则失去 1 生命
    case 'dollEffect': {
      this.draw(pid, 1, '人偶');
      const list = me.field.filter(Boolean);
      if (!list.length) {
        this.damagePlayer(pid, 1, source);
        break;
      }
      const one = list[this.rng.int(list.length)];
      this.damageUnit(one, 10, { defer: true });
      this.sweepDead();
      this.me(pid).life += 1;
      this.log(`${me.name} 生命 +1（人偶）。`);
      break;
    }
    // 那由多：弃 N 张手牌，每张 +10/+10 并抽 1
    case 'handFuelBuff': {
      const p = this.me(pid);
      const n = Math.min(e.value || 2, p.hand.length);
      for (let k = 0; k < n; k++) {
        this.discardRandom(pid, 1);
        if (source && !source.dead) {
          source.atkMod += this.r5(e.atk || 10);
          source.hpMod += e.hp || 10;
        }
        this.draw(pid, 1, '那由多');
      }
      this.recalcAll();
      this.log(`那由多弃 ${n} 张手牌，获得 +${(e.atk || 10) * n}/+${(e.hp || 10) * n}。`);
      break;
    }
    // 红皮书：失去 2 生命，拿 2 张人偶，此前每用过 1 次再多 2 张
    case 'redBook': {
      const p = this.me(pid);
      this.damagePlayer(pid, 2, source);
      const used = p.commandUses['x_noesis_c1'] || 0;
      const n = 2 + used * 2;
      for (let k = 0; k < n; k++) p.hand.push(handEntry(e.cid || 'x_noesis_6'));
      this.log(`${p.name} 获得 ${n} 张人偶。`);
      break;
    }
    // 屠杀：弃 N 张手牌，每张对所有单位 30；每阵亡 1 张，生命 +1、拿 2 人偶
    case 'massacre': {
      const p = this.me(pid);
      const n = Math.min(e.value || 3, p.hand.length);
      for (let k = 0; k < n; k++) this.discardRandom(pid, 1);
      const before = ['P1', 'P2'].reduce((s, q) => s + this.me(q).field.filter(Boolean).length, 0);
      for (let k = 0; k < n; k++) {
        this.filterCommandTargets(pid, me.field.concat(this.foe(pid).field).filter(Boolean), ctx).forEach((u) => {
          this.damageUnit(u, 30, { ignoreDefense: true, defer: true });
        });
        this.sweepDead();
      }
      const after = ['P1', 'P2'].reduce((s, q) => s + this.me(q).field.filter(Boolean).length, 0);
      const killed = Math.max(0, before - after);
      if (killed) {
        p.life += killed;
        for (let i = 0; i < killed * 2; i++) p.hand.push(handEntry(e.cid || 'x_noesis_6'));
        this.log(`屠杀：弃 ${n} 张，${killed} 张单位阵亡，生命 +${killed}，拿 ${killed * 2} 张人偶。`);
      } else {
        this.log(`屠杀：弃 ${n} 张，没有单位阵亡。`);
      }
      break;
    }
    // 步未：弃掉时手牌 ≤6 则 +10/+10，否则再弃 1 张
    case 'discardStepBuff': {
      const p = this.me(pid);
      if (p.hand.length <= (e.hand || 6)) {
        const list = p.field.filter(Boolean);
        if (list.length) {
          const pick = list[this.rng.int(list.length)];
          pick.atkMod += this.r5(10);
          pick.hpMod += 10;
          this.recalcAll();
          this.log(`${pick.name} +10/+10（步未）。`);
        }
      } else {
        this.discardRandom(pid, 1);
      }
      break;
    }
    // 友利奈绪：弃 2，放逐敌方 ≤Ⅱ，否则 +20/+20；手牌 ≤6 再 +30/+10 且可攻击 2 次
    case 'naoDeploy': {
      const p = this.me(pid);
      this.discardRandom(pid, 2);
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter((u) => u && u.level <= 2 && !(u.kw && u.kw.noExile)), ctx);
      if (list.length) {
        this.exileUnit(list[this.rng.int(list.length)]);
      } else if (source && !source.dead) {
        this.buffTempOn(source, 20, 20, 1);
      }
      if (p.hand.length <= 6 && source && !source.dead) {
        this.buffTempOn(source, 30, 10, 2);
        source.maxAttacks = Math.max(source.maxAttacks, 2);
        source.attacksLeft = Math.max(source.attacksLeft, 1);
        this.log(`${source.name} 手牌 ≤6：+30/+10，可攻击 2 次。`);
      }
      break;
    }
    // 有宇弃牌：对敌方 1 张单位 25，若没有敌方失去 1 生命
    case 'yuuDiscard': {
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx);
      if (list.length) {
        const one = list[this.rng.int(list.length)];
        this.damageUnit(one, e.value || 25, { defer: true });
        this.sweepDead();
      } else {
        this.damagePlayer(otherOf(pid), 1, source);
      }
      break;
    }
    // 星之海学园：双方弃光手牌抽 6，然后放逐敌方 ≤Ⅱ，否则己方 +10/+10
    case 'starAcademy': {
      ['P1', 'P2'].forEach((q) => {
        const qp = this.me(q);
        const n = qp.hand.length;
        for (let k = 0; k < n; k++) this.discardRandom(q, 1);
        this.draw(q, e.draw || 6, '星之海学园');
      });
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter((u) => u && u.level <= 2 && !(u.kw && u.kw.noExile)), ctx);
      if (list.length) {
        this.exileUnit(list[this.rng.int(list.length)]);
      } else {
        const allies = me.field.filter(Boolean);
        if (allies.length) {
          const pick = allies[this.rng.int(allies.length)];
          pick.atkMod += 10;
          pick.hpMod += 10;
          this.recalcAll();
        }
      }
      break;
    }
    // 漆黑烈焰使：除外墓地 N 张，每 2 张抽 1 并打 25
    case 'exileGravePunish': {
      const p = this.me(pid);
      const n = e.value || 2;
      let pairs = 0;
      for (let k = 0; k < n; k++) {
        const raw = p.grave.pop();
        const cid = cidOf(raw);
        if (!cid) break;
        // 阵亡区对象条目进除外区保留格挡标记
        p.exile.push(zoneEntry(cid, raw && raw.block));
        this.fireCard(pid, cid, 'onExile');
        if (k % 2 === 1) {
          pairs += 1;
          this.draw(pid, 1, '漆黑烈焰使');
          const list = this.filterCommandTargets(pid, this.foe(pid).field.filter(Boolean), ctx);
          if (list.length) this.damageUnit(list[this.rng.int(list.length)], 25, { defer: true, source, command: true });
          else this.damagePlayer(otherOf(pid), 1, source);
        }
      }
      this.sweepDead();
      this.notifyOwnExile(pid, null);
      this.log(`漆黑烈焰使：除外 ${n} 张，结算 ${pairs} 次。`);
      break;
    }
    // 不可视境界线：召回 1 张被除外的单位，下回合结束时除外
    case 'recallExiledTemp': {
      const p = this.me(pid);
      const raw = p.exile.pop();
      const cid = cidOf(raw);
      if (!cid) { this.log('除外区没有可以召回的单位。'); break; }
      // 除外区对象条目回手保留格挡标记
      p.hand.push(handEntry(cid, raw && raw.block));
      p.pendingExile.push(cid);
      this.log(`${p.name} 召回 ${CARDS[cid] ? CARDS[cid].name : cid}，下回合结束时除外。`);
      break;
    }
    default:
      return false;
  }
  return true;
};
