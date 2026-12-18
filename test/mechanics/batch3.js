'use strict';

/** 第三批机制断言：装置系统 · GQuX / BLACK SOULS 2 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;

  /* ================= 第三批：装置系统 · GQuX / BLACK SOULS 2 ================= */

  console.log('— 第三批：两套装置卡组已转正 —');
  {
    const ids = DB.decks.filter((d) => !d.wip).map((d) => d.id);
    ['gqux', 'blacksouls2'].forEach((id) => ok(ids.indexOf(id) >= 0, id + ' 应当已经去掉 wip'));
    const gq = DB.decks.find((d) => d.id === 'gqux');
    ok(gq.parts && gq.parts.some((p) => p.indexOf('装置') >= 0), '卡组说明应写出装置机制');
  }

  console.log('— 装置：不占部署槽、军警加成、可装备 —');
  {
    const g = fresh();
    g.me('P1').ap = 10;
    const mat = put(g, 'P1', 'x_gqux_1', 0);
    put(g, 'P1', 'x_gqux_1', 1);                 // 留一个军警在场上给装置加成
    const i = giveHand(g, 'P1', 'x_gqux_7');     // 浮游炮 Ⅱ
    const r = g.action('P1', { type: 'upgrade', hand: i, materials: [mat.uid] });
    ok(r.ok, '军警升变装置应当成功：' + (r.error || ''));
    const dev = g.me('P1').devices[0];
    ok(!!dev && dev.level === 2, '装置应进入 devices 区');
    ok(g.me('P1').field.filter(Boolean).length === 1, '装置不占部署槽，场上只应剩另一个军警');
    ok(dev.atk === 20 && dev.hp === 30, '军警应给装置 +10/+10，实际 ' + dev.atk + '/' + dev.hp);

    const host = g.me('P1').field[1];
    ok(g.action('P1', { type: 'attach', uid: dev.uid, host: host.uid }).ok, '装置应当可以装备');
    ok(host.atk === 20 && host.hpMax === 45, '宿主应 +20/+30，实际 ' + host.atk + '/' + host.hpMax);
    ok(g.me('P1').devices.length === 0, '装备后装置离场');
  }

  console.log('— 装置：GQuX 装备额外 +20 防御 / +20 反击 —');
  {
    const g = fresh();
    g.me('P1').ap = 10;
    const host = put(g, 'P1', 'u_yan_1', 0);
    const dev = g.makeUnit('x_gqux_12', 'P1');
    g.me('P1').devices.push(dev);
    ok(g.action('P1', { type: 'attach', uid: dev.uid, host: host.uid }).ok, 'GQuX 应当可以装备');
    ok(host.equipDefBonus === 20, '应 +20 防御');
    ok(host.equipCounter === 20, '应 +20 反击');
  }

  console.log('— 装置：魔女有装备才迅速、隐匿 —');
  {
    const g = fresh();
    const witch = put(g, 'P1', 'x_gqux_9', 0);
    g.recalcAll();
    ok(!witch.kw.swift && !witch.kw.stealth, '没有装备时不应有迅速/隐匿');
    witch.equip.push({ cid: 'x_gqux_7', atk: 10, hp: 20 });
    g.recalcAll();
    ok(witch.kw.swift && !witch.kw.flash && witch.kw.stealth, '有装备时应获得迅速/隐匿（不是闪击）');
  }

  console.log('— 装置：损失耐久触发（怀表 / 星空 / 红之惨剧）—');
  {
    const g = fresh();
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    const watch = g.makeUnit('x_blacksouls2_7', 'P1');
    g.me('P1').devices.push(watch);
    g.endTurn('P2');                             // 轮到 P1，装置掉 1 耐久
    ok(watch.dur === 2, '怀表耐久应剩 2，实际 ' + watch.dur);
    ok(foe.dmg === 10, '怀表掉耐久应对敌方全体造成 10，实际 ' + foe.dmg);

    const g2 = fresh();
    const foe2 = put(g2, 'P2', 'u_yan_1', 0, 100);
    const star = g2.makeUnit('x_blacksouls2_8', 'P1');
    g2.me('P1').devices.push(star);
    g2.endTurn('P2');
    ok(foe2.dmg === 20, '星空掉耐久应对 1 张敌方单位造成 20，实际 ' + foe2.dmg);
  }

  console.log('— 装置：古兰吉涅尔把耐久耗尽的装置召回 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_blacksouls2_6', 0);
    const watch = g.makeUnit('x_blacksouls2_7', 'P1');
    watch.dur = 1;
    g.me('P1').devices.push(watch);
    g.endTurn('P2');
    ok(g.me('P1').devices.length === 0, '耐久耗尽的装置应离场');
    ok(g.me('P1').hand.some((h) => h.cid === 'x_blacksouls2_7'), '应被古兰吉涅尔召回手牌');
  }

  console.log('— 装置：柴郡猫给装置伤害 +5 —');
  {
    const g = fresh();
    put(g, 'P2', 'u_yan_1', 0, 100);
    put(g, 'P1', 'x_blacksouls2_2', 0);           // 柴郡猫
    const watch = g.makeUnit('x_blacksouls2_7', 'P1');
    g.me('P1').devices.push(watch);
    g.endTurn('P2');
    ok(g.me('P2').field[0].dmg === 15, '10 + 5 = 15，实际 ' + g.me('P2').field[0].dmg);
  }

  console.log('— 装置：小红帽按装置数成长、紫毛复制攻血 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_blacksouls2_7', 0); // 占位
    const dev1 = g.makeUnit('x_blacksouls2_7', 'P1');
    const dev2 = g.makeUnit('x_blacksouls2_8', 'P1');
    g.me('P1').devices.push(dev1, dev2);
    const hood = put(g, 'P1', 'x_blacksouls2_5', 1);
    g.fire(hood, 'onDeploy', {});
    ok(hood.atk === 50 && hood.hpMod === 30, '2 台装置应 +30/+30，实际 ' + hood.atk + '/' + hood.hpMod);

    const g2 = fresh();
    put(g2, 'P1', 'x_gqux_1', 0);
    const z = put(g2, 'P1', 'x_gqux_4', 1);
    g2.fire(z, 'onDeploy', {});
    ok(z.equip.length === 1, '紫毛应装备 1 张，实际 ' + z.equip.length);
  }
};
