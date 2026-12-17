'use strict';
/**
 * engine/wiring/chuunibyou.js — 中二病也要谈恋爱（中二）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 一色诚：除外时给友方 +1 攻击次数，抽 1
  x_chuunibyou_1: {
    effects: { onExile: [
      { op: 'extraAttack', value: 1, target: 'allyRandom' },
      { op: 'draw', value: 1 }
    ] }
  },
  // 小鸟游十花：己方除外效果触发 2 次；无法被除外
  x_chuunibyou_2: { kw: { doubleExile: true, noExile: true } },
  // 五月七日茴香：部署遏制 1 张；除外时给 1 张单位 +20/+20
  x_chuunibyou_3: {
    effects: {
      onDeploy: [{ op: 'suppress', value: 1, target: 'enemyUnitRandom' }],
      onExile: [{ op: 'buff', atk: 20, hp: 20, target: 'allyRandom' }]
    }
  },
  // 丹生谷森夏：部署耐久 -1；己方每除外 1 张抽 1
  x_chuunibyou_4: {
    effects: {
      onDeploy: [{ op: 'durMinus', value: 1, target: 'enemyUnitRandom' }],
      onOwnExile: [{ op: 'draw', value: 1 }]
    }
  },
  // 凸守早苗：部署拿 1 张妄想；除外时拿 2 张
  x_chuunibyou_5: {
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_chuunibyou_ct1', to: 'hand', value: 1 }],
      onExile: [{ op: 'addCard', cid: 'x_chuunibyou_ct1', to: 'hand', value: 2 }]
    }
  },
  // 富樫勇太：部署除外弃牌区顶，己方全体 +15/+15（1 回合）；除外时敌方全体 25
  x_chuunibyou_6: {
    effects: {
      onDeploy: [
        { op: 'exileTopDiscard', value: 1 },
        { op: 'buffTemp', atk: 15, hp: 15, turns: 1, target: 'allAllies' }
      ],
      onExile: [{ op: 'damage', value: 25, target: 'allEnemyUnits' }]
    }
  },
  // 小鸟游六花：固有（每回合手动 1 次，0 费）除外弃牌区顶并按等级拿妄想；己方 0 费指令触发 2 次
  x_chuunibyou_7: {
    kw: { inherent: true, doubleZeroCommand: true },
    activateReq: 'discardCard',
    effects: { onActivate: [{ op: 'exileTopDiscard', value: 1, vision: 'x_chuunibyou_ct1' }] }
  },
  // 邪王真眼：除外弃牌区顶，按等级拿妄想；Ⅴ 在场时 -1 消耗
  x_chuunibyou_c1: {
    costIf: { level: 5, cost: 0 },
    effects: [{ op: 'exileTopDiscard', value: 1, vision: 'x_chuunibyou_ct1' }]
  },
  // 漆黑烈焰使：除外墓地，每 2 张抽 1 并打 25
  x_chuunibyou_c2: { effects: [{ op: 'exileGravePunish', value: 2 }] },
  // 不可视境界线：召回 1 张被除外的单位，下回合结束除外；敌方下回合 -2 AP
  x_chuunibyou_c3: {
    effects: [
      { op: 'recallExiledTemp' },
      { op: 'apDebt', side: 'foe', value: 2 }
    ]
  },
  // 妄想：一次性 +15/+15（1 回合）
  x_chuunibyou_ct1: {
    once: true,
    target: 'allyUnit',
    effects: [{ op: 'buffTemp', atk: 15, hp: 15, turns: 1, target: 'chosen' }]
  },
};
