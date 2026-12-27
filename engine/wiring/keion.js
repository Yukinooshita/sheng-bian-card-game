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
  // 梓：唯一最高时迅速，否则 +20/+20；结束回合时压制 1 张单位
  x_keion_3: {
    aura: [{ scope: 'self', atk: 20, hp: 20, cond: { notSoleHighest: true } }],
    effects: { onTurnEnd: [{ op: 'suppress', value: 1, target: 'enemyUnitRandom' }] }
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
  // 秋山澪：其它 ≥Ⅲ 单位每有 1 张 +20/+20；否则压制所有攻击更低的单位
  x_keion_6: {
    effects: {
      onDeploy: [
        { op: 'scaledBuff', minLevel: 3, value: 20, excludeSelf: true, target: 'self', cond: { otherLevelAtLeast: 3 } },
        { op: 'suppressLowerAtk', cond: { noOtherLevelAtLeast: 3 } }
      ]
    }
  },
  // 平泽唯：部署后结束回合；≥Ⅲ 每有 1 张己方全体 +10/+10；≥3 张时己方不受敌方指令影响、回合结束修复
  x_keion_7: {
    kw: { endTurnAfterDeploy: true },
    effects: {
      onAfterDeploy: [{ op: 'scaledBuff', minLevel: 3, value: 10, target: 'allAllies' }],
      onTurnEnd: [{ op: 'healFull', target: 'allAllies', cond: { levelAtLeastCount: { level: 3, count: 3 } } }]
    },
    aura: [{ scope: 'allAlly', commandImmune: true, cond: { levelAtLeastCount: { level: 3, count: 3 } } }]
  },
  // 忧：不占部署槽；己方单位攻击后 +1 行动点；结束回合时己方全体 +10/+10
  x_keion_8: {
    kw: { freeSlot: true },
    effects: {
      onAllyAttack: [{ op: 'gainAp', value: 1 }],
      onTurnEnd: [{ op: 'buff', atk: 10, hp: 10, target: 'allAllies' }]
    }
  },
  // 放学后茶会：拿 1 张茶（最多 1 张），抽 2 张
  x_keion_c1: {
    effects: [
      { op: 'addCard', cid: 'x_keion_ct1', to: 'hand', cap: 1 },
      { op: 'draw', value: 2 }
    ]
  },
  // K-ON：己方全体按 ≥Ⅲ 数 +10/+10，抽 2 张，结束回合
  x_keion_c2: {
    effects: [
      { op: 'scaledBuff', minLevel: 3, value: 10, target: 'allAllies' },
      { op: 'draw', value: 2 },
      { op: 'endTurn', endTurn: true }
    ]
  },
  // 滑滑蛋：眩晕 1 张单位；直到下个己方回合结束前，部署的己方单位 +20/+20；有 Ⅴ 时拿 1 张忧
  x_keion_c3: {
    target: 'unit',
    effects: [
      { op: 'stun', value: 1, target: 'chosen' },
      { op: 'deployBuff', atk: 20, hp: 20, turns: 2 },
      { op: 'addCard', cid: 'x_keion_8', to: 'hand', cap: 1, cond: { hasLevelAtLeast: 5 } }
    ]
  },
  // 茶：一次性；己方全体 +10/+10，结束回合；手牌最多 1 张
  x_keion_ct1: {
    once: true,
    effects: [
      { op: 'buff', atk: 10, hp: 10, target: 'allAllies' },
      { op: 'endTurn', endTurn: true }
    ]
  },
};
