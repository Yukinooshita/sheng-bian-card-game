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

function shuffle(arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rnd.int(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// 取整（引擎里所有数值都走这个，保证 5 的倍数）
const r5 = (n) => {
  n = Number(n) || 0;
  return Math.round(n / 5) * 5;
};

// 数值上限：没有明确上限的数值统一最高 cfg.maxNumber，未传时默认 995
const DEFAULT_MAX_NUMBER = 995;
const capNum = (n, max) => {
  const limit = max == null ? DEFAULT_MAX_NUMBER : Number(max);
  const v = Number(n);
  return Math.min(limit, Number.isNaN(v) ? 0 : v);
};

// 区域条目助手：弃牌/阵亡/除外/牌库默认仍是 cid 字符串（旧测试与协议不变），
// 带永久格挡标记时放 { cid, block: true }；手牌条目是对象 { cid, uses }，带标记再加 block: true。
const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
const zoneEntry = (cid, block) => (block ? { cid, block: true } : cid);
const handEntry = (cid, block) => (block ? { cid, uses: 0, block: true } : { cid, uses: 0 });

module.exports = { CARDS, DECKS: DB.decks, KW_TEXT: DB.KW_TEXT, otherOf, fail, shuffle, r5, capNum, cidOf, zoneEntry, handEntry };
