'use strict';
/**
 * engine/wiring/noesis.js — NOeSIS（人偶）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 遥：进墓地拿 1 张人偶
  x_noesis_1: { effects: { onGrave: [{ op: 'addCard', cid: 'x_noesis_6', to: 'hand', value: 1 }] } },
  // 由羽：回合结束时拥有者先、对方后各手选 1 张手牌进墓地，选完己方拿 2 张人偶（不抽牌）
  x_noesis_2: {
    effects: { onTurnEnd: [{ op: 'yuuTurnEnd', cid: 'x_noesis_6', value: 2 }] }
  },
  // 时雨：受伤时相邻 +10/+10 并修复
  x_noesis_3: {
    effects: { onDamaged: [
      { op: 'buff', atk: 10, hp: 10, target: 'sourceAdjacent' },
      { op: 'healFull', target: 'sourceAdjacent' }
    ] }
  },
  // 小夜美：受伤时手选 1 张场上单位/装置压制 1 层（不可跳过）；攻击单位前手选任意张手牌进墓地，每张本次 +30
  x_noesis_4: {
    kw: { attackHandFuel: 30 },
    effects: { onDamaged: [{ op: 'onoSuppressPick' }] }
  },
  // 鹰白千夜：部署弃 2 张手牌，每张让 1 张单位耐久 -1；阵亡召回鹰白一夜
  x_noesis_5: {
    effects: {
      onDeploy: [
        { op: 'millSelf', value: 2 },
        { op: 'durMinus', value: 2, target: 'enemyUnitRandom' }
      ],
      onDie: [{ op: 'recallNamed', cids: ['x_noesis_8'], from: 'grave', value: 1 }]
    }
  },
  // 人偶：装置；进墓地抽 1，再手选己方场上 1 张单位/装置受 10 伤换生命 +1，否则生命 -1
  x_noesis_6: {
    kw: { device: true },
    effects: { onGrave: [{ op: 'dollGrave', value: 10 }] }
  },
  // 那由多：固有（每回合手动 1 次，0 费）手选任意张手牌进墓地，每张 +10/+10 抽 1；
  // 进墓地/受伤时手选 1 张己方场上单位/装置 +10/+10
  x_noesis_7: {
    kw: { inherent: true },
    activateReq: 'handCard',
    effects: {
      onActivate: [{ op: 'nayuInherent', atk: 10, hp: 10 }],
      onGrave: [{ op: 'nayuAllyBuff', atk: 10, hp: 10 }],
      onDamaged: [{ op: 'nayuAllyBuff', atk: 10, hp: 10 }]
    }
  },
  // 鹰白一夜：回合结束双方 3 张进墓地、己方拿 6 人偶；亡计除外 25 张召回千夜
  x_noesis_8: {
    effects: {
      onTurnEnd: [
        { op: 'millBothDrawBoth', value: 3 },
        { op: 'addCard', cid: 'x_noesis_6', to: 'hand', value: 6 }
      ],
      onDeath: [{ op: 'deathrattleRecall', cost: 25, cid: 'x_noesis_5' }]
    }
  },
  // 红皮书：失去 2 生命，拿 2 张人偶，此前每用 1 次再多 2 张
  x_noesis_c1: { effects: [{ op: 'redBook', cid: 'x_noesis_6' }] },
  // 屠杀：弃 3 张手牌，每张全场 30；每阵亡 1 张生命 +1、拿 2 人偶
  x_noesis_c2: { effects: [{ op: 'massacre', value: 3, cid: 'x_noesis_6' }] },
  // 追杀：8 张那由多进弃牌区
  x_noesis_c3: { effects: [{ op: 'addCard', cid: 'x_noesis_7', to: 'discard', value: 8 }] },
};
