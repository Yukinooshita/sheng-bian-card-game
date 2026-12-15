'use strict';
/**
 * engine/shared.js — 引擎各模块共用的小工具（无状态）
 * 放在这里是为了避免每个 game/* 都复制一份。
 */
const DB = require('./cards');
const CARDS = DB.cards;

const otherOf = (pid) => (pid === 'P1' ? 'P2' : 'P1');

// 玩家能看懂的错误：抛出后不会被“结算异常”包装，也不会扣掉行动点
const fail = (msg) => {
  const e = new Error(msg);
  e.userFacing = true;
  throw e;
};

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 取整（引擎里所有数值都走这个，保证 5 的倍数）
const r5 = (n) => {
  n = Number(n) || 0;
  return Math.round(n / 5) * 5;
};

module.exports = { CARDS, DECKS: DB.decks, KW_TEXT: DB.KW_TEXT, otherOf, fail, shuffle, r5 };
