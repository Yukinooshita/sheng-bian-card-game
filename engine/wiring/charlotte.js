'use strict';
/**
 * engine/wiring/charlotte.js — 夏洛特（星之海学园）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 乙坂步未：弃掉时手牌 ≤6 给 1 张单位 +10/+10，否则再弃 1
  x_charlotte_1: { effects: { onDiscarded: [{ op: 'discardStepBuff', hand: 6 }] } },
  // 乙坂隼翼：弃掉时抽到 6；部署弃 1 压制 1
  x_charlotte_2: {
    effects: {
      onDiscarded: [{ op: 'drawTo', value: 6 }],
      onDeploy: [
        { op: 'discardRandom', value: 1 },
        { op: 'suppress', value: 1, target: 'enemyUnitRandom' }
      ]
    }
  },
  // 黑羽美砂：击杀弃 2；手牌 ≤6 时 +10/+10 并获得闪击
  x_charlotte_3: {
    aura: [{ scope: 'self', atk: 10, hp: 10, selfKw: { flash: true }, cond: { handAtMost: 6 } }],
    effects: { onKill: [{ op: 'discardOpponent', value: 2 }] }
  },
  // 友利奈绪：弃 2，放逐敌方 ≤Ⅱ，否则 +20/+20；手牌 ≤6 再 +30/+10 可攻击 2 次
  x_charlotte_4: { effects: { onDeploy: [{ op: 'naoDeploy' }] } },
  // 乙坂有宇：部署复制敌方装置并弃光手牌；弃掉时打 25 或敌方 -1 生命
  x_charlotte_5: {
    effects: {
      onDeploy: [
        { op: 'copyEnemyDevices' },
        { op: 'discardAllHand' }
      ],
      onDiscarded: [{ op: 'yuuDiscard', value: 25 }]
    }
  },
  // 夺取：弃 1，压制 1 张，复制敌方装置
  x_charlotte_c1: {
    target: 'unit',
    effects: [
      { op: 'discardRandom', value: 1 },
      { op: 'suppress', value: 1, target: 'chosen' },
      { op: 'copyEnemyDevices' }
    ]
  },
  // 星之海学园：使用时双方弃光手牌抽 6；弃掉时放逐敌方 ≤Ⅱ，否则己方 +10/+10
  x_charlotte_c2: {
    effects: [{ op: 'discardAllBothDraw', value: 6 }],
    discardEffects: [{ op: 'starAcademy' }]
  },
  // Charlotte：放逐所有敌方单位，下回合 +1 AP
  x_charlotte_c3: {
    effects: [
      { op: 'exileAllEnemy' },
      { op: 'nextTurnAp', value: 1 }
    ]
  },
};
