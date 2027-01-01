'use strict';
/**
 * engine/wiring/another.js — Another（三年三班）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 樱木由加利：部署时抽 3 返回 1 弃掉其余；进墓地时敌方弃 1 抽 1（敌方手选，由敌方抽）
  x_another_1: {
    effects: {
      onDeploy: [{ op: 'drawThenReturnRest', value: 3 }],
      onGrave: [{ op: 'foeGraveDiscardDraw', value: 1 }]
    }
  },
  // 藤冈未咲：进入墓地时，双方各抽 2 张
  x_another_2: {
    effects: { onGrave: [{ op: 'drawBoth', value: 2 }] }
  },
  // 赤泽泉美：闪击，耐久 1；部署时所有者选 1 张手牌入墓地，入场并重算后立即攻击 1 次
  x_another_3: {
    effects: {
      onDeploy: [{ op: 'discardChosenToGrave', value: 1 }, { op: 'deployAttackMark' }]
    }
  },
  // 风见智彦：进入墓地时抽 3，从这 3 张里召回 1 张，弃掉其余 2 张
  x_another_4: {
    effects: { onGrave: [{ op: 'drawThenRecallRest', value: 3 }] }
  },
  // 榊原恒一：隐匿；部署时手选双方场上任意 1 张单位或装置（含己方）返回其所有者手牌，其所有者抽 2
  x_another_5: {
    effects: { onDeploy: [{ op: 'bounceAnyDraw', value: 2 }] }
  },
  // 见崎鸣：隐匿；部署时墓地顶 3 张加入手牌（非抽牌事件），从中召回 1 张，3 张手牌加入墓地底
  x_another_6: {
    effects: { onDeploy: [{ op: 'graveTopRecallDiscard', value: 3 }] }
  },
  // 三神怜子：隐匿为动态判定（recalc 的 stealthIfNoOtherStealth，排除自身）；
  // 任何额外抽牌事件时由实际抽牌方手选 1 张手牌加入墓地
  x_another_7: {
    effects: { onExtraDraw: [{ op: 'extraDrawDiscard' }] }
  },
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
