'use strict';
/**
 * engine/record.js — 按记录重放一局
 *
 * 用法：
 *   const { replay } = require('./engine/engine');
 *   const g = replay(record);          // record 来自 game.record()
 *   g.fingerprint() === record.fingerprint   // 重放是否真的一致
 *
 * 约定：record 必须是纯 JSON（能存数据库、能进日志），所以这里不接受函数或对象引用。
 * 任何一步 action 被拒绝都会抛错，并带上步号与引擎给的错误原因，方便定位是哪一步开始偏的。
 */
const { decks } = require('./cards');

function findDeck(id) {
  const hit = decks.find((d) => d.id === id);
  if (!hit) throw new Error('记录里的卡组不存在：' + id);
  return hit;
}

function replay(Game, record) {
  if (!record || typeof record !== 'object') throw new Error('回放记录为空');
  if (!Array.isArray(record.actions)) throw new Error('回放记录缺少 actions 数组');

  const game = new Game({
    p1: record.p1,
    p2: record.p2,
    deckP1: findDeck(record.deckP1),
    deckP2: findDeck(record.deckP2),
    seed: record.seed,
    config: record.config
  });

  record.actions.forEach((item, i) => {
    const result = game.action(item.pid, item.action);
    if (!result || !result.ok) {
      const why = (result && result.error) || '未知错误';
      throw new Error(`回放到第 ${i + 1} 步失败（${item.pid} ${item.action && item.action.type}）：${why}`);
    }
  });

  return game;
}

module.exports = { replay };
