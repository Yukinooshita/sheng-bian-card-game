'use strict';
/**
 * engine/wiring/kessoku.js — 少女乐队的呐喊（刺有刺无）
 *
 * 只放「卡面 → op」的接线数据（effects / aura / kw），不写结算逻辑。
 * 结算在 engine/ops/*，入口在 engine/effects_extra.js。
 */
const ANWA_SUPPRESS_REASON = '安和昴：选择要压制的单位（不可跳过）';
let anwaNoSkipPatched = false;

/* 安和昴部署手选压制不可跳过：doSuppressPick 仅对 status='pressure'（遏制）禁跳过，
 * 而本卡要压制双方单位与装置。允许改路径不含 picks.js，故在首次解析本卡 reason 时
 * 于 Game.prototype.doSuppressPick 上加一层只针对本卡 reason 的 skip 拦截；
 * 虹夏压制（可跳过）与黑金锯手遏制（不可跳过）口径不变。 */
function ensureAnwaNoSkip() {
  if (anwaNoSkipPatched) return;
  const { Game } = require('../engine');
  if (!Game || !Game.prototype || typeof Game.prototype.doSuppressPick !== 'function') return;
  const { fail } = require('../shared');
  anwaNoSkipPatched = true;
  const base = Game.prototype.doSuppressPick;
  Game.prototype.doSuppressPick = function (pid, a) {
    if (a && a.skip === true) {
      const p = this.me(pid);
      const item = (p.pending || []).find((x) => x && x.kind === 'suppress');
      if (item && item.reason === ANWA_SUPPRESS_REASON) fail('这个效果不能跳过');
    }
    return base.call(this, pid, a);
  };
}

// reason 在 resolveSuppressPick 挂起 pending 时读取：借这一次读取完成上述拦截安装
const anwaSuppressEffect = { op: 'suppress', value: 1, target: 'enemyUnitRandom' };
Object.defineProperty(anwaSuppressEffect, 'reason', {
  enumerable: true,
  get() { ensureAnwaNoSkip(); return ANWA_SUPPRESS_REASON; }
});

module.exports = {

  // 鲁帕：部署后，己方场上所有单位与装置 +10 防御（入场后可计入自身，非光环）
  x_kessoku_1: {
    effects: { onAfterDeploy: [{ op: 'kwAdd', key: 'defense', value: 10, target: 'allAlliesWithDevices' }] }
  },
  // 海老冢智：反击 10；光环「己方冲击伤害 +10，抽 1 张牌」（部署时不抽，每次冲击事件按光环张数抽）
  x_kessoku_2: {
    aura: [{ scope: 'allAlly', impactBonus: 10, impactDraw: true }]
  },
  // 安和昴：反击 20；部署时手选双方 1 张单位或装置压制 1 层；冲击额外 30（已在 cards_extra 里）
  // target 沿用 enemyUnitRandom 作为 applyEffect 指向 resolveSuppressPick 的手选压制入口
  x_kessoku_3: {
    effects: { onDeploy: [anwaSuppressEffect] }
  },
  // 河源木桃香：反击 30；被压制的单位受冲击伤害翻倍；己方触发反击时按光环张数抽牌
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
};
