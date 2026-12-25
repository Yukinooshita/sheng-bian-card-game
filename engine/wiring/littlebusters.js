'use strict';
/**
 * engine/wiring/littlebusters.js — Little Busters（棒球部）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 男主：己方单位阵亡或除外时，加 1 张消逝进弃牌区
  x_littlebusters_1: {
    effects: {
      onAllyDeath: [{ op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 1 }],
      onOwnExile: [{ op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 1 }]
    }
  },
  // 黄毛：装备血量给更高等级单位，+10 防御并修复
  x_littlebusters_2: {
    kw: { equip: true, equipMinLevel: 3, equipDefense: 10, equipRepair: true }
  },
  // 紫毛：装备攻击给更高等级单位，目标耐久 -1 并迅速
  x_littlebusters_3: {
    kw: { equip: true, equipMinLevel: 3, equipSwift: true }
  },
  // 大姐头：具有装备时 +20/+20；部署弃掉所有指令，抽 1
  x_littlebusters_4: {
    aura: [{ scope: 'self', atk: 20, hp: 20, cond: { hasEquip: true } }],
    effects: { onDeploy: [
      { op: 'discardCommands' },
      { op: 'draw', value: 1 }
    ] }
  },
  // 蓝毛1：部署加 2 张消逝；除外时加 1 张蓝毛2
  x_littlebusters_5: {
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 2 }],
      onExile: [{ op: 'addCard', cid: 'x_littlebusters_9', to: 'discard', value: 1 }]
    }
  },
  // 库洛：己方指令伤害 +10；己方每除外 1 张 +10/+10
  x_littlebusters_6: {
    kw: { commandDamageBonus: 10 },
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 1 }],
      onOwnExile: [{ op: 'buff', atk: 10, hp: 10, target: 'self' }]
    }
  },
  // 女主：具有装备时己方全体 +20/+20；部署后洗弃牌区回牌库抽 4，获得幻象
  x_littlebusters_7: {
    aura: [{ scope: 'allAlly', atk: 20, hp: 20, cond: { hasEquip: true } }],
    effects: { onAfterDeploy: [{ op: 'shuffleDiscardDraw', value: 4, phantasm: true }] }
  },
  // 沙耶：己方每阵亡/除外加 2 张消逝；部署后洗回抽 8，获得幻象
  x_littlebusters_8: {
    effects: {
      onAllyDeath: [{ op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 2 }],
      onOwnExile: [{ op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 2 }],
      onAfterDeploy: [{ op: 'shuffleDiscardDraw', value: 8, phantasm: true }]
    }
  },
  // 蓝毛2：部署后洗回抽 4 获得幻象；除外时加 1 张蓝毛1
  x_littlebusters_9: {
    effects: {
      onAfterDeploy: [{ op: 'shuffleDiscardDraw', value: 4, phantasm: true }],
      onExile: [{ op: 'addCard', cid: 'x_littlebusters_5', to: 'discard', value: 1 }]
    }
  },
  // 风流云散：洗回抽 4 获得幻象；除外时回到牌库顶
  x_littlebusters_c1: {
    once: true,
    effects: [{ op: 'shuffleDiscardDraw', value: 4, phantasm: true }],
    exileEffects: [{ op: 'addCard', cid: 'x_littlebusters_c1', to: 'deckTop', value: 1 }]
  },
  // 未染其蓝：抽 1；除外时加 2 张消逝和 1 张自己
  x_littlebusters_c2: {
    once: true,
    effects: [{ op: 'draw', value: 1 }],
    exileEffects: [
      { op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 2 },
      { op: 'addCard', cid: 'x_littlebusters_c2', to: 'discard', value: 1 }
    ]
  },
  // 五十海里的天空：无法被除外；除外手牌，每张己方全体 +10/+10 抽 1
  x_littlebusters_c3: {
    effects: [{ op: 'exileAllHandBuff', atk: 10, hp: 10, draw: 1 }]
  },
  // 消逝：一次性；除外时打 20 或敌方 -1 生命；幻象
  x_littlebusters_ct1: {
    once: true,
    kw: { phantasm: true },
    effects: [],
    exileEffects: [
      { op: 'damage', value: 20, target: 'enemyUnitRandom' },
      { op: 'damagePlayerIfEmpty', value: 1 }
    ]
  },
};
