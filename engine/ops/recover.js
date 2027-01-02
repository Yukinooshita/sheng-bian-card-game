'use strict';
/**
 * engine/ops/recover.js — 洗回与复制：幻象、免费部署、复制装置、集体触发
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
    // 获得幻象（回合结束时除外）
    case 'grantPhantasm': {
      t.units.forEach((u) => { u.kw.phantasm = true; this.log(`${u.name} 获得幻象。`); });
      break;
    }
    // 弃牌区洗回牌库，抽 N 张，并让来源获得幻象（女主 / 沙耶）
    case 'shuffleDiscardDraw': {
      const p = this.me(pid);
      p.deck = shuffle(p.deck.concat(p.discard), this.rng);
      p.discard = [];
      this.log(`${p.name} 把弃牌区洗回牌库。`);
      p.field.forEach((u) => { if (u) this.fire(u, 'onShuffle', {}); });
      this.draw(pid, e.value || 4, '效果');
      if (e.phantasm && source && !source.dead) {
        source.kw.phantasm = true;
        this.log(`${source.name} 获得幻象。`);
      }
      break;
    }
    // 从手牌免费部署 1 张 ≤Ⅰ 的单位（原肠生物）；同样走入场事务，落点由效果入场规则决定
    case 'deployFromHandFree': {
      const p = this.me(pid);
      const idx = p.hand.findIndex((h) => CARDS[h.cid] && CARDS[h.cid].type === 'unit' && CARDS[h.cid].level <= (e.levelMax || 1));
      if (idx < 0) { this.log('手牌里没有可以免费部署的低级单位。'); break; }
      if (!this.emptySlotIdx(pid).length) { this.log('没有空部署槽。'); break; }
      const card = p.hand.splice(idx, 1)[0];
      const def = CARDS[card.cid];
      const pick = this.requestEffectSlot(pid, `免费部署 ${def.name}：选择部署位置`, {
        type: 'freeDeploy',
        card: JSON.parse(JSON.stringify(card))
      });
      if (pick.none) { this.log('没有空部署槽。'); break; }
      if (pick.pending) break;
      const u = this.placeUnit(pid, card, card.cid);
      this.beginDeploy(pid, u, { slot: pick.slot, device: false, ascend: false, log: `${p.name} 免费部署 ${def.name} 到第 ${pick.slot + 1} 槽。` });
      break;
    }
    // 按名字召回（从阵亡区或弃牌区拿指定卡）
    case 'recallNamed': {
      const p = this.me(pid);
      const zone = e.from === 'discard' ? p.discard : p.grave;
      for (let k = 0; k < (e.value || 1); k++) {
        // 区域条目可能是 cid 字符串或 { cid, block } 对象：按 cid 匹配并保留格挡标记
        const pool = zone.filter((raw) => (e.cids || []).indexOf(cidOf(raw)) >= 0);
        if (!pool.length) { this.log('没有可以召回的指定卡。'); break; }
        const raw = pool[this.rng.int(pool.length)];
        const at = zone.indexOf(raw);
        if (at < 0) continue;
        zone.splice(at, 1);
        const cid = cidOf(raw);
        p.hand.push(handEntry(raw));
        this.log(`${p.name} 召回 ${CARDS[cid].name}。`);
      }
      break;
    }
    // 复制敌方场上的装置（乙坂有宇 / 夺取）
    case 'copyEnemyDevices': {
      const fp = this.foe(pid);
      let n = 0;
      fp.devices.forEach((d) => {
        if (d && !d.dead) { this.me(pid).hand.push(handEntry(d.cardId)); n += 1; }
      });
      fp.field.filter(Boolean).forEach((u) => {
        if (u.kw && u.kw.device) { this.me(pid).hand.push(handEntry(u.cardId)); n += 1; }
      });
      this.log(`${this.me(pid).name} 复制了 ${n} 张装置。`);
      break;
    }
    // 消灭 1 张己方其它单位（阿虚 / 原肠生物 / 吐槽的近似）
    case 'destroyOwnOther': {
      const list = t.units.length ? t.units : me.field.filter((u) => u && u !== source);
      if (!list.length) { this.log('没有可以消灭的己方单位。'); break; }
      const pick = list[this.rng.int(list.length)];
      this.log(`${pick.name} 被消灭（作为代价）。`);
      this.killUnit(pick, true, { die: false });
      break;
    }
    // 触发场上所有己方单位的亡计（回忆）：按己方部署槽（槽序）→装置（部署序）快照逐个结算，单位留场
    case 'triggerAllDeathrattle': {
      const p = this.me(pid);
      this.fieldUnits(pid).slice().forEach((u) => {
        if (u.dead) return;
        const def = CARDS[u.cardId];
        const onDeath = def && def.effects && def.effects.onDeath;
        if (!onDeath || !onDeath.length) return;
        this.log(`亡计触发：${def.name}。`);
        // 与手动发动同口径：先计次数并触发「每发动亡计」的连锁（神明），再结算该亡计效果
        p.deathrattleCount = (p.deathrattleCount || 0) + 1;
        p.field.forEach((v) => { if (v && !v.dead) this.fire(v, 'onDeathrattle', { cardId: u.cardId }); });
        onDeath.forEach((ef) => this.applyEffect(pid, { owner: pid, name: def.name }, ef, {}));
      });
      this.sweepDead();
      break;
    }
    // 回忆：从己方弃牌区手选 1 张单位牌回手（可跳过；弃牌区没有单位牌就跳过；不取顶）
    // 指令里用 _pause 挂起，答完由 picks.js:doGraveUnitPick 续跑收尾（耐久 2 由 finishCommandCard 处理）
    case 'recallDiscardUnit': {
      const p = this.me(pid);
      const units = p.discard.filter((raw) => {
        const d = CARDS[cidOf(raw)];
        return d && d.type === 'unit';
      });
      if (!units.length) { this.log('弃牌区没有单位牌，跳过取回。'); break; }
      if (this.isHuman(pid)) {
        const item = {
          kind: 'graveUnitPick', zone: 'discard', canSkip: true,
          reason: '回忆：从己方弃牌区选择 1 张单位加入手牌（可跳过）'
        };
        if (ctx && ctx.command) { this._pause = item; break; }
        this.pushPending(pid, item);
        break;
      }
      const raw = units[this.rng.int(units.length)];
      p.discard.splice(p.discard.indexOf(raw), 1);
      p.hand.push(handEntry(raw));
      this.log(`${p.name} 从弃牌区选择 ${CARDS[cidOf(raw)].name} 加入手牌（回忆）。`);
      break;
    }
    // 立即触发 1 张己方其它单位的部署效果（凉宫春日 / SOS团）
    // 「部署时」与「部署后」都算部署效果，两个钩子都触发
    case 'triggerRandomAllyDeploy': {
      const hasDeploy = (u) => {
        const ef = CARDS[u.cardId] && CARDS[u.cardId].effects;
        return !!(ef && ((ef.onDeploy && ef.onDeploy.length) || (ef.onAfterDeploy && ef.onAfterDeploy.length)));
      };
      const pool = me.field.filter((u) => u && u !== source && hasDeploy(u));
      const list = pool.length ? pool : me.field.filter((u) => u && u !== source);
      if (!list.length) { this.log('没有可以触发效果的己方单位。'); break; }
      const pick = list[this.rng.int(list.length)];
      this.log(`立即触发 ${pick.name} 的部署效果。`);
      this.fire(pick, 'onDeploy', {});
      this.fire(pick, 'onAfterDeploy', {});
      if (e.attack) this.forceAttack(pick);
      break;
    }
    // 弃牌区顶的牌进入阵亡区（神明）
    case 'millTopDiscardToGrave': {
      const sides = e.side === 'both' ? [pid, otherOf(pid)] : [pid];
      sides.forEach((q) => {
        const p = this.me(q);
        for (let k = 0; k < (e.value || 1); k++) {
          const raw = p.discard.pop();
          const cid = cidOf(raw);
          if (!cid) break;
          // 弃牌区顶对象条目进阵亡区保留格挡标记
          this.toGrave(q, raw);
          this.log(`${p.name} 将弃牌区顶的 ${CARDS[cid] ? CARDS[cid].name : cid} 放入阵亡区。`);
        }
      });
      break;
    }
    // 除外所有手牌，每张给己方全体 +10/+10 并抽 1（五十海里的天空）
    case 'exileAllHandBuff': {
      const p = this.me(pid);
      const n = p.hand.length;
      for (let k = 0; k < n; k++) {
        const card = p.hand.pop();
        // 手牌进除外区保留格挡/随牌永久加成
        p.exile.push(zoneEntry(card));
        this.fireCard(pid, card.cid, 'onExile');
        this.log(`${p.name} 除外 ${CARDS[card.cid].name}。`);
        this.notifyOwnExile(pid, null);
        p.field.forEach((u) => { if (u) { u.atkMod += this.r5(e.atk || 10); u.hpMod += e.hp || 10; } });
        this.draw(pid, e.draw || 1, '效果');
      }
      this.recalcAll();
      break;
    }
    // 眩晕等级更低的敌方单位（天堂真矢）
    case 'stunLowerEnemy': {
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter((u) => u && u.level < (source ? source.level : 99)), ctx);
      if (!list.length) { this.log('没有等级更低的敌方单位。'); break; }
      const pick = list[this.rng.int(list.length)];
      this.addStun(pick, e.value || 1, pid);
      this.log(`${pick.name} 被眩晕。`);
      break;
    }
    // 压制等级更高的敌方单位（克洛）
    case 'suppressHigherEnemy': {
      const list = this.filterCommandTargets(pid, this.foe(pid).field.filter((u) => u && u.level > (source ? source.level : 0) && !(u.kw && u.kw.unsuppressible)), ctx);
      if (!list.length) { this.log('没有等级更高的敌方单位。'); break; }
      const pick = list[this.rng.int(list.length)];
      this.addSuppress(pick, e.value || 1, pid);
      this.log(`${pick.name} 被压制 ${pick.suppress} 层。`);
      break;
    }
    // 对目标相邻单位造成伤害（克洛冲击）
    case 'damageAdjacent': {
      const target = ctx.attackTarget || t.units[0];
      if (!target) break;
      const p = this.me(target.owner);
      const idx = p.field.findIndex((x) => x === target);
      const nbs = this.filterCommandTargets(pid, [p.field[idx - 1], p.field[idx + 1]].filter((u) => u && !u.dead), ctx);
      nbs.forEach((u) => {
        this.damageUnit(u, e.value || 20, { defer: true, source });
      });
      this.sweepDead();
      break;
    }
    // 神乐光离场：把 1 张“爱城华恋”加入手牌（近似“部署 1 张异名单位”）
    case 'addNamedAlly': {
      this.me(pid).hand.push(handEntry(e.cid));
      this.log(`${this.me(pid).name} 获得 ${CARDS[e.cid] ? CARDS[e.cid].name : e.cid}。`);
      break;
    }
    // 限制解除！：3 回合内友方不占槽、≥Ⅳ +10/+10、回合开始 +1 AP 抽 2
    case 'limitBreak': {
      const p = this.me(pid);
      p.limitBreak = { turns: e.turns || 3 };
      this.recalcAll();
      this.log(`${p.name} 开启限制解除，持续 ${e.turns || 3} 个己方回合。`);
      break;
    }
    // 本回合己方不再受到己方伤害（本间芽衣亡计）
    case 'immuneOwnDamage': {
      const p = this.me(pid);
      p.immuneOwnDamageTurn = this.turn;
      this.log(`${p.name} 本回合不再受到己方伤害。`);
      break;
    }
    // 修复所有己方单位与装置，每实际修复 1 张给己方全体 +10/+10、生命 +1（烟火）
    case 'repairAllBuff': {
      const p = this.me(pid);
      const val = Number(e.value) || 10;
      const list = this.fieldUnits(pid);
      const wounded = list.filter((u) => u && !u.dead && ((u.dmg || 0) > 0 || u.hp < u.hpMax));
      wounded.forEach((u) => this.repairUnit(u));
      const n = wounded.length;
      if (n > 0) {
        this.fieldUnits(pid).forEach((u) => {
          if (!u || u.dead) return;
          u.atkMod += this.r5(val * n);
          u.hpMod += val * n;
        });
        p.life += n;
        this.log(`修复 ${n} 张己方单位：己方全体 +${val * n}/+${val * n}，生命 +${n}。`);
        this.recalcAll();
      } else {
        this.log('没有受伤的己方单位，烟火不结算。');
      }
      break;
    }
    default:
      return false;
  }
  return true;
};
