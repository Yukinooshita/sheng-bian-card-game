'use strict';
/**
 * engine/wiring/haruhi.js — 凉宫春日的忧郁（SOS 团）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 古河：隐匿；进墓地弃 1，己方回合再 +1 AP
  x_haruhi_1: {
    effects: {
      onGrave: [
        { op: 'discardRandom', value: 1 },
        { op: 'gainAp', value: 1, cond: { ownTurn: true } }
      ]
    }
  },
  // 朝比奈实久瑠：部署时相邻 +15/+15（入场前没有落点，改到入场后触发）
  x_haruhi_2: { effects: { onAfterDeploy: [{ op: 'buff', atk: 15, hp: 15, target: 'sourceAdjacent' }] } },
  // 刀锋女王：击杀抽 2
  x_haruhi_3: { effects: { onKill: [{ op: 'draw', value: 2 }] } },
  // 阿虚：固有（每回合手动 1 次，0 费）消灭 1 张己方单位，召回实玖瑠/刀锋女王，抽 1
  x_haruhi_4: {
    kw: { inherent: true },
    activateReq: 'otherAlly',
    effects: {
      onActivate: [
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
};
