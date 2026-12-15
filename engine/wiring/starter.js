'use strict';
/**
 * engine/wiring/starter.js — 初始卡组（原型）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 回家！：返回 1 张单位
  x_starter_c1: {
    target: 'unit',
    effects: [{ op: 'bounce', target: 'chosen' }]
  },
  // 肘击！：50 伤害
  x_starter_c2: {
    target: 'unit',
    effects: [{ op: 'damage', value: 50, target: 'chosen' }]
  },
  // 限制解除！：3 回合内不占槽、≥Ⅳ +10/+10、回合开始 +1 AP 抽 2
  x_starter_c3: {
    effects: [{ op: 'limitBreak', turns: 3 }]
  },
};
