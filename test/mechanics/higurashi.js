'use strict';
/**
 * 寒蝉鸣泣之时批次 B1 机制断言：
 *   1. 指令选目标可跳过（allowSkipTarget）
 *   2. 己方伤害来源与 selfDamage（伤害入口透传来源）
 *   3. 装置耐久耗尽 / 受到致命伤害离场默认进阵亡区算阵亡（召回手牌等替代去向照常）
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const cardOf = (entry) => (entry && typeof entry === 'object' ? entry.cid : entry);
  const countIn = (list, cid) => list.filter((x) => cardOf(x) === cid).length;
  const putDevice = (g, pid, cid, hp) => {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    if (hp) { d.baseHp = hp; d.hpMod = hp - (DB.cards[cid].hp || 0); }
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };

  /* ---------------- 1. allowSkipTarget ---------------- */
  console.log('— 寒蝉 B1：指令选目标可跳过（allowSkipTarget）—');
  const CMD_SKIP = 't_higu_c_skip';
  const CMD_PLAIN = 't_higu_c_plain';
  const CMD_MIX = 't_higu_c_mix';
  DB.cards[CMD_SKIP] = {
    id: CMD_SKIP, name: '测试-可跳过之选', type: 'command', cost: 1, target: 'enemyUnit', allowSkipTarget: true,
    effects: [{ op: 'damage', value: 10, target: 'chosen' }], text: ''
  };
  DB.cards[CMD_PLAIN] = {
    id: CMD_PLAIN, name: '测试-不可跳过之选', type: 'command', cost: 1, target: 'enemyUnit',
    effects: [{ op: 'damage', value: 10, target: 'chosen' }], text: ''
  };
  DB.cards[CMD_MIX] = {
    id: CMD_MIX, name: '测试-选目标加抽牌', type: 'command', cost: 1, target: 'enemyUnit',
    effects: [{ op: 'damage', value: 10, target: 'chosen' }, { op: 'draw', value: 1 }], text: ''
  };
  {
    // 带标记且仅 chosen：敌方有单位也能跳过，扣费、无伤、进弃牌区并计次
    const g = fresh();
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', CMD_SKIP), skipTarget: true });
    ok(r.ok, '带 allowSkipTarget 且仅 chosen 的指令应可跳过打出：' + (r.error || ''));
    ok(g.me('P1').ap === 8, '跳过打出应照常扣费 1，实际剩 ' + g.me('P1').ap);
    ok(foe.dmg === 0, '跳过目标后不应造成伤害，实际 dmg ' + foe.dmg);
    ok(countIn(g.me('P1').discard, CMD_SKIP) === 1, '使用后应进弃牌区');
    ok(g.me('P1').commandUses[CMD_SKIP] === 1 && g.me('P1').commandsUsedThisTurn === 1,
      '应计入本回合指令数与单卡使用次数，实际 ' + JSON.stringify([g.me('P1').commandsUsedThisTurn, g.me('P1').commandUses[CMD_SKIP]]));

    // 无目标（敌方空场）也能打出，只能跳过
    const gEmpty = fresh();
    gEmpty.me('P1').ap = 9;
    const rEmpty = gEmpty.action('P1', { type: 'command', hand: giveHand(gEmpty, 'P1', CMD_SKIP), skipTarget: true });
    ok(rEmpty.ok && gEmpty.me('P1').ap === 8, '敌方空场时也能跳过打出并扣费：' + (rEmpty.error || ''));
  }
  {
    // 无标记且仅 chosen：拒绝跳过，且不扣费
    const g = fresh();
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', CMD_PLAIN), skipTarget: true });
    ok(!r.ok && /可跳过/.test(r.error || ''), '无标记且仅 chosen 的指令应拒绝跳过，实际 ' + JSON.stringify(r));
    ok(g.me('P1').ap === 9, '被拒时不扣行动点，实际 ' + g.me('P1').ap);
    ok(foe.dmg === 0, '被拒时不应造成伤害');

    // chosen + 非 chosen：跳过后非 chosen 照常结算
    g.me('P1').ap = 9;
    const deck0 = g.me('P1').deck.length;
    const r2 = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', CMD_MIX), skipTarget: true });
    ok(r2.ok, 'chosen 加独立效果的指令应可跳过：' + (r2.error || ''));
    ok(foe.dmg === 0, '跳过时 chosen 段不结算，实际 dmg ' + foe.dmg);
    ok(g.me('P1').deck.length === deck0 - 1, '非 chosen 段（抽 1）应照常结算，牌库 ' + deck0 + '→' + g.me('P1').deck.length);
    ok(g.me('P1').ap === 8, '扣费 1');
  }
  {
    // 正常传目标仍按 chosen 结算
    const g = fresh();
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', CMD_SKIP), target: { uid: foe.uid } });
    ok(r.ok && foe.dmg === 10, '正常传目标仍应按 chosen 结算 10 伤害，实际 ' + foe.dmg + ' ' + (r.error || ''));
  }
  {
    // wiring 合并：wire.allowSkipTarget 应落到合并后的卡定义上
    const wiring = require('../../engine/effects_extra');
    const cardsPath = require.resolve('../../engine/cards');
    const orig = wiring.units.x_higurashi_c1;
    ok(!!orig, 'wiring 里应有 x_higurashi_c1 接线');
    try {
      wiring.units.x_higurashi_c1 = Object.assign({}, orig, { allowSkipTarget: true });
      delete require.cache[cardsPath];
      const merged = require('../../engine/cards');
      ok(merged.cards.x_higurashi_c1.allowSkipTarget === true, 'wire.allowSkipTarget 应合并进卡定义');
      ok(merged.cards.x_higurashi_c3.allowSkipTarget === undefined, '未标 allowSkipTarget 的卡不应带上该标记');
    } finally {
      wiring.units.x_higurashi_c1 = orig;
      delete require.cache[cardsPath];
      require(cardsPath);
    }
  }

  /* ---------------- 2. selfDamage ---------------- */
  console.log('— 寒蝉 B1：己方伤害来源（selfDamage）—');
  {
    const g = fresh();
    const rena = put(g, 'P1', 'x_higurashi_5', 0, 200);
    const foe = put(g, 'P2', 'u_yan_1', 0, 200);
    const atk0 = rena.atkMod;
    const hpMod0 = rena.hpMod;
    const hp0 = rena.hp;

    // 无来源：照常掉血并加御灶神，但不算己方伤害
    g.damageUnit(rena, 10, {});
    ok(rena.dmg === 10 && rena.hp === hp0 - 10, '无来源照常掉血，实际 dmg ' + rena.dmg + ' hp ' + rena.hp);
    ok(rena.atkMod === atk0 && rena.hpMod === hpMod0, '无来源不算己方伤害，不应 +20/+20');
    ok(countIn(g.me('P1').discard, 'x_higurashi_ct1') === 2 && countIn(g.me('P2').discard, 'x_higurashi_ct1') === 2,
      '受伤时双方各加 2 张御灶神进弃牌区');

    // 显式 source:null 同样不算己方伤害
    g.damageUnit(rena, 10, { source: null });
    ok(rena.dmg === 20 && rena.hp === hp0 - 20, 'source:null 照常掉血');
    ok(rena.atkMod === atk0 && rena.hpMod === hpMod0, 'source:null 不算己方伤害，不应 +20/+20');
    ok(countIn(g.me('P1').discard, 'x_higurashi_ct1') === 4 && countIn(g.me('P2').discard, 'x_higurashi_ct1') === 4,
      'source:null 仍应双方各加 2 张御灶神');

    // 敌方来源不算己方伤害
    g.damageUnit(rena, 10, { source: foe });
    ok(rena.dmg === 30 && rena.atkMod === atk0, '敌方来源不应 +20/+20');

    // 己方单位来源算己方伤害
    const ally = put(g, 'P1', 'u_yan_1', 1, 100);
    g.damageUnit(rena, 10, { source: ally });
    ok(rena.atkMod === atk0 + 20 && rena.hpMod === hpMod0 + 20,
      '己方单位来源应 +20/+20，实际 ' + (rena.atkMod - atk0) + '/' + (rena.hpMod - hpMod0));
  }
  {
    // 效果入口透传来源：非指令按当前效果来源，指令按施放者
    const g = fresh();
    const rena = put(g, 'P1', 'x_higurashi_5', 0, 200);
    const ally = put(g, 'P1', 'u_yan_1', 1, 100);
    const hpMod0 = rena.hpMod;
    g.applyEffect('P1', ally, { op: 'damage', value: 10, target: 'chosen' }, { chosenUnit: rena });
    ok(rena.atkMod === 20 && rena.hpMod === hpMod0 + 20, '己方单位效果的 damage 应算己方来源并 +20/+20，实际 ' + rena.atkMod);

    const g2 = fresh();
    const rena2 = put(g2, 'P1', 'x_higurashi_5', 0, 200);
    g2.applyEffect('P1', null, { op: 'damage', value: 10, target: 'chosen' }, { chosenUnit: rena2, command: true });
    ok(rena2.atkMod === 20 && rena2.dmg === 10, '己方指令 damage 打己方礼奈应算己方伤害并 +20/+20，实际 ' + rena2.atkMod);

    const g3 = fresh();
    const rena3 = put(g3, 'P1', 'x_higurashi_5', 0, 200);
    g3.applyEffect('P2', null, { op: 'damage', value: 10, target: 'chosen' }, { chosenUnit: rena3, command: true });
    ok(rena3.dmg === 10 && rena3.atkMod === 0, '敌方指令伤害不算己方伤害');

    const g4 = fresh();
    const rena4 = put(g4, 'P1', 'x_higurashi_5', 0, 200);
    g4.applyEffect('P1', null, { op: 'damage', value: 10, target: 'chosen' }, { chosenUnit: rena4 });
    ok(rena4.dmg === 10 && rena4.atkMod === 0, '无来源的 damage 照常掉血但不 +20/+20');
  }
  {
    // 待选（allyRandom）存来源 {owner,name}，选完单位仍按来源结算
    const g = fresh({ interactive: true });
    const rena = put(g, 'P1', 'x_higurashi_5', 0, 200);
    const rika = put(g, 'P1', 'x_higurashi_1', 1, 100);
    g.applyEffect('P1', rika, { op: 'damage', value: 10, target: 'allyRandom' }, {});
    const pend = g.me('P1').pending[0];
    ok(pend && pend.kind === 'allyDamage' && pend.source && pend.source.owner === 'P1' && pend.source.name === rika.name,
      '挂起的 allyDamage 应带来源 {owner,name}，实际 ' + JSON.stringify(pend && pend.source));
    const r = g.action('P1', { type: 'allyDamagePick', uid: rena.uid });
    ok(r.ok, '选择己方受伤单位应成功：' + (r.error || ''));
    ok(rena.dmg === 10 && rena.atkMod === 20, '选完单位后仍按己方来源 +20/+20，实际 ' + rena.atkMod);

    // 无来源的待选：来源存 null，选完照常掉血但不 +20/+20
    const g2 = fresh({ interactive: true });
    const rena2 = put(g2, 'P1', 'x_higurashi_5', 0, 200);
    put(g2, 'P1', 'u_yan_1', 1, 100);
    g2.needAllyDamage('P1', 10, '测试', null);
    const pend2 = g2.me('P1').pending[0];
    ok(pend2 && pend2.source === null, '无来源的待选应存 null');
    const r2 = g2.action('P1', { type: 'allyDamagePick', uid: rena2.uid });
    ok(r2.ok && rena2.dmg === 10 && rena2.atkMod === 0, '无来源的待选选完照常掉血但不 +20/+20');
  }

  /* ---------------- 3. 装置离场默认进阵亡区 ---------------- */
  console.log('— 寒蝉 B1：装置离场默认进阵亡区 —');
  const DEV_DISCARD = 't_higu_dev_discard';
  const DEV_HURT = 't_higu_dev_hurt';
  const DEV_GRAVE = 't_higu_dev_grave';
  DB.cards[DEV_DISCARD] = {
    id: DEV_DISCARD, name: '测试装置-离场', type: 'unit', level: 2, atk: 0, hp: 10, dur: 3, kw: { device: true },
    effects: { onDie: [{ op: 'healPlayer', value: 99 }], onDiscard: [{ op: 'healPlayer', value: 5 }] }, text: ''
  };
  DB.cards[DEV_HURT] = {
    id: DEV_HURT, name: '测试装置-受伤', type: 'unit', level: 2, atk: 0, hp: 10, dur: 3, kw: { device: true },
    effects: {
      onDamaged: [{ op: 'healPlayer', value: 1 }],
      onDie: [{ op: 'healPlayer', value: 99 }],
      onDiscard: [{ op: 'healPlayer', value: 5 }]
    },
    text: ''
  };
  DB.cards[DEV_GRAVE] = {
    id: DEV_GRAVE, name: '测试装置-阵亡区', type: 'unit', level: 2, atk: 0, hp: 10, dur: 2, kw: { device: true },
    effects: { onGrave: [{ op: 'healPlayer', value: 7 }], onDiscard: [{ op: 'healPlayer', value: 5 }] }, text: ''
  };
  {
    // hp≤0 非 defer 致命伤害：立即走 destroyDevice，进阵亡区算阵亡（触发 onDie、不触发 onDiscard）
    const g = fresh();
    const dev = putDevice(g, 'P1', DEV_DISCARD);
    const life0 = g.me('P1').life;
    g.damageUnit(dev, 20, {});
    ok(dev.dead && g.me('P1').devices.indexOf(dev) < 0, '装置受到致命伤害后应离开 devices 并标记 dead');
    ok(countIn(g.me('P1').grave, DEV_DISCARD) === 1, '装置受到致命伤害应进拥有者阵亡区');
    ok(countIn(g.me('P1').discard, DEV_DISCARD) === 0, '装置离场不进弃牌区');
    ok(g.me('P1').life === life0 + 99, '应只触发阵亡时（+99）、不触发进入弃牌区时（+5），实际 +' + (g.me('P1').life - life0));
    ok(g.me('P1').deathsThisTurn === 1, '装置离场算阵亡，应通知己方单位阵亡，实际 ' + g.me('P1').deathsThisTurn);
  }
  {
    // dur≤0 耐久耗尽：同样进阵亡区算阵亡（触发 onGrave、不触发 onDiscard），recallDevice 可从阵亡区召回
    const g = fresh();
    const dev = putDevice(g, 'P1', DEV_GRAVE);
    dev.dur = 1;
    const life0 = g.me('P1').life;
    g.loseDeviceDur(dev, 1);
    ok(dev.dead && g.me('P1').devices.indexOf(dev) < 0, '装置耐久耗尽后应离开 devices 并标记 dead');
    ok(countIn(g.me('P1').grave, DEV_GRAVE) === 1, '耐久耗尽的装置应进阵亡区');
    ok(countIn(g.me('P1').discard, DEV_GRAVE) === 0, '耐久耗尽的装置不进弃牌区');
    ok(g.me('P1').life === life0 + 7, '应只触发进入阵亡区时（+7）、不触发进入弃牌区时（+5），实际 +' + (g.me('P1').life - life0));
    g.me('P1').hand = [];
    g.applyEffect('P1', null, { op: 'recallDevice', cid: DEV_GRAVE, value: 1 }, {});
    ok(g.me('P1').hand.length === 1 && cardOf(g.me('P1').hand[0]) === DEV_GRAVE && countIn(g.me('P1').grave, DEV_GRAVE) === 0,
      'recallDevice 应能从阵亡区召回装置');
  }
  {
    // defer 伤害等 sweepDead 清掉；未致死装置留场且 dmg 正确；受伤照常触发 onDamaged
    const g = fresh();
    const dev = putDevice(g, 'P1', DEV_HURT);
    const stay = putDevice(g, 'P1', DEV_HURT);
    const life0 = g.me('P1').life;
    g.damageUnit(dev, 5, { defer: true, source: null });
    ok(g.me('P1').devices.indexOf(dev) >= 0 && dev.dmg === 5 && dev.hp === 5, '未致死装置应留场且累计 dmg');
    ok(g.me('P1').life === life0 + 1, '装置受伤应照常触发 onDamaged');
    g.damageUnit(dev, 20, { defer: true });
    ok(g.me('P1').devices.indexOf(dev) >= 0 && dev.hp <= 0, 'defer 致死后先留在 devices 等待 sweepDead');
    g.sweepDead();
    ok(dev.dead && g.me('P1').devices.indexOf(dev) < 0, 'sweepDead 应清掉 hp≤0 的装置');
    ok(countIn(g.me('P1').grave, DEV_HURT) === 1, 'sweepDead 清掉的装置应进阵亡区');
    ok(countIn(g.me('P1').discard, DEV_HURT) === 0, 'sweepDead 清掉的装置不进弃牌区');
    ok(g.me('P1').devices.indexOf(stay) >= 0 && stay.dmg === 0 && stay.hp === 10, '其它装置不受影响');
    ok(g.me('P1').life === life0 + 101, 'sweepDead 清掉的装置触发阵亡时（+99）不触发进入弃牌区时，共 +1+1+99，实际 +' + (g.me('P1').life - life0));
  }
  {
    // 带 recallDeviceOnDurLoss 光环：致命伤害后回手牌（替代去向，不算阵亡，不触发阵亡类效果）
    const g = fresh();
    put(g, 'P1', 'x_blacksouls2_6', 0, 100); // 古兰吉涅尔：己方装置耐久耗尽时召回
    const dev = putDevice(g, 'P1', DEV_HURT);
    const hand0 = g.me('P1').hand.length;
    const life0 = g.me('P1').life;
    g.damageUnit(dev, 50, {});
    ok(dev.dead && g.me('P1').devices.indexOf(dev) < 0, '召回光环下装置仍应离开 devices');
    ok(g.me('P1').hand.length === hand0 + 1 && g.me('P1').hand.some((h) => h && h.cid === DEV_HURT), '应被召唤师召回手牌');
    ok(countIn(g.me('P1').discard, DEV_HURT) === 0 && countIn(g.me('P1').grave, DEV_HURT) === 0, '召回手牌时不进弃牌区也不进阵亡区');
    ok(g.me('P1').life === life0 + 1, '召回时不触发阵亡时与进入弃牌区时（只有 onDamaged +1），实际 +' + (g.me('P1').life - life0));
    ok(!g.me('P1').deathsThisTurn, '召回不算阵亡，不应通知己方阵亡');
  }
  {
    // 部署槽单位行为不变：仍进阵亡区并触发阵亡时
    const g = fresh();
    const unit = put(g, 'P1', 'x_higurashi_3', 0, 30); // 园崎魅音：阵亡时把园崎诗音放进弃牌区
    g.damageUnit(unit, 50, {});
    ok(unit.dead && g.me('P1').field[0] === null, '部署槽单位仍走阵亡离场');
    ok(countIn(g.me('P1').grave, 'x_higurashi_3') === 1, '部署槽单位仍进阵亡区');
    ok(countIn(g.me('P1').discard, 'x_higurashi_6') === 1, '部署槽单位阵亡时仍触发阵亡时');
  }

  // 清理仅本次断言使用的测试卡
  [CMD_SKIP, CMD_PLAIN, CMD_MIX, DEV_DISCARD, DEV_HURT, DEV_GRAVE].forEach((id) => { delete DB.cards[id]; });
};
