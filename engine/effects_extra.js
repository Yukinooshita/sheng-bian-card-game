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
 *  第二批候选：黑岩射手、寒蝉、轻音、摇曳百合……（见 docs/仓库地图.md 第 6 节）
 * ============================================================
 */

// 每个卡组一个文件（engine/wiring/*），这里只做合并，避免又长成一千行
const units = Object.assign(
  {},
  require('./wiring/kessoku'),
  require('./wiring/mayfly'),
  require('./wiring/another'),
  require('./wiring/blackrock'),
  require('./wiring/higurashi'),
  require('./wiring/keion'),
  require('./wiring/gqux'),
  require('./wiring/blacksouls2'),
  require('./wiring/starter'),
  require('./wiring/anohana'),
  require('./wiring/haruhi'),
  require('./wiring/blackbullet'),
  require('./wiring/noesis'),
  require('./wiring/shoujoend'),
  require('./wiring/yuruyuri'),
  require('./wiring/charlotte'),
  require('./wiring/chuunibyou'),
  require('./wiring/littlebusters'),
  require('./wiring/revuestar')
);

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
  blackrock: ['弃牌联动（弃掉时）', '遏制与完全遏制', '击杀触发', '手牌成长', '抽牌封锁', 'Ⅵ 级升变'],
  higurashi: ['御灶神', '受伤触发', '洗牌库成长', '结束回合'],
  keion: ['部署联动', '不占部署槽', '条件迅速', '延迟加成', '结束回合'],
  gqux: ['装置（不占槽/不攻击）', '装置装备', '耐久损耗', '条件关键词', '结束回合'],
  blacksouls2: ['装置（不占槽/不攻击）', '耐久损耗触发', '召回装置', '装置伤害加成'],
  starter: ['白板升变', '返回/伤害指令', '限制解除（不占槽/额外AP）'],
  anohana: ['修复联动', '亡计', '装置', '受伤触发', '己方伤害免疫'],
  haruhi: ['隐匿', '相邻加成', '亡计', '召回', '立即触发效果', '漫无止境的八月'],
  blackbullet: ['异名（近似）', '凋亡', '放逐', '阵亡成长'],
  noesis: ['人偶装置', '进入墓地触发', '弃手牌加伤', '亡计'],
  shoujoend: ['亡计', '行动点压制', '耐久削减', '弃牌区→墓地'],
  yuruyuri: ['返回手牌', '返回牌库顶', '被返回成长', '禁止抽牌'],
  charlotte: ['弃牌触发', '手牌数条件', '放逐', '复制装置'],
  chuunibyou: ['除外区', '妄想', '除外双倍', '0 费指令双倍'],
  littlebusters: ['装备', '消逝', '幻象', '弃牌区洗回'],
  revuestar: ['冲击', '异名（近似）', '返回/行动点', '眩晕/压制']
};

module.exports = { units, readyDecks, deckParts };
