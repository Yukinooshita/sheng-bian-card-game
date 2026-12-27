'use strict';

/** kessoku-review / B1+B2：冲击上下文、全场含装置目标、不登校、四张卡改名与光环口径 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;

  const device = (g, pid) => {
    const d = g.makeUnit('x_anohana_7', pid);
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };

  console.log('— kessoku-01：冲击伤害上下文 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0); // 小智：冲击 +10，冲击抽 1
    put(g, 'P1', 'x_kessoku_4', 1); // 桃香：压制目标冲击 ×2
    const anwa = put(g, 'P1', 'x_kessoku_3', 2); // 安和昴：冲击 30
    const foe = put(g, 'P2', 'u_yan_1', 0, 300);
    foe.suppress = 1;
    g.me('P1').ap = 5;
    const before = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '安和昴攻击应当成功');
    ok(foe.dmg === 90, '10 基础 + (30+10)×2 冲击 = 90，实际 ' + foe.dmg);
    ok(g.me('P1').hand.length === before + 1, '每张小智光环每次冲击事件抽 1 张');
  }
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0);
    put(g, 'P1', 'x_kessoku_4', 1);
    const anwa = put(g, 'P1', 'x_kessoku_3', 2);
    const foe = put(g, 'P2', 'u_yan_1', 0, 300);
    g.addSuppress(foe, 1, 'P1');
    g.me('P1').ap = 9;
    const before = g.me('P1').hand.length;
    const i = giveHand(g, 'P1', 'x_kessoku_c3'); // 熙熙攘攘：40 伤害并压制，也算作冲击
    const r = g.action('P1', { type: 'command', hand: i });
    ok(r.ok, '熙熙攘攘应当可用');
    ok(foe.dmg === 100, '指令冲击 (40+10)×2 = 100，不吃基础攻击，实际 ' + foe.dmg);
    ok(foe.suppress === 2, '熙熙攘攘压制仍生效');
    ok(g.me('P1').hand.length === before + 1, '指令冲击应触发小智抽牌');
    ok(!anwa.impactUsed, '指令冲击不置 impactUsed');
  }
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0);
    put(g, 'P1', 'x_kessoku_4', 1);
    const rin = put(g, 'P1', 'x_kessoku_5', 2); // 芹香仁菜：冲击 AOE 20
    const a = put(g, 'P2', 'u_yan_1', 0, 300);
    a.suppress = 1;
    const b = put(g, 'P2', 'u_yan_1', 1, 300);
    g.me('P1').ap = 5;
    const before = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'attack', uid: rin.uid, target: { kind: 'unit', uid: a.uid } });
    ok(r.ok, '芹香仁菜攻击应当成功');
    ok(a.dmg === 100, '主目标 40 基础 + (20+10)×2 冲击 = 100，实际 ' + a.dmg);
    ok(b.dmg === 30, '未被压制目标吃 (20+10) 冲击 = 30，实际 ' + b.dmg);
    ok(g.me('P1').hand.length === before + 1, '群体冲击只抽 1 张，不按目标数翻倍');
  }

  console.log('— kessoku-02：全场含装置与手选压制候选 —');
  {
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0, 100);
    const ownDev = device(g, 'P1');
    put(g, 'P2', 'u_yan_1', 0, 100);
    const foeDev = device(g, 'P2');
    const allyT = g.resolveTargets('P1', null, 'allAlliesWithDevices', {}, {});
    const foeT = g.resolveTargets('P1', null, 'allEnemyUnitsWithDevices', {}, {});
    ok(allyT.units.length === 2 && allyT.units.includes(ownDev), '己方全场含装置命中部署槽与装置区');
    ok(foeT.units.length === 2 && foeT.units.includes(foeDev), '敌方全场含装置命中部署槽与装置区');
    ok(g.resolveTargets('P1', null, 'allAllies', {}, {}).units.length === 1, '旧 allAllies 语义不变');
    ok(g.resolveTargets('P1', null, 'allEnemyUnits', {}, {}).units.length === 1, '旧 allEnemyUnits 语义不变');
    g.me('P2').field[1] = null;
    foeDev.dead = true;
    const left = g.resolveTargets('P1', null, 'allEnemyUnitsWithDevices', {}, {});
    ok(left.units.length === 1 && !left.units.includes(foeDev), '空槽与已离场装置不命中');
  }
  {
    const g = fresh();
    const dev = device(g, 'P1');
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 'x_kessoku_c1'); // 不登校
    const r0 = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: dev.uid } });
    ok(!r0.ok, '未标记 deviceTargets 时不能选中己方装置');
    const def = DB.cards['x_kessoku_c1'];
    def.deviceTargets = true;
    try {
      const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: dev.uid } });
      ok(r.ok, 'deviceTargets: true 下能选中己方装置');
      ok(!!g.me('P1').devices[0].kw.impact, '选中的装置实际吃到了指令效果');
    } finally {
      delete def.deviceTargets;
    }
  }
  {
    const g = fresh({ interactive: true });
    const ownDev = device(g, 'P1');
    const foeDev = device(g, 'P2');
    const unsup = put(g, 'P2', 'u_yan_1', 0, 100);
    unsup.kw.unsuppressible = true;
    const hidden = put(g, 'P2', 'u_yan_1', 1, 100);
    hidden.kw.stealth = true;
    const normal = put(g, 'P2', 'u_yan_1', 2, 100);
    const anwa = g.makeUnit('x_kessoku_3', 'P1');
    g.beginDeploy('P1', anwa, { slot: 0, device: false, ascend: false, log: '' });
    ok(g.me('P1').pending.some((x) => x.kind === 'suppress'), '安和昴部署应挂起手选压制');
    const cand = g.suppressPickTargets('P1');
    ok(cand.includes(ownDev) && cand.includes(foeDev) && cand.includes(normal), '候选含双方装置与合法单位');
    ok(!cand.includes(unsup), '候选排除不可压制单位');
    ok(!cand.includes(hidden), '候选按通用隐匿判定排除');
    ok(!g.action('P1', { type: 'suppressPick', uid: unsup.uid }).ok, '不可压制单位不得被选中');
    ok(!g.action('P1', { type: 'suppressPick', uid: hidden.uid }).ok, '隐匿单位不得被选中');
    ok(g.action('P1', { type: 'suppressPick', uid: foeDev.uid }).ok, '敌方装置可被手选压制');
    ok(g.me('P2').devices[0].suppress === 1, '装置压制层数生效');

    const g2 = fresh({ interactive: true });
    const only = put(g2, 'P2', 'u_yan_1', 0, 100);
    only.kw.unsuppressible = true;
    const anwa2 = g2.makeUnit('x_kessoku_3', 'P1');
    g2.beginDeploy('P1', anwa2, { slot: 0, device: false, ascend: false, log: '' });
    ok(!g2.me('P1').pending.some((x) => x.kind === 'suppress'), '无合法目标自动跳过压制选择');
    ok(g2.me('P1').field[0] === anwa2, '跳过后部署正常完成');
  }

  console.log('— kessoku-03：不登校攻防换算与冲击次数恢复 —');
  {
    const g = fresh();
    const rupa = put(g, 'P1', 'x_kessoku_1', 0);
    const u = put(g, 'P1', 'x_kessoku_2', 1, 200); // 反击 10
    g.fire(rupa, 'onAfterDeploy', {}); // 己方全体 +10 防御
    u.equip = [{ cid: 'x_starter_1', owner: 'P1', atk: 0, hp: 0, defense: 15, counter: 25 }];
    g.recalcAll();
    const base = u.atk;
    const expect = (u.kw.counter || 0) + (u.equipCounter || 0)
      + (u.kw.defense || 0) + (u.defBonus || 0) + (u.equipDefBonus || 0);
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 'x_kessoku_c1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: u.uid } });
    ok(r.ok, '不登校应当可用');
    ok(u.atk === base + expect, '攻击增量等于当前面板反击 + 当前防御，实际 +' + (u.atk - base));
    g.killUnit(u, true);
    const again = put(g, 'P1', 'x_kessoku_2', 1);
    ok(again.atk === 15, '离场再部署后加成清空，实际 ' + again.atk);
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0); // 原本无「冲击」关键词
    u.impactUsed = true;
    u.attacksLeft = 0;
    u.tapped = true;
    g.applyEffect('P1', u, { op: 'resetImpact', target: 'self' }, {});
    ok(u.impactUsed === false, '恢复冲击');
    ok(u.attacksLeft === u.maxAttacks, '恢复攻击次数');
    ok(u.tapped === true, '不清 tapped');
    ok(!u.kw.impact, '不授予 impact 关键词');

    const an = fresh();
    const song = put(an, 'P1', 'x_anohana_5', 0); // 松雪集：受己方伤害恢复攻击次数与冲击
    song.impactUsed = true;
    song.attacksLeft = 0;
    song.tapped = true;
    an.fire(song, 'onDamaged', { amount: 10, source: song });
    ok(song.impactUsed === false && song.attacksLeft === song.maxAttacks, 'anohana resetImpact 回归通过');
    ok(song.tapped === false, '松雪集的 ready 仍清 tapped');
  }

  console.log('— kessoku-04：鲁帕部署后己方全场含装置 +10 防御 —');
  {
    const g = fresh();
    const mate = put(g, 'P1', 'u_yan_1', 0, 100);
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    const ownDev = device(g, 'P1');
    const foeDev = device(g, 'P2');
    ok(!mate.kw.defense && !ownDev.kw.defense, '部署前己方单位与装置无防御加成');
    const rupa = put(g, 'P1', 'x_kessoku_1', 1);
    g.fire(rupa, 'onAfterDeploy', {});
    ok(rupa.kw.defense === 10, '鲁帕自身 +10 防御');
    ok(mate.kw.defense === 10, '己方部署槽单位 +10 防御');
    ok(ownDev.kw.defense === 10, '己方装置 +10 防御');
    ok(!foe.kw.defense && !foeDev.kw.defense, '敌方单位与装置不受影响');
    const later = put(g, 'P1', 'u_yan_1', 2, 100);
    ok(!later.kw.defense, '后续新部署的己方单位不自动获得 +10（非光环）');
    g.killUnit(mate, true);
    g.killUnit(rupa, true);
    ok(ownDev.kw.defense === 10 && later.kw.defense == null,
      '鲁帕离场后已获得的 +10 保留至该单位离场，且不跨区域继承');
  }

  console.log('— kessoku-05：海老冢智光环冲击 +10 与抽牌 —');
  {
    ok(DB.cards['x_kessoku_2'].name === '海老冢智', '卡名海老冢智');
    const g = fresh();
    const zhi = put(g, 'P1', 'x_kessoku_2', 0);
    ok(!zhi.kw.impact, '海老冢智不带冲击关键词');
    const g0 = fresh();
    const zhi0 = g0.makeUnit('x_kessoku_2', 'P1');
    const h0 = g0.me('P1').hand.length;
    ok(g0.beginDeploy('P1', zhi0, { slot: 0, device: false, ascend: false, log: '' }).ok,
      '海老冢智应可完成部署');
    ok(g0.me('P1').hand.length === h0, '部署时不抽牌');

    const g1 = fresh();
    put(g1, 'P1', 'x_kessoku_2', 0);
    const anwa = put(g1, 'P1', 'x_kessoku_3', 1);
    const foe = put(g1, 'P2', 'u_yan_1', 0, 300);
    g1.me('P1').ap = 5;
    const b1 = g1.me('P1').hand.length;
    ok(g1.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } }).ok,
      '安和昴攻击成功');
    ok(foe.dmg === 50, '安和昴首次冲击 10 基础 + (30+10) = 50，实际 ' + foe.dmg);
    ok(g1.me('P1').hand.length === b1 + 1, '首次冲击伤害事件抽 1 张');

    const g2 = fresh();
    put(g2, 'P1', 'x_kessoku_2', 0);
    put(g2, 'P1', 'x_kessoku_2', 1);
    const dev = device(g2, 'P1');
    const foe2 = put(g2, 'P2', 'u_yan_1', 0, 300);
    ok(dev.impactBonus === 20, '己方装置也在两张海老冢智光环覆盖内，冲击 +20');
    const b2 = g2.me('P1').hand.length;
    g2.applyEffect('P1', dev, { op: 'damage', value: 20, target: 'allEnemyUnits' },
      { impact: true, impactBonus: dev.impactBonus });
    ok(foe2.dmg === 40, '装置发起的被标记冲击吃 +20，实际 ' + foe2.dmg);
    ok(g2.me('P1').hand.length === b2 + 2, '装置冲击同样按两张海老冢智光环各抽 1 张');
    const b3 = g2.me('P1').hand.length;
    ok(g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_kessoku_c3') }).ok,
      '熙熙攘攘应当可用');
    ok(foe2.dmg === 100, '两张海老冢智在场时 (40+20) = 60，累计伤害 40+60 = 100，实际 ' + foe2.dmg);
    ok(g2.me('P1').hand.length === b3 + 2, '两张光环各自独立抽牌，共 2 张');

    const g3 = fresh();
    const zhi3 = put(g3, 'P1', 'x_kessoku_2', 0);
    const anwa3 = put(g3, 'P1', 'x_kessoku_3', 1);
    const foe3 = put(g3, 'P2', 'u_yan_1', 0, 300);
    g3.killUnit(zhi3, true);
    g3.me('P1').ap = 5;
    const b4 = g3.me('P1').hand.length;
    ok(g3.action('P1', { type: 'attack', uid: anwa3.uid, target: { kind: 'unit', uid: foe3.uid } }).ok,
      '海老冢智离场后攻击成功');
    ok(foe3.dmg === 40, '海老冢智离场后 +10 消失：10 + 30 = 40，实际 ' + foe3.dmg);
    ok(g3.me('P1').hand.length === b4, '海老冢智离场后抽牌光环消失');
  }

  console.log('— kessoku-06：安和昴手选压制与一次性冲击 —');
  {
    ok(DB.cards['x_kessoku_3'].name === '安和昴', '卡名安和昴');
    const g = fresh({ interactive: true });
    const own = put(g, 'P1', 'u_yan_1', 0, 100);
    const ownUid = own.uid;
    const anwa = g.makeUnit('x_kessoku_3', 'P1');
    const anwaUid = anwa.uid;
    g.beginDeploy('P1', anwa, { slot: 1, device: false, ascend: false, log: '' });
    ok(g.me('P1').pending.some((x) => x.kind === 'suppress'), '真人有候选挂起 suppressPick 手选');
    const skip = g.action('P1', { type: 'suppressPick', skip: true });
    ok(!skip.ok && skip.error === '这个效果不能跳过', '真人有候选时不可跳过 suppressPick');
    ok(g.me('P1').pending.some((x) => x.kind === 'suppress'), '跳过被拒后 pending 仍在');
    ok(g.me('P1').field[1] === null, '跳过被拒后部署仍被暂停');
    ok(g.suppressPickTargets('P1').some((u) => u.uid === ownUid), '候选含己方部署槽单位');
    ok(g.action('P1', { type: 'suppressPick', uid: ownUid }).ok, '可选己方单位压制');
    const ownNow = g.unitOnField(ownUid);
    ok(ownNow.suppress === 1, '压制施加 1 层，压自己人也生效');
    ok(g.me('P1').field[1] && g.me('P1').field[1].uid === anwaUid, '手选后部署完成');
    g.active = 'P2';
    g.turn = 2;
    g.expireStatuses(2);
    ok(ownNow.suppress === 0, '压制到释放者另一方回合结束解除');

    const g2 = fresh();
    put(g2, 'P1', 'x_kessoku_2', 0);
    put(g2, 'P1', 'x_kessoku_4', 1);
    const hit = put(g2, 'P1', 'x_kessoku_3', 2);
    const foe = put(g2, 'P2', 'u_yan_1', 0, 300);
    foe.suppress = 1;
    g2.me('P1').ap = 10;
    ok(g2.action('P1', { type: 'attack', uid: hit.uid, target: { kind: 'unit', uid: foe.uid } }).ok,
      '首次攻击成功');
    ok(foe.dmg === 90, '首次攻击 10 基础 + (30+10)×2 冲击 = 90，实际 ' + foe.dmg);
    ok(hit.impactUsed === true, '首次攻击置 impactUsed');
    const dmg0 = foe.dmg;
    hit.attacksLeft = 1;
    g2.me('P1').ap = 10;
    ok(g2.action('P1', { type: 'attack', uid: hit.uid, target: { kind: 'unit', uid: foe.uid } }).ok,
      '第 2 次攻击成功');
    ok(foe.dmg === dmg0 + 10, '第 2 次攻击不再触发额外 30，仅基础伤害，实际增量 ' + (foe.dmg - dmg0));
  }

  console.log('— kessoku-07：河原木桃香冲击翻倍与反击抽牌 —');
  {
    const g = fresh();
    const momo = put(g, 'P1', 'x_kessoku_4', 0);
    ok(DB.cards['x_kessoku_4'].name === '河原木桃香', '卡名河原木桃香');
    ok(!momo.kw.impact, '河原木桃香不带冲击关键词');
    const anwa = put(g, 'P1', 'x_kessoku_3', 1);
    const ownSup = put(g, 'P1', 'u_yan_1', 2, 300);
    ownSup.suppress = 1;
    const plain = put(g, 'P2', 'u_yan_1', 0, 300);
    g.applyEffect('P1', anwa, { op: 'damage', value: 30, target: 'chosen' },
      { impact: true, chosenUnit: ownSup });
    ok(ownSup.dmg === 60, '被压制己方单位受冲击额外 30 时 ×2，实际 ' + ownSup.dmg);
    g.applyEffect('P1', anwa, { op: 'damage', value: 30, target: 'chosen' },
      { impact: true, chosenUnit: plain });
    ok(plain.dmg === 30, '未压制目标不翻倍，实际 ' + plain.dmg);

    const g2 = fresh();
    put(g2, 'P1', 'x_kessoku_4', 0);
    put(g2, 'P1', 'x_kessoku_4', 1);
    const guard = put(g2, 'P1', 'x_kessoku_2', 2, 200);
    const atk = put(g2, 'P2', 'u_yan_1', 0, 100);
    g2.active = 'P2';
    g2.me('P2').ap = 5;
    const b2 = g2.me('P1').hand.length;
    ok(g2.action('P2', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: guard.uid } }).ok,
      '反击攻击成功');
    ok(g2.me('P1').hand.length === b2 + 2, '两张桃香在场每次反击各抽 1 张，共 2 张');
    atk.attacksLeft = 2;
    g2.me('P2').ap = 5;
    ok(g2.action('P2', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: guard.uid } }).ok,
      '再次攻击成功');
    ok(g2.me('P1').hand.length === b2 + 4, '两次反击 × 两张桃香光环共抽 4 张');

    const g3 = fresh();
    put(g3, 'P1', 'x_kessoku_4', 0);
    const quiet = put(g3, 'P1', 'u_yan_1', 1, 200);
    const atk3 = put(g3, 'P2', 'u_yan_1', 0, 100);
    g3.active = 'P2';
    g3.me('P2').ap = 5;
    const b3 = g3.me('P1').hand.length;
    ok(g3.action('P2', { type: 'attack', uid: atk3.uid, target: { kind: 'unit', uid: quiet.uid } }).ok,
      '无反击攻击成功');
    ok(g3.me('P1').hand.length === b3, '反击为 0 不触发反击抽牌');
    const g4 = fresh();
    put(g4, 'P1', 'x_kessoku_4', 0);
    const guard4 = put(g4, 'P1', 'x_kessoku_2', 1, 200);
    const atk4 = put(g4, 'P2', 'u_yan_1', 0, 100);
    atk4.blockGranted = true;
    g4.active = 'P2';
    g4.me('P2').ap = 5;
    const b4 = g4.me('P1').hand.length;
    ok(g4.action('P2', { type: 'attack', uid: atk4.uid, target: { kind: 'unit', uid: guard4.uid } }).ok,
      '格挡攻击成功');
    ok(g4.me('P1').hand.length === b4, '反击被格挡免伤不触发反击抽牌');

    const g5 = fresh();
    const momo5 = put(g5, 'P1', 'x_kessoku_4', 0);
    const guard5 = put(g5, 'P1', 'u_yan_1', 1, 200);
    const anwa5 = put(g5, 'P1', 'x_kessoku_3', 2);
    const foe5 = put(g5, 'P2', 'u_yan_1', 0, 300);
    foe5.suppress = 1;
    g5.killUnit(momo5, true);
    ok(!guard5.counterDraw && !guard5.impactVsSuppressed, '桃香离场后两光环同时消失');
    g5.me('P1').ap = 5;
    ok(g5.action('P1', { type: 'attack', uid: anwa5.uid, target: { kind: 'unit', uid: foe5.uid } }).ok,
      '桃香离场后攻击成功');
    ok(foe5.dmg === 40, '桃香离场后压制目标冲击不翻倍：10 + 30 = 40，实际 ' + foe5.dmg);
  }
};
