'use strict';
/**
 * engine/wiring/higurashi.js — 寒蝉鸣泣之时（雏见泽）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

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
      onDiscarded: [{ op: 'draw', value: 1 }]
    }
  },
  // 园崎魅音：部署时把 1 张御灶神放进敌方弃牌区；阵亡时把 1 张诗音放进自己弃牌区
  x_higurashi_3: {
    effects: {
      onDeploy: [{ op: 'addCard', cid: 'x_higurashi_ct1', to: 'discard', side: 'foe' }],
      onDie: [{ op: 'addCard', cid: 'x_higurashi_6', to: 'discard' }]
    }
  },
  // 前原圭一：己方洗牌库或失去生命时永久 +5/+5；弃掉时生命 +1
  x_higurashi_4: {
    effects: {
      onShuffle: [{ op: 'buff', atk: 5, hp: 5, target: 'self', carry: true }],
      onLoseLife: [{ op: 'buff', atk: 5, hp: 5, target: 'self', carry: true }],
      onDiscarded: [{ op: 'healPlayer', value: 1 }]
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
      onDie: [{ op: 'shuffleCardIn', cid: 'x_higurashi_3' }]
    }
  },
  // 一切都会结束：生命 +2，双方各拿 2 张御灶神，弃 2 张
  x_higurashi_c1: {
    effects: [
      { op: 'healPlayer', value: 2 },
      { op: 'addCard', cid: 'x_higurashi_ct1', to: 'hand', side: 'both', value: 2 },
      { op: 'discardBoth', value: 2 }
    ]
  },
  // 惩罚：双方单位/装置手选目标（可跳过）；50 伤害并压制部署槽目标左右相邻单位
  x_higurashi_c2: {
    target: 'unit',
    deviceTargets: true,
    allowSkipTarget: true,
    effects: [{ op: 'damageAndSuppressAdjacent', value: 50, target: 'chosen' }]
  },
  // 雏见泽症候群：双方弃掉所有御灶神并结算，然后结束回合
  x_higurashi_c3: {
    effects: [{ op: 'feast', cid: 'x_higurashi_ct1', value: 20, endTurn: true }]
  },
  // 御灶神：一次性；抽 1、弃 1（真人自选），然后失去 1 生命或对己方单位/装置 20 伤害（没有候选则失 1 命）
  x_higurashi_ct1: {
    once: true,
    effects: [
      { op: 'draw', value: 1 },
      { op: 'discardChoice', value: 1, reason: '御灶神：选择 1 张手牌弃掉' },
      { op: 'damageOrLoseLife', value: 20 }
    ],
    discardEffects: [{ op: 'addCard', cid: 'x_higurashi_ct1', to: 'discard' }]
  },
};
