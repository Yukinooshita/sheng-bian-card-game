'use strict';
/**
 * ============================================================
 *  卡池与卡组 —— 想加卡/改卡/加卡组，改这个文件
 * ============================================================
 *
 * 单位卡字段：
 *   id        唯一标识（英文，别重复）
 *   name      卡名
 *   type      'unit' | 'command'
 *   level     等级 1~5（对应 Ⅰ~Ⅴ）
 *   atk       攻击（必须是 5 的倍数）
 *   hp        血量（必须是 5 的倍数）
 *   dur       耐久（不写则用 config 里的默认 3）
 *   kw        静态关键词，例如 { defense: 5, swift: true, inherent: true }
 *             equipAnySide：装备型单位可装备给双方场上单位与装置（排除自己）
 *   effects   触发效果 { onDeploy:[], onAfterDeploy:[], onAscend:[], onAttack:[], onTurnStart:[], onDeath:[], onActivate:[] }
 *             onDeploy = 「部署时/部署前/战吼」：入场前结算，单位尚未在场；
 *             onAfterDeploy = 「部署后」：入场并重算之后结算，可计入自身
 *   inherentCost 固有发动消耗的行动点（不写默认 0）
 *   activateReq  固有发动前提：otherAlly / handDevice / handCard / discardCard
 *   specialUpgrade 特殊升变配方 { level, cost }：只能通过 specialUpgrade 动作把自身升变为手牌中指定等级单位
 *   inheritEquipOnUpgrade 为真时，该牌作为升变材料离场时把身上装备交给新单位
 *   flashSelfStun 为真时：部署当回合的普通攻击结算后眩晕自身 1 回合（每次部署只触发一次）
 *   text      卡面文字（给玩家看的说明）
 *
 * 指令卡字段：
 *   cost      消耗行动点
 *   target    需要选目标时写 'enemyUnit' / 'allyUnit'，不需要就不写
 *   effects   使用后触发
 *
 * 效果写法（每条是一个 { op: ... }，从上到下执行）：
 *   { op:'damage',     value:15, target:'chosen' }       对单位造成伤害
 *   { op:'damage',     value:10, target:'allEnemyUnits' } 敌方全体
 *   { op:'damagePlayer', value:1, target:'enemyPlayer' }  对玩家造成生命伤害
 *   { op:'healFull',   target:'self' }                    修复（回满血）
 *   { op:'healPlayer', value:1 }                          己方玩家回血
 *   { op:'buff',       atk:5, hp:10, level:0, target:'self' }  加攻/加血/改等级
 *   { op:'draw',       value:1 }                          抽牌
 *   { op:'kw',         key:'defense', value:5, target:'self' }  获得关键词
 *   { op:'ready',      target:'self' }                    解除“已行动”
 *   { op:'discardRandom', value:1 }                       随机弃手牌
 *   { op:'gainAp',     value:1 }                          获得行动点
 *   { op:'stun',       target:'chosen' }                  施加眩晕
 *   { op:'bounce',     target:'chosen' }                  返回手牌
 *   { op:'destroy',    target:'chosen' }                  消灭单位
 *   target 可选：self / chosen / attackTarget / allEnemyUnits /
 *               enemyUnitRandom / enemyPlayer / selfPlayer
 *
 * 关键词（写进 kw）：
 *   swift      迅速：部署当回合可攻击敌方单位（不能攻击玩家）
 *   flash      闪击：部署当回合可攻击敌方单位与玩家
 *   defense    n：受到攻击伤害 -n
 *   counter    n：被攻击时反击 n
 *   cleave     群攻：攻击时对敌方全体造成等同攻击力的伤害
 *   ricochet   弹射：攻击时对敌方每个单位造成 攻击力/敌方单位数（向上取 5）
 *   stealth    隐匿：己方场上还有非隐匿单位时无法被攻击
 *   impact     冲击：只有第一次攻击时触发 onAttack 效果
 *   pursuit    追击：攻击已受伤单位时才触发 onAttack 效果
 *   immediate  立即：该卡的行动不消耗行动点
 *   wither     凋亡：耐久耗尽时进入阵亡区（而不是弃牌区）
 *
 * 卡组写法：units 里 [卡号, 张数] 合计必须 = config.deckUnits（默认 24），
 *          commands 张数必须 = config.deckCommands（默认 3）。
 *          想加自己的卡组，照着复制一段改 id/name/内容即可。
 * ============================================================
 */

