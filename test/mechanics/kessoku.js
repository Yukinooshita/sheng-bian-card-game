'use strict';

/** kessoku-review / B1：冲击上下文、全场含装置目标、不登校攻防换算 */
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
};
