'use strict';
/**
 * engine/ops/noesis.js — NOeSIS（人偶）卡组专用 op：生成 1 张衍生单位并完整召回
 *
 * 每个 case 只负责「这个 op 怎么算」；返回 true 表示已处理。
 * 派发逻辑在 engine/game/effects.js 的 applyEffect。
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
    default:
      return false;
  }
  return true;
};
module.exports.spawnRecall = spawnRecall;