const KW_TEXT = {
  swift: '迅速',
  flash: '闪击',
  defense: '防御',
  counter: '反击',
  cleave: '群攻',
  ricochet: '弹射',
  stealth: '隐匿',
  impact: '冲击',
  pursuit: '追击',
  immediate: '立即',
  wither: '凋亡',
  device: '装置',
  double: '连击',
  immuneCmd: '不受指令',
  unsuppressible: '不可压制',
  equip: '装备',
  directDeployIfSole: '可直接部署',
  directDeployIfNotSoleHighest: '可直接部署',
  inherent: '固有',
  immediateExtra: '立即攻击额外触发',
  block: '格挡'
};

/**
 * 关键词释义：给界面上的「卡牌详情 / 卡组说明」用，改机制时顺手改这里。
 * 前端只负责展示，不重复实现规则。
 */
const KW_DESC = {
  swift: '部署当回合可以攻击敌方单位，但不能攻击玩家（普通单位要等下一回合）',
  flash: '部署当回合可以攻击敌方单位与玩家（普通单位要等下一回合）',
  defense: '受到攻击时，那次伤害减少标注的数值',
  counter: '被攻击时，对攻击者反击标注的数值',
  cleave: '攻击时同时对敌方所有单位造成等量的攻击力伤害',
  ricochet: '攻击时对敌方每个单位造成「攻击力 ÷ 敌方单位数」的伤害，向上取 5',
  stealth: '己方场上还有其他非隐匿单位时，它不能被选为攻击目标',
  impact: '只有本回合的第一次攻击才触发它的「攻击时」效果',
  pursuit: '攻击已经受伤的单位时，才触发它的「攻击时」效果',
  immediate: '这张卡的行动不消耗行动点',
  wither: '耐久耗尽时进入阵亡区（而不是弃牌区），可以被「亡计」利用',
  device: '装置：放在装置区（不占部署槽）的在场单位，计入「单位 / 场上单位 / 己方场上单位」等范围、条件、计数与目标判定；无法升变、无法攻击',
  double: '一回合可以攻击两次',
  immuneCmd: '在场时不受敌方指令卡影响（敌方指令仍可选中并正常施放、扣费，只是跳过它；己方指令与敌方单位效果照常生效）',
  unsuppressible: '不会被压制',
  equip: '在场时可作为装备压到符合条件的己方单位下（不占部署槽），让宿主获得相应加成；不装备时它就是普通单位，照常部署 / 升变',
  directDeployIfSole: '己方场上没有其它非隐匿单位（或被效果视为唯一单位）时，可以像 Ⅰ 级单位一样直接放进空部署槽，消耗 1 点行动点；装置计入其它单位，其它隐匿单位不计入',
  directDeployIfNotSoleHighest: '不具有己方唯一最高等级（己方场上存在当前等级不小于它的其它单位或装置）时，可以像 Ⅰ 级单位一样直接放进空部署槽，消耗 1 点行动点',
  inherent: '每回合可以手动发动 1 次（消耗与效果见卡面）',
  immediateExtra: '任何效果使其立即攻击时，那次立即攻击额外多进行 1 次（共 2 次），不消耗行动点与攻击次数',
  block: '免疫下一次受到的伤害（任意来源，伤害为 0 也消耗）；不可叠加，跟牌跨区域保留，离场后恢复可用'
};

