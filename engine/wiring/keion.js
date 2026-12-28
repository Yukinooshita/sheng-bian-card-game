'use strict';
/**
 * engine/wiring/keion.js — 轻音少女（放学后茶会）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 山中佐和子：己方单位或装置部署后，使其 +10/+10
  x_keion_1: {
    effects: { onAllyDeploy: [{ op: 'buffDeployed', atk: 10, hp: 10 }] }
  },
  // 真锅和：己方唯一最高等级时 +20/+20；否则可直接部署，且仅手牌直出入场抽 1 张（升变不抽）
  x_keion_2: {
    aura: [{ scope: 'selfIfSoleHighest', atk: 20, hp: 20 }],
    effects: { onDirectDeploy: [{ op: 'draw', value: 1 }] }
  },
  // 中野梓：唯一最高（含装置）时迅速（仅部署时点），否则 +20/+20；强制结束回合时手选 1 张攻击更低的单位/装置压制 1 层
  x_keion_3: {
    aura: [{ scope: 'self', atk: 20, hp: 20, cond: { notSoleHighest: true } }],
    effects: {
      onTurnForcedEnd: [{ op: 'suppress', lowerAtk: true, value: 1, target: 'enemyUnitRandom', reason: '中野梓：选择要压制的单位' }]
    }
  },
  // 琴吹紬：部署时拿 1 张茶（手牌最多 1 张）；结束回合时（仅被强制结束时）抽 1
  x_keion_4: {
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_keion_ct1', to: 'hand', cap: 1 }],
      onTurnForcedEnd: [{ op: 'draw', value: 1 }]
    }
  },
  // 田井中律：部署前，己方每有 1 张 ≥Ⅲ 的单位/装置抽 2 张（自己不算）；没有则本次部署获得迅速
  x_keion_5: {
    effects: {
      onDeploy: [
        { op: 'scaledDraw', minLevel: 3, per: 2, excludeSelf: true },
        { op: 'kw', key: 'swift', value: true, target: 'self', cond: { noOtherLevelAtLeast: 3 } }
      ]
    }
  },
  // 秋山澪：其它 ≥Ⅲ 单位/装置每有 1 张 +20/+20；否则压制敌方所有攻击更低的单位/装置
  x_keion_6: {
    effects: {
      onDeploy: [
        { op: 'scaledBuff', minLevel: 3, value: 20, excludeSelf: true, target: 'self', cond: { otherLevelAtLeast: 3 } },
        { op: 'suppressLowerAtk', cond: { noOtherLevelAtLeast: 3 } }
      ]
    }
  },
  // 平泽唯：部署后结束回合；≥Ⅲ（含装置与唯自己）每有 1 张己方全体（含装置）+10/+10；≥3 张时己方全体不受敌方指令影响，强制结束回合时修复
  x_keion_7: {
    kw: { endTurnAfterDeploy: true },
    effects: {
      onTurnForcedEnd: [{ op: 'healFull', target: 'allAlliesWithDevices', cond: { levelAtLeastCount: { level: 3, count: 3 } } }]
    },
    aura: [
      { scope: 'allAllyWithDevices', atk: 10, hp: 10, perQualifying: { minLevel: 3 } },
      { scope: 'allAllyWithDevices', commandImmune: true, cond: { levelAtLeastCount: { level: 3, count: 3 } } }
    ]
  },
  // 平泽忧：不占部署槽（不可手牌直出）；己方单位攻击后（含自己，阵亡也触发）每张 +1 行动点；强制结束回合时己方全体（含装置）+10/+10
  x_keion_8: {
    kw: { freeSlot: true },
    effects: {
      onAllyAttack: [{ op: 'gainAp', value: 1 }],
      onTurnForcedEnd: [{ op: 'buff', atk: 10, hp: 10, target: 'allAlliesWithDevices' }]
    }
  },
  // 放学后茶会：拿 1 张茶（最多 1 张），抽 2 张
  x_keion_c1: {
    effects: [
      { op: 'addCard', cid: 'x_keion_ct1', to: 'hand', cap: 1 },
      { op: 'draw', value: 2 }
    ]
  },
  // K-ON：己方场上每有 1 张 ≥Ⅲ 的单位或装置，己方全体（含装置）+10/+10 并抽 2 张，然后强制结束回合
  x_keion_c2: {
    effects: [
      { op: 'scaledBuff', minLevel: 3, value: 10, excludeSelf: false, target: 'allAlliesWithDevices' },
      { op: 'scaledDraw', minLevel: 3, per: 2, excludeSelf: false },
      { op: 'endTurn', endTurn: true }
    ]
  },
  // 滑滑蛋：眩晕 1 张单位或装置；之后部署的己方单位与装置 +20/+20（到下个己方回合结束）；
  // 己方有 Ⅴ 在场（含装置）时立即召回 1 张“忧”并入场
  x_keion_c3: {
    target: 'unit',
    deviceTargets: true,
    effects: [
      { op: 'stun', value: 1, target: 'chosen' },
      { op: 'deployBuff', atk: 20, hp: 20, turns: 2 },
      { op: 'recallDeploy', cid: 'x_keion_8', count: 1, cond: { hasLevelAtLeast: 5 } }
    ]
  },
  // 茶：一次性；己方全体（含装置）+10/+10，然后强制结束回合；手牌最多 1 张
  x_keion_ct1: {
    once: true,
    effects: [
      { op: 'buff', atk: 10, hp: 10, target: 'allAlliesWithDevices' },
      { op: 'endTurn', endTurn: true }
    ]
  },
};
