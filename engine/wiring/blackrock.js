'use strict';
/**
 * engine/wiring/blackrock.js — 黑岩射手（战轮）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 战轮妖精：阵亡时双方各弃 1；弃掉时敌方弃 1
  x_blackrock_1: {
    effects: {
      onDie: [{ op: 'discardBoth', value: 1 }],
      onDiscarded: [{ op: 'discardOpponent', value: 1 }]
    }
  },
  // 黑金锯手：部署时遏制 1 张敌方单位，没有则敌方弃 1
  x_blackrock_2: {
    effects: { onDeploy: [{ op: 'pressureOrDiscardFoe', value: 1 }] }
  },
  // 死亡主宰：在手牌时，敌方每弃 1 张 +20/+20（直到自己回合结束）；弃掉时抽 2
  x_blackrock_3: {
    kw: { handBuffOnFoeDiscard: 20 },
    effects: { onDiscarded: [{ op: 'draw', value: 2 }] }
  },
  // 黑岩射手：每击杀 1 个单位，敌方弃 2 张
  x_blackrock_4: {
    effects: { onKill: [{ op: 'discardOpponent', value: 2 }] }
  },
  // 力量：无法由 Ⅳ 升变；敌方回合结束后无法抽牌
  x_blackrock_5: {
    kw: { noUpgradeFrom: 4, blockFoeEndDraw: true }
  },
  // 狂岩射手：无法由 Ⅱ 升变；每击杀 1 个单位，双方各弃 3 张
  x_blackrock_6: {
    kw: { noUpgradeFrom: 2 },
    effects: { onKill: [{ op: 'discardBoth', value: 3 }] }
  },
  // 由宇：双方回合开始时都无法抽牌
  x_blackrock_7: { kw: { blockAllTurnStartDraw: true } },
  // 忘却：遏制 1 张单位，敌方弃 2 张
  x_blackrock_c1: {
    target: 'unit',
    deviceTargets: true,
    effects: [
      { op: 'pressure', value: 1, target: 'chosen' },
      { op: 'discardOpponent', value: 2 }
    ]
  },
  // 小小鸟：从己方阵亡区随机取 2 张单位牌装备到 1 张当前等级 ≥Ⅳ 的单位（双方含装置）并修复它
  x_blackrock_c2: {
    target: 'unit',
    deviceTargets: true,
    targetMinLevel: 4,
    require: { graveUnitsAtLeast: 2 },
    effects: [{ op: 'equipFromGrave', minLevel: 4, value: 2, target: 'chosen' }]
  },
  // 暴走：完全遏制双方等级最低的单位，把狂岩射手或由宇加入手牌
  x_blackrock_c3: {
    effects: [
      { op: 'pressureAllLowest' },
      { op: 'chooseOneOf', cids: ['x_blackrock_6', 'x_blackrock_7'] }
    ]
  },
};
