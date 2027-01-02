'use strict';
/**
 * ============================================================
 *  规则引擎（服务端权威）— 装配层
 * ============================================================
 *  这个文件只做两件事：
 *    1. 定义 Game 的构造函数（对局的内存结构）
 *    2. 把 engine/game/*.js 里的方法装到 Game.prototype 上
 *
 *  规则实现请去对应模块改，别再往这个文件里堆逻辑：
 *    game/core.js      状态与单位结构
 *    game/recalc.js    永久账本 / 光环重算
 *    game/cards.js     抽牌、弃牌、pending 队列
 *    game/combat.js    伤害、攻击、阵亡
 *    game/units.js     进场离场、修复、返回、除外
 *    game/device.js    装置
 *    game/deploy.js    部署 / 升变 / 装备
 *    game/turn.js      回合流转
 *    game/status.js    压制/遏制/眩晕的持续时间
 *    game/effects.js   触发与 op 派发（具体 op 在 engine/ops/*）
 *    game/commands.js  客户端动作入口
 *    game/noesis.js    共享待选：手选任意张手牌入墓 / 场上目标手选
 *    game/turnend.js   回合结束与待选后的续跑
 *    game/state.js     快照回滚
 *    game/view.js      视图过滤
 * ============================================================
 */

const DB = require('./cards');
const DEFAULTS = require('./config');
const RNG = require('./rng');
const CARDS = DB.cards;
const { otherOf } = require('./shared');

// 默认为每局取一个随机种子；显式传 opts.seed 就能复现整局（sim / 测试 / 将来的回放）。
function randomSeed() {
  return require('crypto').randomBytes(4).readUInt32LE(0) >>> 0;
}

class Game {
  constructor(opts) {
    this.cfg = Object.assign({}, DEFAULTS, opts.config || {});
    // 记录里存的是“原始种子”，RNG 内部再做一次搅拌；传回来重放时才能逐字一致
    this.seed = opts.seed == null ? randomSeed() : (Number(opts.seed) >>> 0);
    this.rng = RNG.create(this.seed);
    this.nextUid = 1;
    this.logs = [];
    this.history = [];      // 成功落地的动作序列，供 record() / 回放 / 悔棋使用
    this.phase = 'mulligan';
    this.winner = null;
    this.turn = 0;
    this.returns = [];      // 被“除外”等待返回的单位
    this.soleAll = false;   // 所有单位视为“唯一单位”（下北泽的暑假）
    this.soleAllUntil = 0;
    this.freeLevel2Pid = null; // 本回合 Ⅱ 级单位部署/攻击免费的施放方（贝斯笑话）
    this.first = this.rng.next() < 0.5 ? 'P1' : 'P2';
    this.active = this.first;
    this.players = {
      P1: this.makePlayer('P1', opts.p1, opts.deckP1),
      P2: this.makePlayer('P2', opts.p2, opts.deckP2)
    };
    this.log(`对局开始：${this.players[this.first].name} 先手（先手 ${this.cfg.firstDraw} 张，后手 ${this.cfg.secondDraw} 张）`);
    this.draw(this.first, this.cfg.firstDraw, '开局');
    this.draw(otherOf(this.first), this.cfg.secondDraw, '开局');
  }
}

Object.assign(
  Game.prototype,
  require('./game/core'),
  require('./game/recalc'),
  require('./game/state'),
  require('./game/cards'),
  require('./game/combat'),
  require('./game/units'),
  require('./game/device'),
  require('./game/deploy'),
  require('./game/turn'),
  require('./game/status'),
  require('./game/effects'),
  require('./game/commands'),
  require('./game/picks'),
  require('./game/noesis'),
  require('./game/turnend'),
  require('./game/view'),
  require('./game/record')
);

const RECORD = require('./record');

module.exports = { Game, CARDS, DECKS: DB.decks, KW_TEXT: DB.KW_TEXT, replay: (record) => RECORD.replay(Game, record) };
