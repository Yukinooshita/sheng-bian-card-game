
/** 学院孤岛指令卡：学院生活部 / 紧急状况应对手册 / 毕业 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const putDevice = (g, pid, cid) => {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };
  console.log('— 学院孤岛：学院生活部 —');
  {
    // 卡面：1 费、任意场上单位（双方含装置）、+15/+15 后三选一“佐仓慈”（可跳过），不再回血
    const d = DB.cards.c_gak_1;
    ok(d.cost === 1 && d.target === 'unit' && d.deviceTargets === true,
      '学院生活部应为 1 费、target unit 且可选装置，实际 ' +
      JSON.stringify({ cost: d.cost, target: d.target, deviceTargets: d.deviceTargets }));
    ok(d.effects.some((e) => e.op === 'buff' && e.atk === 15 && e.hp === 15 && e.target === 'chosen'),
      '应含对所选单位 +15/+15 的 buff');
    const pick = d.effects.find((e) => e.op === 'chooseOneOf');
    ok(pick && pick.skip === true && pick.cids.join(',') === 't_gak_ci1,t_gak_ci2,t_gak_ci3',
      '应三选一佐仓慈且可跳过，实际 ' + JSON.stringify(pick));
    ok(!d.effects.some((e) => e.op === 'healPlayer' || e.op === 'addToken'),
      '不应再带生命 +2 或直接拿慈');
  }
  {
    // 选己方单位：+15/+15（持续到离场）、生命不变、非交互随机拿 1 张慈
    const g = fresh();
    const own = put(g, 'P1', 'u_yan_1', 0); // 5/5
    g.me('P1').ap = 9;
    const life0 = g.me('P1').life;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: own.uid, side: 'ally' } });
    ok(r.ok, '学院生活部应能对己方单位使用：' + (r.error || ''));
    ok(own.atk === 20 && own.hpMax === 20, '所选己方单位应 +15/+15（5/5→20/20），实际 ' + own.atk + '/' + own.hpMax);
    ok(g.me('P1').life === life0, '不应再回复生命（生命 +2 已删除），实际 ' + g.me('P1').life + ' 原 ' + life0);
    ok(g.me('P1').hand.filter((h) => /^t_gak_ci/.test(h.cid)).length === 1, '非交互应随机拿到 1 张“佐仓慈”');
  }
  {
    // 可选敌方单位与敌方装置
    const g = fresh();
    const foeU = put(g, 'P2', 'u_yan_1', 0); // 5/5
    const foeDev = putDevice(g, 'P2', 'x_gqux_11'); // 40/40 装置
    g.me('P1').ap = 9;
    const r1 = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: foeU.uid } });
    ok(r1.ok && foeU.atk === 20 && foeU.hpMax === 20,
      '应能选敌方单位并 +15/+15：' + (r1.error || ('atk=' + foeU.atk)));
    const r2 = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: foeDev.uid } });
    ok(r2.ok && foeDev.atk === 55 && foeDev.hpMax === 55,
      '应能选敌方装置并 +15/+15（40/40→55/55）：' + (r2.error || ('atk=' + foeDev.atk)));
  }
  {
    // 可选己方装置
    const g = fresh();
    const ownDev = putDevice(g, 'P1', 'x_gqux_11');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: ownDev.uid, side: 'ally' } });
    ok(r.ok && ownDev.atk === 55 && ownDev.hpMax === 55,
      '应能选己方装置并 +15/+15：' + (r.error || ('atk=' + ownDev.atk)));
  }
  {
    // 无单位可打：场上没有任何单位与装置时不能施放，且不扣行动点
    const g = fresh();
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1') });
    ok(!r.ok && /需要选择一个单位/.test(r.error), '场上无单位时不能打出学院生活部，实际 ' + (r.ok ? 'ok' : r.error));
    ok(g.me('P1').ap === 9, '施放失败不应扣行动点，实际剩 ' + g.me('P1').ap);
  }
  {
    // 跳过目标：不加成但仍拿慈（非交互随机拿 1 张）
    const g = fresh();
    const own = put(g, 'P1', 'u_yan_1', 0); // 5/5
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), skipTarget: true });
    ok(r.ok, '可跳过选目标（还有三选一独立结算）：' + (r.error || ''));
    ok(own.atk === 5 && own.hpMax === 5, '跳过目标后不加成，实际 ' + own.atk + '/' + own.hpMax);
    ok(g.me('P1').hand.filter((h) => /^t_gak_ci/.test(h.cid)).length === 1, '跳过目标仍应拿到 1 张“佐仓慈”');
  }
  {
    // 真人：跳过拿牌仍加成；两段都跳过则不加成不加牌、只花 1 费
    const g = fresh({ interactive: true });
    const own = put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: own.uid, side: 'ally' } });
    ok(r.ok, '真人应对己方单位使用学院生活部：' + (r.error || ''));
    const pend = g.me('P1').pending[0];
    ok(pend && pend.kind === 'addOneOfPick' && pend.canSkip === true,
      '三选一应挂起带 canSkip 的待选，实际 ' + JSON.stringify(pend));
    const sk = g.action('P1', { type: 'addOneOfPick', skip: true });
    ok(sk.ok, '三选一应可跳过：' + (sk.error || ''));
    ok(own.atk === 20 && own.hpMax === 20, '跳过拿牌后加成仍在（5/5→20/20），实际 ' + own.atk + '/' + own.hpMax);
    ok(g.me('P1').pending.length === 0 && g.me('P1').hand.filter((h) => /^t_gak_ci/.test(h.cid)).length === 0
      && g.me('P1').discard.indexOf('c_gak_1') >= 0, '跳过后不加牌并收尾指令进弃牌区');

    const g2 = fresh({ interactive: true });
    const own2 = put(g2, 'P1', 'u_yan_1', 0);
    g2.me('P1').ap = 9;
    const r2 = g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'c_gak_1'), skipTarget: true });
    ok(r2.ok, '真人也可跳过选目标：' + (r2.error || ''));
    const pend2 = g2.me('P1').pending[0];
    ok(pend2 && pend2.kind === 'addOneOfPick' && pend2.canSkip === true,
      '跳过目标后仍应挂起可跳过的三选一，实际 ' + JSON.stringify(pend2));
    const sk2 = g2.action('P1', { type: 'addOneOfPick', skip: true });
    ok(sk2.ok && own2.atk === 5 && own2.hpMax === 5 && g2.me('P1').ap === 8
      && g2.me('P1').hand.filter((h) => /^t_gak_ci/.test(h.cid)).length === 0,
      '两段都跳过：不加成、不加牌、只花 1 费，实际 atk=' + own2.atk + ' ap=' + g2.me('P1').ap);
  }

  console.log('— 学院孤岛：紧急状况应对手册 —');
  {
    // 卡面：2 费、任意场上单位（双方含装置）
    const d = DB.cards.c_gak_2;
    ok(d.cost === 2 && d.target === 'unit' && d.deviceTargets === true,
      '紧急状况应对手册应为 2 费、target unit 且可选装置，实际 ' +
      JSON.stringify({ cost: d.cost, target: d.target, deviceTargets: d.deviceTargets }));
  }
  {
    // 返回敌方单位：进主人手牌，由施放者的敌方（P2，手牌所有者自选）弃掉等于其当前等级（3）的牌
    const g = fresh({ interactive: true });
    const foeU = put(g, 'P2', 'u_gak_3', 0); // Ⅲ 15/30
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_2'), target: { kind: 'unit', uid: foeU.uid } });
    ok(r.ok, '应对手册应能选敌方单位：' + (r.error || ''));
    ok(!g.me('P2').field[0], '敌方单位应离场');
    const pend = g.me('P2').pending[0];
    ok(pend && pend.kind === 'discard' && pend.n === 3, '施放者的敌方应自选弃 3 张（等于目标当前等级），实际 ' + JSON.stringify(pend));
    const dp = g.action('P2', { type: 'discardPick', cards: [0, 1, 2] });
    ok(dp.ok, 'P2 应能自选弃牌：' + (dp.error || ''));
    const kept = g.me('P2').hand;
    ok(kept.length === 2 && kept.some((h) => h.cid === 'u_gak_3'),
      '敌方单位应返回其主人手牌（弃掉自选 3 张后剩 2 张），实际 ' + JSON.stringify(kept.map((h) => h.cid)));
  }
  {
    // 返回己方单位：仍由施放者的敌方（对手 P2）弃牌
    const g = fresh();
    const ownU = put(g, 'P1', 'u_gak_3', 0); // Ⅲ
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_2'), target: { kind: 'unit', uid: ownU.uid, side: 'ally' } });
    ok(r.ok, '应对手册应能选己方单位：' + (r.error || ''));
    ok(!g.me('P1').field[0] && g.me('P1').hand.some((h) => h.cid === 'u_gak_3'), '己方单位应返回施放者手牌');
    ok(g.me('P2').hand.length === 1, '返回己方单位时仍由对手（施放者的敌方）弃 3 张，实际 ' + g.me('P2').hand.length);
  }
  {
    // 装置从装置区返回主人手牌并保留格挡标记（真人由手牌所有者自选弃牌，留下装置）
    const g = fresh({ interactive: true });
    const dev = putDevice(g, 'P2', 'x_gqux_11'); // Ⅲ 40/40 装置
    dev.blockGranted = true;
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_2'), target: { kind: 'unit', uid: dev.uid } });
    ok(r.ok, '应对手册应能选敌方装置：' + (r.error || ''));
    ok(g.me('P2').devices.length === 0, '装置应从装置区离场');
    const pend = g.me('P2').pending[0];
    ok(pend && pend.kind === 'discard' && pend.n === 3, '装置等级 3 应让 P2 选 3 张弃掉，实际 ' + JSON.stringify(pend));
    const dp = g.action('P2', { type: 'discardPick', cards: [0, 1, 2] });
    ok(dp.ok, 'P2 应能自选弃牌：' + (dp.error || ''));
    const kept = g.me('P2').hand;
    ok(kept.length === 1 && kept[0].cid === 'x_gqux_11' && kept[0].block === true,
      '装置应返回主人手牌并保留格挡标记，实际 ' + JSON.stringify(kept));
  }
  {
    // 等级按返回前当前等级：Ⅰ 级单位被 +1 等级后返回，对手弃 2 张（而非印刷等级 1）
    const g = fresh();
    const u = put(g, 'P2', 'u_yan_1', 0); // Ⅰ 级 5/5
    g.applyEffect('P2', u, { op: 'buff', levelAdd: 1, target: 'self' }, {});
    ok(u.level === 2, '测试前置：单位当前等级应为 2，实际 ' + u.level);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_2'), target: { kind: 'unit', uid: u.uid } });
    ok(r.ok, '应对手册应可用：' + (r.error || ''));
    ok(g.me('P2').hand.length === 2, '应按返回前当前等级（2）弃牌（3+1-2=2），实际 ' + g.me('P2').hand.length);
  }
  {
    // 四皇不受敌方指令影响：留在场上且不触发弃牌
    const g = fresh();
    const boss = put(g, 'P2', 'u_op_5', 0); // 四皇 Ⅴ 80/80
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_2'), target: { kind: 'unit', uid: boss.uid } });
    ok(r.ok, '四皇仍可被选为目标，指令正常施放：' + (r.error || ''));
    ok(g.me('P2').field[0] && g.me('P2').field[0].uid === boss.uid, '四皇应留在场上（不受敌方指令影响）');
    ok(g.me('P2').hand.length === 5, '四皇未被返回，不应触发弃牌，实际 ' + g.me('P2').hand.length);
  }
  {
    // 手牌不足弃光；空手直接跳过
    const g = fresh();
    const ownU = put(g, 'P1', 'u_gak_3', 0); // Ⅲ
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_2'), target: { kind: 'unit', uid: ownU.uid, side: 'ally' } });
    ok(r.ok, '应对手册应可用：' + (r.error || ''));
    ok(g.me('P2').hand.length === 0, '手牌不足 3 张应弃光，实际 ' + g.me('P2').hand.length);

    const g2 = fresh();
    const ownU2 = put(g2, 'P1', 'u_gak_3', 0);
    g2.me('P2').hand = [];
    g2.me('P1').ap = 9;
    const r2 = g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'c_gak_2'), target: { kind: 'unit', uid: ownU2.uid, side: 'ally' } });
    ok(r2.ok, '空手时也应正常结算（跳过弃牌）：' + (r2.error || ''));
    ok(g2.me('P2').hand.length === 0 && !g2.me('P2').pending.length, '空手直接跳过弃牌，不挂起待选');
  }

  console.log('— 学院孤岛：毕业 —');
  {
    // 卡面：3 费，两条 buff 都是己方部署槽单位 + 己方装置；只有第二条带 cmdIndexEq: 2
    const d = DB.cards.c_gak_3;
    ok(d.cost === 3 && d.effects.length === 2
      && d.effects.every((e) => e.op === 'buff' && e.target === 'allAlliesWithDevices' && e.atk === 30 && e.hp === 30),
      '毕业应为 3 费、两条 allAlliesWithDevices +30/+30，实际 ' + JSON.stringify(d.effects));
    ok(!d.effects[0].cond && d.effects[1].cond && d.effects[1].cond.cmdIndexEq === 2,
      '只有第二条带 cmdIndexEq: 2 条件，实际 ' + JSON.stringify(d.effects.map((e) => e.cond || null)));
  }
  {
    // 第 1 张：己方部署槽单位与己方装置都 +30/+30
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0); // 5/5
    const dev = putDevice(g, 'P1', 'x_gqux_11'); // 40/40
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_3') });
    ok(r.ok, '毕业应可用：' + (r.error || ''));
    ok(u.atk === 35 && u.hpMax === 35, '第 1 张毕业：己方单位 +30/+30（5/5→35/35），实际 ' + u.atk + '/' + u.hpMax);
    ok(dev.atk === 70 && dev.hpMax === 70, '第 1 张毕业：己方装置 +30/+30（40/40→70/70），实际 ' + dev.atk + '/' + dev.hpMax);
  }
  {
    // 第 2 张：总计 +60/+60；第 3 张：只 +30/+30
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0);
    const dev = putDevice(g, 'P1', 'x_gqux_11');
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_3') }).ok, '第 1 张毕业应可用');
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_3') }).ok, '第 2 张毕业应可用');
    ok(u.atk === 5 + 30 + 60 && u.hpMax === 5 + 30 + 60,
      '第 2 张毕业总计 +60/+60（叠加第 1 张的 +30，5/5→95/95），实际 ' + u.atk + '/' + u.hpMax);
    ok(dev.atk === 40 + 30 + 60 && dev.hpMax === 40 + 30 + 60,
      '第 2 张毕业装置同样 +60/+60，实际 ' + dev.atk + '/' + dev.hpMax);
    const uAtk2 = u.atk; const uHp2 = u.hpMax; const dAtk2 = dev.atk;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_3') }).ok, '第 3 张毕业应可用');
    ok(u.atk === uAtk2 + 30 && u.hpMax === uHp2 + 30, '第 3 张毕业只 +30/+30，实际 ' + u.atk + '/' + u.hpMax);
    ok(dev.atk === dAtk2 + 30, '第 3 张毕业装置只 +30/+30，实际 ' + dev.atk);
  }
  {
    // 与若狭悠里减费独立结算：1 张在场时第 2 张毕业扣 2 费且 +60/+60
    const g = fresh();
    const ur = put(g, 'P1', 'u_gak_4', 0); // 若狭悠里 Ⅳ 40/50：第 2 张指令少 1 点消耗
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: ur.uid, side: 'ally' } }).ok,
      '第 1 张指令（学院生活部）应可用');
    ok(g.me('P1').ap === 8, '第 1 张指令不减费（扣 1），实际剩 ' + g.me('P1').ap);
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_3') }).ok, '第 2 张指令（毕业）应可用');
    ok(g.me('P1').ap === 6, '若狭悠里让第 2 张毕业 3 费减 1（扣 2），实际剩 ' + g.me('P1').ap);
    ok(ur.atk === 40 + 15 + 60 && ur.hpMax === 50 + 15 + 60,
      '第 2 张毕业 +60/+60 与减费独立结算（40/50→115/125），实际 ' + ur.atk + '/' + ur.hpMax);
  }
};
