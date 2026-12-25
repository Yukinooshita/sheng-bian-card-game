'use strict';
/**
 * engine/wiring/mayfly.js — 迷途之子（MyGO）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 要乐奈：闪击，耐久 1；对压制/遏制的单位 +10 攻击；追击：抽 1 张
  x_mayfly_1: {
    kw: { pursuit: true, bonusVsSuppressed: 10 },
    effects: { onAttack: [{ op: 'draw', value: 1 }] }
  },
  // 椎名立希：部署时，若己方有 Ⅳ 级以上单位 +1 行动点；否则压制 1 张并抽 1 张
  x_mayfly_2: {
    effects: {
      onDeploy: [
        { op: 'gainAp', value: 1, cond: { hasLevelAtLeast: 4 } },
        { op: 'suppress', value: 1, target: 'enemyUnitRandom', cond: { notHasLevelAtLeast: 4 } },
        { op: 'draw', value: 1, cond: { notHasLevelAtLeast: 4 } }
      ]
    }
  },
  // 长崎素世：部署时，随机 1 张敌方单位耐久 -1，并压制它左右相邻的单位
  x_mayfly_3: {
    effects: { onDeploy: [{ op: 'drainSuppressAdjacent' }] }
  },
  // 千早爱音：对压制/遏制的单位 +30 攻击；追击：相邻己方单位 +10/+10
  x_mayfly_4: {
    kw: { bonusVsSuppressed: 30 },
    effects: { onAttack: [{ op: 'buff', atk: 10, hp: 10, target: 'sourceAdjacent' }] }
  },
  // 高松灯：部署后，若是唯一单位 +2 行动点；否则己方全体 +20/+20 并修复
  x_mayfly_5: {
    effects: {
      onAfterDeploy: [
        { op: 'gainAp', value: 2, cond: { sole: true } },
        { op: 'buff', atk: 20, hp: 20, target: 'allAllies', cond: { notSole: true } },
        { op: 'healFull', target: 'allAllies', cond: { notSole: true } }
      ]
    }
  },
  // 迷途之子：遏制（压制）所有敌方单位，并让其耐久 -1
  x_mayfly_c1: {
    effects: [
      { op: 'suppress', value: 1, target: 'allEnemyUnits' },
      { op: 'durMinus', value: 1, target: 'allEnemyUnits' }
    ]
  },
  // 重组：除外 2 张手牌，抽 2 张，获得其等级之和的行动点
  x_mayfly_c2: {
    effects: [{ op: 'exileHandDrawAp', value: 2 }]
  },
  // 春日影：消灭所有被压制/遏制的单位；有 Ⅳ 级则己方全体 +20/+20 并修复，
  //         否则让一个 Ⅲ 级单位 +30 攻击并立即攻击
  x_mayfly_c3: {
    effects: [
      { op: 'destroySuppressed' },
      { op: 'buff', atk: 20, hp: 20, target: 'allAllies', cond: { hasLevelAtLeast: 4 } },
      { op: 'healFull', target: 'allAllies', cond: { hasLevelAtLeast: 4 } },
      { op: 'buff', atk: 30, target: 'allyLevelExactly', level: 3, cond: { notHasLevelAtLeast: 4 } },
      { op: 'ready', target: 'allyLevelExactly', level: 3, cond: { notHasLevelAtLeast: 4 } }
    ]
  },
};
