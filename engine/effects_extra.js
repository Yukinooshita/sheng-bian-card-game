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
  }
};

/* 已经接线完成、可以去掉“实验”标记的卡组 */
const readyDecks = ['kessoku', 'mayfly', 'another', 'blackrock', 'higurashi', 'keion', 'gqux', 'blacksouls2'];

/* 卡组说明里显示“哪些机制已生效”，比一句笼统的“实验”更有用 */
const deckParts = {
  kessoku: ['部署时', '冲击加成', '反击/防御', '击杀/受伤（部分）'],
  mayfly: ['部署时', '压制', '追击', '耐久削减'],
  another: ['部署时', '进入墓地时', '召回', '隐匿'],
  blackrock: ['弃牌联动', '击杀触发', '手牌成长', '抽牌封锁', 'Ⅵ 级升变'],
  higurashi: ['御灶神', '受伤触发', '洗牌库成长', '结束回合'],
  keion: ['部署联动', '不占部署槽', '条件迅捷', '延迟加成', '结束回合'],
  gqux: ['装置（不占槽/不攻击）', '装置装备', '耐久损耗', '条件关键词', '结束回合'],
  blacksouls2: ['装置（不占槽/不攻击）', '耐久损耗触发', '召回装置', '装置伤害加成']
};

module.exports = { units, readyDecks, deckParts };
