'use strict';
/**
 * 寒蝉鸣泣之时批次 B5 断言：
 *   11 龙宫礼奈：受伤双方各加 2 张御灶神；己方单位/指令/御灶神/梨花伤害 +20/+20 与归属；
 *      敌方施放雏见泽弃我方御灶神仍 +20/+20；离场再部署清空；格挡/0 伤害不触发；可叠加
 *   12 北条沙都子：受伤双方各弃 1（空手跳过、真人各自挂 discard）；手牌弃掉抽 1、非手牌进弃牌区不抽
 *      园崎魅音：部署加敌方御灶神、阵亡加己方诗音；返回/除外/放逐/耐久耗尽/非阵亡进阵亡区不触发
 *      园崎诗音：部署弃光敌方御灶神并逐张触发弃掉时；阵亡洗魅音入己方牌库并触发在场圭一 +5/+5
 */
module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const cardOf = (x) => (x && typeof x === 'object' ? (x.cid != null ? x.cid : x.cardId) : x);
  const countIn = (list, cid) => list.filter((x) => cardOf(x) === cid).length;
  const CT1 = 'x_higurashi_ct1';
  const RENA = 'x_higurashi_5';
  const SATU = 'x_higurashi_2';
  const MION = 'x_higurashi_3';
  const KEI = 'x_higurashi_4';
  const SHION = 'x_higurashi_6';

  /* ================= 11 龙宫礼奈 ================= */
  console.log('— 寒蝉 B5：11 龙宫礼奈受伤加御灶神与己方伤害 +20/+20 —');
  {
    // 无来源伤害：双方弃牌区各加 2 张（共 4），不算己方伤害
    const g = fresh();
    const rena = put(g, 'P1', RENA, 0);
    const p1d = countIn(g.me('P1').discard, CT1), p2d = countIn(g.me('P2').discard, CT1);
    g.damageUnit(rena, 10, {});
    ok(rena.dmg === 10, '无来源伤害应正常掉血，实际 ' + rena.dmg);
    ok(countIn(g.me('P1').discard, CT1) === p1d + 2 && countIn(g.me('P2').discard, CT1) === p2d + 2,
      '受伤后双方弃牌区应各多 2 张御灶神（共 4），实际 +' + (countIn(g.me('P1').discard, CT1) - p1d) + '/+' + (countIn(g.me('P2').discard, CT1) - p2d));
    ok(rena.atkMod === 0 && rena.hpMod === 0, '无来源伤害不算己方伤害，不应 +20/+20');
  }
  {
    // 敌方单位 / 敌方指令：只加御灶神，不加攻血
    const g = fresh();
    const rena = put(g, 'P1', RENA, 0);
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    const p1d = countIn(g.me('P1').discard, CT1), p2d = countIn(g.me('P2').discard, CT1);
    g.damageUnit(rena, 20, { source: foe });
    ok(rena.dmg === 20 && rena.atkMod === 0 && rena.hpMod === 0, '敌方单位来源不应 +20/+20');
    g.applyEffect('P2', null, { op: 'damage', value: 20, target: 'chosen' }, { chosenUnit: rena, command: true });
    ok(rena.dmg === 40 && rena.atkMod === 0 && rena.hpMod === 0, '敌方指令伤害不应 +20/+20，实际 dmg=' + rena.dmg + ' mod=' + rena.atkMod);
    ok(countIn(g.me('P1').discard, CT1) === p1d + 4 && countIn(g.me('P2').discard, CT1) === p2d + 4,
      '两次敌方伤害各应双方加 2 张御灶神，实际 +' + (countIn(g.me('P1').discard, CT1) - p1d) + '/+' + (countIn(g.me('P2').discard, CT1) - p2d));
  }
  {
    // 己方单位来源：+20/+20
    const g = fresh();
    const rena = put(g, 'P1', RENA, 0);
    const ally = put(g, 'P1', 'u_yan_1', 1, 100);
    const atk0 = rena.atk, hpMax0 = rena.hpMax;
    g.damageUnit(rena, 10, { source: ally });
    ok(rena.atkMod === 20 && rena.hpMod === 20, '己方单位来源应 +20/+20，实际 ' + rena.atkMod + '/' + rena.hpMod);
    ok(rena.atk === atk0 + 20 && rena.hpMax === hpMax0 + 20, '面板应同步 +20/+20，实际 ' + rena.atk + '/' + rena.hpMax);
  }
  {
    // 己方指令伤害：+20/+20
    const g = fresh();
    const rena = put(g, 'P1', RENA, 0);
    g.applyEffect('P1', null, { op: 'damage', value: 10, target: 'chosen' }, { chosenUnit: rena, command: true });
    ok(rena.dmg === 10 && rena.atkMod === 20 && rena.hpMod === 20,
      '己方指令伤害应 +20/+20，实际 ' + rena.atkMod + '/' + rena.hpMod);
  }
  {
    // 己方御灶神伤害：+20/+20
    const g = fresh();
    const rena = put(g, 'P1', RENA, 0);
    put(g, 'P2', 'u_yan_1', 0);
    g.me('P1').hand = [{ cid: CT1, uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '己方应能施放御灶神：' + (r.error || ''));
    ok(rena.dmg === 20 && rena.atkMod === 20 && rena.hpMod === 20,
      '己方御灶神伤害应 +20/+20，实际 dmg=' + rena.dmg + ' mod=' + rena.atkMod + '/' + rena.hpMod);
  }
  {
    // 己方梨花伤害：+20/+20
    const g = fresh({ interactive: true });
    const rika = put(g, 'P1', 'x_higurashi_1', 0, 100);
    const rena = put(g, 'P1', RENA, 1);
    g.me('P1').hand = []; g.me('P1').deck = [];
    g.fire(rika, 'onTurnEnd', {});
    const pend = g.me('P1').pending[0];
    ok(pend && pend.kind === 'allyDamage' && pend.uids.indexOf(rena.uid) >= 0, '梨花回合结束应挂 allyDamage 且候选含礼奈');
    const r = g.action('P1', { type: 'allyDamagePick', uid: rena.uid });
    ok(r.ok, '选择礼奈承受梨花伤害应成功：' + (r.error || ''));
    ok(rena.dmg === 10 && rena.atkMod === 20 && rena.hpMod === 20,
      '己方梨花伤害应 +20/+20，实际 ' + rena.atkMod + '/' + rena.hpMod);
  }
  {
    // 两次己方伤害叠加到 +40/+40，每次双方各加 2 张御灶神
    const g = fresh();
    const rena = put(g, 'P1', RENA, 0);
    const ally = put(g, 'P1', 'u_yan_1', 1, 100);
    const p1d = countIn(g.me('P1').discard, CT1), p2d = countIn(g.me('P2').discard, CT1);
    g.damageUnit(rena, 10, { source: ally });
    g.damageUnit(rena, 10, { source: ally });
    ok(rena.atkMod === 40 && rena.hpMod === 40, '两次己方伤害应叠加到 +40/+40，实际 ' + rena.atkMod + '/' + rena.hpMod);
    ok(countIn(g.me('P1').discard, CT1) === p1d + 4 && countIn(g.me('P2').discard, CT1) === p2d + 4,
      '两次受伤双方弃牌区各应多 4 张御灶神');
  }
  {
    // 格挡 / 0 伤害 / 防御减为 0：不触发加御灶神与加攻血
    const g = fresh();
    const rena = put(g, 'P1', RENA, 0);
    const ally = put(g, 'P1', 'u_yan_1', 1, 100);
    const p1d = countIn(g.me('P1').discard, CT1), p2d = countIn(g.me('P2').discard, CT1);
    rena.blockGranted = true;
    const dealt = g.damageUnit(rena, 30, { source: ally });
    ok(dealt === 0 && rena.dmg === 0 && rena.blockUsed === true, '格挡应抵消伤害，实际 dealt=' + dealt + ' dmg=' + rena.dmg);
    g.damageUnit(rena, 0, { source: ally });
    rena.kw.defense = 30;
    g.damageUnit(rena, 30, { source: ally });
    ok(rena.dmg === 0 && rena.atkMod === 0 && rena.hpMod === 0,
      '格挡/0 伤害/防御减为 0 不应 +20/+20，实际 dmg=' + rena.dmg + ' mod=' + rena.atkMod);
    ok(countIn(g.me('P1').discard, CT1) === p1d && countIn(g.me('P2').discard, CT1) === p2d,
      '格挡/0 伤害/防御减为 0 不应加御灶神');
  }
  {
    // 离场再部署清空加成
    const g = fresh();
    const rena = put(g, 'P1', RENA, 0);
    const ally = put(g, 'P1', 'u_yan_1', 1, 100);
    g.damageUnit(rena, 10, { source: ally });
    ok(rena.atkMod === 20 && rena.hpMod === 20, '离场前应已有 +20/+20');
    ok(g.bounceUnit(rena, false), '礼奈应能返回手牌');
    const hi = g.me('P1').hand.findIndex((h) => h && h.cid === RENA);
    ok(hi >= 0, '手牌里应有礼奈');
    const he = g.me('P1').hand[hi];
    ok(!he.permAtk && !he.permHp, '非永久加成不应随牌回手，实际 ' + JSON.stringify(he));
    g.me('P1').ap = 9;
    // 礼奈为 Ⅴ 级不能直接部署，按升变/召回同一入场路径重新入场
    const u2 = g.placeUnit('P1', g.me('P1').hand.splice(hi, 1)[0], RENA);
    g.me('P1').field[0] = u2; g.recalcAll();
    ok(u2 && u2.cardId === RENA, '再入场应成功');
    ok(u2.atkMod === 0 && u2.hpMod === 0 && u2.atk === DB.cards[RENA].atk && u2.hpMax === DB.cards[RENA].hp,
      '再入场应清空加成（' + DB.cards[RENA].atk + '/' + DB.cards[RENA].hp + '），实际 ' + u2.atk + '/' + u2.hpMax);
  }
  {
    // 敌方施放雏见泽：被弃的我方御灶神打中我方礼奈仍 +20/+20（归属被弃方）
    const g = fresh(); g.active = 'P2';
    const rena = put(g, 'P1', RENA, 0);
    put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P2').ap = 9;
    g.me('P2').hand = [{ cid: 'x_higurashi_c3', uses: 0 }];
    g.me('P1').hand = [{ cid: CT1, uses: 0 }];
    g.me('P1').discard = []; g.me('P2').discard = [];
    const life1 = g.me('P1').life;
    const r = g.action('P2', { type: 'command', hand: 0 });
    ok(r.ok, '敌方应能施放雏见泽症候群：' + (r.error || ''));
    ok(rena.dmg === 20 && rena.atkMod === 20 && rena.hpMod === 20 && g.me('P1').life === life1,
      '敌方施放雏见泽弃我方御灶神打中礼奈仍应 +20/+20 且不失命，实际 dmg=' + rena.dmg + ' mod=' + rena.atkMod + '/' + rena.hpMod);
    ok(countIn(g.me('P1').discard, CT1) === 4 && countIn(g.me('P2').discard, CT1) === 2,
      '被弃御灶神进己方弃牌区且弃掉时 +1、礼奈受伤双方各 +2：应为 P1=4 / P2=2，实际 ' +
      countIn(g.me('P1').discard, CT1) + '/' + countIn(g.me('P2').discard, CT1));
  }

  /* ================= 12 北条沙都子 ================= */
  console.log('— 寒蝉 B5：12 北条沙都子受伤双方各弃 1 与弃掉时抽 1 —');
  {
    // 非交互：双方各随机弃 1；空手方跳过
    const g = fresh();
    const satu = put(g, 'P1', SATU, 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    const d1 = g.me('P1').discard.length, d2 = g.me('P2').discard.length;
    g.damageUnit(satu, 10, {});
    ok(g.me('P1').hand.length === 1 && g.me('P2').hand.length === 1,
      '沙都子受伤双方应各弃 1 张，实际手牌 ' + g.me('P1').hand.length + '/' + g.me('P2').hand.length);
    ok(g.me('P1').discard.length === d1 + 1 && g.me('P2').discard.length === d2 + 1, '双方弃牌区应各多 1 张');

    const g2 = fresh();
    const satu2 = put(g2, 'P1', SATU, 0);
    g2.me('P1').hand = [];
    g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g2.damageUnit(satu2, 10, {});
    ok(g2.me('P1').hand.length === 0 && g2.me('P1').pending.length === 0, '空手方应跳过弃牌');
    ok(g2.me('P2').hand.length === 1, '另一方仍应弃 1 张，实际 ' + g2.me('P2').hand.length);

    // 格挡不构成实际受伤：不弃牌
    const g3 = fresh();
    const satu3 = put(g3, 'P1', SATU, 0);
    g3.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g3.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    satu3.blockGranted = true;
    g3.damageUnit(satu3, 30, {});
    ok(g3.me('P1').hand.length === 1 && g3.me('P2').hand.length === 1, '被格挡不构成实际受伤，不应弃牌');
  }
  {
    // 交互：真人双方各自挂自己的 discard（空手方不挂）
    const g = fresh({ interactive: true });
    const satu = put(g, 'P1', SATU, 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.damageUnit(satu, 10, {});
    const pd1 = g.me('P1').pending[0], pd2 = g.me('P2').pending[0];
    ok(g.me('P1').pending.length === 1 && pd1 && pd1.kind === 'discard' && pd1.n === 1,
      '受伤方真人应挂 discard n=1，实际 ' + JSON.stringify(pd1 && { kind: pd1.kind, n: pd1.n }));
    ok(g.me('P2').pending.length === 1 && pd2 && pd2.kind === 'discard' && pd2.n === 1,
      '对家真人应挂自己的 discard n=1，实际 ' + JSON.stringify(pd2 && { kind: pd2.kind, n: pd2.n }));
    ok(g.me('P1').hand.length === 2 && g.me('P2').hand.length === 2, '选择完成前手牌不应变化');
    const r1 = g.action('P1', { type: 'discardPick', cards: [0] });
    ok(r1.ok && g.me('P1').hand.length === 1 && g.me('P1').pending.length === 0, '受伤方选完应弃 1：' + (r1.error || ''));
    ok(g.me('P2').pending.length === 1, '另一方待选应仍保留');
    const r2 = g.action('P2', { type: 'discardPick', cards: [0] });
    ok(r2.ok && g.me('P2').hand.length === 1 && g.me('P2').pending.length === 0, '对家选完应弃 1：' + (r2.error || ''));

    // 空手方不挂待选
    const g2 = fresh({ interactive: true });
    const satu2 = put(g2, 'P1', SATU, 0);
    g2.me('P1').hand = [];
    g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g2.damageUnit(satu2, 10, {});
    ok(g2.me('P1').pending.length === 0 && g2.me('P2').pending.length === 1,
      '空手真人不应挂待选、另一方仍应挂，实际 ' + g2.me('P1').pending.length + '/' + g2.me('P2').pending.length);
  }
  {
    // 手牌弃掉沙都子：拥有者抽 1；非手牌进弃牌区不抽
    const g = fresh();
    g.me('P1').hand = [{ cid: SATU, uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P1').discard = [];
    g.discardNow('P1', 1, [0]);
    ok(countIn(g.me('P1').discard, SATU) === 1, '沙都子应从手牌进弃牌区');
    ok(g.me('P1').hand.length === 2 && g.me('P1').deck.length === 2,
      '手牌弃掉沙都子应抽 1（手牌 2→2、牌库 3→2），实际 hand=' + g.me('P1').hand.length + ' deck=' + g.me('P1').deck.length);

    const g2 = fresh();
    g2.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g2.me('P1').deck = ['u_yan_1', 'u_yan_1'];
    g2.me('P1').discard = [];
    g2.toDiscard('P1', SATU);
    ok(countIn(g2.me('P1').discard, SATU) === 1 && g2.me('P1').hand.length === 1 && g2.me('P1').deck.length === 2,
      '非手牌进弃牌区不应抽牌，实际 hand=' + g2.me('P1').hand.length + ' deck=' + g2.me('P1').deck.length);

    // 场上耐久耗尽进弃牌区（非手牌被弃）不抽
    const g3 = fresh();
    const s = put(g3, 'P1', SATU, 0);
    g3.me('P1').hand = [];
    g3.me('P1').deck = ['u_yan_1', 'u_yan_1'];
    g3.me('P1').discard = [];
    g3.applyEffect('P1', null, { op: 'durMinus', value: 3, target: 'allAllies' }, {});
    ok(s.dead && countIn(g3.me('P1').discard, SATU) === 1, '耐久耗尽应进弃牌区');
    ok(g3.me('P1').hand.length === 0 && g3.me('P1').deck.length === 2, '场上进弃牌区（非手牌被弃）不应抽牌');
  }

  /* ================= 12 园崎魅音 ================= */
  console.log('— 寒蝉 B5：12 园崎魅音部署/阵亡触发与不触发 —');
  {
    // 部署时敌方弃牌区加 1 张御灶神（魅音为 Ⅲ 级，经 2 张 Ⅰ 级材料升变入场触发部署时）
    const g = fresh();
    const m1 = put(g, 'P1', 'u_yan_1', 0);
    const m2 = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').hand = [{ cid: MION, uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P2').discard = [];
    g.me('P1').discard = [];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [m1.uid, m2.uid] });
    ok(r.ok && g.me('P1').field[0] && g.me('P1').field[0].cardId === MION, '魅音应升变入场并触发部署时：' + (r.error || ''));
    ok(countIn(g.me('P2').discard, CT1) === 1, '部署时敌方弃牌区应加 1 张御灶神，实际 ' + countIn(g.me('P2').discard, CT1));
    ok(countIn(g.me('P1').discard, SHION) === 0, '部署时己方弃牌区不应加诗音');
  }
  {
    // 阵亡时己方弃牌区加 1 张诗音
    const g = fresh();
    const mion = put(g, 'P1', MION, 0);
    g.me('P1').discard = [];
    g.damageUnit(mion, 50, {});
    ok(mion.dead && countIn(g.me('P1').grave, MION) === 1, '魅音应阵亡进阵亡区');
    ok(countIn(g.me('P1').discard, SHION) === 1, '阵亡时己方弃牌区应加 1 张诗音，实际 ' + countIn(g.me('P1').discard, SHION));
    ok(countIn(g.me('P2').discard, SHION) === 0, '诗音不应加到敌方弃牌区');
  }
  {
    // 返回手牌 / 除外 / 放逐 / 耐久耗尽 / 非阵亡进阵亡区：不触发阵亡时
    const bounce = fresh();
    const m1 = put(bounce, 'P1', MION, 0);
    bounce.me('P1').discard = [];
    bounce.bounceUnit(m1, false);
    ok(countIn(bounce.me('P1').discard, SHION) === 0, '返回手牌不应触发阵亡时');

    const exile = fresh();
    const m2 = put(exile, 'P1', MION, 0);
    exile.me('P1').discard = [];
    exile.exileUnit(m2);
    ok(countIn(exile.me('P1').discard, SHION) === 0, '除外不应触发阵亡时');

    const banish = fresh();
    const m3 = put(banish, 'P1', MION, 0);
    banish.me('P1').discard = [];
    banish.banishUnit(m3);
    ok(countIn(banish.me('P1').discard, SHION) === 0, '放逐不应触发阵亡时');

    const dur = fresh();
    const m4 = put(dur, 'P1', MION, 0);
    dur.me('P1').discard = [];
    dur.applyEffect('P1', null, { op: 'durMinus', value: 3, target: 'allAllies' }, {});
    ok(m4.dead && countIn(dur.me('P1').discard, MION) === 1, '耐久耗尽应进弃牌区');
    ok(countIn(dur.me('P1').discard, SHION) === 0, '耐久耗尽不应触发阵亡时');

    const toGrave = fresh();
    const m5 = put(toGrave, 'P1', MION, 0);
    toGrave.me('P1').discard = [];
    toGrave.killUnit(m5, true, { die: false });
    ok(countIn(toGrave.me('P1').grave, MION) === 1, '非阵亡应进阵亡区');
    ok(countIn(toGrave.me('P1').discard, SHION) === 0, '非阵亡进阵亡区不应触发阵亡时');
  }

  /* ================= 12 园崎诗音 ================= */
  console.log('— 寒蝉 B5：12 园崎诗音部署弃御灶神与阵亡洗魅音 —');
  {
    // 部署：敌方手牌所有御灶神逐张弃进敌方弃牌区并触发弃掉时（Ⅲ 级经 2 张 Ⅰ 级材料升变入场）
    const g = fresh();
    const m1 = put(g, 'P1', 'u_yan_1', 0);
    const m2 = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').hand = [{ cid: SHION, uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P2').hand = [{ cid: CT1, uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: CT1, uses: 0 }];
    g.me('P2').discard = [];
    g.me('P1').discard = [];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [m1.uid, m2.uid] });
    ok(r.ok && g.me('P1').field[0] && g.me('P1').field[0].cardId === SHION, '诗音应升变入场并触发部署时：' + (r.error || ''));
    ok(g.me('P2').hand.length === 1 && g.me('P2').hand[0].cid === 'u_yan_1',
      '敌方手牌御灶神应全部被弃、非御灶神保留，实际 ' + JSON.stringify(g.me('P2').hand.map((h) => h.cid)));
    ok(countIn(g.me('P2').discard, CT1) === 4,
      '敌方弃牌区应为原 2 张御灶神 + 每张弃掉时各加 1 张 = 4，实际 ' + countIn(g.me('P2').discard, CT1));
    ok(countIn(g.me('P1').discard, CT1) === 0, '己方弃牌区不应加御灶神');
  }
  {
    // 敌方无御灶神：空无跳过
    const g = fresh();
    const m1 = put(g, 'P1', 'u_yan_1', 0);
    const m2 = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').hand = [{ cid: SHION, uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g.me('P2').discard = [];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [m1.uid, m2.uid] });
    ok(r.ok, '无御灶神时诗音仍应升变入场：' + (r.error || ''));
    ok(g.me('P2').hand.length === 1 && countIn(g.me('P2').discard, CT1) === 0, '敌方无御灶神应跳过，手牌与弃牌区不变');
  }
  {
    // 阵亡：洗 1 张魅音入己方牌库，触发在场圭一 +5/+5（仅己方、按阵亡一次）
    const g = fresh();
    const kei = put(g, 'P1', KEI, 0);
    const shion = put(g, 'P1', SHION, 1);
    const foeKei = put(g, 'P2', KEI, 0);
    g.me('P1').deck = ['u_yan_1'];
    g.me('P1').discard = [];
    g.damageUnit(shion, 50, {});
    ok(shion.dead && countIn(g.me('P1').grave, SHION) === 1, '诗音应阵亡进己方阵亡区');
    ok(countIn(g.me('P1').deck, MION) === 1, '己方牌库应洗入 1 张魅音，实际 ' + countIn(g.me('P1').deck, MION));
    ok(countIn(g.me('P2').deck, MION) === 0, '魅音不应洗入敌方牌库');
    ok(kei.permAtk === 5 && kei.permHp === 5 && kei.atk === DB.cards[KEI].atk + 5 && kei.hpMax === DB.cards[KEI].hp + 5,
      '己方洗牌应触发在场圭一 +5/+5 且仅一次，实际 ' + kei.permAtk + '/' + kei.permHp + ' 面板 ' + kei.atk + '/' + kei.hpMax);
    ok(foeKei.permAtk === 0 && foeKei.permHp === 0, '敌方圭一不应被己方洗牌触发');
  }
};
