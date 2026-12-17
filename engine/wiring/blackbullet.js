'use strict';
/**
 * engine/wiring/blackbullet.js — 漆黑的子弹（民警）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 原肠生物：固有（每回合手动 1 次，0 费）消灭己方 1 张，免费部署 1 张，抽 1
  x_blackbullet_1: {
    kw: { inherent: true },
    activateReq: 'otherAlly',
    effects: {
      onActivate: [
        { op: 'destroyOwnOther' },
        { op: 'deployFromHandFree', levelMax: 1 },
        { op: 'draw', value: 1 }
      ]
    }
  },
  // 天童木更：双方失去生命 +1；己方阵亡时 -20/-10 且敌方弃 1
  x_blackbullet_2: {
    kw: { lifeLossPlus: true },
    effects: { onAllyDeath: [
      { op: 'debuff', atk: -20, hp: -10, target: 'self' },
      { op: 'discardOpponent', value: 1 }
    ] }
  },
  // 蓝原延珠：阵亡时放逐场上或手牌中的 1 张单位
  x_blackbullet_3: { effects: { onGrave: [{ op: 'exileAnyUnit' }] } },
  // 斯普朗特：可无视更低等级攻击玩家；阵亡时己方全体 +20/+10（1 回合）
  x_blackbullet_4: {
    kw: { bypassLower: true },
    effects: { onGrave: [{ op: 'buffTemp', atk: 20, hp: 10, turns: 1, target: 'allAllies' }] }
  },
  // 蛭子影胤：消灭己方 1 张，召回蛭子小比奈
  x_blackbullet_5: {
    effects: { onDeploy: [
      { op: 'destroyOwnOther' },
      { op: 'recallNamed', cids: ['x_blackbullet_7'], from: 'grave', value: 1 }
    ] }
  },
  // 里见莲：在手牌时己方每阵亡 1 张 +20/+10，≥3 张闪击
  x_blackbullet_6: {
    kw: { handBuffOnAllyDeath: 20, handBuffHp: 10, handSwiftAt3: true }
  },
  // 蛭子小比奈：阵亡时 +1 AP
  x_blackbullet_7: { effects: { onGrave: [{ op: 'gainAp', value: 1 }] } },
  // 突围：放逐敌方 1 张，若没有则己方全体 +20/+10
  x_blackbullet_c1: { effects: [{ op: 'exileAnyOrBuff', atk: 20, hp: 10 }] },
  // 腐蚀：30 伤害，若消灭则敌方 -2 生命、弃 2
  x_blackbullet_c2: {
    target: 'unit',
    effects: [{ op: 'damageKillPunish', value: 30, life: 2, discard: 2, target: 'chosen' }]
  },
  // 单刀直入：消灭双方各 1 张；每用 1 次消耗 +1
  x_blackbullet_c3: {
    costPerUse: 1,
    effects: [{ op: 'tradeDestroy' }]
  },
};
