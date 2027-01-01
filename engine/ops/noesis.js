'use strict';
/**
 * engine/ops/noesis.js — NOeSIS（人偶）卡组专用 op：
 * 衍生单位召回、由羽回合末弃牌、人偶进墓、那由多固有与加属性、小夜美压制与攻击前弃牌
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect；跨挂起的阶段机在 engine/game/noesis.js。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { handEntry } = require('../shared');

/* 生成 1 张衍生单位并完整召回：不读/不消耗牌库与墓地、不耗 AP、不看等级配方；
 * 无空部署槽一律只加入手牌并记日志；有空槽时装置（不占部署槽）直接进装置区，
 * 非装置走 requestEffectSlot 选位（真人 ≥2 空槽挂 slotPick 待选，选后由 units.js:applySlotPick
 * 以 freeDeploy 续跑 placeUnit + beginDeploy；1 槽或机器人自动落位）；
 * 入场一律 ascend:false（不算升变），走 beginDeploy 完整入场并触发部署时/部署后。 */
function spawnRecall(g, pid, cid) {
  const d = CARDS[cid];
  if (!d) { g.log('未知的卡牌：' + cid); return 'none'; }
  const p = g.me(pid);
  const card = { cid, uses: 0 };
  const stay = () => {
    p.hand.push(handEntry(cid));
    g.log(`没有空部署槽，召回的 ${d.name} 留在手牌。`);
    return 'hand';
  };
  if (!g.emptySlotIdx(pid).length) return stay();
  if (d.kw && d.kw.device) {
    const dev = g.placeUnit(pid, card, cid);
    g.beginDeploy(pid, dev, { device: true, ascend: false, log: `${p.name} 召回装置 ${d.name}（不占部署槽）。` });
    return 'deployed';
  }
  const pick = g.requestEffectSlot(pid, `召回 ${d.name}：选择部署位置`, {
    type: 'freeDeploy', card: JSON.parse(JSON.stringify(card))
  });
  if (pick.pending) return 'pending'; // 选槽后由 applySlotPick 续跑入场
  if (pick.none) return stay();
  const unit = g.placeUnit(pid, card, cid);
  g.beginDeploy(pid, unit, { slot: pick.slot, device: false, ascend: false, log: `${p.name} 召回 ${d.name} 并入场。` });
  return 'deployed';
}

/* 小夜美：攻击单位前手选弃牌。仅攻击单位、带 kw.attackHandFuel（每张本次 +N）且手牌非空才挂起
 * noesis-01 手选任意张手牌入墓（可 0 张），选完由 after 的 noesisAttackFuelGain 续跑本次攻击。
 * 攻击上下文存进 p.attackResume（纯 JSON）；AP 与攻击次数挂起前已扣过，返回 true 表示已挂起 */
function beginAttackFuel(g, pid, atk, def, attackIndex) {
  const per = atk.kw && atk.kw.attackHandFuel;
  const p = g.me(pid);
  if (!per || !def || !p.hand.length) return false;
  p.attackResume = { pid, turn: g.turn, uid: atk.uid, targetUid: def.uid, attackIndex: attackIndex || 0, bonus: 0 };
  g.handToGraveAny(pid, {
    reason: `小夜美：选择任意张手牌加入墓地（每张本次攻击 +${per} 伤害，可不选）`,
    after: [{ op: 'noesisAttackFuelGain', atk: per }]
  });
  return true;
}

/* 攻击前选牌完成后续跑本次攻击（不再扣 AP 与攻击次数；攻击者或目标已不在场则本次攻击作废） */
function resumeAttackFuel(g, pid) {
  const p = g.me(pid);
  const c = p.attackResume;
  if (!c) return;
  delete p.attackResume;
  if (c.pid !== pid || c.turn !== g.turn || g.active !== pid || g.phase !== 'play') return;
  const atk = g.owUnit(pid, c.uid);
  const def = g.foeUnit(pid, c.targetUid);
  if (!atk || !def) return;
  g.finishAttack(pid, atk, { kind: 'unit', unit: def }, { attackIndex: c.attackIndex, bonus: c.bonus || 0 });
}

