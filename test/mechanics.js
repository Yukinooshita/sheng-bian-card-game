'use strict';
/**
 * 实验卡组机制断言（四批，覆盖 24 套卡组）
 * 用法： node test/mechanics.js
 */
const { createHarness } = require('./harness');
const batches = [
  require('./mechanics/batch1'),
  require('./mechanics/batch2'),
  require('./mechanics/batch3'),
  require('./mechanics/batch4'),
  require('./mechanics/blackrock'),
  require('./mechanics/gakkou'),
  require('./mechanics/gakkou_cmds'),
  require('./mechanics/higurashi'),
  require('./mechanics/higurashi_b2'),
  require('./mechanics/higurashi_b3'),
  require('./mechanics/higurashi_b5'),
  require('./mechanics/kessoku'),
  require('./mechanics/keion'),
  require('./mechanics/anohana_b4'),
  require('./mechanics/noesis')
];
const t = createHarness({ deckSize: 30 });
batches.forEach((run) => run(t));

console.log('— Another 全局：额外抽牌定义与抽牌事件拆分 —');
{
  const { ok, fresh, put } = t;
  const watch = (g) => {
    const draws = [], allDraws = [], extras = [];
    const origDraw = g.draw.bind(g), origFire = g.fire.bind(g);
    g.draw = (pid, n, reason, opts) => {
      draws.push({ pid, n, reason, extra: !!(opts && opts.extra) });
      return origDraw(pid, n, reason, opts);
    };
    g.fire = (u, hook, ctx) => {
      if (hook === 'onDraw') allDraws.push({ owner: u.owner, drawer: ctx && ctx.drawer });
      if (hook === 'onExtraDraw') extras.push({ owner: u.owner, drawer: ctx && ctx.drawer });
      return origFire(u, hook, ctx);
    };
    return { draws, allDraws, extras };
  };

  {
    const g = fresh();
    g.turn = 2; g.active = 'P1';
    g.me('P1').limitBreak = { turns: 2 };
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4', 'u_yan_5', 'u_yan_6'];
    g.me('P1').hand = [];
    put(g, 'P1', 'u_yan_1', 0);
    const w = watch(g);
    g.beginTurn();
    const mine = w.draws.filter((d) => d.pid === 'P1');
    ok(mine.length === 2, '回合开始基础抽牌与「限制解除」额外抽 2 应分两次事件，实际 ' + mine.length);
    ok(mine[0].n === 2 && mine[0].reason === '回合开始' && !mine[0].extra, '先结算基础抽牌');
    ok(mine[1].n === 2 && mine[1].extra, '再结算独立的同刻额外抽牌');
    ok(w.extras.length === 1 && w.extras[0].drawer === 'P1', '仅额外事件触发 onExtraDraw 一次');
    ok(w.allDraws.length === 2, '每次抽牌事件均触发 onDraw 钩子');
  }
  {
    const g = fresh();
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4', 'u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4'];
    g.me('P1').hand = [];
    put(g, 'P1', 'u_yan_3', 0);
    const w = watch(g);
    g.draw('P1', 3, '效果');
    ok(w.extras.length === 1, '单次抽 N 张只触发 1 次额外事件');
    ok(w.allDraws.length === 1, '单次抽 N 张只触发 1 次抽牌事件钩子');
    g.draw('P1', 1, '未使用行动点');
    g.draw('P1', 1, '回合开始');
    ok(w.extras.length === 1, '回合结束未用行动点抽牌与回合开始自动抽牌不触发 onExtraDraw');
    put(g, 'P1', 'u_yan_1', 0);
    put(g, 'P1', 'u_yan_2', 1);
    g.draw('P1', 2, '效果');
    ok(w.extras.length === 3, '多张同类效果在场各自独立触发 onExtraDraw');
  }
}

console.log('— Another 全局：立即攻击无视无法攻击（含装置） —');
{
  const { ok, fresh, put } = t;
  {
    const g = fresh();
    const dev = g.makeUnit('x_gqux_11', 'P1');
    g.me('P1').devices.push(dev);
    const def = put(g, 'P2', 'u_yan_4', 0, 200);
    def.kw.counter = 50;
    g.recalcAll();
    const dies = [];
    const origFireCard = g.fireCard.bind(g);
    g.fireCard = (pid, cid, hook, ctx) => {
      if (hook === 'onDie') dies.push(cid);
      return origFireCard(pid, cid, hook, ctx);
    };
    const r = g.resolveImmediateAttack('P1', dev, { kind: 'unit', uid: def.uid });
    ok(r.ok && def.dmg === dev.baseAtk, '装置立即攻击应造成等于攻击的伤害，实际 ' + def.dmg);
    ok(dev.dead && g.me('P1').devices.length === 0, '装置遭致命反击应按装置规则离场');
    ok(dies.includes(dev.cardId), '装置离场应触发阵亡时');
  }
  {
    const g = fresh();
    const dev = g.makeUnit('x_gqux_11', 'P1');
    g.me('P1').devices.push(dev);
    const life0 = g.me('P2').life;
    g.forceAttack(dev);
    ok(g.me('P2').life === life0 - dev.level, '装置立即攻击玩家应按等级扣血');
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_5', 0, 100);
    const def = put(g, 'P2', 'u_yan_4', 0, 200);
    u.stunned = true; u.attacksLeft = 0; u.tapped = true;
    g.me('P1').ap = 0;
    g.forceAttack(u);
    ok(u.stunned === true, '立即攻击后仍眩晕，不因此解除眩晕');
    ok(g.me('P1').ap === 0 && u.attacksLeft === 0, '立即攻击不耗 AP 与正常次数');
    ok(def.dmg === u.atk, '次数耗尽且眩晕的单位仍可立即攻击');
  }
}
console.log(`\n✅ 实验卡组机制测试全部通过（${t.pass} 条断言）`);