const cards = {
  /* ================= 魔法少女小圆 ================= */

  u_mad_1: {
    id: 'u_mad_1', name: '丘比', type: 'unit', level: 1,
    atk: 0, hp: 20, dur: 3,
    effects: { onGrave: [{ op: 'draw', value: 1 }, { op: 'healPlayer', value: 1 }] },
    text: '进入阵亡区时：抽 1 张牌，生命 +1。'
  },
  u_mad_2: {
    id: 'u_mad_2', name: '美树沙耶香', type: 'unit', level: 2,
    atk: 20, hp: 30, dur: 3,
    effects: { onTurnStart: [{ op: 'repairChoice', fallbackHeal: 1 }] },
    text: '回合开始时：修复 1 个单位，否则生命 +1。'
  },
  u_mad_3: {
    id: 'u_mad_3', name: '佐仓杏子', type: 'unit', level: 2,
    atk: 40, hp: 35, dur: 3,
    effects: {
      onUpgradeMaterial: [{
        op: 'discardFiltered',
        value: 1,
        filter: { type: 'unit', minLevel: 2 },
        reason: '佐仓杏子：弃 1 张等级不小于Ⅱ的单位'
      }]
    },
    text: '升变时：弃 1 张等级不小于Ⅱ的单位。'
  },
  u_mad_4: {
    id: 'u_mad_4', name: '巴麻美', type: 'unit', level: 3,
    atk: 50, hp: 30, dur: 3, kw: { double: true, immediateExtra: true },
    text: '可攻击 2 次；任何效果使其立即攻击时，那次立即攻击额外多进行 1 次。'
  },
  u_mad_5: {
    id: 'u_mad_5', name: '晓美焰', type: 'unit', level: 4,
    atk: 40, hp: 40, dur: 3,
    effects: {
      onDiscard: [{
        op: 'permBuff',
        mode: 'levelAtLeast',
        level: 4,
        atk: 5,
        hp: 5,
        then: [{ op: 'draw', value: 4, cond: { ownFieldBaseLevelAtkAtLeast: { level: 5, atk: 120 } } }]
      }]
    },
    text: '进入弃牌区时：己方等级不小于Ⅳ的单位永久 +5/+5；然后若Ⅴ攻击力不小于 120，抽 4 张牌。'
  },
  u_mad_6: {
    id: 'u_mad_6', name: '鹿目圆', type: 'unit', level: 5,
    atk: 60, hp: 60, dur: 3,
    aura: [{ scope: 'ownFieldBaseLevelAtLeast', level: 2, includeSelf: true, dieToDiscard: true }],
    text: '在场时：己方等级不小于Ⅱ级的单位阵亡时进入弃牌区。'
  },
  c_mad_1: {
    id: 'c_mad_1', name: '魔女之夜', type: 'command', cost: 3,
    effects: [{ op: 'clearFieldDraw' }],
    text: '将场上所有单位加入弃牌区，双方抽等量的牌。'
  },
  c_mad_2: {
    id: 'c_mad_2', name: '奇迹与魔法', type: 'command', cost: 2,
    effects: [{ op: 'miracleMagic' }],
    text: '将 1 张手牌加入墓地，从墓地中选 1 张单位，使其同等级单位永久 +10+10。'
  },
  c_mad_3: {
    id: 'c_mad_3', name: '碎裂', type: 'command', cost: 1, target: 'allyUnit',
    effects: [
      { op: 'immediateAttack', target: 'chosen' },
      { op: 'markNoUpgrade', target: 'chosen', keepDead: true },
      { op: 'markDoomed', target: 'chosen', keepDead: true },
      { op: 'healPlayerByLevel', target: 'chosen', keepDead: true }
    ],
    text: '使己方场上 1 张单位立即攻击 1 次，无法升变，回合结束阵亡。获得相当于其等级的生命。'
  },

  /* ================= 海贼王 ================= */

  u_op_1: {
    id: 'u_op_1', name: '新人', type: 'unit', level: 1,
    atk: 15, hp: 15, dur: 3, kw: { equip: true, equipMinLevel: 2, equipAnySide: true },
    text: '在场时，可装备攻击和血量于等级不小于Ⅱ的单位'
  },
  u_op_2: {
    id: 'u_op_2', name: '超新星', type: 'unit', level: 2,
    atk: 25, hp: 25, dur: 3,
    specialUpgrade: { level: 4, cost: 1 },
    inheritEquipOnUpgrade: true,
    text: '可消耗1点行动点升变为Ⅳ。升变时，继承装备'
  },
  u_op_3: {
    id: 'u_op_3', name: '王下七武海', type: 'unit', level: 3,
    atk: 50, hp: 50, dur: 3, kw: { inherent: true }, inherentCost: 1,
    effects: { onActivate: [{ op: 'durPlus', value: 1, target: 'self' }, { op: 'draw', value: 1 }] },
    text: '固有：消耗1点行动点恢复1点耐久，抽1张牌'
  },
  u_op_4: {
    id: 'u_op_4', name: '皇副', type: 'unit', level: 4,
    atk: 60, hp: 60, dur: 3,
    aura: [{
      scope: 'allAllyWithDevices', atk: 15, hp: 15,
      perQualifying: { minLevel: 3, excludeSelf: true, includeDevices: true }
    }],
    text: '己方场上每有1张其它等级不小于Ⅲ的单位，己方全体+15+15'
  },
  u_op_5: {
    id: 'u_op_5', name: '四皇', type: 'unit', level: 5,
    atk: 80, hp: 80, dur: 3, kw: { immuneCmd: true },
    effects: { onDeploy: [{ op: 'stunAllAtMost', maxLevel: 2, value: 2 }] },
    text: '部署时，眩晕所有等级不大于Ⅱ的单位2回合。不受敌方指令影响'
  },
  c_op_1: {
    id: 'c_op_1', name: '见闻色', type: 'command', cost: 1, target: 'allyUnit', deviceTargets: true,
    effects: [
      { op: 'grantBlock', target: 'chosen' },
      { op: 'inspectEnemyHandBottom' }
    ],
    text: '使场上一张己方单位获得格挡。查看敌方手牌，将其中1张加入其牌库底。'
  },
  c_op_2: {
    id: 'c_op_2', name: '武装色', type: 'command', cost: 2, target: 'unit', deviceTargets: true,
    effects: [
      { op: 'buffPct', atkPct: 50, hpPct: 50, target: 'chosen' },
      { op: 'durPlus', value: 1, target: 'chosen' },
      { op: 'draw', value: 1 }
    ],
    text: '使一个单位+50%+50%，耐久+1，抽1张牌'
  },
  c_op_3: {
    id: 'c_op_3', name: '霸王色', type: 'command', cost: 3,
    costMinusIf: { level: 5, minus: 1 },
    effects: [{ op: 'stunEnemyAll', value: 2 }],
    text: '眩晕所有敌方单位2回合。若Ⅴ在场，-1消耗。'
  },

  /* ================= 孤独摇滚 ================= */

  u_boc_1: {
    id: 'u_boc_1', name: '伊地知星歌', type: 'unit', level: 1,
    atk: 20, hp: 20, dur: 3,
    effects: {
      onDeploy: [
        { op: 'draw', value: 1 },
        { op: 'draw', value: 1, cond: { hasLevelAtLeast: 4 } }
      ]
    },
    text: '部署时，抽1张牌，若己方场上存在等级不小于Ⅳ的单位，再抽1张。'
  },
  u_boc_2: {
    id: 'u_boc_2', name: '山田凉', type: 'unit', level: 2,
    atk: 15, hp: 25, dur: 3, kw: { directDeployIfSole: true },
    aura: [{ scope: 'selfIfSole', atk: 15, hp: 15 }],
    text: '若是唯一己方单位，+15+15，可直接部署。'
  },
  u_boc_3: {
    id: 'u_boc_3', name: '广井菊里', type: 'unit', level: 2,
    atk: 25, hp: 15, dur: 3, kw: { flash: true }, flashSelfStun: true,
    text: '闪击，并眩晕自身。'
  },
  u_boc_4: {
    id: 'u_boc_4', name: '喜多郁代', type: 'unit', level: 3,
    atk: 30, hp: 30, dur: 2, kw: { swift: true },
    text: '迅速，耐久2。'
  },
  u_boc_5: {
    id: 'u_boc_5', name: '伊地知虹夏', type: 'unit', level: 4,
    atk: 45, hp: 45, dur: 3,
    effects: { onDeploy: [{ op: 'suppressChosen' }] },
    text: '部署时，压制1张单位，若其血量更低，再压制1张。'
  },
  u_boc_6: {
    id: 'u_boc_6', name: '后藤一里', type: 'unit', level: 5,
    atk: 30, hp: 30, dur: 3,
    aura: [
      { scope: 'selfIfSole', atk: 50, hp: 50 },
      { scope: 'self', cond: { notSole: true }, selfKw: { stealth: true } }
    ],
    text: '若是唯一己方单位，+50+50，否则隐匿。'
  },
  c_boc_1: {
    id: 'c_boc_1', name: '阴暗地爬行', type: 'command', cost: 1, target: 'unit', deviceTargets: true,
    effects: [{ op: 'suppress', value: 1, target: 'chosen' }, { op: 'draw', value: 2 }],
    text: '压制一张单位，抽2张牌。'
  },
  c_boc_2: {
    id: 'c_boc_2', name: '贝斯笑话', type: 'command', cost: 0,
    effects: [{ op: 'freeLevel2' }],
    text: 'Ⅱ级单位部署和攻击不消耗行动点，直到回合结束。'
  },
  c_boc_3: {
    id: 'c_boc_3', name: '下北泽的暑假', type: 'command', cost: 3,
    effects: [
      { op: 'suppressAllHighest' },
      { op: 'soleAll' },
      { op: 'nextTurnAp', value: 3 }
    ],
    text: '完全压制所有等级最高的单位，下个回合开始时，获得3点行动点。所有单位视为唯一单位，直到下回合结束。'
  },

  /* ================= 结城友奈是勇者 ================= */

  u_yuyu_1: {
    id: 'u_yuyu_1', name: '犬吠埼树', type: 'unit', level: 1,
    atk: 0, hp: 25, dur: 3,
    aura: [{ scope: 'ownFieldBaseLevelAtLeast', level: 2, includeSelf: true, atk: 5, hp: 5, grantKw: { unsuppressible: true } }],
    text: '光环：己方等级不小于Ⅱ的单位 +5/+5，无法被压制。'
  },
  u_yuyu_2: {
    id: 'u_yuyu_2', name: '犬吠埼风', type: 'unit', level: 2,
    atk: 30, hp: 20, dur: 3,
    effects: {
      onDeploy: [{ op: 'drawThenGravePick', value: 4, cond: { soleHighest: true } }]
    },
    text: '部署时：若具有己方唯一最高等级，抽 4 张牌，将其中 1 张加入墓地。'
  },
  u_yuyu_3: {
    id: 'u_yuyu_3', name: '三好夏凜', type: 'unit', level: 3,
    atk: 20, hp: 20, dur: 3, kw: { swift: true, double: true },
    effects: { onDeploy: [{ op: 'gainAp', value: 1, debt: 1 }] },
    text: '迅速，可攻击 2 次。部署时：获得 1 点行动点，下回合开始时失去 1 点行动点。'
  },
  u_yuyu_4: {
    id: 'u_yuyu_4', name: '东乡美森', type: 'unit', level: 4,
    atk: 80, hp: 50, dur: 3,
    effects: {
      onDeploy: [{ op: 'destroyLowAny', maxLevel: 2, discard: 2 }],
      onDiscard: [{ op: 'permBuff', mode: 'levelAtLeast', level: 4, atk: -10, hp: -10 }]
    },
    text: '部署时：消灭 1 个等级不大于Ⅱ的单位，敌方弃 2 张牌。进入弃牌区时：己方所有等级不小于Ⅳ的单位永久 -10/-10。'
  },
  u_yuyu_5: {
    id: 'u_yuyu_5', name: '结城友奈', type: 'unit', level: 5,
    atk: 50, hp: 60, dur: 3,
    effects: { onDeploy: [{ op: 'banishThenAttack', minLevel: 4 }] },
    text: '部署时：放逐场上 1 张单位，若其等级不小于Ⅳ，立即攻击 1 次。'
  },
  c_yuyu_1: {
    id: 'c_yuyu_1', name: '满开', type: 'command', cost: 0, target: 'allyUnit', deviceTargets: true,
    effects: [
      { op: 'buff', atk: 30, hp: 20, levelAdd: 2, discardPenalty: { atk: -10, hp: -10 }, target: 'chosen' }
    ],
    text: '使己方场上一张单位 +30/+20、等级 +2；该单位进入弃牌区时，同等级单位永久 -10/-10。'
  },
  c_yuyu_2: {
    id: 'c_yuyu_2', name: '毁坏', type: 'command', cost: 1,
    target: 'enemyUnit', deviceTargets: true, optionalTargetIfNone: true,
    effects: [
      { op: 'damagePlayer', value: 2, target: 'selfPlayer' },
      { op: 'discardChoice', value: 2, reason: '毁坏：选择 2 张牌弃掉' },
      { op: 'damageChosenOrFoeLife', value: 80, lifeLoss: 4 }
    ],
    text: '失去 2 点生命，弃 2 张牌，对敌方场上 1 张单位造成 80 点伤害；若没有，敌方失去 4 点生命。'
  },
  c_yuyu_3: {
    id: 'c_yuyu_3', name: '勇者部', type: 'command', cost: 2,
    require: { banishTarget: true },
    effects: [
      { op: 'banishPickCommand', reason: '勇者部：选择要放逐的单位' },
      { op: 'braveRitualDraw', minLevel: 4, draw: 4 },
      { op: 'apDebt', side: 'self', value: 1 }
    ],
    text: '放逐场上 1 张单位。若其等级不小于Ⅳ，抽 4 张牌，使友方场上 1 张单位立即攻击 1 次，无法升变，回合结束阵亡。下回合开始时失去 1 点行动点。'
  },

  /* ================= 学院孤岛 ================= */

  u_gak_1: {
    id: 'u_gak_1', name: '太郎丸', type: 'unit', level: 1,
    atk: 15, hp: 15, dur: 3,
    effects: { onAfterDeploy: [{ op: 'draw', value: 1, cond: { minTotalUnits: 4 } }] },
    text: '部署后：若双方场上单位与装置总数不小于 4，抽 1 张牌。'
  },
  u_gak_2: {
    id: 'u_gak_2', name: '直树美纪', type: 'unit', level: 2,
    atk: 10, hp: 20, dur: 2,
    aura: [{ scope: 'adjacent', atk: 15, hp: 15 }],
    text: '光环：相邻的己方单位 +15/+15（不含自己与装置）；耐久 2。'
  },
  u_gak_3: {
    id: 'u_gak_3', name: '惠飞须泽胡桃', type: 'unit', level: 3,
    atk: 15, hp: 30, dur: 2, kw: { swift: true },
    aura: [{ scope: 'selfPerAdjacent', atk: 15 }],
    text: '迅速；每有 1 个相邻己方单位 +15 攻击；耐久 2。'
  },
  u_gak_4: {
    id: 'u_gak_4', name: '若狭悠里', type: 'unit', level: 4,
    atk: 40, hp: 50, dur: 3,
    aura: [{ scope: 'selfPerAdjacent', defense: 15 }, { scope: 'allAlly', cmdDiscount: true }],
    text: '光环：自身每有 1 个相邻己方单位 +15 防御；己方每回合第 2 张指令少 1 点消耗。'
  },
  u_gak_5: {
    id: 'u_gak_5', name: '丈枪由纪', type: 'unit', level: 5,
    atk: 0, hp: 80, dur: 3,
    aura: [{ scope: 'adjacent', atk: 30, hp: 30 }],
    effects: {
      onTurnStart: [{
        op: 'chooseOneOf', cids: ['t_gak_ci1', 't_gak_ci2', 't_gak_ci3'],
        skip: true, reason: '丈枪由纪：选 1 张“佐仓慈”加入手牌（可跳过）'
      }]
    },
    text: '光环：相邻己方单位 +30/+30；己方回合开始时，从 3 种“佐仓慈”中选 1 张加入手牌（可跳过）。'
  },
  c_gak_1: {
    id: 'c_gak_1', name: '学院生活部', type: 'command', cost: 1, target: 'unit', deviceTargets: true,
    effects: [
      { op: 'buff', atk: 15, hp: 15, target: 'chosen' },
      {
        op: 'chooseOneOf', cids: ['t_gak_ci1', 't_gak_ci2', 't_gak_ci3'],
        skip: true, reason: '学院生活部：选 1 张“佐仓慈”加入手牌（可跳过）'
      }
    ],
    text: '对一个场上单位 +15/+15；从 3 种“佐仓慈”中选 1 张加入手牌（可跳过）。'
  },
  c_gak_2: {
    id: 'c_gak_2', name: '紧急状况应对手册', type: 'command', cost: 2, target: 'unit', deviceTargets: true,
    effects: [{ op: 'bounceAndDiscard', target: 'chosen' }],
    text: '任意 1 个场上单位（含装置）返回其主人手牌，对方弃掉等于它当前等级的牌。'
  },
  c_gak_3: {
    id: 'c_gak_3', name: '毕业', type: 'command', cost: 3,
    effects: [
      { op: 'buff', atk: 30, hp: 30, target: 'allAlliesWithDevices' },
      { op: 'buff', atk: 30, hp: 30, target: 'allAlliesWithDevices', cond: { cmdIndexEq: 2 } }
    ],
    text: '己方部署槽全部单位与己方装置 +30/+30；若这是本回合恰好第 2 张指令，则改为 +60/+60。'
  },
  // 衍生物（不在卡组里，由“丈枪由纪 / 学院生活部”三选一加入手牌）：同名 3 种，各 1 费、一次性
  t_gak_ci1: {
    id: 't_gak_ci1', name: '佐仓慈', type: 'command', cost: 1, target: 'unit', deviceTargets: true,
    token: true, once: true,
    effects: [{ op: 'damage', value: 25, soleValue: 50, target: 'chosen' }],
    text: '对一个单位造成 25 伤害；若其所有者一侧场上只有它一个单位则改为 50 伤害。'
  },
  t_gak_ci2: {
    id: 't_gak_ci2', name: '佐仓慈', type: 'command', cost: 1, target: 'unit', deviceTargets: true,
    token: true, once: true,
    effects: [
      { op: 'buff', atk: 15, hp: 15, target: 'chosen' },
      { op: 'buff', atk: 15, hp: 15, target: 'chosen', cond: { minTotalUnits: 4 } }
    ],
    text: '对一个单位 +15/+15；若双方场上单位与装置总数不小于 4 则改为 +30/+30。'
  },
  t_gak_ci3: {
    id: 't_gak_ci3', name: '佐仓慈', type: 'command', cost: 1,
    token: true, once: true,
    effects: [
      { op: 'healPlayer', value: 1 },
      { op: 'draw', value: 1 },
      { op: 'healPlayer', value: 1, cond: { hasLevelAtLeast: 5 } },
      { op: 'draw', value: 1, cond: { hasLevelAtLeast: 5 } }
    ],
    text: '生命 +1，抽 1 张牌；若己方场上有等级 ≥Ⅴ 的单位或装置，则整段再执行 1 次。'
  }
};

