'use strict';
/**
 * engine/wiring/another.js — Another（三年三班）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 樱木由加利：部署时抽 3 弃 2（“返回 1 张”简化为弃牌）；进墓地时敌方弃 1 抽 1
  x_another_1: {
    effects: {
      onDeploy: [{ op: 'draw', value: 3 }, { op: 'discardRandom', value: 2 }],
      onGrave: [{ op: 'discardToGraveFoe', value: 1 }, { op: 'draw', value: 1 }]
    }
  },
  // 藤冈未咲：进入墓地时，双方各抽 2 张
  x_another_2: {
    effects: { onGrave: [{ op: 'drawBoth', value: 2 }] }
  },
  // 赤泽泉美：闪击，耐久 1；部署时弃 1 张手牌，立即可以攻击
  x_another_3: {
    effects: {
      onDeploy: [{ op: 'discardToGrave', value: 1 }, { op: 'ready', target: 'self' }]
    }
  },
  // 风见智彦：进入墓地时，抽 3 弃 2
  x_another_4: {
    effects: { onGrave: [{ op: 'draw', value: 3 }, { op: 'discardRandom', value: 2 }] }
  },
  // 榊原恒一：隐匿；部署时返回 1 张敌方单位，其主人抽 2 张
  x_another_5: {
    effects: { onDeploy: [{ op: 'bounceEnemyDraw', value: 2 }] }
  },
  // 见崎鸣：隐匿；部署时从墓地召回 1 张，弃 3 张手牌
  x_another_6: {
    effects: {
      onDeploy: [{ op: 'recall', from: 'grave', value: 1 }, { op: 'discardToGrave', value: 3 }]
    }
  },
  // 三神怜子：隐匿（已在 cards_extra 的 kw 里）；额外抽牌触发暂未接线
  x_another_7: {},
  // 意外：弃 2 张手牌，使 1 个己方单位 +40/+30、等级变 Ⅲ，并立即攻击
  x_another_c1: {
    target: 'allyUnit',
    effects: [
      { op: 'discardToGrave', value: 2 },
      { op: 'buff', atk: 40, hp: 30, level: 3, target: 'chosen' },
      { op: 'ready', target: 'chosen' }
    ]
  },
  // 不存在的人：双方各弃 1 抽 2；场上等级总和更低的一方失去 1 点生命
  x_another_c2: {
    effects: [
      { op: 'millBothDrawBoth', value: 1 },
      { op: 'drawBoth', value: 1 },
      { op: 'lowerFieldLevelLoseLife', value: 1 }
    ]
  },
  // 合宿：仅可使用 2 次；场上所有单位获得凋亡；双方各弃 2 抽 2
  x_another_c3: {
    maxUses: 2,
    effects: [
      { op: 'kwAdd', key: 'wither', value: 1, target: 'allUnits' },
      { op: 'millBothDrawBoth', value: 2 }
    ]
  },
};
