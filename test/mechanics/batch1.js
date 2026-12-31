'use strict';

/** 第一批机制断言：少女乐队的呐喊 / 迷途之子 / Another */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;

  console.log('— 卡组已转正 —');
  {
    const ids = DB.decks.filter((d) => !d.wip).map((d) => d.id);
    ['kessoku', 'mayfly', 'another'].forEach((id) => {
      ok(ids.indexOf(id) >= 0, id + ' 应当已经去掉 wip');
    });
    const k = DB.decks.find((d) => d.id === 'kessoku');
    ok(k.desc.indexOf('【实验】') < 0, '转正卡组的说明不应再带【实验】');
    ok(k.parts && k.parts.length > 0, '转正卡组应带“已接线机制”清单');
  }

  console.log('— 少女乐队：部署 +10 防御 —');
  {
    const g = fresh();
    const rupa = put(g, 'P1', 'x_kessoku_1', 0);
    const mate = put(g, 'P1', 'x_kessoku_2', 1);
    g.fire(rupa, 'onAfterDeploy', {});
    ok(mate.kw.defense === 10, '友军应获得 10 防御，实际 ' + mate.kw.defense);
    ok(rupa.kw.defense === 10, '自己也在“己方全体”里，应同样 +10');
  }

  console.log('— 少女乐队：己方冲击伤害 +10 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0);            // 海老冢智：光环 冲击 +10、冲击抽牌
    const anwa = put(g, 'P1', 'x_kessoku_3', 1); // 安和昴：冲击额外 30
    const foe = put(g, 'P2', 'u_yan_1', 0, 200);
    g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '攻击应当成功');
    ok(foe.dmg === 50, '10 攻 + 30 冲击 + 10 光环 = 50，实际 ' + foe.dmg);
  }

  console.log('— 少女乐队：压制目标受冲击伤害翻倍 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_4', 0);             // 河源木桃香：压制目标冲击翻倍
    const anwa = put(g, 'P1', 'x_kessoku_3', 1); // 冲击额外 30
    const foe = put(g, 'P2', 'u_yan_1', 0, 300);
    foe.suppress = 1;
    g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '攻击应当成功');
    ok(foe.dmg === 70, '10 攻 + (30 × 2) = 70，实际 ' + foe.dmg);
  }

  console.log('— 少女乐队：己方反击时抽 1 张 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_4', 0);              // 提供“反击抽牌”光环
    const guard = put(g, 'P1', 'x_kessoku_2', 1, 200); // 反击 10
    const atk = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P2').ap = 5;
    g.active = 'P2';
    const before = g.me('P1').hand.length;
    const r = g.action('P2', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: guard.uid } });
    ok(r.ok, '攻击应当成功');
    ok(g.me('P1').hand.length === before + 1, '己方反击应抽 1 张，实际手牌 ' + g.me('P1').hand.length);
  }

  console.log('— 少女乐队：不登校把反击+防御变成攻击 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_kessoku_2', 0); // 反击 10，无防御
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 'x_kessoku_c1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: u.uid, side: 'ally' } });
    ok(r.ok, '不登校应当可用');
    ok(u.atk === 25, '15 攻 + 10 反击 = 25，实际 ' + u.atk);
    ok(!u.kw.impact, '不赋予冲击关键词');
    ok(u.attacksLeft === u.maxAttacks, '应恢复攻击次数');
  }

  console.log('— 迷途之子：对压制单位 +10 攻击 —');
  {
    const g = fresh();
    const rana = put(g, 'P1', 'x_mayfly_1', 0); // 10 攻，对压制 +10
    const foe = put(g, 'P2', 'u_yan_1', 0, 200);
    foe.suppress = 1;
    g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'attack', uid: rana.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '攻击应当成功');
    ok(foe.dmg === 20, '10 + 10 = 20，实际 ' + foe.dmg);
  }

  console.log('— 迷途之子：追击才抽牌 —');
  {
    const g = fresh();
    const rana = put(g, 'P1', 'x_mayfly_1', 0);
    const foe = put(g, 'P2', 'u_yan_1', 0, 300);
    g.me('P1').ap = 5;
    const before = g.me('P1').hand.length;
    g.action('P1', { type: 'attack', uid: rana.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(g.me('P1').hand.length === before, '目标未受伤时（追击不成立）不应抽牌');
    const rana2 = put(g, 'P1', 'x_mayfly_1', 1);
    const before2 = g.me('P1').hand.length;
    g.me('P1').ap = 5;
    g.action('P1', { type: 'attack', uid: rana2.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(g.me('P1').hand.length === before2 + 1, '目标已受伤时追击应抽 1 张');
  }

  console.log('— 迷途之子：立希的两种部署 —');
  {
    const g = fresh();
    const foe = put(g, 'P2', 'u_yan_1', 0);
    const rikki = put(g, 'P1', 'x_mayfly_2', 0);
    const hand0 = g.me('P1').hand.length;
    g.me('P1').ap = 0;
    g.fire(rikki, 'onDeploy', {});
    ok(foe.suppress === 1, '没有 Ⅳ 级时应压制 1 张敌方单位');
    ok(g.me('P1').hand.length === hand0 + 1, '没有 Ⅳ 级时应抽 1 张');
    ok(g.me('P1').ap === 0, '没有 Ⅳ 级时不应获得行动点');

    const g2 = fresh();
    put(g2, 'P1', 'x_kessoku_4', 0); // Ⅳ 级占位
    const rikki2 = put(g2, 'P1', 'x_mayfly_2', 1);
    g2.me('P1').ap = 0;
    g2.fire(rikki2, 'onDeploy', {});
    ok(g2.me('P1').ap === 1, '有 Ⅳ 级时应 +1 行动点，实际 ' + g2.me('P1').ap);
  }

  console.log('— 迷途之子：素世削耐久并压制相邻 —');
  {
    const g = fresh();
    const a = put(g, 'P2', 'u_yan_1', 0);
    const b = put(g, 'P2', 'u_yan_1', 1);
    const c = put(g, 'P2', 'u_yan_1', 2);
    const soyo = put(g, 'P1', 'x_mayfly_3', 0);
    g.fire(soyo, 'onDeploy', {});
    const hurt = [a, b, c].filter((u) => u.dur < 3);
    ok(hurt.length === 1, '应只有 1 张敌方单位被削耐久');
    const idx = [a, b, c].indexOf(hurt[0]);
    const neighbors = [a, b, c].filter((u, i) => Math.abs(i - idx) === 1);
    ok(neighbors.every((u) => u.suppress === 1), '被削耐久单位的相邻单位应被压制');
  }

  console.log('— 迷途之子：重组除外手牌换行动点 —');
  {
    const g = fresh();
    g.me('P1').hand = [{ cid: 'x_kessoku_5', uses: 0 }, { cid: 'x_mayfly_5', uses: 0 }];
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 'x_mayfly_c2');
    const r = g.action('P1', { type: 'command', hand: i });
    ok(r.ok, '重组应当可用');
    ok(g.me('P1').exile.length === 2, '应除外 2 张手牌');
    ok(g.me('P1').ap >= 9 - 0 + 5 + 5 - 0, '行动点应至少增加 10（两张 Ⅴ 级），实际 ' + g.me('P1').ap);
  }

  console.log('— Another：进入墓地时双方抽牌 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_another_2', 0, 100);
    const h1 = g.me('P1').hand.length;
    const h2 = g.me('P2').hand.length;
    g.killUnit(u, true);
    ok(g.me('P1').hand.length === h1 + 2, '自己应抽 2 张');
    ok(g.me('P2').hand.length === h2 + 2, '对手也应抽 2 张');
  }

  console.log('— Another：进墓地时敌方弃 1 张 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_another_1', 0, 100);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    const before = g.me('P2').hand.length;
    g.killUnit(u, true);
    ok(g.me('P2').hand.length === before - 1, '敌方应弃 1 张手牌');
    ok(g.me('P2').grave.length === 1, '弃掉的牌应进敌方阵亡区');
  }

  console.log('— Another：从墓地召回 —');
  {
    const g = fresh();
    g.me('P1').grave = ['x_another_2'];
    g.me('P1').hand = [];
    g.applyEffect('P1', null, { op: 'recall', from: 'grave', value: 1 }, {});
    ok(g.me('P1').grave.indexOf('x_another_2') < 0, '召回的牌应离开阵亡区');
    ok(g.me('P1').hand.some((c) => c.cid === 'x_another_2'), '召回的牌应回到手牌');

    // 见崎鸣：部署时会先召回、再弃 3 张手牌，这里只验证流程不报错
    const g2 = fresh();
    g2.me('P1').grave = ['x_another_2', 'x_another_4'];
    const mei = put(g2, 'P1', 'x_another_6', 0);
    g2.fire(mei, 'onDeploy', {});
    ok(true, '见崎鸣的部署流程应正常结束');
  }

  console.log('— Another：合宿只能使用 2 次且全体获得凋亡 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_another_2', 0);
    g.me('P1').ap = 99;
    const i1 = giveHand(g, 'P1', 'x_another_c3');
    ok(g.action('P1', { type: 'command', hand: i1 }).ok, '第 1 次合宿应可用');
    ok(u.kw.wither, '场上单位应获得凋亡');
    g.me('P1').ap = 99;
    const i2 = giveHand(g, 'P1', 'x_another_c3');
    ok(g.action('P1', { type: 'command', hand: i2 }).ok, '第 2 次合宿应可用');
    g.me('P1').ap = 99;
    const i3 = giveHand(g, 'P1', 'x_another_c3');
    const r3 = g.action('P1', { type: 'command', hand: i3 });
    ok(!r3.ok, '第 3 次合宿应被拒绝');
  }

  console.log('— Another 全局：区域顶底顺序与「弃掉其余」特判 —');
  {
    const g = fresh();
    g.me('P1').grave = ['u_yan_1']; // 底：最老
    g.toGrave('P1', 'u_yan_2');     // 中间进入
    g.toGrave('P1', 'u_yan_3');     // 顶：最近进入
    g.me('P1').hand = [];
    ['u_yan_3', 'u_yan_2', 'u_yan_1'].forEach((cid, k) => {
      g.applyEffect('P1', null, { op: 'recall', from: 'grave', value: 1 }, {});
      ok(g.me('P1').hand[k] && g.me('P1').hand[k].cid === cid, `从墓地顶取第 ${k + 1} 张应为 ${cid}`);
    });
    ok(g.me('P1').grave.length === 0, '墓地应能从顶顺序取光');
  }
  {
    const g = fresh();
    g.me('P1').hand = [{ cid: 'x_blackrock_3', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    g.applyEffect('P1', null, { op: 'discardRestToDiscard' }, {});
    ok(g.me('P1').hand.length === 0 && g.me('P1').discard.length === 2, '「弃掉其余」应把余下手牌全部送进弃牌区');
    ok(!g.me('P2').hand.some((h) => h.hAtk), '「弃掉其余」不应触发死亡主宰的弃牌成长');
  }

  console.log('— Another 全局：随机抽取为洗牌后顺序取 —');
  {
    const RNG = require('../../engine/rng');
    const { shuffleThenTake } = require('../../engine/shared');
    const r1 = shuffleThenTake(['u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4'], 2, RNG.create(7));
    const r2 = shuffleThenTake(['u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4'], 2, RNG.create(7));
    ok(JSON.stringify(r1) === JSON.stringify(r2) && r1.length === 2 && new Set(r1).size === 2, '洗牌后顺序取应确定性且不重复');
    const run = (seed) => {
      const g = fresh();
      g.rng = RNG.create(seed);
      g.me('P1').hand = ['u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4'].map((cid) => ({ cid, uses: 0 }));
      g.applyEffect('P1', null, { op: 'discardToGrave', value: 3 }, {});
      g.applyEffect('P1', null, { op: 'discardToGraveFoe', value: 2 }, {});
      return JSON.stringify([g.me('P1').grave, g.me('P1').hand.map((h) => h.cid), g.me('P2').grave]);
    };
    ok(run(20261231) === run(20261231), '同种子随机抽取应可复现');
    ok(run(20261231) !== run(99991), '不同种子随机抽取顺序应不同');
  }
};
