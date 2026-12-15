'use strict';
/**
 * engine/wiring/revuestar.js — 少女歌剧（Starlight）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 长颈鹿：部署时己方有 ≥Ⅳ 则 +1 AP，否则弃 1
  x_revuestar_1: {
    effects: { onDeploy: [
      { op: 'gainAp', value: 1, cond: { hasLevelAtLeast: 4 } },
      { op: 'discardRandom', value: 1, cond: { notHasLevelAtLeast: 4 } }
    ] }
  },
  // 露崎真昼：部署抽 2
  x_revuestar_2: { effects: { onDeploy: [{ op: 'draw', value: 2 }] } },
  // 星见纯那：冲击返回己方 1 张，+1 AP，下一张部署闪击
  x_revuestar_3: { effects: { onAttack: [{ op: 'bounceAllyApSwift' }] } },
  // 克洛：部署压制等级更高的单位；冲击对相邻 20
  x_revuestar_4: {
    effects: {
      onDeploy: [{ op: 'suppressHigherEnemy', value: 1 }],
      onAttack: [{ op: 'damageAdjacent', value: 20 }]
    }
  },
  // 大场奈奈：离场 +1 AP，下回合 -1 AP
  x_revuestar_5: {
    effects: { onLeaveField: [
      { op: 'gainAp', value: 1 },
      { op: 'apDebt', side: 'self', value: 1 }
    ] }
  },
  // 天堂真矢：部署眩晕等级更低的单位；冲击对其 60
  x_revuestar_6: {
    effects: {
      onDeploy: [{ op: 'stunLowerEnemy', value: 1 }],
      onAttack: [{ op: 'damage', value: 60, target: 'attackTarget' }]
    }
  },
  // 爱城华恋：冲击让 1 张友方立即攻击，然后返回手牌
  x_revuestar_7: { effects: { onAttack: [{ op: 'allyAttackThenBounce' }] } },
  // 神乐光：离场后拿 1 张爱城华恋；冲击恢复 1 张友方冲击并立即攻击
  x_revuestar_8: {
    effects: {
      onLeaveField: [{ op: 'addNamedAlly', cid: 'x_revuestar_7' }],
      onAttack: [{ op: 'allyImpactAttack' }]
    }
  },
  // 闪耀：+30/+30（1 回合），唯一最高等级改为 +60/+60
  x_revuestar_c1: {
    target: 'allyUnit',
    effects: [{ op: 'buffTempSole', value: 30, soleValue: 60, target: 'chosen' }]
  },
  // Starlight：返回 2 张己方单位，获得 4 点行动点
  x_revuestar_c2: { effects: [{ op: 'bounceOwnGainAp', value: 2, ap: 4 }] },
  // 无法预测的命运之舞台：洗 1 张爱城华恋进牌库，东京塔进弃牌区
  x_revuestar_c3: {
    effects: [
      { op: 'shuffleCardIn', cid: 'x_revuestar_7' },
      { op: 'addCard', cid: 'x_revuestar_ct1', to: 'discard', value: 1 }
    ]
  },
  // 东京塔：120 伤害，若没有敌方单位则 -5 生命；每个 ≥Ⅴ 单位 +1 AP
  x_revuestar_ct1: {
    once: true,
    target: 'unit',
    effects: [
      { op: 'damage', value: 120, target: 'chosen' },
      { op: 'damagePlayerIfEmpty', value: 5 },
      { op: 'apPerLevel5' }
    ]
  }
};
