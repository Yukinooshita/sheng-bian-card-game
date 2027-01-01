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
    const g = fresh(), rupa = put(g, 'P1', 'x_kessoku_1', 0), mate = put(g, 'P1', 'x_kessoku_2', 1);
    g.fire(rupa, 'onAfterDeploy', {});
    ok(mate.kw.defense === 10, '友军应获得 10 防御，实际 ' + mate.kw.defense);
    ok(rupa.kw.defense === 10, '自己也在“己方全体”里，应同样 +10');
  }
  console.log('— 少女乐队：己方冲击伤害 +10 —');
  {
    const g = fresh(); put(g, 'P1', 'x_kessoku_2', 0);
    const anwa = put(g, 'P1', 'x_kessoku_3', 1), foe = put(g, 'P2', 'u_yan_1', 0, 200);
    g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '攻击应当成功'); ok(foe.dmg === 50, '10 攻 + 30 冲击 + 10 光环 = 50，实际 ' + foe.dmg);
  }
  console.log('— 少女乐队：压制目标受冲击伤害翻倍 —');
  {
    const g = fresh(); put(g, 'P1', 'x_kessoku_4', 0);
    const anwa = put(g, 'P1', 'x_kessoku_3', 1), foe = put(g, 'P2', 'u_yan_1', 0, 300);
    foe.suppress = 1; g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '攻击应当成功'); ok(foe.dmg === 70, '10 攻 + (30 × 2) = 70，实际 ' + foe.dmg);
  }
  console.log('— 少女乐队：己方反击时抽 1 张 —');
  {
    const g = fresh(); put(g, 'P1', 'x_kessoku_4', 0);
    const guard = put(g, 'P1', 'x_kessoku_2', 1, 200), atk = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P2').ap = 5; g.active = 'P2'; const before = g.me('P1').hand.length;
    const r = g.action('P2', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: guard.uid } });
    ok(r.ok, '攻击应当成功'); ok(g.me('P1').hand.length === before + 1, '己方反击应抽 1 张，实际手牌 ' + g.me('P1').hand.length);
  }
  console.log('— 少女乐队：不登校把反击+防御变成攻击 —');
  {
    const g = fresh(), u = put(g, 'P1', 'x_kessoku_2', 0); g.me('P1').ap = 9; const i = giveHand(g, 'P1', 'x_kessoku_c1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: u.uid, side: 'ally' } });
    ok(r.ok, '不登校应当可用'); ok(u.atk === 25, '15 攻 + 10 反击 = 25，实际 ' + u.atk);
    ok(!u.kw.impact, '不赋予冲击关键词'); ok(u.attacksLeft === u.maxAttacks, '应恢复攻击次数');
  }
  console.log('— 迷途之子：对压制单位 +10 攻击 —');
  {
    const g = fresh(), rana = put(g, 'P1', 'x_mayfly_1', 0), foe = put(g, 'P2', 'u_yan_1', 0, 200);
    foe.suppress = 1; g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'attack', uid: rana.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '攻击应当成功'); ok(foe.dmg === 20, '10 + 10 = 20，实际 ' + foe.dmg);
  }
  console.log('— 迷途之子：追击才抽牌 —');
  {
    const g = fresh(), rana = put(g, 'P1', 'x_mayfly_1', 0), foe = put(g, 'P2', 'u_yan_1', 0, 300);
    g.me('P1').ap = 5; const before = g.me('P1').hand.length;
    g.action('P1', { type: 'attack', uid: rana.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(g.me('P1').hand.length === before, '目标未受伤时（追击不成立）不应抽牌');
    const rana2 = put(g, 'P1', 'x_mayfly_1', 1), before2 = g.me('P1').hand.length; g.me('P1').ap = 5;
    g.action('P1', { type: 'attack', uid: rana2.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(g.me('P1').hand.length === before2 + 1, '目标已受伤时追击应抽 1 张');
  }
  console.log('— 迷途之子：立希的两种部署 —');
  {
    const g = fresh(), foe = put(g, 'P2', 'u_yan_1', 0), rikki = put(g, 'P1', 'x_mayfly_2', 0);
    const hand0 = g.me('P1').hand.length; g.me('P1').ap = 0; g.fire(rikki, 'onDeploy', {});
    ok(foe.suppress === 1, '没有 Ⅳ 级时应压制 1 张敌方单位');
    ok(g.me('P1').hand.length === hand0 + 1, '没有 Ⅳ 级时应抽 1 张');
    ok(g.me('P1').ap === 0, '没有 Ⅳ 级时不应获得行动点');
    const g2 = fresh(); put(g2, 'P1', 'x_kessoku_4', 0);
    const rikki2 = put(g2, 'P1', 'x_mayfly_2', 1); g2.me('P1').ap = 0; g2.fire(rikki2, 'onDeploy', {});
    ok(g2.me('P1').ap === 1, '有 Ⅳ 级时应 +1 行动点，实际 ' + g2.me('P1').ap);
  }
  console.log('— 迷途之子：素世削耐久并压制相邻 —');
  {
    const g = fresh(), a = put(g, 'P2', 'u_yan_1', 0), b = put(g, 'P2', 'u_yan_1', 1), c = put(g, 'P2', 'u_yan_1', 2);
    const soyo = put(g, 'P1', 'x_mayfly_3', 0); g.fire(soyo, 'onDeploy', {});
    const hurt = [a, b, c].filter((u) => u.dur < 3);
    ok(hurt.length === 1, '应只有 1 张敌方单位被削耐久');
    const idx = [a, b, c].indexOf(hurt[0]), neighbors = [a, b, c].filter((u, i) => Math.abs(i - idx) === 1);
    ok(neighbors.every((u) => u.suppress === 1), '被削耐久单位的相邻单位应被压制');
  }
  console.log('— 迷途之子：重组除外手牌换行动点 —');
  {
    const g = fresh(); g.me('P1').hand = [{ cid: 'x_kessoku_5', uses: 0 }, { cid: 'x_mayfly_5', uses: 0 }];
    g.me('P1').ap = 9; const i = giveHand(g, 'P1', 'x_mayfly_c2'), r = g.action('P1', { type: 'command', hand: i });
    ok(r.ok, '重组应当可用'); ok(g.me('P1').exile.length === 2, '应除外 2 张手牌');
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
  console.log('— Another：进墓地时敌方弃 1 抽 1 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_another_1', 0, 100);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    const before = g.me('P2').hand.length;
    g.killUnit(u, true);
    ok(g.me('P2').grave.length === 1, '弃掉的牌应进敌方阵亡区');
    ok(g.me('P2').hand.length === before, '敌方弃 1 抽 1 后手牌数应不变，实际 ' + g.me('P2').hand.length);
    // 敌方空手：跳过弃牌仍抽 1
    const g2 = fresh();
    const u2 = put(g2, 'P1', 'x_another_1', 0, 100);
    g2.me('P2').hand = [];
    g2.killUnit(u2, true);
    ok(g2.me('P2').hand.length === 1, '敌方空手跳过弃牌仍应抽 1 张');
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
  console.log('— Another：合宿 2 次上限、含装置凋亡且无法升变、耐久耗尽进墓地 —');
  {
    const g = fresh();
    const u1 = put(g, 'P1', 'u_yan_1', 0), u2 = put(g, 'P2', 'u_yan_2', 0);
    const d1 = g.makeUnit('x_gqux_11', 'P1'), d2 = g.makeUnit('x_gqux_11', 'P2');
    g.me('P1').devices.push(d1); g.me('P2').devices.push(d2); g.recalcAll();
    u1.dur = 1; u2.dur = 9; d1.dur = 9; d2.dur = 9;
    g.me('P1').ap = 99; g.me('P1').hand = []; g.me('P2').hand = [];
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_another_c3') }).ok, '第 1 次合宿应可用');
    ok([u1, u2, d1, d2].every((x) => !!x.kw.wither), '双方场上单位与装置均应获得凋亡');
    g.me('P1').hand = [{ cid: 'u_yan_4', uses: 0 }];
    const up = g.action('P1', { type: 'upgrade', hand: 0, materials: [u1.uid], slot: 0 });
    ok(!up.ok && /凋亡/.test(up.error || '') && u1.level === 1, '凋亡单位无法参与升变');
    const su = g.action('P1', { type: 'specialUpgrade', uid: u1.uid, hand: 0, slot: 0, materials: [] });
    ok(!su.ok && /凋亡/.test(su.error || ''), '特殊升变传 materials:[] 也不能绕过凋亡单位无法升变');
    g.me('P1').ap = 99; g.me('P1').hand = [];
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_another_c3') }).ok, '第 2 次合宿应可用');
    g.me('P1').ap = 99; g.me('P1').hand = [];
    const r3 = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_another_c3') });
    ok(!r3.ok, '第 3 次合宿应被拒绝');
    g.loseDeviceDur(g.me('P1').devices.find((d) => d && d.cardId === 'x_gqux_11'), 99);
    ok(!g.me('P1').devices.some((d) => d && d.cardId === 'x_gqux_11') && g.me('P1').grave.some((x) => ((x && x.cid) || x) === 'x_gqux_11')
      && !g.me('P1').discard.some((x) => ((x && x.cid) || x) === 'x_gqux_11'), '凋亡装置耐久耗尽应进墓地而非弃牌区');
    g.action('P1', { type: 'endTurn' }); g.action('P2', { type: 'endTurn' });
    ok(!g.me('P1').field[0] && g.me('P1').grave.some((x) => (x && x.cid) || x === 'u_yan_1'),
      '凋亡单位耐久耗尽应进墓地（阵亡区）而非弃牌区');
  }
  console.log('— Another：合宿按施放时场上总数（含装置）等量手选弃牌并按实弃数各抽一次 —');
  {
    const g = fresh({ interactive: true });
    put(g, 'P1', 'u_yan_1', 0);
    const d1 = g.makeUnit('x_gqux_11', 'P1'); g.me('P1').devices.push(d1);
    put(g, 'P2', 'u_yan_2', 0); g.recalcAll();
    g.me('P1').ap = 99;
    g.me('P1').hand = ['u_yan_1', 'u_yan_2', 'u_yan_3', 'x_another_c3'].map((cid) => ({ cid, uses: 0 }));
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    const draws = [];
    const od = g.draw.bind(g), ofe = g.fireDrawEvents.bind(g);
    g.draw = (pid, n, reason, opts) => { draws.push([pid, n, reason]); return od(pid, n, reason, opts); };
    let extra = 0; g.fireDrawEvents = (pid, count, x) => { if (x) extra++; return ofe(pid, count, x); };
    ok(g.action('P1', { type: 'command', hand: 3 }).ok, '合宿应可打出');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'handToGravePick', '应由手牌所有者手选加入墓地');
    ok(g.action('P1', { type: 'handToGravePick', hand: 0 }).ok && g.action('P1', { type: 'handToGravePick', hand: 0 }).ok, 'P1 应手选入墓地');
    ok(g.me('P2').pending.length === 1, 'P1 选完后应轮到 P2 手选');
    ok(g.action('P2', { type: 'handToGravePick', hand: 0 }).ok, 'P2 手选应成功');
    ok(g.me('P1').grave.length === 3 && g.me('P2').grave.length === 2, '场上共 3 张（含装置）：P1 弃 3、P2 不足弃光 2');
    ok(g.me('P1').hand.length === 3 && g.me('P2').hand.length === 2, '各按实弃数抽牌：P1 抽 3、P2 抽 2');
    ok(draws.length === 2 && draws[0].join() === 'P1,3,效果' && draws[1].join() === 'P2,2,效果' && extra === 2,
      '双方各只触发一次抽牌事件（各 1 次额外抽牌事件）');
  }
  console.log('— Another：意外弃 2 入墓地、+40/+30 等级 +3 并立即攻击（含装置） —');
  {
    const g = fresh({ interactive: true }), dev = g.makeUnit('x_gqux_11', 'P1');
    g.me('P1').devices.push(dev); g.recalcAll();
    const foe = put(g, 'P2', 'u_yan_1', 0, 500);
    g.me('P1').hand = ['u_yan_1', 'u_yan_2', 'u_yan_3', 'x_another_c1'].map((cid) => ({ cid, uses: 0 }));
    const ap0 = g.me('P1').ap, r0 = g.action('P1', { type: 'command', hand: 3, target: { kind: 'unit', uid: dev.uid } });
    ok(r0.ok && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'handToGravePick', '意外应可指定装置并挂起手选弃 2 待选');
    ok(g.action('P1', { type: 'handToGravePick', hand: 0 }).ok && g.action('P1', { type: 'handToGravePick', hand: 0 }).ok, '两次手选入墓地应成功');
    ok(g.me('P1').grave.length === 2 && g.me('P1').hand.length === 1, '手选的 2 张应进阵亡区，手牌剩 1');
    ok(dev.level === 6 && dev.atk === 80 && dev.hp === 70, `装置应 +40/+30 且当前等级 +3（实际 ${dev.atk}/${dev.hp} 等级 ${dev.level}）`);
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'immediateAttackPick', '应立即攻击 1 次并挂起目标待选');
    const hit = g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: foe.uid } });
    ok(hit.ok && foe.dmg === 80 && g.me('P1').ap === ap0 && g.me('P1').pending.length === 0, '装置应立即攻击造成 80 伤害且不耗 AP');
  }
  {
    const g = fresh(), u = put(g, 'P1', 'x_another_3', 0), foe = put(g, 'P2', 'u_yan_1', 0, 500);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'x_another_c1', uses: 0 }];
    const r = g.action('P1', { type: 'command', hand: 1, target: { kind: 'unit', uid: u.uid } });
    ok(r.ok && u.level === 6 && u.atk === 80 && u.hp === 60 && u.attacksLeft === u.maxAttacks, '≥Ⅲ 单位也应按当前等级 +3 并 +40/+30，且立即攻击不耗普通次数');
    ok(g.me('P1').hand.length === 0 && g.me('P1').grave.length === 1 && foe.dmg === 80, '手牌不足 2 张应弃光仍可打出，随后立即攻击');
    const g2 = fresh(); g2.me('P1').hand = [{ cid: 'x_another_c1', uses: 0 }];
    const r2 = g2.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok && g2.me('P1').hand.length === 0 && g2.me('P1').grave.length === 0, '无己方单位/装置时跳过目标部分仍可打出');
  }
  console.log('— Another：不存在的人弃 1 抽 2 比较等级并按隐匿快照重复 —');
  {
    const g = fresh();
    g.me('P1').life = 10; g.me('P2').life = 10;
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'x_another_c2', uses: 0 }];
    g.me('P2').hand = [{ cid: 'c_op_1', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 1 }).ok, '不存在的人应可打出');
    ok(g.me('P2').life === 9 && g.me('P1').life === 10 && g.me('P1').hand.length === 2 && g.me('P2').hand.length === 2, '指令牌等级按 0：低者 P2 生命 -1，双方各弃 1 抽 2');
    ok(g.me('P1').grave.length === 1 && g.me('P2').grave.length === 1, '双方各 1 张加入墓地');
    const gt = fresh(); gt.me('P1').life = 10; gt.me('P2').life = 10;
    gt.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'x_another_c2', uses: 0 }];
    gt.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }];
    ok(gt.action('P1', { type: 'command', hand: 1 }).ok && gt.me('P1').life === 10 && gt.me('P2').life === 10, '等级相同不扣生命');
  }
  {
    const g = fresh();
    g.me('P1').life = 10; g.me('P2').life = 10;
    put(g, 'P1', 'x_another_5', 0); put(g, 'P2', 'x_another_5', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'x_another_c2', uses: 0 }];
    g.me('P2').hand = [{ cid: 'c_op_1', uses: 0 }, { cid: 'c_op_1', uses: 0 }];
    g.me('P2').deck = Array(20).fill('c_op_1');
    let extra = 0, hacked = false;
    const od = g.draw.bind(g), ofe = g.fireDrawEvents.bind(g);
    g.draw = (pid, n, reason, opts) => { const r = od(pid, n, reason, opts); if (!hacked) { hacked = true; g.me('P2').field[0] = null; g.recalcAll(); } return r; };
    g.fireDrawEvents = (pid, count, x) => { if (x) extra++; return ofe(pid, count, x); };
    ok(g.action('P1', { type: 'command', hand: 2 }).ok, '不存在的人应可打出');
    ok(g.me('P2').life === 7 && g.me('P1').life === 10, '共 3 轮：每轮低者 P2 生命 -1（快照后隐匿变化不重算）');
    ok(g.me('P1').grave.length === 3 && g.me('P2').grave.length === 3, '每轮新弃新比：双方各 3 张入墓地');
    ok(extra === 6 && g.me('P1').hand.length === 5 && g.me('P2').hand.length === 5, '每轮双方各抽 2（各 1 次抽牌事件），共 6 次额外抽牌事件');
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
  console.log('— Another：樱木由加利部署时抽 3 返回 1 弃掉其余 —');
  {
    const g = fresh(), yuri = put(g, 'P1', 'x_another_1', 0);
    g.me('P1').hand = []; g.me('P1').deck = ['x_blackrock_3', 'x_blackrock_3', 'x_blackrock_3'];
    g.me('P2').hand = [{ cid: 'x_blackrock_3', uses: 0 }]; g.fire(yuri, 'onDeploy', {});
    ok(g.me('P1').hand.length === 0, '返回 1 弃掉其余 2 后手牌应为空，实际 ' + g.me('P1').hand.length);
    ok(g.me('P1').discard.length === 2, '其余 2 张应进弃牌区，实际 ' + g.me('P1').discard.length);
    ok(g.me('P1').deck.length === 1 && g.me('P1').deck[0] === 'x_blackrock_3', '返回的 1 张应进卡组顶');
    ok(!g.me('P2').hand[0].hAtk, '「弃掉其余」不应触发死亡主宰的弃牌成长');
    const gi = fresh({ interactive: true }), yuri2 = gi.makeUnit('x_another_1', 'P1');
    gi.me('P1').hand = []; gi.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3'];
    gi.beginDeploy('P1', yuri2, { slot: 0, ascend: false, log: 'test' });
    ok(gi.me('P1').field[0] == null, '返回选择未完成前樱木不应入场');
    ok(gi.me('P1').pending.length === 1 && gi.me('P1').pending[0].kind === 'drawGravePick', '应挂起「从刚抽的牌里选 1 张返回」待选');
    const r = gi.action('P1', { type: 'drawGravePick', index: 1 });
    ok(r.ok, '返回选择应成功');
    ok(gi.me('P1').deck[gi.me('P1').deck.length - 1] === 'u_yan_2', '手选的 u_yan_2 应返回卡组顶');
    ok(gi.me('P1').discard.map((c) => (c && c.cid) || c).sort().join(',') === 'u_yan_1,u_yan_3', '其余 2 张应进弃牌区');
    ok(gi.me('P1').field[0] && gi.me('P1').field[0].cardId === 'x_another_1', '选完后樱木应完成入场');
  }
  console.log('— Another：樱木由加利进墓地时敌方手选弃 1 并由敌方抽 1 —');
  {
    const g = fresh({ interactive: true });
    const u = put(g, 'P1', 'x_another_1', 0, 100);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    const h1 = g.me('P1').hand.length;
    g.killUnit(u, true);
    ok(g.me('P2').pending.length === 1 && g.me('P2').pending[0].kind === 'handToGravePick', '应由敌方挂起手选待选');
    ok(g.me('P1').pending.length === 0, '待选应归属敌方而非己方');
    const r = g.action('P2', { type: 'handToGravePick', hand: 0 });
    ok(r.ok, '敌方手选应成功');
    ok(g.me('P2').grave.indexOf('u_yan_1') >= 0, '敌方所选 1 张应进敌方阵亡区');
    ok(g.me('P2').hand.length === 2, '敌方弃 1 抽 1 后手牌数不变，实际 ' + g.me('P2').hand.length);
    ok(g.me('P1').hand.length === h1, '己方不应抽牌（归属纠正）');
  }
  console.log('— Another：藤冈未咲手牌加入墓地也触发双方各抽 2 —');
  {
    const g = fresh();
    g.me('P1').hand = [{ cid: 'x_another_2', uses: 0 }];
    const h2 = g.me('P2').hand.length;
    g.toGrave('P1', g.me('P1').hand.splice(0, 1)[0]);
    ok(g.me('P1').hand.length === 2, '手牌被加入墓地时自己应抽 2 张，实际 ' + g.me('P1').hand.length);
    ok(g.me('P2').hand.length === h2 + 2, '对手也应抽 2 张');
  }
  console.log('— Another：赤泽泉美部署弃 1 入墓地并入场立即攻击 —');
  {
    // 交互：弃牌待选暂停入场，选完入场并立即攻击（不耗 AP / 次数），本回合仍可普通攻击 1 次
    const gi = fresh({ interactive: true });
    const foe = put(gi, 'P2', 'u_yan_1', 0, 200);
    const akane = gi.makeUnit('x_another_3', 'P1');
    gi.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    const ap0 = gi.me('P1').ap;
    gi.beginDeploy('P1', akane, { slot: 0, ascend: false, log: 'test' });
    ok(gi.me('P1').field[0] == null, '弃牌选择未完成前赤泽泉美不应入场');
    const r1 = gi.action('P1', { type: 'handToGravePick', hand: 0 });
    ok(r1.ok, '弃牌选择应成功');
    ok(gi.me('P1').grave.indexOf('u_yan_1') >= 0, '所选 1 张应进己方阵亡区');
    ok(gi.me('P1').field[0] && gi.me('P1').field[0].cardId === 'x_another_3', '弃牌完成后应入场');
    ok(gi.me('P1').ap === ap0, '入场重算后不应扣行动点');
    ok(gi.me('P1').pending.length === 1 && gi.me('P1').pending[0].kind === 'immediateAttackPick', '应挂起立即攻击待选');
    const r2 = gi.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: foe.uid } });
    ok(r2.ok, '立即攻击应成功');
    ok(foe.dmg === 40, '立即攻击应造成 40 点伤害，实际 ' + foe.dmg);
    ok(gi.me('P1').ap === ap0, '立即攻击不应消耗行动点');
    ok(gi.me('P1').field[0].attacksLeft === 1, '立即攻击不应消耗普通攻击次数');
    const r3 = gi.action('P1', { type: 'attack', uid: gi.me('P1').field[0].uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r3.ok, '立即攻击后本回合仍可普通攻击 1 次（闪击）');
    ok(gi.me('P1').field[0].attacksLeft === 0, '普通攻击应消耗攻击次数');
  }
  {
    // 非交互：空手跳过弃牌仍入场立即攻击；敌方空场攻击玩家按等级扣血
    const g2 = fresh();
    const akane2 = g2.makeUnit('x_another_3', 'P1');
    g2.me('P1').hand = [];
    const life2 = g2.me('P2').life;
    g2.beginDeploy('P1', akane2, { slot: 0, ascend: false, log: 'test' });
    ok(g2.me('P1').field[0] && g2.me('P1').field[0].cardId === 'x_another_3', '空手跳过弃牌仍应入场');
    ok(g2.me('P2').life === life2 - 3, '敌方空场立即攻击玩家按等级扣 3 点，实际 ' + g2.me('P2').life);
    // 非交互：单候选自动弃 1
    const g3 = fresh();
    const akane3 = g3.makeUnit('x_another_3', 'P1');
    g3.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g3.beginDeploy('P1', akane3, { slot: 0, ascend: false, log: 'test' });
    ok(g3.me('P1').grave.indexOf('u_yan_1') >= 0, '单候选应自动弃 1 张入墓地');
    ok(g3.me('P1').hand.length === 0 && g3.me('P1').field[0], '弃完后应入场并结算');
  }
  console.log('— Another：风见智彦进墓地抽 3 召回 1 弃掉其余 —');
  {
    const gi = fresh({ interactive: true }), kaze = put(gi, 'P1', 'x_another_4', 0);
    put(gi, 'P1', 'u_yan_1', 2); gi.me('P1').hand = []; gi.me('P1').deck = ['u_yan_2', 'u_yan_3', 'u_yan_4'];
    gi.killUnit(kaze, true);
    ok(gi.me('P1').pending.length === 1 && gi.me('P1').pending[0].kind === 'drawGravePick', '应挂起召回待选');
    ok(gi.me('P1').hand.length === 3, '进墓地应先抽 3 张');
    const r1 = gi.action('P1', { type: 'drawGravePick', index: 1 });
    ok(r1.ok, '召回选择应成功');
    ok(gi.me('P1').pending.length === 1 && gi.me('P1').pending[0].kind === 'slotPick', '召回部署应走通用选位待选');
    ok(gi.me('P1').hand.length === 0 && gi.me('P1').discard.length === 2, '其余 2 张应「弃掉其余」进弃牌区，召回的 1 张挂起待选');
    const r2 = gi.action('P1', { type: 'slotPick', slot: 0 });
    ok(r2.ok, '召回选位应成功');
    ok(gi.me('P1').field.some((x) => x && x.cardId === 'u_yan_3'), '手选召回的 u_yan_3 应入场');
    ok(gi.me('P1').hand.every((c) => c.cid !== 'u_yan_3'), '召回的牌不应同时留在手牌');
    ok(gi.me('P1').discard.map((c) => (c && c.cid) || c).sort().join(',') === 'u_yan_2,u_yan_4', '弃掉的应是其余 2 张');
  }
  {
    const g2 = fresh({ interactive: true });
    ['u_yan_1', 'u_yan_2', 'u_yan_3'].forEach((cid, i) => put(g2, 'P1', cid, i));
    g2.me('P1').hand = [{ cid: 'x_another_4', uses: 0 }]; g2.me('P1').deck = ['u_yan_4', 'u_yan_5', 'u_yan_6'];
    g2.toGrave('P1', g2.me('P1').hand.splice(0, 1)[0]);
    ok(g2.me('P1').pending.length === 1 && g2.me('P1').pending[0].kind === 'drawGravePick', '应挂起召回待选');
    const r = g2.action('P1', { type: 'drawGravePick', index: 2 });
    ok(r.ok, '召回选择应成功');
    ok(g2.me('P1').hand.length === 1 && g2.me('P1').hand[0].cid === 'u_yan_4', '无空槽时召回的牌应留在手牌');
    ok(g2.me('P1').discard.map((c) => (c && c.cid) || c).sort().join(',') === 'u_yan_5,u_yan_6', '其余 2 张应进弃牌区');
    ok(g2.me('P1').field.filter(Boolean).length === 3, '场上部署槽不应被占用');
  }
  {
    const g3 = fresh(), kaze3 = put(g3, 'P1', 'x_another_4', 0);
    g3.me('P1').hand = []; g3.me('P1').deck = [];
    g3.me('P1').discard = ['u_yan_1', 'u_yan_2', 'u_yan_3', 'u_yan_4']; g3.killUnit(kaze3, true);
    ok(g3.logs.some((l) => String((l && l.text) || l).indexOf('洗回牌库') >= 0), '牌库不足应先洗弃牌区入牌库');
    ok(g3.me('P1').hand.length === 0, '抽满 3 张：召回 1 入场、其余 2 弃掉，手牌应为空');
    const g4 = fresh(), kaze4 = put(g4, 'P1', 'x_another_4', 0);
    g4.me('P1').hand = []; g4.me('P1').deck = []; g4.me('P1').discard = ['u_yan_1', 'u_yan_2'];
    g4.killUnit(kaze4, true);
    ok(g4.me('P1').hand.length === 0 && g4.me('P1').discard.length === 1, '只抽到 2 张按实际张数结算：召回 1、弃掉其余 1');
    ok(g4.me('P1').field.some((x) => x && ['u_yan_1', 'u_yan_2'].indexOf(x.cardId) >= 0), '召回的 1 张应入场');
  }
  console.log('— Another：榊原恒一部署手选双方任意单位或装置返回手牌 —');
  {
    const gi = fresh({ interactive: true }), dev = gi.makeUnit('x_gqux_12', 'P1'); // 候选含双方单位与装置（含己方）
    const ally = put(gi, 'P1', 'u_yan_1', 0), foe = put(gi, 'P2', 'u_yan_2', 0, 300),
      hidden = put(gi, 'P2', 'x_another_5', 1); // hidden 敌方隐匿
    gi.me('P1').devices.push(dev); gi.me('P1').hand = [];
    gi.beginDeploy('P1', gi.makeUnit('x_another_5', 'P1'), { slot: 0, ascend: false, log: 'test' });
    const it = gi.me('P1').pending[0], uids = it ? it.uids || [] : [];
    ok(gi.me('P1').pending.length === 1 && it.kind === 'suppress' && it.mode === 'anotherBounce', '应挂起「选择 1 张返回手牌」待选');
    ok(uids.indexOf(String(dev.uid)) >= 0 && uids.indexOf(String(ally.uid)) >= 0
      && uids.indexOf(String(foe.uid)) >= 0 && uids.indexOf(String(hidden.uid)) < 0, '候选含双方单位与装置（含己方），敌方隐匿（其己方有非隐匿单位）不可选');
    ok(gi.action('P1', { type: 'suppressPick', uid: dev.uid }).ok
      && gi.me('P1').devices.length === 0 && gi.me('P1').hand.length === 3, '选择装置返回手牌应成功，其所有者 +1 手牌并抽 2');
    ok(gi.me('P1').hand.some((c) => c.cid === 'x_gqux_12' && c.kw && c.kw.device && c.kw.attach),
      '装置返回手牌后仍是装置、固有关键词不失去');
  }
  { // 双方空场跳过且无抽牌
    const g2 = fresh(), hand02 = g2.me('P2').hand.length, t2 = g2.makeUnit('x_another_5', 'P1');
    g2.me('P1').hand = [];
    g2.beginDeploy('P1', t2, { slot: 0, ascend: false, log: 'test' });
    ok(g2.me('P2').hand.length === hand02 && !g2.me('P1').pending.length
      && g2.me('P1').field[0] && g2.me('P1').field[0].cardId === 'x_another_5', '双方空场应跳过且无抽牌、无待选，榊原恒一仍应入场');
  }
  console.log('— Another：见崎鸣部署墓地顶 3 张、召回 1、手牌加入墓地底 —');
  {
    // 非抽牌事件取最近 3 张（含指令牌）；手选召回；3 张手牌加入墓地底并触发进入阵亡区时
    const gi = fresh({ interactive: true }), mei = gi.makeUnit('x_another_6', 'P1');
    put(gi, 'P1', 'u_yan_1', 0);
    gi.me('P1').field[1] = null; // 为召回留一个空部署槽
    gi.me('P1').hand = []; gi.me('P1').grave = ['u_yan_1', 'u_yan_2', 'x_another_c3', 'x_another_2'];
    const draws = [], origDraw = gi.draw.bind(gi), foeHand0 = gi.me('P2').hand.length;
    gi.draw = (pid, n, reason, opts) => { draws.push(pid); return origDraw(pid, n, reason, opts); };
    gi.beginDeploy('P1', mei, { slot: 0, ascend: false, log: 'test' });
    ok(gi.me('P1').field.filter(Boolean).length === 1 && draws.length === 0,
      '取墓地顶是非抽牌事件，选完前见崎鸣不应入场');
    ok(gi.me('P1').hand.map((c) => c.cid).join(',') === 'x_another_2,x_another_c3,u_yan_2'
      && gi.me('P1').grave.length === 1
      && gi.me('P1').pending.length === 1 && gi.me('P1').pending[0].kind === 'drawGravePick'
      && gi.me('P1').pending[0].mode === 'recallGraveTop', '按最近进入顺序取顶 3 张（含指令牌），墓地剩最老 1 张并挂起召回待选');
    ok(gi.action('P1', { type: 'drawGravePick', index: 2 }).ok
      && gi.me('P1').pending.length === 2 && gi.me('P1').pending[0].kind === 'slotPick'
      && gi.me('P1').pending[1].kind === 'handToGravePick', '召回选择应成功并挂起选位与墓地底待选');
    ok(gi.action('P1', { type: 'slotPick', slot: 1 }).ok, '召回选位应成功');
    ok(gi.action('P1', { type: 'handToGravePick', hand: 0 }).ok
      && gi.me('P2').hand.length === foeHand0 + 2, '第 1 张入墓地底应成功，弃牌触发进入阵亡区时（藤冈未咲双方各抽 2）');
    ok(gi.action('P1', { type: 'handToGravePick', hand: 1 }).ok
      && gi.action('P1', { type: 'handToGravePick', hand: 1 }).ok, '第 2、3 张入墓地底应成功');
    const grave = gi.me('P1').grave.map((c) => (c && c.cid) || c);
    ok(grave.length === 4 && grave[grave.length - 1] === 'u_yan_1'
      && gi.me('P1').hand.length === 1 && gi.me('P1').hand[0].cid === 'x_another_c3',
      '弃牌加入墓地底（数组开头，最老 u_yan_1 留顶），只弃 3 张、剩余指令牌留在手牌');
    ok(gi.me('P1').field.some((x) => x && x.cardId === 'u_yan_2')
      && gi.me('P1').field.some((x) => x && x.cardId === 'x_another_6'), '待选完成后召回的 u_yan_2 与见崎鸣均应入场');
  }
  { // 非交互：墓地与手牌不足时取光弃光（无空部署槽时召回的牌留在手牌）
    const g3 = fresh(), mei3 = g3.makeUnit('x_another_6', 'P1');
    g3.me('P1').hand = [{ cid: 'u_yan_4', uses: 0 }]; g3.me('P1').grave = ['u_yan_5'];
    g3.beginDeploy('P1', mei3, { slot: 0, ascend: false, log: 'test' });
    const grave3 = g3.me('P1').grave.map((c) => (c && c.cid) || c);
    ok(g3.me('P1').hand.length === 0 && grave3.length === 1 && grave3[0] === 'u_yan_4', '不足时取光弃光，弃牌入墓地底');
    ok(g3.me('P1').field.some((x) => x && x.cardId === 'u_yan_5')
      && g3.me('P1').field.some((x) => x && x.cardId === 'x_another_6'), '取回的 1 张自动召回入场，见崎鸣也应入场');
  }
  console.log('— Another：三神怜子额外抽牌弃 1 与动态隐匿 —');
  {
    const gi = fresh({ interactive: true }); // 额外抽牌由实际抽牌方手选弃 1
    put(gi, 'P1', 'x_another_7', 0);
    gi.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    gi.draw('P2', 2, '效果');
    ok(gi.me('P2').pending.length === 1 && gi.me('P2').pending[0].kind === 'handToGravePick' && !gi.me('P1').pending.length, '应由实际抽牌方挂起手选待选，不挂拥有者名下');
    ok(gi.action('P2', { type: 'handToGravePick', hand: 0 }).ok
      && gi.me('P2').grave.length === 1 && gi.me('P2').hand.length === 3, '实际抽牌方弃 1 张入墓地且效果本身不抽牌');
    const g2 = fresh();
    put(g2, 'P1', 'x_another_7', 0); put(g2, 'P1', 'x_another_7', 1);
    g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    g2.draw('P2', 1, '效果');
    ok(g2.me('P2').grave.length === 2 && g2.me('P2').hand.length === 1, '两张怜子同场时抽牌方各弃 1 张');
    const g3 = fresh();
    put(g3, 'P1', 'x_another_7', 0); g3.draw('P2', 1, '未使用行动点');
    ok(g3.me('P2').grave.length === 0 && !g3.me('P2').pending.length, '回合结束未用行动点抽牌不应触发');
  }
  { // 动态隐匿：排除自身；己方有其它隐匿单位或装置时失去，移除后恢复
    const g = fresh(), riko = put(g, 'P1', 'x_another_7', 0);
    ok(riko.kw.stealth === true, '单独在场应拥有隐匿（判定排除自身）');
    put(g, 'P1', 'x_another_5', 1);
    ok(!riko.kw.stealth, '己方有其它隐匿单位时失去隐匿');
    g.me('P1').field[1] = null; g.recalcAll();
    ok(riko.kw.stealth === true, '移除后恢复隐匿');
    g.me('P1').devices.push(g.makeUnit('x_another_5', 'P1')); g.recalcAll();
    ok(!riko.kw.stealth, '隐匿装置也计入判定');
  }
};
