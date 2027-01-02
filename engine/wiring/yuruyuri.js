'use strict';
/**
 * engine/wiring/yuruyuri.js — 摇曳百合（娱乐部）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
module.exports = {

  // 池田千岁：敌方单位返回时改为回牌库顶（改道判定在 units.js:bounceUnit，按被返回单位的对手场上是否有千岁）
  x_yuruyuri_1: { kw: { bounceToDeck: true } },
  // 吉川千夏：离场时按离场前槽位使左右紧邻己方单位 +10/+10（sourceAdjacent 取 ctx.slot），再抽 1
  x_yuruyuri_2: {
    effects: { onLeaveField: [
      { op: 'buff', atk: 10, hp: 10, target: 'sourceAdjacent' },
      { op: 'draw', value: 1 }
    ] }
  },
  // 岁纳京子：部署时手选返回 1 张 ≤Ⅱ 的单位或装置；选己方 +10/+10 并获闪击（持续到离场）
  x_yuruyuri_3: {
    effects: { onDeploy: [{ op: 'bounceAuto', maxLevel: 2, allyAtk: 10, allyHp: 10, allyFlash: true }] }
  },
  // 杉浦绫乃：双方每有 1 张被返回，手牌中 +10/+10；离场敌方返回 1 张手牌
  x_yuruyuri_4: {
    kw: { handBuffOnReturn: 10 },
    effects: { onLeaveField: [{ op: 'bounceEnemyHand' }] }
  },
  // 船见结衣：部署时手选返回 1 张单位或装置；选己方 +35/+35 并抽 2（持续到离场）
  x_yuruyuri_5: {
    effects: { onDeploy: [{ op: 'bounceAuto', allyAtk: 35, allyHp: 35, draw: 2 }] }
  },
  // 赤座灯里：每击杀 1 张单位，敌方返回 1 张手牌（手选、进其牌库顶）
  x_yuruyuri_6: { effects: { onKill: [{ op: 'bounceEnemyOne' }] } },
  // 阿卡林！：返回 2 张敌方；己方没有单位时抽 2
  x_yuruyuri_c1: { effects: [{ op: 'bounceEnemyOrDraw', value: 2 }] },
  // 大混战！：返回所有 ≤Ⅲ 的单位，每返回 1 张给 1 张单位 +10/+10
  x_yuruyuri_c2: { effects: [{ op: 'bounceAllAtMost', maxLevel: 3, buff: 10 }] },
  // 娱乐部！：返回 1 张单位，敌方下 2 回合无法抽牌
  x_yuruyuri_c3: { effects: [{ op: 'bounceAndBlockDraw', value: 2 }] },
};
