'use strict';
/**
 * engine/game/record.js — 对局记录：只存“种子 + 卡组 + 动作序列”
 *
 * 为什么不在记录里存状态快照：
 *   快照体积随单位、装备、buff 增长，一局 40 回合能到几百 KB；
 *   而种子 + 动作序列只要几 KB，重放时按同一串 action 再跑一遍就能得到同一状态
 *   （前提是随机都走 engine/rng.js、快照/回滚也回滚随机状态）。
 *
 * 悔棋、回放、断线重连都走这一份记录：
 *   悔棋   = 重放到第 N 步；
 *   回放   = 每步之后读一次状态；
 *   重连   = 重放到最后一步。
 *
 * 这个文件只负责“取记录”，重放在 engine/record.js。
 */
module.exports = {

  record() {
    // 动作对象可能被调用方复用，深拷贝一份，避免记录被后续操作改掉
    const actions = JSON.parse(JSON.stringify(this.history || []));
    return {
      seed: this.seed,
      p1: this.players.P1.name,
      p2: this.players.P2.name,
      deckP1: this.players.P1.deckId,
      deckP2: this.players.P2.deckId,
      config: JSON.parse(JSON.stringify(this.cfg)),
      actions,
      fingerprint: this.fingerprint(),
      winner: this.winner,
      turns: this.turn
    };
  }
};
