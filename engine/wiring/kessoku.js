'use strict';
/**
 * engine/wiring/kessoku.js — 少女乐队的呐喊（刺有刺无）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 鲁帕：部署后，己方场上所有单位 +10 防御（入场后可计入自身）
  x_kessoku_1: {
    effects: { onAfterDeploy: [{ op: 'kwAdd', key: 'defense', value: 10, target: 'allAllies' }] }
  },
  // 小智：反击 10；己方冲击伤害 +10；部署时抽 1 张
  x_kessoku_2: {
    effects: { onDeploy: [{ op: 'draw', value: 1 }] },
    aura: [{ scope: 'allAlly', impactBonus: 10 }]
  },
  // 安和卯：反击 20；部署时压制 1 张敌方单位；冲击额外 30（已在 cards_extra 里）
  x_kessoku_3: {
    effects: { onDeploy: [{ op: 'suppress', value: 1, target: 'enemyUnitRandom' }] }
  },
  // 河源木桃香：反击 30；被压制的单位受冲击伤害翻倍；己方触发反击时抽 1 张
  x_kessoku_4: {
    aura: [
      { scope: 'allAlly', impactVsSuppressed: true },
      { scope: 'allAlly', counterDraw: true }
    ]
  },
  // 芹香仁菜：闪击，反击 60，耐久 1；冲击：对敌方全体造成 20 点伤害
  x_kessoku_5: {
    effects: { onAttack: [{ op: 'damage', value: 20, target: 'allEnemyUnits' }] }
  },
  // 不登校：获得“反击 + 防御”的攻击力，攻击也算冲击，恢复冲击与攻击次数
  x_kessoku_c1: {
    target: 'allyUnit',
    effects: [
      { op: 'atkFromCounterDefense', target: 'chosen' },
      { op: 'kwAdd', key: 'impact', value: 1, target: 'chosen' },
      { op: 'resetImpact', target: 'chosen' }
    ]
  },
  // 刺有刺无：所有己方单位 +20 防御和反击
  x_kessoku_c2: {
    effects: [
      { op: 'kwAdd', key: 'defense', value: 20, target: 'allAllies' },
      { op: 'kwAdd', key: 'counter', value: 20, target: 'allAllies' }
    ]
  },
  // 熙熙攘攘：对所有敌方单位造成 40 点伤害并压制
  x_kessoku_c3: {
    effects: [
      { op: 'damage', value: 40, target: 'allEnemyUnits' },
      { op: 'suppress', value: 1, target: 'allEnemyUnits' }
    ]
  },
};
