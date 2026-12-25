'use strict';
/**
 * 测试夹具：已下线的「炎 / 森 / 影」卡面数据。
 * 这三套卡组与 28 张卡已从正式卡池删除；测试里仍把它们当通用垫场卡使用，
 * 因此仅在测试进程内注入 engine/cards 的 cards 对象，不进入正式卡池与卡表。
 */
const DB = require('../engine/cards');

const legacyCards = {
  u_yan_1: {
    id: 'u_yan_1', name: '焰苗', type: 'unit', level: 1,
    atk: 5, hp: 5, dur: 3, kw: { swift: true },
    text: '迅速：部署当回合可以攻击敌方单位（不能攻击玩家）。'
  },
  u_yan_2: {
    id: 'u_yan_2', name: '火舌兵', type: 'unit', level: 1,
    atk: 10, hp: 5, dur: 3, kw: { impact: true },
    effects: { onAttack: [{ op: 'damage', value: 5, target: 'attackTarget' }] },
    text: '冲击：第一次攻击时，对目标额外造成 5 伤害。'
  },
  u_yan_3: {
    id: 'u_yan_3', name: '灰烬壁垒', type: 'unit', level: 1,
    atk: 0, hp: 10, dur: 3, kw: { defense: 5 },
    text: '防御 5。'
  },
  u_yan_4: {
    id: 'u_yan_4', name: '燃火术士', type: 'unit', level: 2,
    atk: 10, hp: 5, dur: 3,
    effects: { onDeploy: [{ op: 'damagePlayer', value: 1, target: 'enemyPlayer' }] },
    text: '部署时：敌方玩家失去 1 点生命。'
  },
  u_yan_5: {
    id: 'u_yan_5', name: '烈焰先锋', type: 'unit', level: 3,
    atk: 15, hp: 10, dur: 3, kw: { cleave: true },
    text: '群攻：攻击时对敌方每个单位造成等同攻击力的伤害。'
  },
  u_yan_6: {
    id: 'u_yan_6', name: '熔岩巨兽', type: 'unit', level: 4,
    atk: 20, hp: 25, dur: 3, kw: { impact: true },
    effects: { onAttack: [{ op: 'damage', value: 10, target: 'attackTarget' }] },
    text: '冲击：第一次攻击时，对目标额外造成 10 伤害。'
  },
  u_yan_7: {
    id: 'u_yan_7', name: '炎狱之主', type: 'unit', level: 5,
    atk: 30, hp: 40, dur: 3,
    effects: { onDeath: [{ op: 'damage', value: 10, target: 'allEnemyUnits' }] },
    text: '亡计：在阵亡区时可发动 —— 对敌方全体造成 10 伤害，然后除外。'
  },
  u_sen_3: {
    id: 'u_sen_3', name: '铁木卫士', type: 'unit', level: 2,
    atk: 5, hp: 20, dur: 3, kw: { defense: 5 },
    text: '防御 5。'
  },
  u_sen_4: {
    id: 'u_sen_4', name: '荆棘兽', type: 'unit', level: 3,
    atk: 10, hp: 20, dur: 3, kw: { counter: 5 },
    text: '反击 5：被攻击时，攻击者受到 5 伤害。'
  },
  u_ying_1: {
    id: 'u_ying_1', name: '影刺', type: 'unit', level: 1,
    atk: 10, hp: 5, dur: 3, kw: { stealth: true },
    text: '隐匿：己方场上还有别的非隐匿单位时，无法被攻击。'
  },
  c_yan_1: {
    id: 'c_yan_1', name: '烈焰弹', type: 'command', cost: 2, target: 'enemyUnit',
    effects: [{ op: 'damage', value: 15, target: 'chosen' }],
    text: '对一个敌方单位造成 15 伤害。'
  },
  c_yan_2: {
    id: 'c_yan_2', name: '突袭令', type: 'command', cost: 1, target: 'allyUnit',
    effects: [{ op: 'ready', target: 'chosen' }],
    text: '解除一个己方单位的“已行动”，使其本回合可再次攻击。'
  },
  c_yan_3: {
    id: 'c_yan_3', name: '燃尽', type: 'command', cost: 1,
    effects: [
      { op: 'damagePlayer', value: 2, target: 'enemyPlayer' },
      { op: 'draw', value: 1 }
    ],
    text: '敌方玩家失去 2 点生命，你抽 1 张牌。'
  },
  c_sen_1: {
    id: 'c_sen_1', name: '生长', type: 'command', cost: 2, target: 'allyUnit',
    effects: [{ op: 'buff', atk: 5, hp: 10, level: 0, target: 'chosen' }],
    text: '一个己方单位 +5 攻击、+10 血量。'
  }
};

function inject(ids) {
  const list = ids || Object.keys(legacyCards);
  list.forEach((cid) => {
    if (!DB.cards[cid]) DB.cards[cid] = legacyCards[cid];
  });
}

module.exports = { legacyCards, inject };
