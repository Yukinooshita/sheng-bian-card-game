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
  },

  /* ================= 黑岩射手 · 战轮 ================= */

  // 战轮妖精：阵亡时双方各弃 1；弃掉时敌方弃 1
  x_blackrock_1: {
    effects: {
      onGrave: [{ op: 'discardBoth', value: 1 }],
      onDiscard: [{ op: 'discardOpponent', value: 1 }]
    }
  },
  // 黑金锯手：部署时遏制 1 张敌方单位，没有则敌方弃 1
  x_blackrock_2: {
    effects: { onDeploy: [{ op: 'suppressOrDiscardFoe', value: 1 }] }
  },
  // 死亡主宰：在手牌时，敌方每弃 1 张 +20/+20（直到自己回合结束）；弃掉时抽 2
  x_blackrock_3: {
    kw: { handBuffOnFoeDiscard: 20 },
    effects: { onDiscard: [{ op: 'draw', value: 2 }] }
  },
  // 黑岩射手：每击杀 1 个单位，敌方弃 2 张
  x_blackrock_4: {
    effects: { onKill: [{ op: 'discardOpponent', value: 2 }] }
  },
  // 力量：无法由 Ⅳ 升变；敌方回合结束后无法抽牌
  x_blackrock_5: {
    kw: { noUpgradeFrom: 4, blockFoeEndDraw: true }
  },
  // 狂岩射手：无法由 Ⅱ 升变；每击杀 1 个单位，双方各弃 3 张
  x_blackrock_6: {
    kw: { noUpgradeFrom: 2 },
    effects: { onKill: [{ op: 'discardBoth', value: 3 }] }
  },
  // 由宇：双方回合开始时都无法抽牌
  x_blackrock_7: { kw: { blockAllTurnStartDraw: true } },
  // 忘却：遏制 1 张单位，敌方弃 2 张
  x_blackrock_c1: {
    target: 'unit',
    effects: [
      { op: 'suppress', value: 1, target: 'chosen' },
      { op: 'discardOpponent', value: 2 }
    ]
  },
  // 小小鸟：从阵亡区拿 2 张单位当装备挂到 Ⅳ 级及以上单位上，并修复它
  x_blackrock_c2: {
    target: 'allyUnit',
    effects: [{ op: 'equipFromGrave', minLevel: 4, value: 2, target: 'chosen' }]
  },
  // 暴走：完全遏制双方等级最低的单位，把狂岩射手或由宇加入手牌
  x_blackrock_c3: {
    effects: [
      { op: 'suppressAllLowest' },
      { op: 'addOneOf', cids: ['x_blackrock_6', 'x_blackrock_7'] }
    ]
  },

  /* ================= 寒蝉鸣泣之时 · 雏见泽 ================= */

  // 古手梨花：回合结束时抽 1、弃 1，并对 1 张己方单位造成 10 伤害
  x_higurashi_1: {
    effects: {
      onTurnEnd: [
        { op: 'draw', value: 1 },
        { op: 'discardRandom', value: 1 },
        { op: 'damage', value: 10, target: 'allyRandom' }
      ]
    }
  },
  // 北条沙都子：受伤时双方各弃 1；弃掉时抽 1
  x_higurashi_2: {
    effects: {
      onDamaged: [{ op: 'discardBoth', value: 1 }],
      onDiscard: [{ op: 'draw', value: 1 }]
    }
  },
  // 园崎魅音：部署时把 1 张御灶神放进敌方弃牌区；阵亡时把 1 张诗音放进自己弃牌区
  x_higurashi_3: {
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_higurashi_ct1', to: 'discard', side: 'foe' }],
      onGrave: [{ op: 'addCard', cid: 'x_higurashi_6', to: 'discard' }]
    }
  },
  // 前原圭一：己方洗牌库或失去生命时永久 +5/+5；弃掉时生命 +1
  x_higurashi_4: {
    effects: {
      onShuffle: [{ op: 'buff', atk: 5, hp: 5, target: 'self' }],
      onLoseLife: [{ op: 'buff', atk: 5, hp: 5, target: 'self' }],
      onDiscard: [{ op: 'healPlayer', value: 1 }]
    }
  },
  // 龙宫礼奈：受伤时双方各加 2 张御灶神进弃牌区；若是己方伤害则 +20/+20
  x_higurashi_5: {
    effects: {
      onDamaged: [
        { op: 'addCard', cid: 'x_higurashi_ct1', to: 'discard', side: 'both', value: 2 },
        { op: 'buff', atk: 20, hp: 20, target: 'self', cond: { selfDamage: true } }
      ]
    }
  },
  // 园崎诗音：部署时敌方弃掉所有御灶神；阵亡时把 1 张魅音洗入牌库
  x_higurashi_6: {
    effects: {
      onDeploy: [{ op: 'purgeNamed', cid: 'x_higurashi_ct1', side: 'foe' }],
      onGrave: [{ op: 'shuffleCardIn', cid: 'x_higurashi_3' }]
    }
  },
  // 一切都会结束：生命 +2，双方各拿 2 张御灶神，弃 2 张
  x_higurashi_c1: {
    effects: [
      { op: 'healPlayer', value: 2 },
      { op: 'addCard', cid: 'x_higurashi_ct1', to: 'hand', side: 'both', value: 2 },
      { op: 'discardRandom', value: 2 }
    ]
  },
  // 惩罚：对 1 个单位造成 50 伤害，压制其相邻单位
  x_higurashi_c2: {
    target: 'unit',
    effects: [{ op: 'damageAndSuppressAdjacent', value: 50, target: 'chosen' }]
  },
  // 雏见泽症候群：双方弃掉所有御灶神并结算，然后结束回合
  x_higurashi_c3: {
    effects: [{ op: 'feast', cid: 'x_higurashi_ct1', value: 20, endTurn: true }]
  },
  // 御灶神：一次性；抽 1、弃 1，对 1 张己方单位 20 伤害（没有单位则失去 1 生命）
  x_higurashi_ct1: {
    once: true,
    effects: [
      { op: 'draw', value: 1 },
      { op: 'discardRandom', value: 1 },
      { op: 'damageOrLoseLife', value: 20 }
    ],
    discardEffects: [{ op: 'addCard', cid: 'x_higurashi_ct1', to: 'discard' }]
  },

  /* ================= 轻音少女 · 放学后茶会 ================= */

  // 小佐和：己方单位部署后，使其 +10/+10
  x_keion_1: {
    effects: { onAllyDeploy: [{ op: 'buffDeployed', atk: 10, hp: 10 }] }
  },
  // 和：若为己方唯一最高等级 +10/+10；否则可直接部署并抽 1
  x_keion_2: {
    kw: { directDeployIfNotTop: true },
    aura: [{ scope: 'selfIfSoleHighest', atk: 10, hp: 10 }],
    effects: { onDeploy: [{ op: 'draw', value: 1, cond: { notSoleHighest: true } }] }
  },
  // 梓：唯一最高时迅速，否则 +20/+20；结束回合时压制 1 张单位
  x_keion_3: {
    aura: [{ scope: 'self', atk: 20, hp: 20, cond: { notSoleHighest: true } }],
    effects: { onTurnEnd: [{ op: 'suppress', value: 1, target: 'enemyUnitRandom' }] }
  },
  // 紬：部署时拿 1 张茶（手牌最多 1 张）；结束回合时抽 1
  x_keion_4: {
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_keion_ct1', to: 'hand', cap: 1 }],
      onTurnEnd: [{ op: 'draw', value: 1 }]
    }
  },
  // 律：部署前，己方每有 1 张 ≥Ⅲ 的单位抽 2 张（自己不算）
  x_keion_5: {
    effects: { onDeploy: [{ op: 'scaledDraw', minLevel: 3, per: 2, excludeSelf: true }] }
  },
  // 秋山澪：其它 ≥Ⅲ 单位每有 1 张 +20/+20；否则压制所有攻击更低的单位
  x_keion_6: {
    effects: {
      onDeploy: [
        { op: 'scaledBuff', minLevel: 3, value: 20, excludeSelf: true, target: 'self', cond: { otherLevelAtLeast: 3 } },
        { op: 'suppressLowerAtk', cond: { noOtherLevelAtLeast: 3 } }
      ]
    }
  },
  // 平泽唯：部署后结束回合；≥Ⅲ 每有 1 张己方全体 +10/+10；≥3 张时己方不受敌方指令影响、回合结束修复
  x_keion_7: {
    kw: { endTurnAfterDeploy: true },
    effects: {
      onDeploy: [{ op: 'scaledBuff', minLevel: 3, value: 10, target: 'allAllies' }],
      onTurnEnd: [{ op: 'healFull', target: 'allAllies', cond: { levelAtLeastCount: { level: 3, count: 3 } } }]
    },
    aura: [{ scope: 'allAlly', commandImmune: true, cond: { levelAtLeastCount: { level: 3, count: 3 } } }]
  },
  // 忧：不占部署槽；己方单位攻击后 +1 行动点；结束回合时己方全体 +10/+10
  x_keion_8: {
    kw: { freeSlot: true },
    effects: {
      onAllyAttack: [{ op: 'gainAp', value: 1 }],
      onTurnEnd: [{ op: 'buff', atk: 10, hp: 10, target: 'allAllies' }]
    }
  },
  // 放学后茶会：拿 1 张茶（最多 1 张），抽 2 张
  x_keion_c1: {
    effects: [
      { op: 'addCard', cid: 'x_keion_ct1', to: 'hand', cap: 1 },
      { op: 'draw', value: 2 }
    ]
  },
  // K-ON：己方全体按 ≥Ⅲ 数 +10/+10，抽 2 张，结束回合
  x_keion_c2: {
    effects: [
      { op: 'scaledBuff', minLevel: 3, value: 10, target: 'allAllies' },
      { op: 'draw', value: 2 },
      { op: 'endTurn', endTurn: true }
    ]
  },
  // 滑滑蛋：眩晕 1 张单位；直到下个己方回合结束前，部署的己方单位 +20/+20；有 Ⅴ 时拿 1 张忧
  x_keion_c3: {
    target: 'unit',
    effects: [
      { op: 'stun', value: 1, target: 'chosen' },
      { op: 'deployBuff', atk: 20, hp: 20, turns: 2 },
      { op: 'addCard', cid: 'x_keion_8', to: 'hand', cap: 1, cond: { hasLevelAtLeast: 5 } }
    ]
  },
  // 茶：一次性；己方全体 +10/+10，结束回合；手牌最多 1 张
  x_keion_ct1: {
    once: true,
    effects: [
      { op: 'buff', atk: 10, hp: 10, target: 'allAllies' },
      { op: 'endTurn', endTurn: true }
    ]
  },

  /* ================= 装置系统 · GQuX ================= */

  // 军警：己方装置部署时 +10/+10
  x_gqux_1: {
    effects: { onDeviceDeploy: [{ op: 'buff', atk: 10, hp: 10, target: 'deviceDeployed' }] }
  },
  // 首席哥：部署时除外手里 1 张装置抽 2；具有装备时 +15/+15
  x_gqux_2: {
    effects: { onDeploy: [{ op: 'exileHandDevice', value: 2 }] },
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
  // 蓝毛：部署时把红彗星洗入牌库（“格挡”原稿未给定义，暂不接线）
  x_gqux_5: {
    effects: { onDeploy: [{ op: 'shuffleCardIn', cid: 'x_gqux_8' }] }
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

  /* ================= 装置系统 · BLACK SOULS 2 ================= */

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

  /* ================= 初始 · 原型 ================= */

  // 回家！：返回 1 张单位
  x_starter_c1: {
    target: 'unit',
    effects: [{ op: 'bounce', target: 'chosen' }]
  },
  // 肘击！：50 伤害
  x_starter_c2: {
    target: 'unit',
    effects: [{ op: 'damage', value: 50, target: 'chosen' }]
  },
  // 限制解除！：3 回合内不占槽、≥Ⅳ +10/+10、回合开始 +1 AP 抽 2
  x_starter_c3: {
    effects: [{ op: 'limitBreak', turns: 3 }]
  },

  /* ================= 未闻花名 · 超和平Busters ================= */

  // 本间芽衣子：部署修复 1 张；亡计对所有单位 10
  x_anohana_1: {
    effects: {
      onDeploy: [{ op: 'healFull', target: 'allyMostWounded' }],
      onDeath: [{ op: 'damageAllUnits', value: 10 }]
    }
  },
  // 波波：受伤抽 1
  x_anohana_2: { effects: { onDamaged: [{ op: 'draw', value: 1 }] } },
  // 安城鸣子：敌方受伤单位多受 20
  x_anohana_3: { kw: { woundedBonus: 20 } },
  // 鹤间知利子：己方单位被修复时 +20/+20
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
  // 宿海仁泰：部署召回本间芽衣子；己方亡计触发 2 次
  x_anohana_6: {
    kw: { doubleDeathrattle: true },
    effects: { onDeploy: [{ op: 'recallNamed', cids: ['x_anohana_1'], from: 'grave', value: 1 }] }
  },
  // 本间芽衣：装置，部署/回合开始对其它单位 10；亡计修复全体并不吃己方伤害
  x_anohana_7: {
    kw: { device: true },
    effects: {
      onDeploy: [{ op: 'damageAllOther', value: 10 }],
      onTurnStart: [{ op: 'damageAllOther', value: 10 }],
      onDeath: [
        { op: 'healFull', target: 'allAllies' },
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

  /* ================= 凉宫春日的忧郁 · SOS团 ================= */

  // 古河：隐匿；进墓地弃 1，己方回合再 +1 AP
  x_haruhi_1: {
    effects: {
      onGrave: [
        { op: 'discardRandom', value: 1 },
        { op: 'gainAp', value: 1, cond: { ownTurn: true } }
      ]
    }
  },
  // 朝比奈实久瑠：部署时相邻 +15/+15
  x_haruhi_2: { effects: { onDeploy: [{ op: 'buff', atk: 15, hp: 15, target: 'sourceAdjacent' }] } },
  // 刀锋女王：击杀抽 2
  x_haruhi_3: { effects: { onKill: [{ op: 'draw', value: 2 }] } },
  // 阿虚：消灭 1 张己方单位，召回实玖瑠/刀锋女王，抽 1
  x_haruhi_4: {
    effects: {
      onDeploy: [
        { op: 'destroyOwnOther' },
        { op: 'recallNamed', cids: ['x_haruhi_2', 'x_haruhi_3'], from: 'grave', value: 1 },
        { op: 'recallNamed', cids: ['x_haruhi_2', 'x_haruhi_3'], from: 'discard', value: 1 },
        { op: 'draw', value: 1 }
      ]
    }
  },
  // 长门有希：部署消灭 1 张己方单位，召回长门有希或 2 张刀锋女王
  x_haruhi_5: {
    effects: {
      onDeploy: [
        { op: 'destroyOwnOther' },
        { op: 'recallNamed', cids: ['x_haruhi_5'], from: 'grave', value: 1 },
        { op: 'addCard', cid: 'x_haruhi_3', to: 'hand', value: 2 }
      ]
    }
  },
  // 凉宫春日：部署时立即触发 1 张己方单位的部署效果
  x_haruhi_6: { effects: { onDeploy: [{ op: 'triggerRandomAllyDeploy' }] } },
  // 吐槽：消灭 1 张己方单位，从墓地召回 1 张，抽 1
  x_haruhi_c1: {
    target: 'allyUnit',
    effects: [
      { op: 'destroy', target: 'chosen' },
      { op: 'recall', from: 'grave', value: 1 },
      { op: 'draw', value: 1 }
    ]
  },
  // SOS团：立即触发 1 张单位的部署效果并让它攻击 1 次
  x_haruhi_c2: { effects: [{ op: 'triggerRandomAllyDeploy', attack: true }] },
  // 漫无止境的八月
  x_haruhi_c3: { effects: [{ op: 'endlessAugust', turns: 8 }] },

  /* ================= 漆黑的子弹 · 民警 ================= */

  // 原肠生物：消灭己方 1 张，免费部署 1 张，抽 1
  x_blackbullet_1: {
    effects: {
      onDeploy: [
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

  /* ================= NOeSIS · 人偶 ================= */

  // 遥：进墓地拿 1 张人偶
  x_noesis_1: { effects: { onGrave: [{ op: 'addCard', cid: 'x_noesis_6', to: 'hand', value: 1 }] } },
  // 由羽：回合结束双方各 1 张进墓地，己方拿 2 人偶
  x_noesis_2: {
    effects: { onTurnEnd: [
      { op: 'millBothDrawBoth', value: 1 },
      { op: 'addCard', cid: 'x_noesis_6', to: 'hand', value: 2 }
    ] }
  },
  // 时雨：受伤时相邻 +10/+10 并修复
  x_noesis_3: {
    effects: { onDamaged: [
      { op: 'buff', atk: 10, hp: 10, target: 'sourceAdjacent' },
      { op: 'healFull', target: 'sourceAdjacent' }
    ] }
  },
  // 小夜美：受伤压制 1 张；攻击前弃手牌每张 +30
  x_noesis_4: {
    kw: { handFuel: true, handFuelMax: 2 },
    effects: { onDamaged: [{ op: 'suppress', value: 1, target: 'enemyUnitRandom' }] }
  },
  // 鹰白千夜：部署弃 2 张手牌，每张让 1 张单位耐久 -1；阵亡召回鹰白一夜
  x_noesis_5: {
    effects: {
      onDeploy: [
        { op: 'millSelf', value: 2 },
        { op: 'durMinus', value: 2, target: 'enemyUnitRandom' }
      ],
      onGrave: [{ op: 'recallNamed', cids: ['x_noesis_8'], from: 'grave', value: 1 }]
    }
  },
  // 人偶：装置；进墓地抽 1，10 伤害换 1 生命，否则失去 1
  x_noesis_6: {
    kw: { device: true },
    effects: { onGrave: [{ op: 'dollEffect' }] }
  },
  // 那由多：部署弃 2 张手牌，每张 +10/+10 抽 1；进墓地/受伤给友方 +10/+10
  x_noesis_7: {
    effects: {
      onDeploy: [{ op: 'handFuelBuff', value: 2 }],
      onGrave: [{ op: 'buff', atk: 10, hp: 10, target: 'allyRandom' }],
      onDamaged: [{ op: 'buff', atk: 10, hp: 10, target: 'allyRandom' }]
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

  /* ================= 少女终末旅行 · 终末 ================= */

  // 废墟：亡计双方下回合开始时失去 1 点行动点
  x_shoujoend_1: { effects: { onDeath: [{ op: 'apDebt', side: 'both', value: 1 }] } },
  // 自动机械：双方回合结束抽 1 弃 1；亡计加废墟并双方各弃 2
  x_shoujoend_2: {
    effects: {
      onTurnEnd: [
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
      onDeploy: [{ op: 'durMinus', value: 1, target: 'allEnemyUnits' }],
      onDeath: [{ op: 'apSpentPunish', mode: 'discard', value: 2 }]
    }
  },
  // 尤莉：部署后耐久 ≤2 的单位进弃牌区；亡计按失去的行动点削耐久
  x_shoujoend_5: {
    effects: {
      onDeploy: [{ op: 'destroyLowDur', value: 2 }],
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

  /* ================= 摇曳百合 · 娱乐部 ================= */

  // 池田千岁：敌方单位返回时改为回牌库顶
  x_yuruyuri_1: { kw: { bounceToDeck: true } },
  // 吉川千夏：离场时相邻 +10/+10，抽 1
  x_yuruyuri_2: {
    effects: { onLeaveField: [
      { op: 'buff', atk: 10, hp: 10, target: 'sourceAdjacent' },
      { op: 'draw', value: 1 }
    ] }
  },
  // 岁纳京子：部署返回 1 张 ≤Ⅱ；若是己方 +10/+10 并获得闪击
  x_yuruyuri_3: {
    effects: { onDeploy: [{ op: 'bounceAuto', maxLevel: 2, allyAtk: 10, allyHp: 10, allySwift: true }] }
  },
  // 杉浦绫乃：双方每有 1 张被返回，手牌中 +10/+10；离场敌方返回 1 张手牌
  x_yuruyuri_4: {
    kw: { handBuffOnReturn: 10 },
    effects: { onLeaveField: [{ op: 'bounceEnemyHand' }] }
  },
  // 船见结衣：部署返回 1 张；若是己方 +35/+35 抽 1
  x_yuruyuri_5: {
    effects: { onDeploy: [{ op: 'bounceAuto', allyAtk: 35, allyHp: 35, draw: 1 }] }
  },
  // 赤座灯里：击杀让敌方返回 1 张手牌
  x_yuruyuri_6: { effects: { onKill: [{ op: 'bounceEnemyOne' }] } },
  // 阿卡林！：返回 2 张敌方；己方没有单位时抽 2
  x_yuruyuri_c1: { effects: [{ op: 'bounceEnemyOrDraw', value: 2 }] },
  // 大混战！：返回所有 ≤Ⅲ 的单位，每返回 1 张给 1 张单位 +10/+10
  x_yuruyuri_c2: { effects: [{ op: 'bounceAllAtMost', maxLevel: 3, buff: 10 }] },
  // 娱乐部！：返回 1 张单位，敌方下 2 回合无法抽牌
  x_yuruyuri_c3: { effects: [{ op: 'bounceAndBlockDraw', value: 2 }] },

  /* ================= 夏洛特 · 星之海学园 ================= */

  // 乙坂步未：弃掉时手牌 ≤6 给 1 张单位 +10/+10，否则再弃 1
  x_charlotte_1: { effects: { onDiscard: [{ op: 'discardStepBuff', hand: 6 }] } },
  // 乙坂隼翼：弃掉时抽到 6；部署弃 1 压制 1
  x_charlotte_2: {
    effects: {
      onDiscard: [{ op: 'drawTo', value: 6 }],
      onDeploy: [
        { op: 'discardRandom', value: 1 },
        { op: 'suppress', value: 1, target: 'enemyUnitRandom' }
      ]
    }
  },
  // 黑羽美砂：击杀弃 2；手牌 ≤6 时 +10/+10
  x_charlotte_3: {
    aura: [{ scope: 'self', atk: 10, hp: 10, cond: { handAtMost: 6 } }],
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
      onDiscard: [{ op: 'yuuDiscard', value: 25 }]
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
  // 星之海学园：双方弃光手牌抽 6，放逐敌方 ≤Ⅱ，否则己方 +10/+10
  x_charlotte_c2: { effects: [{ op: 'starAcademy', draw: 6 }] },
  // Charlotte：放逐所有敌方单位，下回合 +1 AP
  x_charlotte_c3: {
    effects: [
      { op: 'exileAllEnemy' },
      { op: 'nextTurnAp', value: 1 }
    ]
  },

  /* ================= 中二病也要谈恋爱 · 中二 ================= */

  // 一色诚：除外时给友方 +1 攻击次数，抽 1
  x_chuunibyou_1: {
    effects: { onExile: [
      { op: 'extraAttack', value: 1, target: 'allyRandom' },
      { op: 'draw', value: 1 }
    ] }
  },
  // 小鸟游十花：己方除外效果触发 2 次；无法被除外
  x_chuunibyou_2: { kw: { doubleExile: true, noExile: true } },
  // 五月七日茴香：部署遏制 1 张；除外时给 1 张单位 +20/+20
  x_chuunibyou_3: {
    effects: {
      onDeploy: [{ op: 'suppress', value: 1, target: 'enemyUnitRandom' }],
      onExile: [{ op: 'buff', atk: 20, hp: 20, target: 'allyRandom' }]
    }
  },
  // 丹生谷森夏：部署耐久 -1；己方每除外 1 张抽 1
  x_chuunibyou_4: {
    effects: {
      onDeploy: [{ op: 'durMinus', value: 1, target: 'enemyUnitRandom' }],
      onOwnExile: [{ op: 'draw', value: 1 }]
    }
  },
  // 凸守早苗：部署拿 1 张妄想；除外时拿 2 张
  x_chuunibyou_5: {
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_chuunibyou_ct1', to: 'hand', value: 1 }],
      onExile: [{ op: 'addCard', cid: 'x_chuunibyou_ct1', to: 'hand', value: 2 }]
    }
  },
  // 富樫勇太：部署除外弃牌区顶，己方全体 +15/+15（1 回合）；除外时敌方全体 25
  x_chuunibyou_6: {
    effects: {
      onDeploy: [
        { op: 'exileTopDiscard', value: 1 },
        { op: 'buffTemp', atk: 15, hp: 15, turns: 1, target: 'allAllies' }
      ],
      onExile: [{ op: 'damage', value: 25, target: 'allEnemyUnits' }]
    }
  },
  // 小鸟游六花：部署除外弃牌区顶并按等级拿妄想；己方 0 费指令触发 2 次
  x_chuunibyou_7: {
    kw: { doubleZeroCommand: true },
    effects: { onDeploy: [{ op: 'exileTopDiscard', value: 1, vision: 'x_chuunibyou_ct1' }] }
  },
  // 邪王真眼：除外弃牌区顶，按等级拿妄想；Ⅴ 在场时 -1 消耗
  x_chuunibyou_c1: {
    costIf: { level: 5, cost: 0 },
    effects: [{ op: 'exileTopDiscard', value: 1, vision: 'x_chuunibyou_ct1' }]
  },
  // 漆黑烈焰使：除外墓地，每 2 张抽 1 并打 25
  x_chuunibyou_c2: { effects: [{ op: 'exileGravePunish', value: 2 }] },
  // 不可视境界线：召回 1 张被除外的单位，下回合结束除外；敌方下回合 -2 AP
  x_chuunibyou_c3: {
    effects: [
      { op: 'recallExiledTemp' },
      { op: 'apDebt', side: 'foe', value: 2 }
    ]
  },
  // 妄想：一次性 +15/+15（1 回合）
  x_chuunibyou_ct1: {
    once: true,
    target: 'allyUnit',
    effects: [{ op: 'buffTemp', atk: 15, hp: 15, turns: 1, target: 'chosen' }]
  },

  /* ================= Little Busters · 棒球部 ================= */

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
  // 女主：具有装备时己方全体 +20/+20；部署洗弃牌区回牌库抽 4，获得幻象
  x_littlebusters_7: {
    aura: [{ scope: 'allAlly', atk: 20, hp: 20, cond: { hasEquip: true } }],
    effects: { onDeploy: [{ op: 'shuffleDiscardDraw', value: 4, phantasm: true }] }
  },
  // 沙耶：己方每阵亡/除外加 2 张消逝；部署洗回抽 8，获得幻象
  x_littlebusters_8: {
    effects: {
      onAllyDeath: [{ op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 2 }],
      onOwnExile: [{ op: 'addCard', cid: 'x_littlebusters_ct1', to: 'discard', value: 2 }],
      onDeploy: [{ op: 'shuffleDiscardDraw', value: 8, phantasm: true }]
    }
  },
  // 蓝毛2：部署洗回抽 4 获得幻象；除外时加 1 张蓝毛1
  x_littlebusters_9: {
    effects: {
      onDeploy: [{ op: 'shuffleDiscardDraw', value: 4, phantasm: true }],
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

  /* ================= 少女歌剧 · Starlight ================= */

  // 长颈鹿：部署时己方有 ≥Ⅳ 则 +1 AP，否则弃 1
  x_revuestar_1: {
    effects: { onDeploy: [
      { op: 'gainAp', value: 1, cond: { hasLevelAtLeast: 4 } },
      { op: 'discardRandom', value: 1, cond: { notHasLevelAtLeast: 4 } }
    ] }
  },
  // 露崎真昼：部署抽 2
  x_revuestar_2: { effects: { onDeploy: [{ op: 'draw', value: 2 }] } },
  // 星见纯那：冲击返回己方 1 张，+1 AP，下一张部署闪击
  x_revuestar_3: { effects: { onAttack: [{ op: 'bounceAllyApSwift' }] } },
  // 克洛：部署压制等级更高的单位；冲击对相邻 20
  x_revuestar_4: {
    effects: {
      onDeploy: [{ op: 'suppressHigherEnemy', value: 1 }],
      onAttack: [{ op: 'damageAdjacent', value: 20 }]
    }
  },
  // 大场奈奈：离场 +1 AP，下回合 -1 AP
  x_revuestar_5: {
    effects: { onLeaveField: [
      { op: 'gainAp', value: 1 },
      { op: 'apDebt', side: 'self', value: 1 }
    ] }
  },
  // 天堂真矢：部署眩晕等级更低的单位；冲击对其 60
  x_revuestar_6: {
    effects: {
      onDeploy: [{ op: 'stunLowerEnemy', value: 1 }],
      onAttack: [{ op: 'damage', value: 60, target: 'attackTarget' }]
    }
  },
  // 爱城华恋：冲击让 1 张友方立即攻击，然后返回手牌
  x_revuestar_7: { effects: { onAttack: [{ op: 'allyAttackThenBounce' }] } },
  // 神乐光：离场后拿 1 张爱城华恋；冲击恢复 1 张友方冲击并立即攻击
  x_revuestar_8: {
    effects: {
      onLeaveField: [{ op: 'addNamedAlly', cid: 'x_revuestar_7' }],
      onAttack: [{ op: 'allyImpactAttack' }]
    }
  },
  // 闪耀：+30/+30（1 回合），唯一最高等级改为 +60/+60
  x_revuestar_c1: {
    target: 'allyUnit',
    effects: [{ op: 'buffTempSole', value: 30, soleValue: 60, target: 'chosen' }]
  },
  // Starlight：返回 2 张己方单位，获得 4 点行动点
  x_revuestar_c2: { effects: [{ op: 'bounceOwnGainAp', value: 2, ap: 4 }] },
  // 无法预测的命运之舞台：洗 1 张爱城华恋进牌库，东京塔进弃牌区
  x_revuestar_c3: {
    effects: [
      { op: 'shuffleCardIn', cid: 'x_revuestar_7' },
      { op: 'addCard', cid: 'x_revuestar_ct1', to: 'discard', value: 1 }
    ]
  },
  // 东京塔：120 伤害，若没有敌方单位则 -5 生命；每个 ≥Ⅴ 单位 +1 AP
  x_revuestar_ct1: {
    once: true,
    target: 'unit',
    effects: [
      { op: 'damage', value: 120, target: 'chosen' },
      { op: 'damagePlayerIfEmpty', value: 5 },
      { op: 'apPerLevel5' }
    ]
  }

};

/* 已经接线完成、可以去掉“实验”标记的卡组（现在 19 套扩展卡组全部接线） */
const readyDecks = [
  'kessoku', 'mayfly', 'another', 'blackrock', 'higurashi', 'keion', 'gqux', 'blacksouls2',
  'starter', 'anohana', 'haruhi', 'blackbullet', 'noesis', 'shoujoend', 'yuruyuri',
  'charlotte', 'chuunibyou', 'littlebusters', 'revuestar'
];

/* 卡组说明里显示“哪些机制已生效”，比一句笼统的“实验”更有用 */
const deckParts = {
  kessoku: ['部署时', '冲击加成', '反击/防御', '击杀/受伤（部分）'],
  mayfly: ['部署时', '压制', '追击', '耐久削减'],
  another: ['部署时', '进入墓地时', '召回', '隐匿'],
  blackrock: ['弃牌联动', '击杀触发', '手牌成长', '抽牌封锁', 'Ⅵ 级升变'],
  higurashi: ['御灶神', '受伤触发', '洗牌库成长', '结束回合'],
  keion: ['部署联动', '不占部署槽', '条件迅捷', '延迟加成', '结束回合'],
  gqux: ['装置（不占槽/不攻击）', '装置装备', '耐久损耗', '条件关键词', '结束回合'],
  blacksouls2: ['装置（不占槽/不攻击）', '耐久损耗触发', '召回装置', '装置伤害加成'],
  starter: ['白板升变', '返回/伤害指令', '限制解除（不占槽/额外AP）'],
  anohana: ['修复联动', '亡计', '装置', '受伤触发', '己方伤害免疫'],
  haruhi: ['隐匿', '相邻加成', '亡计', '召回', '立即触发效果', '漫无止境的八月'],
  blackbullet: ['异名（近似）', '凋亡', '放逐', '阵亡成长', '无视等级'],
  noesis: ['人偶装置', '进入墓地触发', '弃手牌加伤', '亡计'],
  shoujoend: ['亡计', '行动点压制', '耐久削减', '弃牌区→墓地'],
  yuruyuri: ['返回手牌', '返回牌库顶', '被返回成长', '禁止抽牌'],
  charlotte: ['弃牌触发', '手牌数条件', '放逐', '复制装置'],
  chuunibyou: ['除外区', '妄想', '除外双倍', '0 费指令双倍'],
  littlebusters: ['装备', '消逝', '幻象', '弃牌区洗回'],
  revuestar: ['冲击', '异名（近似）', '返回/行动点', '眩晕/压制']
};

module.exports = { units, readyDecks, deckParts };
