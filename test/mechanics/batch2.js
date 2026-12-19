'use strict';

/** 第二批机制断言：黑岩 / 寒蝉 / 轻音 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;

  console.log('— 第二批：三套卡组已转正 —');
  {
    const ids = DB.decks.filter((d) => !d.wip).map((d) => d.id);
    ['blackrock', 'higurashi', 'keion'].forEach((id) => ok(ids.indexOf(id) >= 0, id + ' 应当已经去掉 wip'));
  }

  console.log('— 黑岩：战轮妖精阵亡，双方各弃 1 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_1', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.killUnit(u, true);
    ok(g.me('P1').hand.length === 1, '自己应弃 1 张，实际 ' + g.me('P1').hand.length);
    ok(g.me('P2').hand.length === 1, '对手应弃 1 张，实际 ' + g.me('P2').hand.length);
  }

  console.log('— 黑岩：黑金锯手遏制 / 没有目标就弃牌 —');
  {
    const g = fresh();
    const foe = put(g, 'P2', 'u_yan_1', 0);
    const saw = put(g, 'P1', 'x_blackrock_2', 0);
    g.fire(saw, 'onDeploy', {});
    ok(foe.suppress === 1, '有敌方单位时应被遏制 1 层，实际 ' + foe.suppress);

    const g2 = fresh();
    const saw2 = put(g2, 'P1', 'x_blackrock_2', 0);
    g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g2.fire(saw2, 'onDeploy', {});
    ok(g2.me('P2').hand.length === 0, '没有目标时应改为敌方弃 1 张');
  }

  console.log('— 黑岩：死亡主宰在手牌里累积 +20/+20 —');
  {
    const g = fresh();
    g.me('P2').hand = [{ cid: 'x_blackrock_3', uses: 0 }];
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g.discardRandom('P1', 1);
    const h = g.me('P2').hand[0];
    ok(h.hAtk === 20 && h.hHp === 20, '敌方弃 1 张后手牌应累计 +20/+20，实际 ' + h.hAtk);
    const unit = g.placeUnit('P2', h, 'x_blackrock_3');
    ok(unit.atkMod === 20, '部署时应把累积加成带上，实际 ' + unit.atkMod);
  }

  console.log('— 黑岩：黑岩射手击杀，敌方弃 2 —');
  {
    const g = fresh();
    const atk = put(g, 'P1', 'x_blackrock_4', 0);
    const foe = put(g, 'P2', 'u_yan_1', 0, 5);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '攻击应当成功');
    ok(g.me('P2').hand.length === 1, '击杀后敌方应弃 2 张，实际 ' + g.me('P2').hand.length);
  }

  console.log('— 黑岩：力量不能由 Ⅳ 升变 —');
  {
    const g = fresh();
    const mat = put(g, 'P1', 'x_blackrock_4', 0);
    const i = giveHand(g, 'P1', 'x_blackrock_5');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    ok(!r.ok && /无法由/.test(r.error), '应当拒绝由 Ⅳ 升变，实际 ' + JSON.stringify(r));
  }

  console.log('— 黑岩：抽牌封锁（由宇 / 力量）—');
  {
    const g = fresh();
    put(g, 'P2', 'x_blackrock_7', 0); // 由宇
    const before = g.me('P1').hand.length;
    g.draw('P1', 1, '回合开始');
    ok(g.me('P1').hand.length === before, '由宇在场时双方回合开始都不能抽牌');

    const g2 = fresh();
    put(g2, 'P1', 'x_blackrock_5', 0); // 力量
    const b2 = g2.me('P2').hand.length;
    g2.draw('P2', 1, '未使用行动点');
    ok(g2.me('P2').hand.length === b2, '力量在场时敌方回合结束不能抽牌');
  }

  console.log('— 黑岩：狂岩射手击杀，双方各弃 3 —');
  {
    const g = fresh();
    const atk = put(g, 'P1', 'x_blackrock_6', 0);
    const foe = put(g, 'P2', 'u_yan_1', 0, 5);
    g.me('P1').hand = new Array(5).fill({ cid: 'u_yan_1', uses: 0 });
    g.me('P2').hand = new Array(5).fill({ cid: 'u_yan_1', uses: 0 });
    g.me('P1').ap = 9;
    g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(g.me('P1').hand.length === 2 && g.me('P2').hand.length === 2, '双方都应弃 3 张');
  }

  console.log('— 黑岩：暴走完全遏制最低单位并检索额外卡 —');
  {
    const g = fresh();
    const low = put(g, 'P1', 'x_blackrock_1', 0);
    const foeLow = put(g, 'P2', 'u_yan_1', 0);
    const big = put(g, 'P2', 'x_blackrock_4', 1);
    const i = giveHand(g, 'P1', 'x_blackrock_c3');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: i });
    ok(r.ok, '暴走应当可用');
    ok(low.suppress === 2, '最低等级单位应被完全遏制（2 层），实际 ' + low.suppress);
    ok(foeLow.suppress === 2, '敌方最低等级单位也应被完全遏制');
    ok(big.suppress === 0, '更高等级的单位不应被遏制');
    ok(g.me('P1').hand.some((c) => c.cid === 'x_blackrock_6' || c.cid === 'x_blackrock_7'), '应检索到狂岩射手或由宇');
  }

  console.log('— 黑岩：小小鸟把阵亡区单位变成装备并修复 —');
  {
    const g = fresh();
    const big = put(g, 'P1', 'x_blackrock_4', 0, 75);
    big.dmg = 40;
    g.me('P1').grave = ['u_yan_2', 'u_yan_3'];
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 'x_blackrock_c2');
    const r = g.action('P1', { type: 'command', hand: i, target: { side: 'ally', uid: big.uid } });
    ok(r.ok, '小小鸟应当可用');
    ok(big.equip.length === 2, '应继承 2 张装备，实际 ' + big.equip.length);
    ok(big.dmg === 0, '应被修复，实际 dmg ' + big.dmg);
  }

  console.log('— 寒蝉：梨花回合结束抽 1 弃 1 并对己方 10 伤害 —');
  {
    const g = fresh();
    const rika = put(g, 'P1', 'x_higurashi_1', 0, 100);
    put(g, 'P1', 'u_yan_1', 1, 100);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.fire(rika, 'onTurnEnd', {});
    ok(g.me('P1').hand.length === 2, '抽 1 弃 1 后手牌数不变，实际 ' + g.me('P1').hand.length);
    const hurt = g.me('P1').field.filter(Boolean).reduce((n, u) => n + u.dmg, 0);
    ok(hurt === 10, '应对随机己方单位造成 10 伤害，实际 ' + hurt);
  }

  console.log('— 寒蝉：沙都子受伤，双方各弃 1 并抽回 —');
  {
    const g = fresh();
    const sato = put(g, 'P1', 'x_higurashi_2', 0, 100);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.damageUnit(sato, 10, {});
    ok(g.me('P1').hand.length === 1, '自己应弃 1 张（沙都子本身没被弃），实际 ' + g.me('P1').hand.length);
    ok(g.me('P2').hand.length === 1, '对手应弃 1 张');
    // 沙都子从手牌被弃掉时才抽 1（弃掉时口径：只认手牌弃牌）
    g.me('P1').hand = [{ cid: 'x_higurashi_2', uses: 0 }];
    g.discardNow('P1', 1, [0]);
    ok(g.me('P1').discard.indexOf('x_higurashi_2') >= 0, '沙都子应从手牌进弃牌区');
    ok(g.me('P1').hand.length === 1, '沙都子从手牌被弃掉时应抽 1 张，实际 ' + g.me('P1').hand.length);
    // 非手牌路径进弃牌区不触发弃掉时
    const gField = fresh();
    put(gField, 'P1', 'x_higurashi_2', 0, 100);
    gField.me('P1').hand = [];
    gField.me('P1').deck = ['u_yan_1', 'u_yan_1'];
    gField.toDiscard('P1', 'x_higurashi_2');
    ok(gField.me('P1').hand.length === 0, '沙都子从场上进弃牌区不应触发弃掉时（不抽牌）');
  }

  console.log('— 寒蝉：魅音/诗音与御灶神流转 —');
  {
    const g = fresh();
    const mion = put(g, 'P1', 'x_higurashi_3', 0);
    g.fire(mion, 'onDeploy', {});
    ok(g.me('P2').discard.indexOf('x_higurashi_ct1') >= 0, '部署应把御灶神放进敌方弃牌区');
    g.killUnit(mion, true);
    ok(g.me('P1').discard.indexOf('x_higurashi_6') >= 0, '阵亡应把诗音放进自己弃牌区');

    const g2 = fresh();
    const shion = put(g2, 'P1', 'x_higurashi_6', 0);
    g2.me('P2').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g2.fire(shion, 'onDeploy', {});
    ok(g2.me('P2').hand.length === 1, '诗音部署应让敌方弃掉所有御灶神');
    g2.killUnit(shion, true);
    ok(g2.me('P1').deck.indexOf('x_higurashi_3') >= 0, '诗音阵亡应把魅音洗进牌库');
  }

  console.log('— 寒蝉：圭一洗牌库/掉血成长 —');
  {
    const g = fresh();
    const kei = put(g, 'P1', 'x_higurashi_4', 0);
    g.me('P1').deck = [];
    g.me('P1').discard = ['u_yan_1'];
    g.draw('P1', 1, '效果');
    ok(kei.atkMod === 5 && kei.hpMod === 5, '洗牌库后应永久 +5/+5，实际 ' + kei.atkMod);
    g.damagePlayer('P1', 1, null);
    ok(kei.atkMod === 10, '失去生命后应再 +5/+5，实际 ' + kei.atkMod);

    // 弃掉时：只有从手牌被弃才生命 +1；从场上进弃牌区不触发
    const g2 = fresh();
    put(g2, 'P1', 'x_higurashi_4', 0);
    g2.me('P1').life = 5;
    g2.me('P1').hand = [{ cid: 'x_higurashi_4', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g2.discardNow('P1', 1, [0]);
    ok(g2.me('P1').life === 6, '圭一从手牌被弃掉应生命 +1，实际 ' + g2.me('P1').life);
    g2.toDiscard('P1', 'x_higurashi_4');
    ok(g2.me('P1').life === 6, '圭一从场上进弃牌区不应触发弃掉时（不回复生命）');
  }

  console.log('— 寒蝉：礼奈受伤加御灶神，己方伤害才 +20/+20 —');
  {
    const g = fresh();
    const rena = put(g, 'P1', 'x_higurashi_5', 0, 200);
    const foe = put(g, 'P2', 'u_yan_1', 0, 200);
    g.damageUnit(rena, 10, { source: foe });
    ok(g.me('P1').discard.filter((c) => c === 'x_higurashi_ct1').length >= 2, '受伤应加 2 张御灶神进弃牌区');
    ok(rena.atkMod === 0, '敌方伤害不应给自己 +20');
    const before = rena.atkMod;
    g.damageUnit(rena, 10, { source: rena });
    ok(rena.atkMod === before + 20, '己方伤害应 +20/+20，实际 ' + rena.atkMod);
  }

  console.log('— 寒蝉：一切都会结束 / 惩罚 / 雏见泽 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0, 100);
    const b = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P1').hand = [];
    g.me('P1').ap = 9;
    const life = g.me('P1').life;
    let i = giveHand(g, 'P1', 'x_higurashi_c1');
    ok(g.action('P1', { type: 'command', hand: i }).ok, '一切都会结束应当可用');
    ok(g.me('P1').life === life + 2, '生命应 +2，实际 ' + (g.me('P1').life - life));
    ok(g.me('P1').hand.filter((c) => c.cid === 'x_higurashi_ct1').length === 0, '拿 2 张后应再弃掉');

    const g2 = fresh();
    const mid = put(g2, 'P2', 'u_yan_1', 1, 100);
    const left = put(g2, 'P2', 'u_yan_1', 0, 100);
    const right = put(g2, 'P2', 'u_yan_1', 2, 100);
    g2.me('P1').ap = 9;
    const j = giveHand(g2, 'P1', 'x_higurashi_c2');
    ok(g2.action('P1', { type: 'command', hand: j, target: { side: 'foe', uid: mid.uid } }).ok, '惩罚应当可用');
    ok(mid.dmg === 50, '目标应受 50 伤害，实际 ' + mid.dmg);
    ok(left.suppress === 1 && right.suppress === 1, '相邻单位应被压制');

    const g3 = fresh();
    put(g3, 'P1', 'u_yan_1', 0, 100);
    put(g3, 'P2', 'u_yan_1', 0, 100);
    g3.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'x_higurashi_ct1', uses: 0 }];
    g3.me('P1').ap = 9;
    const k = giveHand(g3, 'P1', 'x_higurashi_c3');
    ok(g3.action('P1', { type: 'command', hand: k }).ok, '雏见泽症候群应当可用');
    ok(g3.me('P1').hand.filter((c) => c.cid === 'x_higurashi_ct1').length === 0, '应弃掉所有御灶神');
    ok(g3.active === 'P2', '结算后应结束回合，实际 active ' + g3.active);

    // 御灶神弃掉时：从手牌被弃才加 1 张御灶神进弃牌区；非手牌进弃牌区不触发
    const g4 = fresh();
    g4.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }];
    g4.discardNow('P1', 1, [0]);
    ok(g4.me('P1').discard.filter((c) => c === 'x_higurashi_ct1').length === 2, '御灶神从手牌被弃应触发弃掉时再加 1 张，实际 ' + g4.me('P1').discard.length);
    const g5 = fresh();
    g5.me('P1').discard = [];
    g5.toDiscard('P1', 'x_higurashi_ct1');
    ok(g5.me('P1').discard.filter((c) => c === 'x_higurashi_ct1').length === 1, '御灶神从非手牌进弃牌区不应触发弃掉时加牌');
  }

  console.log('— 轻音：小佐和给新部署单位 +10/+10 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_keion_1', 0);
    const i = giveHand(g, 'P1', 'u_yan_1');
    g.me('P1').ap = 9;
    g.action('P1', { type: 'deploy', hand: i, slot: 1 });
    const fresh1 = g.me('P1').field[1];
    ok(fresh1.atkMod === 10 && fresh1.hpMod === 10, '新部署单位应 +10/+10，实际 ' + fresh1.atkMod);
  }

  console.log('— 轻音：和 / 梓 的条件加成与直接部署 —');
  {
    const g = fresh();
    const wa = put(g, 'P1', 'x_keion_2', 0);
    ok(wa.atk === 35, '唯一最高等级时和应 +10/+10，实际 ' + wa.atk);

    const g2 = fresh();
    put(g2, 'P1', 'x_keion_5', 0); // Ⅳ 级，比和更高
    const before = g2.me('P1').hand.length;
    const i = giveHand(g2, 'P1', 'x_keion_2');
    g2.me('P1').ap = 9;
    const r = g2.action('P1', { type: 'deploy', hand: i, slot: 1 });
    ok(r.ok, '和不是唯一最高等级时应可直接部署');
    ok(g2.me('P1').hand.length === before + 1, '直接部署应当抽 1 张');

    const g3 = fresh();
    const az = g3.placeUnit('P1', { cid: 'x_keion_3' }, 'x_keion_3');
    g3.me('P1').field[0] = az;
    ok(az.kw.swift === true && az.sick === true, '唯一最高等级时梓应获得迅速，但仍带部署当回合标记');
    const g4 = fresh();
    put(g4, 'P1', 'x_keion_5', 0);
    const az4 = g4.placeUnit('P1', { cid: 'x_keion_3' }, 'x_keion_3');
    ok(!az4.kw.swift && az4.sick === true, '不是唯一最高等级时梓不应迅速');
    const az2 = put(g4, 'P1', 'x_keion_3', 1);
    ok(az2.atk === 45, '不是唯一最高等级时梓应 +20/+20，实际 ' + az2.atk);
  }

  console.log('— 轻音：律抽牌 / 澪的条件分支 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_keion_4', 0); // Ⅲ
    put(g, 'P1', 'x_keion_5', 1); // Ⅳ
    const ritsu = put(g, 'P1', 'x_keion_5', 2);
    const before = g.me('P1').hand.length;
    g.fire(ritsu, 'onDeploy', {});
    ok(g.me('P1').hand.length === before + 4, '2 张 ≥Ⅲ 应抽 4 张，实际 ' + (g.me('P1').hand.length - before));

    const g2 = fresh();
    put(g2, 'P1', 'x_keion_4', 0);
    put(g2, 'P1', 'x_keion_5', 1);
    const mio = put(g2, 'P1', 'x_keion_6', 2);
    g2.fire(mio, 'onDeploy', {});
    ok(mio.atkMod === 40, '2 张其它 ≥Ⅲ 应 +40/+40，实际 ' + mio.atkMod);

    const g3 = fresh();
    const foe = put(g3, 'P2', 'u_yan_1', 0);
    const mio2 = put(g3, 'P1', 'x_keion_6', 0);
    g3.fire(mio2, 'onDeploy', {});
    ok(foe.suppress === 1, '没有其它 ≥Ⅲ 时应压制攻击更低的单位');
  }

  console.log('— 轻音：唯的全体加成 / 指令免疫 / 结束回合 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_keion_4', 0); // Ⅲ
    put(g, 'P1', 'x_keion_5', 1); // Ⅳ
    const wei = g.placeUnit('P1', { cid: 'x_keion_7' }, 'x_keion_7');
    g.me('P1').field.push(null);
    g.me('P1').field[2] = wei;
    g.recalcAll();
    g.fire(wei, 'onDeploy', {});
    g.afterDeploy('P1', wei, DB.cards.x_keion_7);
    ok(wei.atkMod === 30, '己方 3 张 ≥Ⅲ（含自己）应 +30/+30，实际 ' + wei.atkMod);
    ok(g.active === 'P2', '唯部署后应结束回合');
    const g2 = fresh();
    put(g2, 'P1', 'x_keion_4', 0);
    put(g2, 'P1', 'x_keion_5', 1);
    put(g2, 'P1', 'x_keion_3', 2);
    const wei2 = put(g2, 'P1', 'x_keion_7', 3);
    ok(g2.me('P1').field.filter(Boolean).every((u) => u.kw.immuneCmd), '≥3 张时己方全体应不受敌方指令影响');
    wei2.dmg = 30;
    g2.fire(wei2, 'onTurnEnd', {});
    ok(wei2.hp === wei2.hpMax, '≥3 张时回合结束应修复己方全体');
  }

  console.log('— 轻音：忧不占槽 / 攻击回行动点 / 滑滑蛋 —');
  {
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0);
    put(g, 'P1', 'u_yan_1', 1);
    put(g, 'P1', 'u_yan_1', 2);
    const i = giveHand(g, 'P1', 'x_keion_8');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
    ok(r.ok, '忧应当可以不占槽部署');
    const yu = g.me('P1').field[3];
    ok(yu && yu.cardId === 'x_keion_8', '忧应追加到第 4 个位置');

    const g2 = fresh();
    put(g2, 'P2', 'u_yan_1', 0, 100);
    const yu2 = put(g2, 'P1', 'x_keion_8', 1);
    const atk = put(g2, 'P1', 'u_yan_1', 0);
    g2.me('P1').ap = 5;
    const ap0 = g2.me('P1').ap;
    g2.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: g2.me('P2').field[0].uid } });
    ok(g2.me('P1').ap === ap0, '忧的 +1 行动点应抵消攻击消耗，实际 ' + g2.me('P1').ap);

    const g3 = fresh();
    const foe = put(g3, 'P2', 'u_yan_1', 0, 100);
    g3.me('P1').ap = 9;
    const j = giveHand(g3, 'P1', 'x_keion_c3');
    ok(g3.action('P1', { type: 'command', hand: j, target: { side: 'foe', uid: foe.uid } }).ok, '滑滑蛋应当可用');
    ok(foe.stunned, '目标应被眩晕');
    const k = giveHand(g3, 'P1', 'u_yan_1');
    g3.me('P1').ap = 9;
    g3.action('P1', { type: 'deploy', hand: k, slot: 0 });
    ok(g3.me('P1').field[0].atkMod === 20, '之后部署的单位应 +20/+20，实际 ' + g3.me('P1').field[0].atkMod);
    g3.endTurn('P1');
    g3.endTurn('P1');
    ok(g3.me('P1').field[0].atkMod === 0, '两个己方回合结束后加成应失效，实际 ' + g3.me('P1').field[0].atkMod);
  }

  console.log('— 轻音：茶与放学后茶会 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 'x_keion_ct1');
    ok(g.action('P1', { type: 'command', hand: i }).ok, '茶应当可用');
    ok(u.atkMod === 10, '己方全体应 +10/+10');
    ok(g.me('P1').exile.indexOf('x_keion_ct1') >= 0, '茶是一次性，用后应除外');

    const g2 = fresh();
    g2.me('P1').ap = 9;
    const j = giveHand(g2, 'P1', 'x_keion_c1');
    ok(g2.action('P1', { type: 'command', hand: j }).ok, '放学后茶会应当可用');
    ok(g2.me('P1').hand.filter((c) => c.cid === 'x_keion_ct1').length === 1, '应拿 1 张茶，且手牌里最多 1 张');
  }
};
