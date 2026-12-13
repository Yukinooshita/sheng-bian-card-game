'use strict';
/**
 * ============================================================
 *  实验卡组的“机制接线”表（第一批）
 * ============================================================
 *  cards_extra.js 是按原稿录入的卡面数据（名称/数值/耐久/静态关键词）。
 *  这个文件给其中一部分卡补上 effects / aura，并声明哪些卡组已经
 *  “机制接线完成”（readyDecks 里的卡组会去掉 wip 标记，界面不再标“实验”）。
 *
 *  第一批：少女乐队的呐喊（kessoku）、迷途之子（mayfly）、Another（another）。
 *  第二批候选：黑岩射手、寒蝉、轻音、摇曳百合……（见 AGENTS.md 第 11 节）
 * ============================================================
 */

const units = {
  /* ================= 少女乐队的呐喊 · 刺有刺无 ================= */

  // 鲁帕：部署后，己方场上所有单位 +10 防御
  x_kessoku_1: {
    effects: { onDeploy: [{ op: 'kwAdd', key: 'defense', value: 10, target: 'allAllies' }] }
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

  /* ================= 迷途之子 · MyGO ================= */

  // 要乐奈：闪击，耐久 1；对压制/遏制的单位 +10 攻击；追击：抽 1 张
  x_mayfly_1: {
    kw: { pursuit: true, bonusVsSuppressed: 10 },
    effects: { onAttack: [{ op: 'draw', value: 1 }] }
  },
  // 椎名立希：部署时，若己方有 Ⅳ 级以上单位 +1 行动点；否则压制 1 张并抽 1 张
  x_mayfly_2: {
    effects: {
      onDeploy: [
        { op: 'gainAp', value: 1, cond: { hasLevelAtLeast: 4 } },
        { op: 'suppress', value: 1, target: 'enemyUnitRandom', cond: { notHasLevelAtLeast: 4 } },
        { op: 'draw', value: 1, cond: { notHasLevelAtLeast: 4 } }
      ]
    }
  },
  // 长崎素世：部署时，随机 1 张敌方单位耐久 -1，并压制它左右相邻的单位
  x_mayfly_3: {
    effects: { onDeploy: [{ op: 'drainSuppressAdjacent' }] }
  },
  // 千早爱音：对压制/遏制的单位 +30 攻击；追击：相邻己方单位 +10/+10
  x_mayfly_4: {
    kw: { bonusVsSuppressed: 30 },
    effects: { onAttack: [{ op: 'buff', atk: 10, hp: 10, target: 'sourceAdjacent' }] }
  },
  // 高松灯：部署后，若是唯一单位 +2 行动点；否则己方全体 +20/+20 并修复
  x_mayfly_5: {
    effects: {
      onDeploy: [
        { op: 'gainAp', value: 2, cond: { sole: true } },
        { op: 'buff', atk: 20, hp: 20, target: 'allAllies', cond: { notSole: true } },
        { op: 'healFull', target: 'allAllies', cond: { notSole: true } }
      ]
    }
  },
  // 迷途之子：遏制（压制）所有敌方单位，并让其耐久 -1
  x_mayfly_c1: {
    effects: [
      { op: 'suppress', value: 1, target: 'allEnemyUnits' },
      { op: 'durMinus', value: 1, target: 'allEnemyUnits' }
    ]
  },
  // 重组：除外 2 张手牌，抽 2 张，获得其等级之和的行动点
  x_mayfly_c2: {
    effects: [{ op: 'exileHandDrawAp', value: 2 }]
  },
  // 春日影：消灭所有被压制/遏制的单位；有 Ⅳ 级则己方全体 +20/+20 并修复，
  //         否则让一个 Ⅲ 级单位 +30 攻击并立即攻击
  x_mayfly_c3: {
    effects: [
      { op: 'destroySuppressed' },
      { op: 'buff', atk: 20, hp: 20, target: 'allAllies', cond: { hasLevelAtLeast: 4 } },
      { op: 'healFull', target: 'allAllies', cond: { hasLevelAtLeast: 4 } },
      { op: 'buff', atk: 30, target: 'allyLevelExactly', level: 3, cond: { notHasLevelAtLeast: 4 } },
      { op: 'ready', target: 'allyLevelExactly', level: 3, cond: { notHasLevelAtLeast: 4 } }
    ]
  },

  /* ================= Another · 三年三班 ================= */

  // 樱木由加利：部署时抽 3 弃 2（“返回 1 张”简化为弃牌）；进墓地时敌方弃 1 抽 1
  x_another_1: {
    effects: {
      onDeploy: [{ op: 'draw', value: 3 }, { op: 'discardRandom', value: 2 }],
      onGrave: [{ op: 'discardToGraveFoe', value: 1 }, { op: 'draw', value: 1 }]
    }
  },
  // 藤冈未咲：进入墓地时，双方各抽 2 张
  x_another_2: {
    effects: { onGrave: [{ op: 'drawBoth', value: 2 }] }
  },
  // 赤泽泉美：闪击，耐久 1；部署时弃 1 张手牌，立即可以攻击
  x_another_3: {
    effects: {
      onDeploy: [{ op: 'discardToGrave', value: 1 }, { op: 'ready', target: 'self' }]
    }
  },
  // 风见智彦：进入墓地时，抽 3 弃 2
  x_another_4: {
    effects: { onGrave: [{ op: 'draw', value: 3 }, { op: 'discardRandom', value: 2 }] }
  },
  // 榊原恒一：隐匿；部署时返回 1 张敌方单位，其主人抽 2 张
  x_another_5: {
    effects: { onDeploy: [{ op: 'bounceEnemyDraw', value: 2 }] }
  },
  // 见崎鸣：隐匿；部署时从墓地召回 1 张，弃 3 张手牌
  x_another_6: {
    effects: {
      onDeploy: [{ op: 'recall', from: 'grave', value: 1 }, { op: 'discardToGrave', value: 3 }]
    }
  },
  // 三神怜子：隐匿（已在 cards_extra 的 kw 里）；额外抽牌触发暂未接线
  x_another_7: {},
  // 意外：弃 2 张手牌，使 1 个己方单位 +40/+30、等级变 Ⅲ，并立即攻击
  x_another_c1: {
    target: 'allyUnit',
    effects: [
      { op: 'discardToGrave', value: 2 },
      { op: 'buff', atk: 40, hp: 30, level: 3, target: 'chosen' },
      { op: 'ready', target: 'chosen' }
    ]
  },
  // 不存在的人：双方各弃 1 抽 2；场上等级总和更低的一方失去 1 点生命
  x_another_c2: {
    effects: [
      { op: 'millBothDrawBoth', value: 1 },
      { op: 'drawBoth', value: 1 },
      { op: 'lowerFieldLevelLoseLife', value: 1 }
    ]
  },
  // 合宿：仅可使用 2 次；场上所有单位获得凋亡；双方各弃 2 抽 2
  x_another_c3: {
    maxUses: 2,
    effects: [
      { op: 'kwAdd', key: 'wither', value: 1, target: 'allUnits' },
      { op: 'millBothDrawBoth', value: 2 }
    ]
  }
};

/* 已经接线完成、可以去掉“实验”标记的卡组 */
const readyDecks = ['kessoku', 'mayfly', 'another'];

/* 卡组说明里显示“哪些机制已生效”，比一句笼统的“实验”更有用 */
const deckParts = {
  kessoku: ['部署时', '冲击加成', '反击/防御', '击杀/受伤（部分）'],
  mayfly: ['部署时', '压制', '追击', '耐久削减'],
  another: ['部署时', '进入墓地时', '召回', '隐匿']
};

module.exports = { units, readyDecks, deckParts };
