'use strict';
/**
 * engine/wiring/shoujoend.js — 少女终末旅行（终末）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 废墟：亡计双方下回合开始时失去 1 点行动点
  x_shoujoend_1: { effects: { onDeath: [{ op: 'apDebt', side: 'both', value: 1 }] } },
  // 自动机械：双方回合结束抽 1 弃 1（任一方回合结束都触发）；亡计加废墟并双方各弃 2
  x_shoujoend_2: {
    effects: {
      onAnyTurnEnd: [
        { op: 'drawBoth', value: 1 },
        { op: 'discardBoth', value: 1 }
      ],
      onDeath: [
        { op: 'addCard', cid: 'x_shoujoend_1', to: 'discard', value: 1 },
        { op: 'discardBoth', value: 2 }
      ]
    }
  },
  // 神明：己方每发动 1 次亡计，双方弃牌区顶进墓地；回合结束 ≥4 次拿 1 张神明
  x_shoujoend_3: {
    effects: {
      onDeathrattle: [{ op: 'millTopDiscardToGrave', side: 'both', value: 1 }],
      onTurnEnd: [{ op: 'addCard', cid: 'x_shoujoend_3', to: 'hand', value: 1, cond: { deathrattleCountAtLeast: 4 } }]
    }
  },
  // 千都：部署后敌方全体耐久 -1；亡计按本回合失去的行动点让敌方弃 2
  x_shoujoend_4: {
    effects: {
      onAfterDeploy: [{ op: 'durMinus', value: 1, target: 'allEnemyUnitsWithDevices' }],
      onDeath: [{ op: 'apSpentPunish', mode: 'discard', value: 2 }]
    }
  },
  // 尤莉：部署后耐久 ≤2 的单位进弃牌区；亡计按失去的行动点削耐久
  x_shoujoend_5: {
    effects: {
      onAfterDeploy: [{ op: 'destroyLowDur', value: 2 }],
      onDeath: [{ op: 'apSpentPunish', mode: 'dur' }]
    }
  },
  // 大雪：双方回合开始失去 1 点行动点；亡计加 4 张废墟
  x_shoujoend_6: {
    kw: { apDrainBoth: true },
    effects: { onDeath: [{ op: 'addCard', cid: 'x_shoujoend_1', to: 'discard', value: 4 }] }
  },
  // 回忆：触发场上所有己方亡计，再从弃牌区拿 1 张单位
  x_shoujoend_c1: {
    effects: [
      { op: 'triggerAllDeathrattle' },
      { op: 'recall', from: 'discard', value: 1 }
    ]
  },
  // 都市：4 张废墟进弃牌区，双方下回合 -2 AP
  x_shoujoend_c2: {
    effects: [
      { op: 'addCard', cid: 'x_shoujoend_1', to: 'discard', value: 4 },
      { op: 'apDebt', side: 'both', value: 2 }
    ]
  },
  // 终末：双方把牌弃到只剩 2 张
  x_shoujoend_c3: { effects: [{ op: 'discardToHandSize', side: 'both', value: 2 }] },
};
