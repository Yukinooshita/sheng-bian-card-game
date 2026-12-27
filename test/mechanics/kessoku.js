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
  const cmd = (g, pid, cid, target) => { g.me(pid).ap = 99; return g.action(pid, { type: 'command', hand: giveHand(g, pid, cid), target }).ok; };
  const attack = (g, pid, uid, tgt) => { g.me(pid).ap = 99; return g.action(pid, { type: 'attack', uid, target: { kind: 'unit', uid: tgt } }).ok; };

  console.log('— kessoku-01：冲击伤害上下文 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0); put(g, 'P1', 'x_kessoku_4', 1); // 小智 +10 抽 1 / 桃香 ×2
    const anwa = put(g, 'P1', 'x_kessoku_3', 2); // 安和昴：冲击 30
    const foe = put(g, 'P2', 'u_yan_1', 0, 300); foe.suppress = 1;
    g.me('P1').ap = 5; const before = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '安和昴攻击应当成功');
    ok(foe.dmg === 90, '10 基础 + (30+10)×2 冲击 = 90，实际 ' + foe.dmg);
    ok(g.me('P1').hand.length === before + 1, '每张小智光环每次冲击事件抽 1 张');
  }
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0); put(g, 'P1', 'x_kessoku_4', 1);
    const anwa = put(g, 'P1', 'x_kessoku_3', 2), foe = put(g, 'P2', 'u_yan_1', 0, 300);
    g.addSuppress(foe, 1, 'P1'); g.me('P1').ap = 9; const before = g.me('P1').hand.length;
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
    put(g, 'P1', 'x_kessoku_2', 0); put(g, 'P1', 'x_kessoku_4', 1);
    const rin = put(g, 'P1', 'x_kessoku_5', 2); // 井芹仁菜：冲击 AOE 20
    const a = put(g, 'P2', 'u_yan_1', 0, 300); a.suppress = 1;
    const b = put(g, 'P2', 'u_yan_1', 1, 300);
    g.me('P1').ap = 5; const before = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'attack', uid: rin.uid, target: { kind: 'unit', uid: a.uid } });
    ok(r.ok, '井芹仁菜攻击应当成功');
    ok(a.dmg === 100, '主目标 40 基础 + (20+10)×2 冲击 = 100，实际 ' + a.dmg);
    ok(b.dmg === 30, '未被压制目标吃 (20+10) 冲击 = 30，实际 ' + b.dmg);
    ok(g.me('P1').hand.length === before + 1, '群体冲击只抽 1 张，不按目标数翻倍');
  }

  console.log('— kessoku-02：全场含装置与手选压制候选 —');
  {
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0, 100); const ownDev = device(g, 'P1');
    put(g, 'P2', 'u_yan_1', 0, 100); const foeDev = device(g, 'P2');
    const allyT = g.resolveTargets('P1', null, 'allAlliesWithDevices', {}, {});
    const foeT = g.resolveTargets('P1', null, 'allEnemyUnitsWithDevices', {}, {});
    ok(allyT.units.length === 2 && allyT.units.includes(ownDev), '己方全场含装置命中部署槽与装置区');
    ok(foeT.units.length === 2 && foeT.units.includes(foeDev), '敌方全场含装置命中部署槽与装置区');
    ok(g.resolveTargets('P1', null, 'allAllies', {}, {}).units.length === 1, '旧 allAllies 语义不变');
    ok(g.resolveTargets('P1', null, 'allEnemyUnits', {}, {}).units.length === 1, '旧 allEnemyUnits 语义不变');
    g.me('P2').field[1] = null; foeDev.dead = true;
    const left = g.resolveTargets('P1', null, 'allEnemyUnitsWithDevices', {}, {});
    ok(left.units.length === 1 && !left.units.includes(foeDev), '空槽与已离场装置不命中');
  }
  {
    const g = fresh();
    const dev = device(g, 'P1');
    const foe = put(g, 'P2', 'x_kessoku_2', 0, 100);
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 'x_kessoku_c1'); // 不登校：双方单位与装置
    ok(g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: dev.uid, side: 'ally' } }).ok,'deviceTargets: true 下能选中己方装置');
    ok(g.me('P1').devices[0].kw.impact == null, '不赋予冲击关键词');
    g.me('P1').ap = 9;
    const i2 = giveHand(g, 'P1', 'x_kessoku_c1');
    ok(g.action('P1', { type: 'command', hand: i2, target: { kind: 'unit', uid: foe.uid } }).ok,'也能选中敌方单位');
    ok(foe.atk === 25, '敌方单位获得反击 + 防御的攻击，实际 ' + foe.atk);
  }
  {
    const g = fresh({ interactive: true });
    const ownDev = device(g, 'P1'), foeDev = device(g, 'P2');
    const unsup = put(g, 'P2', 'u_yan_1', 0, 100); unsup.kw.unsuppressible = true;
    const hidden = put(g, 'P2', 'u_yan_1', 1, 100); hidden.kw.stealth = true;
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
    const only = put(g2, 'P2', 'u_yan_1', 0, 100); only.kw.unsuppressible = true;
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
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: u.uid, side: 'ally' } });
    ok(r.ok, '不登校应当可用');
    ok(u.atk === base + expect, '攻击增量等于当前面板反击 + 当前防御，实际 +' + (u.atk - base));
    g.killUnit(u, true);
    const again = put(g, 'P1', 'x_kessoku_2', 1);
    ok(again.atk === 15, '离场再部署后加成清空，实际 ' + again.atk);
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0); // 原本无「冲击」关键词
    u.impactUsed = true; u.attacksLeft = 0; u.tapped = true;
    g.applyEffect('P1', u, { op: 'resetImpact', target: 'self' }, {});
    ok(u.impactUsed === false, '恢复冲击');
    ok(u.attacksLeft === u.maxAttacks, '恢复攻击次数');
    ok(u.tapped === true, '不清 tapped');
    ok(!u.kw.impact, '不授予 impact 关键词');
    const an = fresh();
    const song = put(an, 'P1', 'x_anohana_5', 0); // 松雪集：受己方伤害恢复攻击次数与冲击
    song.impactUsed = true; song.attacksLeft = 0; song.tapped = true;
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
    ok(ownDev.kw.defense === 10 && later.kw.defense == null,'鲁帕离场后已获得的 +10 保留至该单位离场，且不跨区域继承');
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
    ok(g0.beginDeploy('P1', zhi0, { slot: 0, device: false, ascend: false, log: '' }).ok,'海老冢智应可完成部署');
    ok(g0.me('P1').hand.length === h0, '部署时不抽牌');

    const g1 = fresh();
    put(g1, 'P1', 'x_kessoku_2', 0);
    const anwa = put(g1, 'P1', 'x_kessoku_3', 1);
    const foe = put(g1, 'P2', 'u_yan_1', 0, 300);
    g1.me('P1').ap = 5;
    const b1 = g1.me('P1').hand.length;
    ok(g1.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } }).ok,'安和昴攻击成功');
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
    ok(g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_kessoku_c3') }).ok,'熙熙攘攘应当可用');
    ok(foe2.dmg === 100, '两张海老冢智在场时 (40+20) = 60，累计伤害 40+60 = 100，实际 ' + foe2.dmg);
    ok(g2.me('P1').hand.length === b3 + 2, '两张光环各自独立抽牌，共 2 张');

    const g3 = fresh();
    const zhi3 = put(g3, 'P1', 'x_kessoku_2', 0);
    const anwa3 = put(g3, 'P1', 'x_kessoku_3', 1);
    const foe3 = put(g3, 'P2', 'u_yan_1', 0, 300);
    g3.killUnit(zhi3, true);
    g3.me('P1').ap = 5;
    const b4 = g3.me('P1').hand.length;
    ok(g3.action('P1', { type: 'attack', uid: anwa3.uid, target: { kind: 'unit', uid: foe3.uid } }).ok,'海老冢智离场后攻击成功');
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
    ok(g2.action('P1', { type: 'attack', uid: hit.uid, target: { kind: 'unit', uid: foe.uid } }).ok,'首次攻击成功');
    ok(foe.dmg === 90, '首次攻击 10 基础 + (30+10)×2 冲击 = 90，实际 ' + foe.dmg);
    ok(hit.impactUsed === true, '首次攻击置 impactUsed');
    const dmg0 = foe.dmg;
    hit.attacksLeft = 1;
    g2.me('P1').ap = 10;
    ok(g2.action('P1', { type: 'attack', uid: hit.uid, target: { kind: 'unit', uid: foe.uid } }).ok,'第 2 次攻击成功');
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
    ok(g2.action('P2', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: guard.uid } }).ok,'反击攻击成功');
    ok(g2.me('P1').hand.length === b2 + 2, '两张桃香在场每次反击各抽 1 张，共 2 张');
    atk.attacksLeft = 2;
    g2.me('P2').ap = 5;
    ok(g2.action('P2', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: guard.uid } }).ok,'再次攻击成功');
    ok(g2.me('P1').hand.length === b2 + 4, '两次反击 × 两张桃香光环共抽 4 张');

    const g3 = fresh();
    put(g3, 'P1', 'x_kessoku_4', 0);
    const quiet = put(g3, 'P1', 'u_yan_1', 1, 200);
    const atk3 = put(g3, 'P2', 'u_yan_1', 0, 100);
    g3.active = 'P2';
    g3.me('P2').ap = 5;
    const b3 = g3.me('P1').hand.length;
    ok(g3.action('P2', { type: 'attack', uid: atk3.uid, target: { kind: 'unit', uid: quiet.uid } }).ok,'无反击攻击成功');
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
  console.log('— kessoku-08：井芹仁菜冲击 AOE 含装置 —');
  {
    ok(DB.cards['x_kessoku_5'].name === '井芹仁菜', '卡名井芹仁菜');
    const g = fresh(), rin = put(g, 'P1', 'x_kessoku_5', 0), mate = put(g, 'P1', 'u_yan_1', 1, 100);
    const foeA = put(g, 'P2', 'u_yan_1', 0, 200), foeDev = device(g, 'P2');
    foeDev.kw.defense = 5; g.recalcAll();
    const before = g.me('P1').hand.length;
    ok(attack(g, 'P1', rin.uid, foeA.uid), '井芹仁菜攻击应当成功');
    ok(foeA.dmg === 60, '主目标 40 基础 + 20 冲击 = 60，实际 ' + foeA.dmg);
    ok(foeDev.dmg === 15, '敌方装置吃 20 冲击经 5 防御减免为 15，实际 ' + foeDev.dmg);
    ok(mate.dmg === 0, '己方单位不受冲击 AOE 影响');
    ok(g.me('P1').hand.length === before, '无海老冢智光环时不额外抽牌');
    ok(rin.impactUsed === true, '首次攻击置 impactUsed');
    rin.attacksLeft = 1; const d0 = foeDev.dmg;
    ok(attack(g, 'P1', rin.uid, foeA.uid), '第 2 次攻击成功');
    ok(foeDev.dmg === d0, '第 2 次攻击不再触发冲击 AOE');
  }
  {
    ok(DB.cards['x_kessoku_5'].effects.onAttack[0].cond.hasAttackTarget === true, '冲击 AOE 门控 attackTarget');
    const g = fresh(), rin = put(g, 'P1', 'x_kessoku_5', 0);
    const dev = device(g, 'P2'); dev.kw.defense = 5; g.recalcAll();
    g.me('P1').ap = 99;
    ok(g.action('P1', { type: 'attack', uid: rin.uid, target: { kind: 'player' } }).ok, '井芹仁菜攻击玩家成功');
    ok(dev.dmg === 0 && !rin.impactUsed, '攻击玩家不触发冲击 AOE、不消耗 impactUsed');
    const foe = put(g, 'P2', 'u_yan_1', 0, 200);
    rin.attacksLeft = 1; g.me('P1').ap = 99;
    ok(attack(g, 'P1', rin.uid, foe.uid) && dev.dmg === 15 && rin.impactUsed, '随后首次攻击单位装置吃 15 并置 impactUsed');
    const d0 = dev.dmg; rin.attacksLeft = 1; g.me('P1').ap = 99;
    ok(attack(g, 'P1', rin.uid, foe.uid) && dev.dmg === d0, '第 2 次攻击不再触发冲击 AOE');
  }
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0); put(g, 'P1', 'x_kessoku_4', 1);
    const rin = put(g, 'P1', 'x_kessoku_5', 2);
    const a = put(g, 'P2', 'u_yan_1', 0, 300), b = put(g, 'P2', 'u_yan_1', 1, 300); a.suppress = 1;
    const dev = device(g, 'P2'); dev.baseHp = 300; g.recalcAll(); dev.suppress = 1;
    const before = g.me('P1').hand.length;
    ok(attack(g, 'P1', rin.uid, a.uid), '井芹仁菜攻击成功');
    ok(a.dmg === 100, '被压制主目标 40 + (20+10)×2 = 100，实际 ' + a.dmg);
    ok(b.dmg === 30, '未压制目标 (20+10) = 30，实际 ' + b.dmg);
    ok(dev.dmg === 60, '被压制敌方装置 (20+10)×2 = 60，实际 ' + dev.dmg);
    ok(g.me('P1').hand.length === before + 1, '群体冲击只按光环抽 1 张，不按目标数翻倍');
  }
  {
    const g = fresh(), rin = g.makeUnit('x_kessoku_5', 'P1');
    ok(rin.sick === true, '部署当回合带召唤失调');
    ok(g.beginDeploy('P1', rin, { slot: 0, device: false, ascend: false, log: '' }).ok, '井芹仁菜可部署');
    const foe = put(g, 'P2', 'u_yan_1', 0, 200);
    ok(attack(g, 'P1', rin.uid, foe.uid), '闪击可部署同回合攻击');
    ok(g.action('P1', { type: 'endTurn' }).ok && g.action('P2', { type: 'endTurn' }).ok, '双方回合结束');
    ok(g.me('P1').field[0] === null, '耐久 1 在己方回合开始耗尽离场');
    ok(g.me('P1').discard.some((c) => (typeof c === 'string' ? c : c.cid) === 'x_kessoku_5'), '耐久耗尽进弃牌区');
  }
  console.log('— kessoku-09：不登校双方手选、无冲击赋予与次数恢复 —');
  {
    const c1 = DB.cards['x_kessoku_c1'];
    ok(c1.text.indexOf('使其攻击也算作冲击') < 0, '卡面文案无「使其攻击也算作冲击」');
    ok(c1.target === 'unit' && c1.deviceTargets === true, '目标为双方场上任意单位或装置');
    ok(!c1.effects.some((e) => e.op === 'kwAdd' && e.key === 'impact'), '接线去掉 kwAdd impact 1');
    const g = fresh(), ownDev = g.makeUnit('u_yan_1', 'P1');
    ownDev.kw.counter = 15; ownDev.kw.defense = 10; g.me('P1').devices.push(ownDev);
    const self = put(g, 'P1', 'x_kessoku_2', 0, 100), foe = put(g, 'P2', 'x_kessoku_2', 0, 100);
    const ally = (u) => ({ kind: 'unit', uid: u.uid, side: 'ally' });
    ok(cmd(g, 'P1', 'x_kessoku_c1', ally(ownDev)), '可选中己方装置');
    ok(ownDev.atk === 30, '己方装置加当前面板反击+防御，实际 ' + ownDev.atk);
    ok(cmd(g, 'P1', 'x_kessoku_c1', ally(ownDev)), '两张不登校可叠加');
    ok(ownDev.atk === 55, '叠加为两倍当前反击+防御，实际 ' + ownDev.atk);
    ok(cmd(g, 'P1', 'x_kessoku_c1', ally(self)), '可选中自身');
    ok(self.atk === 25, '自身获得反击 10 攻击，实际 ' + self.atk);
    ok(cmd(g, 'P1', 'x_kessoku_c1', { kind: 'unit', uid: foe.uid }), '可选中敌方单位');
    ok(foe.atk === 25, '敌方单位照常获得反击+防御攻击，实际 ' + foe.atk);
    const g0 = fresh(); g0.me('P1').ap = 9;
    const i0 = giveHand(g0, 'P1', 'x_kessoku_c1');
    ok(!g0.action('P1', { type: 'command', hand: i0, target: { kind: 'unit', uid: 'none' } }).ok, '双方均无合法目标时指令入口拒绝');
    ok(g0.me('P1').ap === 9 && g0.me('P1').hand[i0].cid === 'x_kessoku_c1', '拒绝时不扣费、手牌不变');
  }
  {
    const g = fresh(), rin = put(g, 'P1', 'x_kessoku_5', 0, 100);
    rin.impactUsed = true; rin.tapped = true; rin.attacksLeft = 0;
    const foe = put(g, 'P2', 'u_yan_1', 0, 300);
    ok(cmd(g, 'P1', 'x_kessoku_c1', { kind: 'unit', uid: rin.uid, side: 'ally' }), '对已用冲击的单位施放不登校');
    ok(rin.impactUsed === false && rin.attacksLeft === rin.maxAttacks, '恢复冲击与攻击次数');
    ok(rin.tapped === true, '不清 tapped');
    rin.tapped = false;
    ok(attack(g, 'P1', rin.uid, foe.uid), '恢复后冲击可再次触发');
    ok(rin.impactUsed === true && foe.dmg === rin.atk + 20, '恢复后再触发 20 点冲击 AOE，实际冲击 ' + (foe.dmg - rin.atk));
    const plain = put(g, 'P1', 'u_yan_1', 1, 100);
    ok(cmd(g, 'P1', 'x_kessoku_c1', { kind: 'unit', uid: plain.uid, side: 'ally' }), '对无冲击单位施放不登校');
    ok(!plain.kw.impact, '无冲击单位仍无冲击');
    const immune = put(g, 'P2', 'u_yan_1', 1, 100); immune.kw.immuneCmd = true;
    const baseAtk = immune.atk;
    ok(cmd(g, 'P1', 'x_kessoku_c1', { kind: 'unit', uid: immune.uid }), '敌方免疫单位可被指令选中并正常施放');
    ok(immune.atk === baseAtk && g.me('P1').ap < 99, '敌方免疫整段跳过、照常扣费');
  }
  console.log('— kessoku-10：刺有刺无己方全场 +20 防御与反击 —');
  {
    const g = fresh(), ally = put(g, 'P1', 'u_yan_1', 0, 200), ownDev = device(g, 'P1');
    const foe = put(g, 'P2', 'u_yan_1', 0, 200), foeDev = device(g, 'P2');
    const handCard = { cid: 'x_kessoku_2', uses: 0 };
    g.me('P1').hand.push(handCard); g.me('P1').discard.push({ cid: 'x_kessoku_2' });
    ok(cmd(g, 'P1', 'x_kessoku_c2'), '刺有刺无可用');
    ok(ally.kw.defense === 20 && ally.kw.counter === 20, '己方部署槽单位 +20 防御、+20 反击');
    ok(ownDev.kw.defense === 20 && ownDev.kw.counter === 20, '己方装置 +20 防御、+20 反击');
    ok(!foe.kw.defense && !foe.kw.counter && !foeDev.kw.defense && !foeDev.kw.counter, '敌方单位与装置不受影响');
    ok(!handCard.defense && !handCard.counter && !g.me('P1').discard[0].defense, '手牌/弃牌区不受影响');
    ok(cmd(g, 'P1', 'x_kessoku_c2'), '第二张刺有刺无可用');
    ok(ally.kw.defense === 40 && ally.kw.counter === 40, '两次叠加 +40/+40');
    ok(ownDev.kw.defense === 40 && ownDev.kw.counter === 40, '己方装置同样叠加 +40/+40');
    const later = put(g, 'P1', 'u_yan_1', 1, 200);
    ok(!later.kw.defense && !later.kw.counter, '新部署单位不带加成，证明非光环');
  }
  {
    const g = fresh(), guard = put(g, 'P1', 'u_yan_1', 0, 200);
    ok(cmd(g, 'P1', 'x_kessoku_c2'), '刺有刺无可用');
    const atk = put(g, 'P2', 'u_yan_1', 0, 200); g.active = 'P2';
    ok(attack(g, 'P2', atk.uid, guard.uid), '敌方攻击成功');
    ok(atk.dmg === 20, '反击 +20 实际反伤 20，实际 ' + atk.dmg);
    const before = guard.dmg;
    ok(cmd(g, 'P2', 'x_starter_c2', { kind: 'unit', uid: guard.uid }), '施放 50 伤害指令');
    ok(guard.dmg === before + 30, '防御 +20 对 50 指令伤害减免为 30，实际 ' + (guard.dmg - before));
  }
  {
    const g = fresh(); ok(g.fieldUnits('P1').length === 0, '空场');
    const ap0 = g.me('P1').ap, i = giveHand(g, 'P1', 'x_kessoku_c2');
    ok(g.action('P1', { type: 'command', hand: i }).ok, '空场也能打出');
    ok(g.me('P1').ap === ap0 - 2, '扣 2 费');
    ok(g.me('P1').discard.some((c) => (typeof c === 'string' ? c : c.cid) === 'x_kessoku_c2'), '进弃牌区');
  }
  console.log('— kessoku-11：熙熙攘攘伤害先于压制、冲击指令 —');
  {
    const c3 = DB.cards['x_kessoku_c3'];
    ok(c3.effects[0].impactCommand === true, '伤害带 impactCommand 标记');
    ok(c3.effects[0].target === 'allEnemyUnitsWithDevices' && c3.effects[1].target === 'allEnemyUnitsWithDevices',
      '伤害与压制目标均为敌方全场含装置');
    ok(c3.effects.indexOf(c3.effects[0]) < c3.effects.indexOf(c3.effects[1]), '伤害先于压制');
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0); put(g, 'P1', 'x_kessoku_4', 1);
    const anwa = put(g, 'P1', 'x_kessoku_3', 2);
    const sup = put(g, 'P2', 'u_yan_1', 0, 300), plain = put(g, 'P2', 'u_yan_1', 1, 300);
    const supDev = device(g, 'P2'); supDev.baseHp = 300; g.recalcAll();
    const plainDev = device(g, 'P2'); plainDev.baseHp = 300; g.recalcAll();
    g.addSuppress(sup, 1, 'P1'); g.addSuppress(supDev, 1, 'P1');
    const before = g.me('P1').hand.length;
    ok(cmd(g, 'P1', 'x_kessoku_c3'), '熙熙攘攘应当可用');
    ok(sup.dmg === 100 && supDev.dmg === 100, '被压制单位/装置 (40+10)×2 = 100，实际 ' + sup.dmg + '/' + supDev.dmg);
    ok(plain.dmg === 50 && plainDev.dmg === 50, '未压制单位/装置 40+10 = 50，实际 ' + plain.dmg + '/' + plainDev.dmg);
    ok(sup.suppress === 2 && supDev.suppress === 2 && plain.suppress === 1 && plainDev.suppress === 1, '伤害后敌方单位与装置各得 1 层压制');
    ok(!anwa.impactUsed && anwa.dmg === 0, '不触发 onAttack、不消耗 impactUsed');
    ok(g.me('P1').hand.length === before + 1, '每张海老冢智光环抽 1 张，不按目标数翻倍');
  }
  {
    const g = fresh();
    put(g, 'P1', 'x_kessoku_2', 0); put(g, 'P1', 'x_kessoku_4', 1);
    const unsup = put(g, 'P2', 'u_yan_1', 0, 300); unsup.kw.unsuppressible = true;
    const immune = put(g, 'P2', 'u_yan_1', 1, 300); immune.kw.immuneCmd = true;
    const dev = device(g, 'P2'); dev.baseHp = 300; g.recalcAll();
    ok(cmd(g, 'P1', 'x_kessoku_c3'), '熙熙攘攘可用');
    ok(unsup.dmg === 50 && unsup.suppress === 0, '不可压制者伤害照常 50、跳过压制');
    ok(immune.dmg === 0 && immune.suppress === 0, '不受敌方指令影响者伤害与压制均跳过');
    ok(dev.dmg === 50 && dev.suppress === 1, '敌方装置伤害 50 并压制 1 层');
  }
  {
    const g = fresh(); put(g, 'P1', 'x_kessoku_2', 0); g.me('P1').ap = 99;
    const before = g.me('P1').hand.length, i = giveHand(g, 'P1', 'x_kessoku_c3');
    ok(g.action('P1', { type: 'command', hand: i }).ok, '敌方空场也能打出');
    ok(g.me('P1').ap === 96, '扣 3 费');
    ok(g.me('P1').hand.length === before + 1, '空场冲击仍按光环抽 1 张，指令离手');
    ok(g.record().actions[g.record().actions.length - 1].action.type === 'command', '指令进对局记录');
    const gq = fresh(), foeQ = put(gq, 'P2', 'u_yan_1', 0, 300);
    put(gq, 'P1', 'x_kessoku_2', 0);
    gq.queueThen('P1', null,
      [{ op: 'damage', value: 40, target: 'allEnemyUnitsWithDevices', impactCommand: true }],
      { impactCommand: true });
    gq.drainThen();
    ok(foeQ.dmg === 50, 'impactCommand 在 queueThen/drainThen 快照回放中保持，实际 ' + foeQ.dmg);
  }
};
