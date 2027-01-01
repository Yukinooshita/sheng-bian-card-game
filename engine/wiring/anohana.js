'use strict';
/**
 * engine/wiring/anohana.js — 未闻花名（超和平 Busters）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 本间芽衣子：部署时手选修复 1 张任意单位或装置（可跳过、跳过不回血）；亡计对双方单位与装置 10
  x_anohana_1: {
    effects: {
      onDeploy: [{ op: 'repairChoice', devices: true, skipHeal: 0, label: '本间芽衣子' }],
      onDeath: [{ op: 'damageAllUnits', value: 10 }]
    }
  },
  // 久川铁道：受到实际伤害抽 1
  x_anohana_2: { effects: { onDamaged: [{ op: 'draw', value: 1 }] } },
  // 安城鸣子：敌方受伤单位多受 20
  x_anohana_3: { kw: { woundedBonus: 20 } },
  // 鹤见知利子：己方单位被修复时 +20/+20
  x_anohana_4: { kw: { repairBuff: 20 } },
  // 松雪集：受伤 +10/+10，己方伤害时恢复攻击次数与冲击
  x_anohana_5: {
    effects: {
      onDamaged: [
        { op: 'buff', atk: 10, hp: 10, target: 'self' },
        { op: 'ready', target: 'self', cond: { selfDamage: true } },
        { op: 'resetImpact', target: 'self', cond: { selfDamage: true } }
      ]
    }
  },
  // 宿海仁太：部署前召回本间芽衣（Ⅵ 装置，完整入场、进装置区不占槽）；己方亡计触发 2 次
  x_anohana_6: {
    kw: { doubleDeathrattle: true },
    effects: { onDeploy: [{ op: 'recallDeploy', cid: 'x_anohana_7', count: 1 }] }
  },
  // 本间芽衣：装置，部署/回合开始对其它单位 10；亡计修复全体并不吃己方伤害
  x_anohana_7: {
    kw: { device: true },
    effects: {
      onDeploy: [{ op: 'damageAllOther', value: 10 }],
      onTurnStart: [{ op: 'damageAllOther', value: 10 }],
      onDeath: [
        { op: 'healFull', target: 'allAlliesWithDevices' },
        { op: 'immuneOwnDamage' }
      ]
    }
  },
  // 冲突：全场 20，抽 1
  x_anohana_c1: {
    effects: [
      { op: 'damageAllUnits', value: 20 },
      { op: 'draw', value: 1 }
    ]
  },
  // 烟火：修复所有己方，每修复 1 张全体 +10/+10、生命 +1
  x_anohana_c2: {
    effects: [{ op: 'repairAllBuff', value: 10 }]
  },
  // 十年后八月的重逢：眩晕所有受伤单位；按上回合亡计次数加芽衣子进弃牌区
  x_anohana_c3: {
    effects: [{ op: 'stunWoundedAndAdd', cid: 'x_anohana_1' }]
  },
};
