'use strict';
/**
 * engine/rng.js — 可复现的随机源
 *
 * 为什么不用 Math.random：
 *   引擎里所有“随机”（洗牌、先手、随机目标、随机弃牌）都要能从战报重放，
 *   一旦用了 Math.random，同一份战报重放两次结果就不同，sim 报错也没法复现。
 *
 * 用法：
 *   const RNG = require('./rng');
 *   const rng = RNG.create(seed);
 *   rng.next()             // [0, 1)
 *   rng.int(n)             // [0, n) 的整数；n <= 0 时返回 0
 *   rng.pick(list)         // 随机取一个；空数组返回 undefined
 *   rng.shuffle(list)      // 原地洗牌
 *   rng.state() / rng.restore(v)   // 进快照，结算异常回滚时连随机状态一起回滚
 */

// 把任意 seed 搅成一个非零的 32 位整数；0 会让 xorshift 卡死，所以兜底。
function normalize(seed) {
  let s = Number(seed);
  if (!isFinite(s)) s = 0x9e3779b9;
  s = Math.floor(Math.abs(s)) >>> 0;
  s ^= s >>> 16;
  s = Math.imul(s, 0x7feb352d) >>> 0;
  s ^= s >>> 15;
  s = Math.imul(s, 0x846ca68b) >>> 0;
  s ^= s >>> 16;
  return (s >>> 0) || 0x9e3779b9;
}

function step(value) {
  let x = value >>> 0;
  x ^= x << 13;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

function create(seed) {
  const base = normalize(seed);
  let state = base;

  const api = {
    seed: base,

    state() { return state; },

    restore(value) {
      state = (Number(value) >>> 0) || 0x9e3779b9;
    },

    next() {
      state = step(state);
      return state / 4294967296;
    },

    int(n) {
      const size = Math.floor(Number(n));
      if (!(size > 0)) return 0;
      return Math.floor(api.next() * size);
    },

    pick(list) {
      if (!list || list.length === 0) return undefined;
      return list[api.int(list.length)];
    },

    shuffle(list) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = api.int(i + 1);
        const tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      }
      return list;
    }
  };

  return api;
}

module.exports = { create, step, normalize };
