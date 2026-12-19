'use strict';
/**
 * engine/ops/device.js — 装置与群体：装置增益、耐久损耗、群体伤害、除外墓地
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
    // 装置加攻/加血（军警、白毛）
    case 'buffDevices': {
      const p = this.me(pid);
      p.devices.forEach((d) => {
        if (!d || d.dead) return;
        d.atk = (d.atk || 0) + this.r5(e.atk || 0);
        d.hpMax = (d.hpMax || 0) + (e.hp || 0);
        d.hp = d.hpMax - (d.dmg || 0);
      });
      this.log('装置获得 +' + (e.atk || 0) + '/+' + (e.hp || 0) + '。');
      break;
    }
    // 从弃牌区召回指定装置（玛秋、发狂）
    case 'recallDevice': {
      const p = this.me(pid);
      let n = e.value || 1;
      for (let k = 0; k < n; k++) {
        // 弃牌区条目可能是 cid 字符串或 { cid, block } 对象：按 cid 匹配并保留格挡标记
        let idx = -1;
        for (let i = p.discard.length - 1; i >= 0; i--) {
          if (cidOf(p.discard[i]) === e.cid) { idx = i; break; }
        }
        if (idx < 0) break;
        const raw = p.discard.splice(idx, 1)[0];
        p.hand.push(handEntry(cidOf(raw), raw && raw.block));
        this.log(`${p.name} 从弃牌区召回 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}。`);
      }
      break;
    }
    // 除外手里 1 张装置并抽牌（首席哥）
    case 'exileHandDevice': {
      const p = this.me(pid);
      const idx = p.hand.findIndex((h) => CARDS[h.cid] && CARDS[h.cid].kw && CARDS[h.cid].kw.device);
      if (idx < 0) { this.log('手里没有装置可以除外。'); break; }
      const card = p.hand.splice(idx, 1)[0];
      const cid = card.cid;
      // 手牌进除外区保留格挡标记
      p.exile.push(zoneEntry(cid, card.block));
      this.log(`${p.name} 除外手牌中的 ${CARDS[cid].name}。`);
      this.draw(pid, e.value || 2, '首席哥');
      break;
    }
    // 装备场上 1 张单位的攻击与血量（紫毛、玛秋）
    case 'equipStats': {
      const me = this.me(pid);
      const pools = [];
      if (e.any) {
        this.filterCommandTargets(pid, me.field.concat(this.foe(pid).field), ctx).forEach((u) => {
          if (u && !u.dead && u !== source) pools.push(u);
        });
      } else {
        this.filterCommandTargets(pid, me.field.concat(this.foe(pid).field), ctx).forEach((u) => {
          if (u && !u.dead && u !== source && u.level <= (e.maxLevel || 3)) pools.push(u);
        });
      }
      if (!pools.length) { this.log('场上没有可以装备的单位。'); break; }
      const pick = pools.reduce((a, b) => (b.atk > a.atk ? b : a), pools[0]);
      // 装备条目记录来源主人与来源牌是否带格挡标记
      const entry = {
        cid: pick.cardId, atk: pick.atk || 0, hp: pick.hp || 0, level: pick.level,
        owner: pick.owner, block: !!pick.blockGranted
      };
      source.equip.push(entry);
      if (pick.owner === pid) {
        if (e.allyAtk) source.atkMod += this.r5(e.allyAtk);
        if (e.allyHp) source.hpMod += e.allyHp;
        if (e.draw) this.draw(pid, e.draw, pick.name);
        this.log(`${source.name} 装备了己方 ${pick.name} 的攻击与血量。`);
      } else {
        this.log(`${source.name} 装备了 ${pick.name} 的攻击与血量。`);
      }
      if (e.inherit && pick.equip && pick.equip.length) {
        pick.equip.forEach((eq) => source.equip.push(eq));
      }
      this.recalcAll();
      break;
    }
    // 装备场上所有单位的血量（沙仑玫瑰）
    case 'equipSumHp': {
      const all = this.filterCommandTargets(pid, this.me(pid).field.concat(this.foe(pid).field).filter(Boolean), ctx);
      const sum = all.reduce((n, u) => n + Math.max(0, u.hp || 0), 0);
      t.units.forEach((u) => {
        u.equip.push({ cid: 'x_gqux_ct1', atk: 0, hp: sum, owner: pid });
        this.log(`${u.name} 装备了场上所有单位的血量（+${sum} 血）。`);
      });
      this.recalcAll();
      break;
    }
    // 己方场上每有 1 台装置就 +X/+X（小红帽）
    case 'buffPerDevice': {
      const n = this.me(pid).devices.length;
      t.units.forEach((u) => {
        if (!n) return;
        u.atkMod += this.r5((e.atk || 0) * n);
        u.hpMod += (e.hp || 0) * n;
        this.log(`${u.name} 因 ${n} 台装置获得 +${(e.atk || 0) * n}/+${(e.hp || 0) * n}。`);
      });
      this.recalcAll();
      break;
    }
    // 永久减攻（古兰吉涅尔、发狂）
    case 'debuff': {
      t.units.forEach((u) => {
        if (e.atk) { u.atkMod += Number(e.atk) || 0; this.log(`${u.name} 攻击 ${e.atk}。`); }
        if (e.hp) { u.hpMod += Number(e.hp) || 0; }
      });
      this.recalcAll();
      break;
    }
    /* ================= 第三批之后的通用动作 ================= */
    // 对除来源外的所有单位造成伤害（本间芽衣）
    case 'damageAllOther': {
      this.filterCommandTargets(pid, me.field.concat(foe.field).filter((u) => u && u !== source), ctx).forEach((u) => {
        this.damageUnit(u, e.value || 10, { ignoreDefense: true, defer: true, source });
      });
      this.sweepDead();
      break;
    }
    case 'damageAllUnits': {
      this.filterCommandTargets(pid, me.field.concat(foe.field).filter(Boolean), ctx).forEach((u) => {
        this.damageUnit(u, e.value || 20, { ignoreDefense: true, defer: true, source });
      });
      this.sweepDead();
      break;
    }
    // 除外弃牌区顶 N 张，并按被除外牌的等级把“妄想”加入手牌（中二病）
    case 'exileTopDiscard': {
      const p = this.me(pid);
      let n = e.value || 1;
      for (let k = 0; k < n; k++) {
        const raw = p.discard.pop();
        const cid = cidOf(raw);
        if (!cid) break;
        // 弃牌区顶对象条目进除外区保留格挡标记
        p.exile.push(zoneEntry(cid, raw && raw.block));
        this.log(`${p.name} 除外弃牌区顶的 ${CARDS[cid] ? CARDS[cid].name : cid}。`);
        this.fireCard(pid, cid, 'onExile');
        if (e.vision) {
          const lv = (CARDS[cid] && CARDS[cid].level) || 1;
          for (let i = 0; i < lv; i++) p.hand.push(handEntry(e.vision));
          this.log(`按等级 ${lv} 加入 ${lv} 张“妄想”。`);
        }
      }
      this.notifyOwnExile(pid, null);
      break;
    }
    default:
      return false;
  }
  return true;
};