const decks = [
  {
    id: 'madoka', name: '魔法少女小圆', faction: '圆', desc: '阵亡改道与永久成长，靠鹿目圆与晓美焰把阵亡变成资源。',
    units: [['u_mad_1', 12], ['u_mad_2', 3], ['u_mad_3', 3], ['u_mad_4', 3], ['u_mad_5', 2], ['u_mad_6', 1]],
    commands: ['c_mad_1', 'c_mad_2', 'c_mad_3']
  },
  {
    id: 'onepiece', name: '海贼王', faction: '海', desc: '装备叠攻血、超新星直跃Ⅳ，四皇入场群晕。',
    units: [['u_op_1', 12], ['u_op_2', 6], ['u_op_3', 3], ['u_op_4', 2], ['u_op_5', 1]],
    commands: ['c_op_1', 'c_op_2', 'c_op_3']
  },
  {
    id: 'bocchi', name: '孤独摇滚', faction: '音', desc: '唯一单位加成与压制，靠单核站场。',
    units: [['u_boc_1', 6], ['u_boc_2', 4], ['u_boc_3', 4], ['u_boc_4', 5], ['u_boc_5', 4], ['u_boc_6', 1]],
    commands: ['c_boc_1', 'c_boc_2', 'c_boc_3']
  },
  {
    id: 'yuyuyu', name: '结城友奈', faction: '勇', desc: '光环与大身材，靠东乡和友奈压制场面。',
    units: [['u_yuyu_1', 10], ['u_yuyu_2', 6], ['u_yuyu_3', 4], ['u_yuyu_4', 3], ['u_yuyu_5', 1]],
    commands: ['c_yuyu_1', 'c_yuyu_2', 'c_yuyu_3']
  },
  {
    id: 'gakkou', name: '学院孤岛', faction: '学', desc: '相邻光环互相加成，靠站位滚出大场面。',
    units: [['u_gak_1', 10], ['u_gak_2', 6], ['u_gak_3', 4], ['u_gak_4', 3], ['u_gak_5', 1]],
    commands: ['c_gak_1', 'c_gak_2', 'c_gak_3']
  }
];

