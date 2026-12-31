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

// 随机抽取：先确定性洗牌，再从顶顺序取 n 张（结果按取出顺序排列）
function shuffleThenTake(arr, n, rnd) {
  const pool = shuffle(arr.slice(), rnd);
  const take = Math.max(0, Math.min(Number(n) || 0, pool.length));
  return pool.splice(pool.length - take, take).reverse();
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
// 带永久格挡/随牌永久加成标记时才放对象；手牌条目是对象 { cid, uses }，再按需附加 block/permAtk/permHp。
const cidOf = (x) => (x && typeof x === 'object' ? (x.cid != null ? x.cid : x.cardId) : x);
const carryOf = (x) => {
  const out = {};
  if (!x || typeof x !== 'object') return out;
  const atk = Number(x.permAtk) || 0;
  const hp = Number(x.permHp) || 0;
  if (atk) out.permAtk = atk;
  if (hp) out.permHp = hp;
  return out;
};
const entryBlock = (x, block) => (block != null ? !!block : !!(x && typeof x === 'object' && (x.block || x.blockGranted)));
const zoneEntry = (x, block) => {
  const cid = cidOf(x);
  const blk = entryBlock(x, block);
  const carry = carryOf(x);
  if (!blk && !carry.permAtk && !carry.permHp) return cid;
  const out = { cid };
  if (blk) out.block = true;
  return Object.assign(out, carry);
};
// 跨区保留装置与固有关键词：装置或相对卡面有改动的关键词需随实体携带
const kwCarry = (x) => {
  if (!x || typeof x !== 'object' || !x.kw) return null;
  const kw = x.kw, defKw = (CARDS[cidOf(x)] && CARDS[cidOf(x)].kw) || {};
  if (kw.device) return Object.assign({}, kw);
  const keys = new Set([...Object.keys(kw), ...Object.keys(defKw)]);
  for (const k of keys) if (kw[k] !== defKw[k]) return Object.assign({}, kw);
  return null;
};
const zoneEntryWithKw = (x, block) => {
  const kw = kwCarry(x), base = zoneEntry(x, block);
  if (!kw) return base;
  return Object.assign(typeof base === 'object' ? base : { cid: base }, { kw });
};
const handEntry = (x, block) => {
  const cid = cidOf(x);
  const out = { cid, uses: 0 };
  if (entryBlock(x, block)) out.block = true;
  const kw = kwCarry(x);
  if (kw) out.kw = kw;
  return Object.assign(out, carryOf(x));
};

module.exports = { CARDS, DECKS: DB.decks, KW_TEXT: DB.KW_TEXT, otherOf, fail, shuffle, shuffleThenTake, r5, capNum, cidOf, carryOf, zoneEntry, zoneEntryWithKw, handEntry };