module.exports = function (pid, source, e, ctx, t) {
  switch (e.op) {
    // 生成 N 张指定衍生单位并完整召回（默认 1 张）；被选槽待选打断时挂起，由 applySlotPick 续跑
    case 'noesisRecall': {
      const n = Math.max(1, Number(e.count || e.value) || 1);
      for (let k = 0; k < n; k++) {
        if (spawnRecall(this, pid, e.cid) === 'pending') break;
      }
      break;
    }
    // 由羽：回合结束时拥有者先、对方后各手选 1 张手牌入墓，选完拥有者生成 N 张人偶入手牌（不抽牌）。
    // 这里只登记本次触发；阶段机由 game/noesis.js 的 advanceYuuTurnEnd 推进，选牌挂起时存 endTurnResume 续跑
    case 'yuuTurnEnd': {
      this._turnEndYuu = {
        stage: 'owner',
        cid: e.cid || 'x_noesis_6',
        count: Math.max(1, Number(e.value) || 2)
      };
      break;
    }
    // 人偶进入墓地：拥有者先抽 1，再手选己方场上 1 张单位/装置受 10 伤换生命 +1；跳过或无候选生命 -1
    case 'dollGrave': {
      const v = Number(e.value) || 10;
      this.draw(pid, 1, '人偶');
      this.pushFieldPick(pid, {
        side: 'ally', devices: true, skip: true,
        reason: `人偶：选择 1 张己方场上单位或装置承受 ${v} 点伤害（生命 +1，跳过则生命 -1）`,
        src: { owner: pid, name: '人偶' },
        pickEffect: [{ op: 'damage', target: 'chosen', value: v }, { op: 'dollLife', value: 1 }],
        skipEffect: [{ op: 'dollLife', value: -1 }]
      });
      break;
    }
    // 人偶的生命增减：+N 直接加生命（目标阵亡也算）；-N 按失去生命结算（触发失去生命类效果与胜负判定）
    case 'dollLife': {
      const v = Number(e.value) || 0;
      if (v > 0) {
        this.me(pid).life += v;
        this.log(`${this.me(pid).name} 生命 +${v}（人偶）。`);
      } else if (v < 0) {
        this.damagePlayer(pid, -v, source);
      }
      break;
    }
    // 那由多固有：手选任意张手牌入墓（noesis-01，可 0 张），每张自身 +N/+N 并抽 1（逐张结算）
    case 'nayuInherent': {
      this.handToGraveAny(pid, {
        reason: '那由多：选择任意张手牌加入墓地（每张 +10/+10 并抽 1 张）',
        after: [{
          op: 'nayuInherentGain',
          uid: source && source.uid ? source.uid : null,
          atk: Number(e.atk) || 10,
          hp: e.hp == null ? 10 : Number(e.hp)
        }]
      });
      break;
    }
    // 那由多固有后续：按本次入墓张数逐张让那由多 +N/+N 并抽 1（那由多已不在场就停）
    case 'nayuInherentGain': {
      const n = Number(ctx && ctx.handToGraveCount) || 0;
      for (let k = 0; k < n; k++) {
        const u = e.uid != null ? this.unitOnField(e.uid) : null;
        if (!u || u.dead) break;
        u.atkMod += this.r5(e.atk);
        u.hpMod += e.hp;
        this.recalcAll();
        this.log(`${u.name} +${e.atk}/+${e.hp}（那由多）。`);
        this.draw(pid, 1, '那由多');
      }
      break;
    }
    // 那由多进入墓地 / 受到伤害后：手选己方场上 1 张单位或装置 +N/+N（可跳过，跳过或无候选不加）
    case 'nayuAllyBuff': {
      const atk = e.atk == null ? 10 : Number(e.atk);
      const hp = e.hp == null ? 10 : Number(e.hp);
      this.pushFieldPick(pid, {
        side: 'ally', devices: true, skip: true,
        reason: `那由多：选择 1 张己方场上单位或装置 +${atk}/+${hp}（可跳过）`,
        pickEffect: [{ op: 'buff', atk, hp, target: 'chosen' }],
        skipEffect: []
      });
      break;
    }
    // 小夜美受到伤害：手选场上 1 张可压制单位（双方单位与装置，排除不可压制/隐匿，不可跳过）压制 1 层（记己方）
    case 'onoSuppressPick': {
      this.pushFieldPick(pid, {
        side: 'any', devices: true, skip: false, suppressible: true,
        reason: '小夜美：选择 1 张场上单位或装置压制 1 层',
        pickEffect: [{ op: 'suppress', value: 1, target: 'chosen' }],
        skipEffect: []
      });
      break;
    }
    // 小夜美攻击前弃牌结束：每张本次攻击 +N 伤害（仅本次），并续跑上次挂起的攻击结算
    case 'noesisAttackFuelGain': {
      const n = Number(ctx && ctx.handToGraveCount) || 0;
      const p = this.me(pid);
      if (!p.attackResume) break;
      p.attackResume.bonus = (Number(e.atk) || 30) * n;
      if (p.attackResume.bonus > 0) this.log(`${p.name} 攻击前弃 ${n} 张手牌，本次攻击 +${p.attackResume.bonus}。`);
      resumeAttackFuel(this, pid);
      break;
    }
    default:
      return false;
  }
  return true;
};
module.exports.spawnRecall = spawnRecall;
module.exports.beginAttackFuel = beginAttackFuel;
module.exports.resumeAttackFuel = resumeAttackFuel;
