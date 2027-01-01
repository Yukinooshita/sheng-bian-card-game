'use strict';

/** 黑岩射手专属机制断言（第 04 卡起追加） */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;

  console.log('— 黑岩：装备 levelBonus 累加到当前等级 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_4', 0); // Ⅳ
    const lv0 = u.level;
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === lv0 + 1, '装备 levelBonus 1 应使当前等级 +1，实际 ' + u.level);
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === lv0 + 2, '两张 levelBonus 1 应累加到 +2，实际 ' + u.level);
    u.equip = u.equip.slice(0, 1);
    g.recalcAll();
    ok(u.level === lv0 + 1, '移除一张装备后等级应回退 1，实际 ' + u.level);
    u.equip = [];
    g.recalcAll();
    ok(u.level === lv0, '移除全部装备后等级应回到原等级，实际 ' + u.level);
  }
  {
    // 等级提升到 995 封顶
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_4', 0);
    u.level = 994;
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 3, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === 995, '装备提高等级应封顶 995，实际 ' + u.level);
    u.equip = [];
    g.recalcAll();
    ok(u.level === 994, '封顶后移除装备应回到原等级 994，实际 ' + u.level);
  }
  {
    // 装置同样按 levelBonus 调整当前等级
    const g = fresh();
    const devCid = Object.keys(DB.cards).find((cid) => DB.cards[cid].type === 'unit' && DB.cards[cid].kw && DB.cards[cid].kw.device);
    ok(!!devCid, '测试需要一张装置卡');
    const dev = g.makeUnit(devCid, 'P1');
    const lv0 = dev.level;
    g.me('P1').devices.push(dev);
    g.recalcAll();
    dev.equip.push({ cid: 'u_yan_1', atk: 0, hp: 0, levelBonus: 2, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(dev.level === lv0 + 2, '装置也应累加 levelBonus，实际 ' + dev.level);
    dev.equip = [];
    g.recalcAll();
    ok(dev.level === lv0, '装置移除装备后等级应回到原等级，实际 ' + dev.level);
  }
  {
    // 带 level 元数据但无 levelBonus 的装备（GQuX equipStats 类）不改变宿主等级
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_4', 0);
    const lv0 = u.level;
    u.equip.push({ cid: 'u_yan_1', atk: 10, hp: 10, level: 5, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === lv0, '带 level 元数据但无 levelBonus 的装备不应改变宿主等级，实际 ' + u.level);
  }
  {
    // buff 设为指定等级时装备等级仍在其上叠加；移除装备再 recalcAll 不出错
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_2', 0); // Ⅰ 级
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    g.applyEffect('P1', u, { op: 'buff', level: 3, target: 'self' }, {});
    ok(u.level === 4, 'buff 设为 Ⅲ 时装备 +1 应叠成 Ⅳ，实际 ' + u.level);
    u.equip = [];
    g.recalcAll();
    ok(u.level === 3, '移除装备后应从 Ⅳ 回到 buff 设定的 Ⅲ，实际 ' + u.level);

    // buff 设到封顶等级时，移除装备后仍保持 buff 设定的等级
    const g2 = fresh();
    const u2 = put(g2, 'P1', 'u_yan_2', 0);
    u2.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g2.recalcAll();
    g2.applyEffect('P1', u2, { op: 'buff', level: 995, target: 'self' }, {});
    ok(u2.level === 995, 'buff 设为 995 且有装备 +1 时应封顶 995，实际 ' + u2.level);
    u2.equip = [];
    g2.recalcAll();
    ok(u2.level === 995, '移除装备后应保持 buff 设定的 995，实际 ' + u2.level);
  }
  {
    // 带装备等级的单位离场后，新单位重新按卡面等级计算
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_4', 0);
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === 5, '装备后宿主当前等级应为 Ⅴ，实际 ' + u.level);
    g.killUnit(u, true);
    const fresh2 = g.makeUnit('x_blackrock_4', 'P1');
    ok(fresh2.level === 4 && !fresh2._equipLv, '离场后新单位等级应按卡面重新计算（不继承旧装备等级）');
  }

  console.log('— 黑岩：击杀同归于尽 / 抽牌封锁（力量、由宇）/ 升变限制 —');
  {
    // 黑岩射手与反击单位同归于尽仍触发 onKill：敌方弃 2
    const g = fresh();
    const atk = put(g, 'P1', 'x_blackrock_4', 0);
    const foe = put(g, 'P2', 'u_sen_4', 0); // 反击 5
    atk.dmg = 70; atk.hp = 5;
    foe.dmg = 15; foe.hp = 5;
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok && atk.dead === true && foe.dead === true, '攻击后双方应同归于尽');
    ok(g.me('P2').hand.length === 1, '同归于尽也应触发 onKill 弃 2，实际 ' + g.me('P2').hand.length);
  }
  {
    // 非本单位攻击 / 其它效果造成的阵亡不触发黑岩射手 onKill
    const g = fresh();
    put(g, 'P1', 'x_blackrock_4', 0);
    const f = put(g, 'P2', 'u_yan_1', 0, 5);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.damageUnit(f, 99, {});
    ok(g.me('P2').hand.length === 3, '其它效果造成的阵亡不应触发黑岩射手 onKill');
    const g2 = fresh();
    put(g2, 'P1', 'x_blackrock_4', 0);
    const other = put(g2, 'P1', 'u_yan_1', 1);
    const f2 = put(g2, 'P2', 'u_yan_1', 0, 5);
    g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g2.me('P1').ap = 9;
    g2.action('P1', { type: 'attack', uid: other.uid, target: { kind: 'unit', uid: f2.uid } });
    ok(g2.me('P2').hand.length === 3, '其它单位攻击造成的阵亡不应触发黑岩射手 onKill');
  }
  {
    // 狂岩射手同归于尽触发双方各弃 3
    const g = fresh();
    const atk = put(g, 'P1', 'x_blackrock_6', 0);
    const foe = put(g, 'P2', 'u_sen_4', 0);
    atk.dmg = 95; atk.hp = 5;
    foe.dmg = 15; foe.hp = 5;
    g.me('P1').hand = new Array(5).fill({ cid: 'u_yan_1', uses: 0 });
    g.me('P2').hand = new Array(5).fill({ cid: 'u_yan_1', uses: 0 });
    g.me('P1').ap = 9;
    g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(atk.dead === true && foe.dead === true, '双方应同归于尽');
    ok(g.me('P1').hand.length === 2 && g.me('P2').hand.length === 2, '狂岩射手同归于尽也触发双方各弃 3，实际 ' + g.me('P1').hand.length + '/' + g.me('P2').hand.length);
  }
  {
    // 力量：封锁敌方未使用行动点与回合结束后抽牌，不封锁回合结束时（古手梨花）、回合内效果抽牌与己方抽牌
    const g = fresh();
    put(g, 'P1', 'x_blackrock_5', 0);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.draw('P2', 1, '未使用行动点');
    g.draw('P2', 1, '回合结束后');
    ok(g.me('P2').hand.length === 2, '力量应封锁敌方未使用行动点与回合结束后抽牌，实际 ' + g.me('P2').hand.length);
    const rika = put(g, 'P2', 'x_higurashi_1', 0, 100);
    const td0 = g.me('P2').totalDraw;
    g.fire(rika, 'onTurnEnd', {});
    ok(g.me('P2').totalDraw === td0 + 1 && g.me('P2').hand.length === 2, '古手梨花回合结束时抽 1 不应被力量封锁');
    g.draw('P2', 1, '效果');
    g.draw('P2', 1);
    ok(g.me('P2').hand.length === 4, '敌方回合内效果抽牌与未标理由抽牌不应被封锁，实际 ' + g.me('P2').hand.length);
    g.me('P1').hand = [];
    g.draw('P1', 1, '未使用行动点');
    ok(g.me('P1').hand.length === 1, '力量持有者自己的未使用行动点抽牌不应被封锁');
  }
  {
    // 由宇：封锁双方回合开始阶段的所有抽牌（规则抽牌 / 限制解除额外抽 / onTurnStart 效果抽牌），离场后恢复
    const g = fresh();
    put(g, 'P2', 'x_blackrock_7', 0); // 由宇
    put(g, 'P2', 'x_blacksouls2_1', 1, 100); // 爱丽丝：回合开始时抽 1
    g.me('P2').limitBreak = { turns: 1 };
    g.me('P2').hand = [];
    const td2 = g.me('P2').totalDraw;
    g.endTurn('P1');
    ok(g.turn === 2 && g.active === 'P2', '应进入 P2 第 2 回合');
    ok(g.me('P2').hand.length === 0 && g.me('P2').totalDraw === td2, '由宇应封锁己方回合开始的规则抽牌、限制解除额外抽与 onTurnStart 效果抽牌');
    g.me('P1').hand = [];
    const td1 = g.me('P1').totalDraw;
    g.endTurn('P2');
    ok(g.turn === 3 && g.active === 'P1' && g.me('P1').hand.length === 0 && g.me('P1').totalDraw === td1, '由宇在场时对方回合开始同样被封锁');
    // 由宇离场（连同爱丽丝一起清掉，避免其回合开始时效果抽牌干扰恢复断言）
    g.me('P2').field.slice().forEach((u) => { if (u) g.killUnit(u, true); });
    g.me('P2').hand = [];
    const td2b = g.me('P2').totalDraw;
    g.endTurn('P1');
    ok(g.turn === 4 && g.me('P2').hand.length === 2 && g.me('P2').totalDraw === td2b + 2, '由宇离场后下一回合规则抽牌恢复 2 张，实际手牌 ' + g.me('P2').hand.length);
    g.draw('P2', 1, '效果');
    ok(g.me('P2').hand.length === 3, '回合内效果抽牌不受由宇影响');
  }
  {
    // 升变限制：力量 Ⅱ×2 成功 / Ⅳ×1 拒绝；狂岩射手 Ⅱ×2 拒绝 / Ⅳ×1 成功；由宇 Ⅴ×1 成功且不能直接部署
    const g = fresh();
    const m1 = put(g, 'P1', 'u_yan_4', 0); // Ⅱ
    const m2 = put(g, 'P1', 'u_yan_4', 1); // Ⅱ
    const h = giveHand(g, 'P1', 'x_blackrock_5');
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'upgrade', hand: h, slot: 0, materials: [m1.uid, m2.uid] }).ok, '力量应可由 Ⅱ×2 升变');
    const g2 = fresh();
    const m4 = put(g2, 'P1', 'u_yan_6', 0); // Ⅳ
    const h2 = giveHand(g2, 'P1', 'x_blackrock_5');
    g2.me('P1').ap = 9;
    const r2 = g2.action('P1', { type: 'upgrade', hand: h2, slot: 0, materials: [m4.uid] });
    ok(!r2.ok && /无法由/.test(r2.error || ''), '力量应拒绝由 Ⅳ 升变：' + JSON.stringify(r2));
    const g3 = fresh();
    const a1 = put(g3, 'P1', 'u_yan_4', 0);
    const a2 = put(g3, 'P1', 'u_yan_4', 1);
    const h3 = giveHand(g3, 'P1', 'x_blackrock_6');
    g3.me('P1').ap = 9;
    const r3 = g3.action('P1', { type: 'upgrade', hand: h3, slot: 0, materials: [a1.uid, a2.uid] });
    ok(!r3.ok && /无法由/.test(r3.error || ''), '狂岩射手应拒绝由 Ⅱ 升变：' + JSON.stringify(r3));
    const g4 = fresh();
    const m6 = put(g4, 'P1', 'u_yan_6', 0);
    const h4 = giveHand(g4, 'P1', 'x_blackrock_6');
    g4.me('P1').ap = 9;
    ok(g4.action('P1', { type: 'upgrade', hand: h4, slot: 0, materials: [m6.uid] }).ok, '狂岩射手应可由 Ⅳ×1 升变');
    const g5 = fresh();
    const m5 = put(g5, 'P1', 'x_blackrock_5', 0);
    const h5 = giveHand(g5, 'P1', 'x_blackrock_7');
    g5.me('P1').ap = 9;
    const r5 = g5.action('P1', { type: 'upgrade', hand: h5, slot: 0, materials: [m5.uid] });
    ok(r5.ok, '由宇应可由 Ⅴ×1 升变：' + (r5.error || ''));
    const g6 = fresh();
    const h6 = giveHand(g6, 'P1', 'x_blackrock_7');
    g6.me('P1').ap = 9;
    ok(!g6.action('P1', { type: 'deploy', hand: h6, slot: 0 }).ok, '由宇不能直接部署');
  }

  console.log('— 黑岩：小小鸟（前置 / 目标 / 取墓 / 装备 / 修复 / 四皇跳过 / 提升等级升变）—');
  {
    // 前置：己方阵亡区不足 2 张单位牌直接拒绝（不扣 AP / 不计次 / 指令留在手牌）；补足后可打出
    const g = fresh();
    const host = put(g, 'P1', 'x_blackrock_4', 0);
    g.me('P1').hand = [{ cid: 'x_blackrock_c2', uses: 0 }];
    g.me('P1').grave = ['u_yan_1', 'c_yan_1'];
    g.me('P1').ap = 5;
    const r0 = g.action('P1', { type: 'command', hand: 0, target: { side: 'ally', uid: host.uid } });
    ok(!r0.ok && /需要己方阵亡区至少 2 张单位牌/.test(r0.error || ''), '阵亡区单位牌不足 2 张时应拒绝：' + JSON.stringify(r0));
    ok(g.me('P1').ap === 5 && !g.me('P1').commandUses['x_blackrock_c2'] && g.me('P1').hand.length === 1, '拒绝时不扣行动点、不计使用次数、指令仍在手牌');
    g.me('P1').grave = ['u_yan_1', 'u_yan_1', 'c_yan_1'];
    const r1 = g.action('P1', { type: 'command', hand: 0, target: { side: 'ally', uid: host.uid } });
    ok(r1.ok && g.me('P1').ap === 3, '补足 2 张单位牌后小小鸟应可用且扣 2 点行动点：' + (r1.error || '') + ' ap ' + g.me('P1').ap);
  }
  {
    // 目标：低于 Ⅳ 拒绝；敌方单位 / 己方装置可作目标；敌方四皇目标效果整体跳过
    const g = fresh();
    const low = put(g, 'P1', 'x_blackrock_3', 0); // Ⅲ
    g.me('P1').hand = [{ cid: 'x_blackrock_c2', uses: 0 }];
    g.me('P1').grave = ['u_yan_1', 'u_yan_1'];
    g.me('P1').ap = 5;
    const bad = g.action('P1', { type: 'command', hand: 0, target: { side: 'ally', uid: low.uid } });
    ok(!bad.ok && /等级不足/.test(bad.error || '') && g.me('P1').ap === 5, '低于 Ⅳ 的目标应被拒绝且不扣行动点：' + JSON.stringify(bad));

    const g2 = fresh();
    const foeT = put(g2, 'P2', 'x_blackrock_4', 0);
    foeT.dmg = 20;
    g2.me('P1').grave = ['x_blackrock_1', 'x_blackrock_1'];
    g2.me('P1').hand = [{ cid: 'x_blackrock_c2', uses: 0 }];
    g2.me('P1').ap = 5;
    const r2 = g2.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: foeT.uid } });
    ok(r2.ok && foeT.equip.length === 2 && foeT.dmg === 0 && foeT.hp === foeT.hpMax, '敌方单位可作目标并获得装备与修复：' + (r2.error || ''));

    const g3 = fresh();
    const dev = g3.makeUnit('x_anohana_7', 'P1'); // Ⅵ 装置
    g3.me('P1').devices.push(dev);
    g3.recalcAll();
    g3.me('P1').grave = ['x_blackrock_1', 'x_blackrock_1'];
    g3.me('P1').hand = [{ cid: 'x_blackrock_c2', uses: 0 }];
    g3.me('P1').ap = 5;
    const r3 = g3.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: dev.uid, side: 'ally' } });
    ok(r3.ok && dev.equip.length === 2 && dev.level === 8, '己方装置可作目标并加装备与等级（6→8），实际 ' + dev.level + ' ' + (r3.error || ''));

    const g4 = fresh();
    const emperor = put(g4, 'P2', 'u_op_5', 0);
    emperor.dmg = 30;
    g4.me('P1').grave = ['x_blackrock_1', 'x_blackrock_1'];
    g4.me('P1').hand = [{ cid: 'x_blackrock_c2', uses: 0 }];
    g4.me('P1').ap = 5;
    const r4 = g4.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: emperor.uid } });
    ok(r4.ok && g4.me('P1').ap === 3, '敌方四皇可被选中并正常施放扣费：' + (r4.error || ''));
    ok(g4.me('P1').grave.length === 2 && emperor.equip.length === 0 && emperor.dmg === 30, '敌方四皇目标应整体跳过（不取墓、不装备、不修复）');
  }
  {
    // 取墓 / 装备属性 / 修复联动：3 单位 + 1 指令 → 随机取 2 张单位，加攻与等级、不加血，修复回满并触发 onRepair
    const g = fresh();
    const host = put(g, 'P1', 'x_blackrock_4', 0); // Ⅳ 65/75
    host.dmg = 30;
    put(g, 'P1', 'x_anohana_4', 1); // 鹤见知利子：己方单位被修复时 +20/+20
    g.me('P1').grave = ['x_blackrock_1', 'x_blackrock_1', 'x_blackrock_1', 'c_yan_1'];
    g.me('P1').hand = [{ cid: 'x_blackrock_c2', uses: 0 }];
    g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'command', hand: 0, target: { side: 'ally', uid: host.uid } });
    ok(r.ok, '小小鸟应可用：' + (r.error || ''));
    ok(host.equip.length === 2 && g.me('P1').grave.length === 2 && g.me('P1').grave.indexOf('c_yan_1') >= 0, '应只从墓地随机取 2 张单位牌，指令牌留在墓地');
    ok(host.atk === 65 + 50 + 20 && host.hpMax === 75 + 20, '宿主应加两张装备攻击（25×2）且装备不加血量，鹤见修复联动 +20/+20 同步到攻击与最大血量，实际 ' + host.atk + '/' + host.hpMax);
    ok(host.level === 6, '两张 Ⅰ 级装备应使当前等级 +2（Ⅳ→Ⅵ），实际 ' + host.level);
    ok(host.dmg === 0 && host.hp === host.hpMax && host.atkMod === 20 && host.hpMod === 20, '应修复回满并触发 onRepair 联动 +20/+20，实际 dmg ' + host.dmg + ' atkMod ' + host.atkMod);
  }
  {
    // 装备提高的当前等级可作由宇升变材料；升变时装备按主人进施放者弃牌区：只触发进入弃牌区时、不触发弃掉时
    const g = fresh();
    const host = put(g, 'P1', 'x_blackrock_4', 0);
    host.equip.push({ cid: 'x_blackrock_1', atk: 25, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(host.level === 5, 'Ⅳ 级宿主装备 Ⅰ 级牌后当前等级应为 Ⅴ，实际 ' + host.level);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    const i = giveHand(g, 'P1', 'x_blackrock_7');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [host.uid] });
    ok(r.ok && g.me('P1').field[0].cardId === 'x_blackrock_7', '装备提升到 Ⅴ 的宿主应可作为由宇的 Ⅴ×1 材料升变：' + (r.error || ''));
    ok(g.me('P1').discard.indexOf('x_blackrock_1') >= 0, '装备应按主人进入施放者弃牌区');
    ok(g.me('P2').hand.length === 1, '装备进弃牌区只触发进入弃牌区时、不触发弃掉时（战轮妖精不令敌方弃牌）');

    const g2 = fresh();
    const host2 = put(g2, 'P1', 'x_blackrock_4', 0);
    host2.equip.push({ cid: 'u_mad_5', atk: 40, hp: 0, levelBonus: 1, perm: true, owner: 'P1' }); // 晓美焰：进入弃牌区时 +5/+5 账本
    g2.recalcAll();
    const j = giveHand(g2, 'P1', 'x_blackrock_7');
    g2.me('P1').ap = 9;
    const r2 = g2.action('P1', { type: 'upgrade', hand: j, slot: 0, materials: [host2.uid] });
    ok(r2.ok && g2.me('P1').discard.indexOf('u_mad_5') >= 0, '装备（晓美焰）升变时进弃牌区');
    ok(g2.permBonus('P1', 'x_blackrock_7').atk === 5, '写进入弃牌区时的装备进弃牌区应触发 onDiscard（+5/+5 账本）');
  }
};
