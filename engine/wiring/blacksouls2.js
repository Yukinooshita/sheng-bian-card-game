'use strict';
/**
 * engine/wiring/blacksouls2.js — BLACK SOULS 2（装置系统）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 爱丽丝：回合开始时让 1 张己方单位耐久 -1，抽 1 张
  x_blacksouls2_1: {
    effects: { onTurnStart: [
      { op: 'durMinus', value: 1, target: 'allyRandom' },
      { op: 'draw', value: 1 }
    ] }
  },
  // 柴郡猫：己方装置造成的伤害 +5
  x_blacksouls2_2: { kw: { deviceDamageBonus: 5 } },
  // 诺登：攻击时部署 1 张怀表
  x_blacksouls2_3: {
    effects: { onAttack: [{ op: 'deployToken', cid: 'x_blacksouls2_7' }] }
  },
  // 梅贝尔：部署时部署 1 张星空
  x_blacksouls2_4: {
    effects: { onDeploy: [{ op: 'deployToken', cid: 'x_blacksouls2_8' }] }
  },
  // 小红帽：部署时每有 1 台装置 +15/+15；阵亡时部署红之惨剧
  x_blacksouls2_5: {
    effects: {
      onDeploy: [{ op: 'buffPerDevice', atk: 15, hp: 15, target: 'self' }],
      onGrave: [{ op: 'deployToken', cid: 'x_blacksouls2_9' }]
    }
  },
  // 古兰吉涅尔：己方装置耐久耗尽时召回；结束回合时己方其它单位攻击 -5
  x_blacksouls2_6: {
    kw: { recallDeviceOnDurLoss: true },
    effects: { onTurnEnd: [{ op: 'debuff', atk: -5, target: 'allAlliesExceptSelf' }] }
  },
  // 怀表：损失耐久时对所有敌方单位造成 10 点伤害
  x_blacksouls2_7: {
    kw: { device: true },
    effects: { onDurLoss: [{ op: 'damage', value: 10, target: 'allEnemyUnits' }] }
  },
  // 星空：损失耐久时对 1 张敌方单位造成 20 点伤害
  x_blacksouls2_8: {
    kw: { device: true },
    effects: { onDurLoss: [{ op: 'damage', value: 20, target: 'enemyUnitRandom' }] }
  },
  // 红之惨剧：耐久 4；损失耐久时对所有敌方单位造成 20 点伤害
  x_blacksouls2_9: {
    kw: { device: true },
    effects: { onDurLoss: [{ op: 'damage', value: 20, target: 'allEnemyUnits' }] }
  },
  // 发狂：召回 1 张怀表，己方全体攻击 -5，抽 1 张
  x_blacksouls2_c1: {
    effects: [
      { op: 'recallDevice', cid: 'x_blacksouls2_7', value: 1 },
      { op: 'debuff', atk: -5, target: 'allAllies' },
      { op: 'draw', value: 1 }
    ]
  },
  // 蠕动潜行而来：失去 3 生命、弃 3 张，对敌方全体 60 并眩晕；没有单位则失去 5 生命
  x_blacksouls2_c2: {
    effects: [
      { op: 'damagePlayer', value: 3 },
      { op: 'discardRandom', value: 3 },
      { op: 'damage', value: 60, target: 'allEnemyUnits' },
      { op: 'stun', value: 1, target: 'allEnemyUnits' },
      { op: 'damagePlayerIfEmpty', value: 5 }
    ]
  },
  // 冬之钟：眩晕双方 ≥Ⅲ 的单位 3 回合，结束回合；Ⅴ 在场时消耗 +1
  x_blacksouls2_c3: {
    costIf: { level: 5, cost: 4 },
    effects: [
      { op: 'stunLevelAtLeast', level: 3, value: 3 },
      { op: 'endTurn' }
    ]
  },
};