/* ================= 扩展卡组（用户提供的 19 套） =================
 * 数据在 cards_extra.js：卡面文字、数值、耐久、静态关键词都已录入，
 * 但“部署时 / 亡计 / 装置 / 除外时 / 幻象”等触发机制还没接线，
 * 所以这些卡组带 wip: true，界面上标“实验”。接线方式见 AGENTS.md。
 */
const extra = require('./cards_extra');
const wiring = require('./effects_extra');
Object.assign(cards, extra.cards);

// 给已经接线的实验卡补 effects / aura / kw（数据仍在 cards_extra.js，机制写在这里）
Object.keys(wiring.units).forEach((cid) => {
  const wire = wiring.units[cid];
  const card = cards[cid];
  if (!card) return;
  if (wire.effects) {
    // 单位卡的效果是按触发时机分组的对象；指令卡的效果是数组
    card.effects = Array.isArray(wire.effects)
      ? wire.effects
      : Object.assign({}, card.effects || {}, wire.effects);
  }
  if (wire.aura) card.aura = wire.aura;
  if (wire.kw) card.kw = Object.assign({}, card.kw || {}, wire.kw);
  if (wire.maxUses) card.maxUses = wire.maxUses;
  if (wire.once) card.once = wire.once;
  if (wire.discardEffects) card.discardEffects = wire.discardEffects;
  if (wire.exileEffects) card.exileEffects = wire.exileEffects;
  if (wire.costIf) card.costIf = wire.costIf;
  if (wire.costPerUse) card.costPerUse = wire.costPerUse;
  if (wire.target) card.target = wire.target;
  if (wire.deviceTargets) card.deviceTargets = true;
  if (wire.allowSkipTarget) card.allowSkipTarget = true;
  if (wire.targetMinLevel != null) card.targetMinLevel = wire.targetMinLevel;
  if (wire.require) card.require = wire.require;
  if (wire.inherentCost != null) card.inherentCost = wire.inherentCost;
  if (wire.activateReq) card.activateReq = wire.activateReq;
});

extra.decks.forEach((d) => {
  if (wiring.readyDecks.indexOf(d.id) >= 0) {
    d.wip = false;
    d.desc = String(d.desc || '').replace('【实验】', '');
    d.parts = wiring.deckParts[d.id] || null;
  }
  decks.push(d);
});

module.exports = { cards, decks, KW_TEXT, KW_DESC };
