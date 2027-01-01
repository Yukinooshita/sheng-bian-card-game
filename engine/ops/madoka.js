'use strict';
/**
 * engine/ops/madoka.js — 魔法少女小圆卡组专用（及配套通用）效果
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
 * 多步选择 / 暂停续跑见 engine/game/picks.js。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { cidOf, handEntry, otherOf } = require('../shared');

module.exports = function (pid, source, e, ctx, t) {
  const me = this.me(pid);
  const foe = this.foe(pid);
  switch (e.op) {
    // 沙耶香：修复 1 个任意场上单位，否则生命 +1（选择/跳过由玩家决定）
    // e.devices 为真时（本间芽衣子）：候选含双方装置、跳过按 e.skipHeal 回血、机器人从同一池按 rng 选
    case 'repairChoice': {
      const label = e.label || '美树沙耶香';
      const skipHeal = e.skipHeal == null ? (Number(e.fallbackHeal) || 1) : (Number(e.skipHeal) || 0);
      if (e.devices === true) {
        const pool = this.fieldUnits(pid).concat(this.fieldUnits(otherOf(pid)));
        if (!pool.length) {
          this.log(`${me.name} 场上没有可修复的单位，跳过（${label}）。`);
          break;
        }
        if (this.isHuman(pid)) {
          this.pushPending(pid, {
            kind: 'repairPick', devices: true, skipHeal, label,
            reason: `${label}：选择要修复的单位（含装置，可跳过）`
          });
          break;
        }
        const one = pool[this.rng.int(pool.length)];
        this.repairUnit(one);
        this.log(`${me.name} 选择修复 ${one.name}（${label}）。`);
        break;
      }
      if (this.isHuman(pid)) {
        this.pushPending(pid, { kind: 'repairPick', reason: '美树沙耶香：选择要修复的单位（可跳过）' });
        break;
      }
      // 机器人/测试：优先修复己方受伤最重的单位；否则跳过 -> 生命 +1
      const wounded = me.field.filter((u) => u && !u.dead && u.hp < u.hpMax)
        .sort((a, b) => (b.hpMax - b.hp) - (a.hpMax - a.hp))[0];
      if (wounded) {
        this.repairUnit(wounded);
        this.log(`${me.name} 选择修复 ${wounded.name}（美树沙耶香）。`);
      } else if (me.field.some(Boolean)) {
        // 场上只有满血单位时机器人也不空修，跳过（生命 +1）
        me.life += Number(e.fallbackHeal) || 1;
        this.log(`${me.name} 跳过修复，生命 +${Number(e.fallbackHeal) || 1}（美树沙耶香）。`);
      } else {
        me.life += Number(e.fallbackHeal) || 1;
        this.log(`${me.name} 场上没有单位，生命 +${Number(e.fallbackHeal) || 1}（美树沙耶香）。`);
      }
      break;
    }
    // 杏子：弃 1 张符合筛选条件的牌（由手牌所有者选择）
    case 'discardFiltered': {
      this.discardFiltered(pid, e.value || 1, e.reason || '弃牌', e.filter || null);
      break;
    }
    // 永久效果账本（按印刷等级给己方全区域单位牌永久 +a/+b）
    case 'permBuff': {
      const mode = e.mode === 'levelEq' ? 'levelEq' : 'levelAtLeast';
      const atk = Number(e.atk) || 0;
      const hp = Number(e.hp) || 0;
      const signed = (n) => (n >= 0 ? '+' + n : String(n));
      this.addPermRule(pid, { mode, level: e.level || 0, atk, hp });
      this.log(
        `${me.name} 己方${mode === 'levelEq' ? '等级 ' + (e.level || 0) : '等级不小于 ' + (e.level || 0)}的单位永久 ${signed(atk)}/${signed(hp)}。`
      );
      break;
    }
    // 立即攻击 1 次（巴麻美带 immediateExtra 时连续 2 次）
    case 'immediateAttack': {
      const unit = t.units[0];
      if (!unit) break;
      const count = this.immediateAttackCount(unit);
      if (this.isHuman(pid)) {
        this._pause = {
          kind: 'immediateAttackPick',
          reason: (CARDS[unit.cardId] ? CARDS[unit.cardId].name : unit.name) + '：选择立即攻击的目标',
          unitUid: unit.uid,
          remaining: count
        };
        break;
      }
      for (let k = 0; k < count; k++) {
        const live = this.immediateUnit(pid, unit.uid);
        if (!live || live.dead) break;
        const cand = this.immediateTargets(pid);
        if (cand.units.length) {
          const def = cand.units[this.rng.int(cand.units.length)];
          this.resolveImmediateAttack(pid, live, { kind: 'unit', uid: def.uid });
        } else if (cand.canPlayer) {
          this.resolveImmediateAttack(pid, live, { kind: 'player' });
        } else {
          break;
        }
      }
      break;
    }
    // 碎裂：该单位本回合不能参与任何升变
    case 'markNoUpgrade': {
      t.units.forEach((u) => {
        if (!u || u.dead) return;
        u.noUpgradeTurn = this.turn;
        this.log(`${u.name} 本回合无法参与升变。`);
      });
      break;
    }
    // 碎裂：本回合结束时阵亡
    case 'markDoomed': {
      t.units.forEach((u) => {
        if (!u || u.dead) return;
        u.doomed = true;
        this.log(`${u.name} 本回合结束时阵亡。`);
      });
      break;
    }
    // 奇迹与魔法：手牌入墓地 -> 墓地选单位回手 -> 同印刷等级己方全区域永久 +10/+10
    case 'miracleMagic': {
      const p = this.me(pid);
      if (this.isHuman(pid)) {
        if (p.hand.length) {
          this._pause = { kind: 'handToGravePick', reason: '奇迹与魔法：选择 1 张手牌放入墓地' };
          break;
        }
        // 阵亡区条目可能是 cid 字符串或 { cid, block } 对象
        const hasUnit = p.grave.some((entry) => {
          const cid = cidOf(entry);
          return CARDS[cid] && CARDS[cid].type === 'unit';
        });
        if (hasUnit) {
          this._pause = { kind: 'graveUnitPick', reason: '奇迹与魔法：从己方阵亡区选择 1 张单位加入手牌' };
          break;
        }
        this.log('手牌为空且己方墓地没有单位牌，奇迹与魔法不结算后续。');
        break;
      }
      // 机器人/测试：随机选择
      if (p.hand.length) {
        const i = this.rng.int(p.hand.length);
        const card = p.hand.splice(i, 1)[0];
        // 手牌进墓地保留格挡/随牌永久加成
        this.toGrave(pid, card);
        this.log(`${p.name} 将 ${CARDS[card.cid].name} 放入墓地（奇迹与魔法）。`);
      }
      const idxs = [];
      p.grave.forEach((entry, idx) => {
        const cid = cidOf(entry);
        if (CARDS[cid] && CARDS[cid].type === 'unit') idxs.push(idx);
      });
      if (!idxs.length) {
        this.log('己方墓地没有单位牌，奇迹与魔法后半跳过。');
        break;
      }
      const at = idxs[this.rng.int(idxs.length)];
      // 墓地对象回手保留格挡/随牌永久加成
      const raw = p.grave.splice(at, 1)[0];
      const cid = cidOf(raw);
      p.hand.push(handEntry(raw));
      const d = CARDS[cid];
      this.addPermRule(pid, { mode: 'levelEq', level: d.level, atk: 10, hp: 10 });
      this.log(`${p.name} 从墓地选择 ${d.name} 加入手牌；己方等级 ${d.level} 的单位永久 +10/+10（奇迹与魔法）。`);
      break;
    }
    default:
      return false;
  }
  return true;
};
