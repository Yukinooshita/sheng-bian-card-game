'use strict';
/**
 * engine/wiring/gqux.js — GQuX（装置系统）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 军警：己方装置部署时 +10/+10
  x_gqux_1: {
    effects: { onDeviceDeploy: [{ op: 'buff', atk: 10, hp: 10, target: 'deviceDeployed' }] }
  },
  // 首席哥：固有（每回合手动 1 次，0 费）除外手里 1 张装置抽 2；具有装备时 +15/+15
  x_gqux_2: {
    kw: { inherent: true },
    activateReq: 'handDevice',
    effects: { onActivate: [{ op: 'exileHandDevice', value: 2 }] },
    aura: [{ scope: 'self', atk: 15, hp: 15, cond: { hasEquip: true } }]
  },
  // 绿大叔：部署时拿 2 张浮游炮
  x_gqux_3: {
    effects: { onDeploy: [{ op: 'addCard', cid: 'x_gqux_7', value: 2 }] }
  },
  // 紫毛：部署时装备 1 张 ≤Ⅲ 单位的攻血；若是己方 +15/+15、抽 2、继承装备
  x_gqux_4: {
    effects: { onDeploy: [{ op: 'equipStats', maxLevel: 3, allyAtk: 15, allyHp: 15, draw: 2, inherit: true }] }
  },
  // 蓝毛：部署时把红彗星洗入牌库；具有装备时获得格挡（光环条件提供，消耗后离场/失去装备再恢复）
  x_gqux_5: {
    effects: { onDeploy: [{ op: 'shuffleCardIn', cid: 'x_gqux_8' }] },
    aura: [{ scope: 'self', cond: { hasEquip: true }, selfKw: { block: true } }]
  },
  // 玛秋：部署时装备场上 1 张单位的攻血；顺手召回 2 张浮游炮
  x_gqux_6: {
    effects: { onDeploy: [
      { op: 'equipStats', any: true },
      { op: 'recallDevice', cid: 'x_gqux_7', value: 2 }
    ] }
  },
  // 浮游炮：装置，可装备；部署时压制 1 张敌方单位
  x_gqux_7: {
    kw: { device: true, attach: true },
    effects: { onDeploy: [{ op: 'suppress', value: 1, target: 'enemyUnitRandom' }] }
  },
  // 红彗星：装置，可装备；部署时拿 2 张浮游炮
  x_gqux_8: {
    kw: { device: true, attach: true },
    effects: { onDeploy: [{ op: 'addCard', cid: 'x_gqux_7', value: 2 }] }
  },
  // 魔女：部署时压制 1；具有装备时迅速、隐匿
  x_gqux_9: {
    effects: { onDeploy: [{ op: 'suppress', value: 1, target: 'enemyUnitRandom' }] },
    aura: [{ scope: 'self', cond: { hasEquip: true }, selfKw: { swift: true, stealth: true } }]
  },
  // 白毛：部署时拿冰箱；己方装置部署时 +20/+20
  x_gqux_10: {
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_gqux_11', value: 1 }],
      onDeviceDeploy: [{ op: 'buff', atk: 20, hp: 20, target: 'deviceDeployed' }]
    }
  },
  // 冰箱 / GQuX / EX- / 始祖：都是可装备的装置
  x_gqux_11: { kw: { device: true, attach: true } },
  x_gqux_12: { kw: { device: true, attach: true, attachBonus: { defense: 20, counter: 20 } } },
  x_gqux_13: {
    kw: { device: true, attach: true },
    effects: { onDeploy: [{ op: 'stun', value: 1, target: 'enemyUnitRandom' }] }
  },
  x_gqux_14: {
    kw: { device: true, attach: true, endTurnAfterDeploy: true },
    effects: { onDeploy: [{ op: 'stun', value: 1, target: 'allEnemyUnits' }] }
  },
  // 沙仑玫瑰：让 1 张己方单位装备场上所有单位的血量，然后结束回合
  x_gqux_ct1: {
    target: 'allyUnit',
    effects: [
      { op: 'equipSumHp', target: 'chosen' },
      { op: 'endTurn' }
    ]
  },
  // 阴谋：拿 1 张白毛或魔女
  x_gqux_c1: {
    effects: [{ op: 'addOneOf', cids: ['x_gqux_10', 'x_gqux_9'] }]
  },
  // 出击！：把 GQuX 洗入牌库，抽 1 张
  x_gqux_c2: {
    effects: [
      { op: 'shuffleCardIn', cid: 'x_gqux_12' },
      { op: 'draw', value: 1 }
    ]
  },
  // 拉拉：洗沙仑玫瑰、始祖进弃牌区，结束回合
  x_gqux_c3: {
    effects: [
      { op: 'shuffleCardIn', cid: 'x_gqux_ct1' },
      { op: 'addCard', cid: 'x_gqux_14', to: 'discard', value: 1 },
      { op: 'endTurn' }
    ]
  },
};
