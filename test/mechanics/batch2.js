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

  console.log('— 黑岩：黑金锯手遏制（含装置 / 不可压制 / 四皇 / pending / 升变消耗）—');
  {
    const g = fresh(); const foe = put(g, 'P2', 'u_yan_1', 0);
    g.fire(put(g, 'P1', 'x_blackrock_2', 0), 'onDeploy', {});
    ok(foe.pressure === 1 && foe.suppress === 0, '有敌方单位时应被遏制 1 层（不是压制），实际 ' + foe.pressure + '/' + foe.suppress);
    const gDev = fresh(); const dev = gDev.makeUnit('x_noesis_6', 'P2'); gDev.me('P2').devices.push(dev); gDev.recalcAll();
    gDev.fire(put(gDev, 'P1', 'x_blackrock_2', 0), 'onDeploy', {});
    ok(dev.pressure === 1, '敌方装置应可被遏制，实际 ' + dev.pressure);
    const gUn = fresh(); const uns = put(gUn, 'P2', 'u_yan_1', 0); uns.kw.unsuppressible = true;
    gUn.fire(put(gUn, 'P1', 'x_blackrock_2', 0), 'onDeploy', {});
    ok(uns.pressure === 1 && uns.suppress === 0, '不可压制单位仍应被遏制，实际 ' + uns.pressure);
    const gOp = fresh(); const emperor = put(gOp, 'P2', 'u_op_5', 0);
    gOp.fire(put(gOp, 'P1', 'x_blackrock_2', 0), 'onDeploy', {});
    ok(emperor.pressure === 1, '单位效果应照常遏制敌方四皇，实际 ' + emperor.pressure);
    const g2 = fresh(); const saw2 = put(g2, 'P1', 'x_blackrock_2', 0); g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g2.fire(saw2, 'onDeploy', {});
    ok(g2.me('P2').hand.length === 0, '没有目标时应改为敌方弃 1 张');
    const g3 = fresh(); const mat = put(g3, 'P1', 'u_yan_1', 0); const h3 = giveHand(g3, 'P1', 'u_yan_4');
    g3.addPressure(mat, 1, 'P2'); g3.me('P1').ap = 5;
    const up1 = g3.action('P1', { type: 'upgrade', hand: h3, slot: 0, materials: [mat.uid] });
    ok(up1.ok && g3.me('P1').ap === 4, '1 层遏制应让升变多花 1 点行动点，实际 ' + g3.me('P1').ap + ' ' + (up1.error || ''));
    const g4 = fresh(); const mat4 = put(g4, 'P1', 'u_yan_1', 0); const h4 = giveHand(g4, 'P1', 'u_yan_4');
    g4.addPressure(mat4, 2, 'P2'); g4.me('P1').ap = 5;
    const up2 = g4.action('P1', { type: 'upgrade', hand: h4, slot: 0, materials: [mat4.uid] });
    ok(!up2.ok && /遏制 2 层/.test(up2.error || '') && g4.me('P1').ap === 5, '2 层遏制应无法升变且不扣行动点');
    const gi = fresh({ interactive: true }); put(gi, 'P2', 'u_yan_1', 0); const fb = put(gi, 'P2', 'u_op_5', 1);
    const matI = put(gi, 'P1', 'u_yan_1', 0); const own = put(gi, 'P1', 'x_blackrock_1', 1);
    const hi = giveHand(gi, 'P1', 'x_blackrock_2'); gi.me('P1').ap = 9;
    const dr = gi.action('P1', { type: 'upgrade', hand: hi, slot: 0, materials: [matI.uid] });
    ok(dr.ok, '黑金锯手应能升变部署：' + (dr.error || ''));
    const pend = gi.me('P1').pending[0];
    ok(pend && pend.kind === 'suppress' && pend.status === 'pressure', '多个敌方单位时应挂起压力选择 pending');
    ok(!gi.action('P1', { type: 'suppressPick', skip: true }).ok, '遏制选择不能跳过');
    ok(!gi.action('P1', { type: 'suppressPick', uid: own.uid }).ok && gi.me('P1').pending.length === 1, '选己方单位应被拒绝且 pending 保留');
    const pk = gi.action('P1', { type: 'suppressPick', uid: fb.uid });
    ok(pk.ok && gi.unitOnField(fb.uid).pressure === 1 && gi.me('P1').pending.length === 0, '选中敌方单位后应施加 1 层遏制');
    const g1 = fresh({ interactive: true }); const only = put(g1, 'P2', 'u_yan_1', 0);
    g1.fire(put(g1, 'P1', 'x_blackrock_2', 0), 'onDeploy', {});
    ok(only.pressure === 1 && g1.me('P1').pending.length === 0, '只有 1 个敌方单位时应自动施加且不挂 pending');
  }
  console.log('— 黑岩：忘却施加遏制（含装置 / 不可压制 / 跳过 / 四皇 / 空场）—');
  {
    const g = fresh(); const own = put(g, 'P1', 'u_yan_1', 0);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    const i = giveHand(g, 'P1', 'x_blackrock_c1');
    const r = g.action('P1', { type: 'command', hand: i, target: { side: 'ally', uid: own.uid } });
    ok(r.ok, '忘却应可用：' + (r.error || ''));
    ok(own.pressure === 1 && own.suppress === 0, '目标应被遏制 1 层且无压制，实际 ' + own.pressure + '/' + own.suppress);
    ok(g.me('P2').hand.length === 1, '敌方应弃 2 张，实际 ' + g.me('P2').hand.length);
    const g2 = fresh(); const dev = g2.makeUnit('x_noesis_6', 'P2'); g2.me('P2').devices.push(dev); g2.recalcAll();
    g2.me('P1').hand = [{ cid: 'x_blackrock_c1', uses: 0 }]; g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    const r2 = g2.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: dev.uid } });
    ok(r2.ok && dev.pressure === 1 && dev.suppress === 0 && g2.me('P2').hand.length === 0, '忘却应能遏制敌方装置并令敌方弃 2');
    const g3 = fresh(); const foe3 = put(g3, 'P2', 'u_yan_1', 0); g3.me('P1').hand = [{ cid: 'x_blackrock_c1', uses: 0 }];
    g3.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    const r3 = g3.action('P1', { type: 'command', hand: 0, skipTarget: true });
    ok(r3.ok && foe3.pressure === 0 && g3.me('P2').hand.length === 1, '跳过选目标时应只结算敌方弃 2');
    const g4 = fresh(); g4.me('P1').hand = [{ cid: 'x_blackrock_c1', uses: 0 }]; g4.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    ok(g4.action('P1', { type: 'command', hand: 0, skipTarget: true }).ok && g4.me('P2').hand.length === 0, '空场也能跳过打出忘却并令敌方弃光');
    const g5 = fresh(); const f5 = put(g5, 'P2', 'u_yan_1', 0); f5.kw.unsuppressible = true;
    g5.me('P1').hand = [{ cid: 'x_blackrock_c1', uses: 0 }]; g5.me('P2').hand = [];
    ok(g5.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: f5.uid } }).ok && f5.pressure === 1 && f5.suppress === 0, '不可压制单位仍应被遏制');
    const g6 = fresh(); const emperor = put(g6, 'P2', 'u_op_5', 0); put(g6, 'P1', 'x_blackrock_1', 0);
    g6.me('P1').hand = [{ cid: 'x_blackrock_c1', uses: 0 }];
    g6.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g6.me('P1').ap = 2;
    const r6 = g6.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: emperor.uid } });
    ok(r6.ok, '忘却应可选中敌方四皇并正常施放：' + (r6.error || ''));
    ok(emperor.pressure === 0 && g6.me('P2').hand.length === 1 && g6.me('P1').ap === 2, '敌方四皇跳过遏制但仍弃 2，且 0 费不扣行动点');
  }

  console.log('— 黑岩：死亡主宰在手牌里累积 +20/+20 —');
  {
    const g = fresh(); g.me('P2').hand = [{ cid: 'x_blackrock_3', uses: 0 }]; g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g.discardRandom('P1', 1); const h = g.me('P2').hand[0];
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
    const g = fresh(); const mat = put(g, 'P1', 'x_blackrock_4', 0); const i = giveHand(g, 'P1', 'x_blackrock_5'); g.me('P1').ap = 9;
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

  console.log('— 黑岩：暴走完全遏制全局最低（含装置 / 四皇 / 不可压制 / 空场）—');
  {
    const g = fresh(); const low = put(g, 'P1', 'x_blackrock_1', 0); const foeLow = put(g, 'P2', 'u_yan_1', 0);
    const dev = g.makeUnit('x_noesis_6', 'P2'); g.me('P2').devices.push(dev); const big = put(g, 'P2', 'x_blackrock_4', 1);
    g.recalcAll();
    const i = giveHand(g, 'P1', 'x_blackrock_c3'); g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: i });
    ok(r.ok, '暴走应当可用：' + (r.error || ''));
    ok(low.pressure === 2 && low.suppress === 0, '己方最低等级单位应被完全遏制（2 层遏制无压制），实际 ' + low.pressure + '/' + low.suppress);
    ok(foeLow.pressure === 2 && dev.pressure === 2, '敌方最低单位与装置也应被完全遏制，实际 ' + foeLow.pressure + '/' + dev.pressure);
    ok(big.pressure === 0, '更高等级的单位不应被遏制');
    ok(g.me('P1').hand.some((c) => c.cid === 'x_blackrock_6' || c.cid === 'x_blackrock_7'), '应检索到狂岩射手或由宇');
    const g2 = fresh(); const emperor = put(g2, 'P2', 'u_op_5', 0); emperor.level = 1; const other = put(g2, 'P2', 'u_yan_1', 1);
    g2.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; g2.me('P1').ap = 9;
    ok(g2.action('P1', { type: 'command', hand: 0 }).ok, '暴走应可用');
    ok(emperor.pressure === 0 && other.pressure === 2 && other.suppress === 0, '四皇参与最低判定但跳过施加，并列最低的其它单位仍被完全遏制');
    ok(g2.me('P1').hand.some((c) => c.cid === 'x_blackrock_6' || c.cid === 'x_blackrock_7'), '四皇被跳过后仍应检索');
    const g3 = fresh(); const uns = put(g3, 'P1', 'u_yan_1', 0); uns.kw.unsuppressible = true; put(g3, 'P2', 'u_yan_4', 0);
    g3.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; g3.me('P1').ap = 9;
    ok(g3.action('P1', { type: 'command', hand: 0 }).ok, '暴走应可用');
    ok(uns.pressure === 2 && uns.suppress === 0, '不可压制最低单位仍应被完全遏制，实际 ' + uns.pressure);
    const g4 = fresh(); const onlyEmperor = put(g4, 'P2', 'u_op_5', 0); onlyEmperor.level = 1; put(g4, 'P1', 'x_blackrock_4', 0);
    g4.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; g4.me('P1').ap = 9;
    const r4 = g4.action('P1', { type: 'command', hand: 0 });
    ok(r4.ok && onlyEmperor.pressure === 0, '仅四皇为最低时不施加遏制且指令继续');
    ok(g4.me('P1').hand.some((c) => c.cid === 'x_blackrock_6' || c.cid === 'x_blackrock_7'), '仅四皇为最低时仍应检索');
    const g5 = fresh(); g5.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; g5.me('P1').ap = 9;
    const r5 = g5.action('P1', { type: 'command', hand: 0 });
    ok(r5.ok && g5.me('P1').hand.some((c) => c.cid === 'x_blackrock_6' || c.cid === 'x_blackrock_7'), '空场跳过遏制后仍应检索');
  }
  console.log('— 黑岩：暴走二选一（交互 pending / 非法 cid / 非交互随机 / 不视为抽牌）—');
  {
    const g = fresh({ interactive: true }); put(g, 'P1', 'x_blackrock_1', 0);
    g.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: 0 }); const pend = g.me('P1').pending[0];
    ok(r.ok && pend && pend.kind === 'addOneOfPick' && pend.cids.join(',') === 'x_blackrock_6,x_blackrock_7', '交互模式应先完全遏制再挂起二选一 pending');
    ok(g.me('P1').field[0].pressure === 2 && g.me('P1').field[0].suppress === 0, '挂起前应先完成完全遏制');
    ok(!g.action('P1', { type: 'addOneOfPick', cid: 'x_blackrock_1' }).ok && g.me('P1').pending.length === 1, '非法 cid 应被拒绝且 pending 保留');
    const pick = g.action('P1', { type: 'addOneOfPick', cid: 'x_blackrock_7' });
    ok(pick.ok && g.me('P1').hand.some((h) => h.cid === 'x_blackrock_7') && g.me('P1').discard.indexOf('x_blackrock_c3') >= 0, '选由宇后应加入手牌并收尾指令进弃牌区');
    ok((g.me('P1').commandUses['x_blackrock_c3'] || 0) === 1 && g.me('P1').pending.length === 0, '指令应计使用次数且 pending 清空');
    const g2 = fresh({ interactive: true }); g2.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; g2.me('P1').ap = 9;
    ok(g2.action('P1', { type: 'command', hand: 0 }).ok && g2.action('P1', { type: 'addOneOfPick', cid: 'x_blackrock_6' }).ok && g2.me('P1').hand.some((h) => h.cid === 'x_blackrock_6'), '空场仍可选狂岩射手加入手牌');
    const { Game } = require('../../engine/engine');
    const mk = (seed) => {
      const d = (id) => ({ id, name: id, units: [['u_yan_1', 30]], commands: [], desc: '' });
      const x = new Game({ p1: 'A', p2: 'B', deckP1: d('a'), deckP2: d('b'), seed, config: {} });
      x.first = 'P1'; x.active = 'P1'; x.action('P1', { type: 'mulligan', cards: [] }); x.action('P2', { type: 'mulligan', cards: [] });
      x.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; x.me('P1').ap = 9; x.me('P1').noDrawTurns = 1;
      const dr = x.me('P1').totalDraw; const rr = x.action('P1', { type: 'command', hand: 0 });
      return { ok: rr.ok, got: x.me('P1').hand.map((h) => h.cid).filter((c) => c === 'x_blackrock_6' || c === 'x_blackrock_7'), pend: x.me('P1').pending.length, drew: x.me('P1').totalDraw - dr };
    };
    const a1 = mk(4242); const a2 = mk(4242);
    ok(a1.ok && a1.got.length === 1 && a1.pend === 0, '非交互暴走应随机加入 1 张且不挂 pending，实际 ' + JSON.stringify(a1));
    ok(a1.got.join(',') === a2.got.join(',') && a1.drew === 0, '同种子结果应一致且加入手牌不算抽牌（totalDraw 不变）');
    const gq = fresh({ interactive: true }); gq.me('P1').hand = [{ cid: 'x_gqux_c1', uses: 0 }]; gq.me('P1').ap = 9;
    ok(gq.action('P1', { type: 'command', hand: 0 }).ok && gq.me('P1').pending.length === 0 && gq.me('P1').hand.some((h) => h.cid === 'x_gqux_10' || h.cid === 'x_gqux_9'), 'GQuX 阴谋仍走 addOneOf 随机且不产生二选一 pending');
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
    ok(kei.permAtk === 5 && kei.permHp === 5 && kei.atk === 55 && kei.hpMax === 35,
      '洗牌库后应随牌永久 +5/+5 且面板 +5，实际 ' + kei.permAtk + '/' + kei.permHp + ' 面板 ' + kei.atk + '/' + kei.hpMax);
    g.damagePlayer('P1', 1, null);
    ok(kei.permAtk === 10 && kei.permHp === 10 && kei.atk === 60 && kei.hpMax === 40,
      '失去生命后应再 +5/+5，实际 ' + kei.permAtk + '/' + kei.permHp + ' 面板 ' + kei.atk + '/' + kei.hpMax);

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
  { const g = fresh(); put(g, 'P1', 'x_keion_1', 0); g.me('P1').ap = 9; g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_yan_1'), slot: 1 });
    const fresh1 = g.me('P1').field[1]; ok(fresh1.atkMod === 10 && fresh1.hpMod === 10, '新部署单位应 +10/+10，实际 ' + fresh1.atkMod); }

  console.log('— 轻音：和 / 梓 的条件加成与直接部署 —');
  {
    const g = fresh(); const wa = put(g, 'P1', 'x_keion_2', 0);
    ok(wa.atk === 40 && wa.hpMax === 40, '唯一最高等级时真锅和应 40/40（+20/+20），实际 ' + wa.atk + '/' + wa.hpMax);
    const g2 = fresh(); put(g2, 'P1', 'x_keion_5', 0); const before = g2.me('P1').hand.length, i = giveHand(g2, 'P1', 'x_keion_2'); g2.me('P1').ap = 9; // Ⅳ 级在场，比和更高
    const r = g2.action('P1', { type: 'deploy', hand: i, slot: 1 }); ok(r.ok, '和不是唯一最高等级时应可直接部署');
    ok(g2.me('P1').hand.length === before + 1, '直接部署应当抽 1 张');
    const g3 = fresh(); const az = g3.placeUnit('P1', { cid: 'x_keion_3' }, 'x_keion_3'); g3.me('P1').field[0] = az;
    ok(az.kw.swift === true && az.sick === true, '唯一最高等级时梓应获得迅速，但仍带部署当回合标记');
    const g4 = fresh(); put(g4, 'P1', 'x_keion_5', 0); const az4 = g4.placeUnit('P1', { cid: 'x_keion_3' }, 'x_keion_3');
    ok(!az4.kw.swift && az4.sick === true, '不是唯一最高等级时梓不应迅速');
    const az2 = put(g4, 'P1', 'x_keion_3', 1); ok(az2.atk === 50, '不是唯一最高等级时中野梓应 +20/+20（30+20），实际 ' + az2.atk);
  }

  console.log('— 轻音：律抽牌 / 澪的条件分支 —');
  {
    const g = fresh(); put(g, 'P1', 'x_keion_4', 0); put(g, 'P1', 'x_keion_5', 1); const ritsu = put(g, 'P1', 'x_keion_5', 2), before = g.me('P1').hand.length;
    g.fire(ritsu, 'onDeploy', {}); ok(g.me('P1').hand.length === before + 4, '2 张 ≥Ⅲ 应抽 4 张，实际 ' + (g.me('P1').hand.length - before));
    const g2 = fresh(); put(g2, 'P1', 'x_keion_4', 0); put(g2, 'P1', 'x_keion_5', 1); const mio = put(g2, 'P1', 'x_keion_6', 2); g2.fire(mio, 'onDeploy', {});
    ok(mio.atkMod === 40, '2 张其它 ≥Ⅲ 应 +40/+40，实际 ' + mio.atkMod);
    const g3 = fresh(); const foe = put(g3, 'P2', 'u_yan_1', 0); const mio2 = put(g3, 'P1', 'x_keion_6', 0); g3.fire(mio2, 'onDeploy', {});
    ok(foe.suppress === 1, '没有其它 ≥Ⅲ 时应压制攻击更低的单位');
    // 装置计入 n（含装置、不含自己）；n≥1 不进入压制分支（两分支互斥）
    const g4 = fresh(); put(g4, 'P1', 'x_keion_4', 0); const d4 = g4.makeUnit('x_gqux_11', 'P1'), d42 = g4.makeUnit('x_gqux_7', 'P1');
    g4.me('P1').devices.push(d4, d42); const low4 = put(g4, 'P2', 'u_yan_1', 0), mio4 = put(g4, 'P1', 'x_keion_6', 1); g4.fire(mio4, 'onDeploy', {});
    ok(mio4.atkMod === 40 && mio4.atk === 90, '装置计入 n（Ⅲ单位+Ⅲ装置=2，Ⅱ装置不计、不含自己）：自身 +40/+40，实际 +' + mio4.atkMod);
    ok(low4.suppress === 0, 'n≥1 时只走加成分支，不压制更低敌人（两分支互斥）');
    // n=0：敌方更低单位与装置各压 1；己方/隐匿/不可压制跳过；不获得加成
    const g5 = fresh(); const own5 = put(g5, 'P1', 'u_yan_1', 0); const low5 = put(g5, 'P2', 'u_yan_1', 0), hid5 = put(g5, 'P2', 'u_ying_1', 1), uns5 = put(g5, 'P2', 'u_yan_1', 2);
    uns5.kw.unsuppressible = true; const dLow5 = g5.makeUnit('x_gqux_7', 'P2'); g5.me('P2').devices.push(dLow5);
    const mio5 = put(g5, 'P1', 'x_keion_6', 1); g5.fire(mio5, 'onDeploy', {});
    ok(low5.suppress === 1 && dLow5.suppress === 1, 'n=0：敌方攻击更低的单位与装置各压 1 层，实际 ' + low5.suppress + '/' + dLow5.suppress);
    ok(own5.suppress === 0 && hid5.suppress === 0 && uns5.suppress === 0, 'n=0：己方、隐匿不可选、不可压制均跳过');
    ok(mio5.atkMod === 0, 'n=0 不获得 +20/+20（两分支互斥）');
  }

  console.log('— 轻音：唯的全体光环 / 指令免疫 / 强制结束修复 —');
  {
    const g = fresh(); put(g, 'P1', 'x_keion_4', 0); put(g, 'P1', 'x_keion_5', 1); const wei = g.placeUnit('P1', { cid: 'x_keion_7' }, 'x_keion_7'); // 紬 Ⅲ + 律 Ⅳ + 唯 Ⅴ
    g.me('P1').field.push(null); g.me('P1').field[2] = wei; g.recalcAll();
    ok(wei.atk === 80 && g.me('P1').field[0].atk === 60, '己方 3 张 ≥Ⅲ（含自己）全体动态 +30/+30（唯 50→80、紬 30→60）');
    g.afterDeploy('P1', wei, DB.cards.x_keion_7); ok(g.active === 'P2', '唯部署后应结束回合');
    const g2 = fresh(); put(g2, 'P1', 'x_keion_4', 0); put(g2, 'P1', 'x_keion_5', 1); put(g2, 'P1', 'x_keion_3', 2); const wei2 = put(g2, 'P1', 'x_keion_7', 3);
    ok(g2.me('P1').field.filter(Boolean).every((u) => u.kw.immuneCmd), '≥3 张时己方全体应不受敌方指令影响');
    wei2.dmg = 30; g2.endTurn('P1'); ok(wei2.hp !== wei2.hpMax, '自然结束不修复（仍带伤害）');
    const g3 = fresh(); put(g3, 'P1', 'x_keion_4', 0); put(g3, 'P1', 'x_keion_5', 1); const wei3 = put(g3, 'P1', 'x_keion_7', 2); wei3.dmg = 30; g3.forcedEndTurn('P1');
    ok(wei3.hp === wei3.hpMax, '≥3 张时强制结束应修复己方全体');
  }

  console.log('— 轻音：忧不占槽 / 禁手牌直出 / 攻击回行动点 —');
  {
    const g = fresh(); put(g, 'P1', 'u_yan_1', 0); put(g, 'P1', 'u_yan_1', 1); put(g, 'P1', 'u_yan_1', 2); g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'x_keion_8'), slot: 0 });
    ok(!r.ok && g.me('P1').ap === 9 && g.me('P1').field[3] == null, '手牌忧不能直接部署且不扣 AP');
    g.applyEffect('P1', null, { op: 'deployToken', cid: 'x_keion_8' }, {});
    const yu = g.me('P1').field[3]; ok(yu && yu.cardId === 'x_keion_8', '效果部署的忧追加到第 4 个位置（不占槽）');
    const g2 = fresh(); put(g2, 'P2', 'u_yan_1', 0, 100); put(g2, 'P1', 'x_keion_8', 1); const atk = put(g2, 'P1', 'u_yan_1', 0); g2.me('P1').ap = 5;
    const ap0 = g2.me('P1').ap; g2.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: g2.me('P2').field[0].uid } });
    ok(g2.me('P1').ap === ap0, '忧的 +1 行动点应抵消攻击消耗，实际 ' + g2.me('P1').ap);
    const g3 = fresh(); const foe = put(g3, 'P2', 'u_yan_1', 0, 100); g3.me('P1').ap = 9;
    ok(g3.action('P1', { type: 'command', hand: giveHand(g3, 'P1', 'x_keion_c3'), target: { side: 'foe', uid: foe.uid } }).ok, '滑滑蛋应当可用');
    ok(foe.stunned, '目标应被眩晕');
    const k = giveHand(g3, 'P1', 'u_yan_1'); g3.me('P1').ap = 9; g3.action('P1', { type: 'deploy', hand: k, slot: 0 });
    ok(g3.me('P1').field[0].atkMod === 20, '之后部署的单位应 +20/+20，实际 ' + g3.me('P1').field[0].atkMod);
    g3.endTurn('P1'); g3.endTurn('P1');
    ok(g3.me('P1').field[0].atkMod === 0, '两个己方回合结束后加成应失效，实际 ' + g3.me('P1').field[0].atkMod);
  }

  console.log('— 轻音：茶与放学后茶会 —');
  {
    const g = fresh(); const u = put(g, 'P1', 'u_yan_1', 0); g.me('P1').ap = 9; const i = giveHand(g, 'P1', 'x_keion_ct1');
    ok(g.action('P1', { type: 'command', hand: i }).ok, '茶应当可用'); ok(u.atkMod === 10, '己方全体应 +10/+10');
    ok(g.me('P1').exile.indexOf('x_keion_ct1') >= 0, '茶是一次性，用后应除外');
    const g2 = fresh(); g2.me('P1').ap = 9; const j = giveHand(g2, 'P1', 'x_keion_c1');
    ok(g2.action('P1', { type: 'command', hand: j }).ok, '放学后茶会应当可用');
    ok(g2.me('P1').hand.filter((c) => c.cid === 'x_keion_ct1').length === 1, '应拿 1 张茶，且手牌里最多 1 张');
  }

  const device = (g, pid, cid) => { const d = g.makeUnit(cid, pid); g.me(pid).devices.push(d); g.recalcAll(); return d; }; // 装置：直接放入装置区并重算
  const withHooks = (cid, extra, fn) => { // 临时给某张卡挂测试钩子（合成 effects），块结束恢复卡面
    const def = DB.cards[cid], old = def.effects;
    def.effects = Object.assign({}, old || {}, extra);
    try { return fn(); } finally { if (old === undefined) delete def.effects; else def.effects = old; }
  };
  console.log('— keion-11：放学后茶会 —');
  {
    const g = fresh(); g.me('P1').ap = 9; const j = giveHand(g, 'P1', 'x_keion_c1'), h0 = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'command', hand: j });
    ok(r.ok && g.me('P1').ap === 8, '放学后茶会费用 1：AP 9→8，实际 ' + g.me('P1').ap);
    ok(g.me('P1').hand.length === h0 + 2, '无茶：手牌净 +2（-1 指令 +1 茶 +2 抽），实际 ' + (g.me('P1').hand.length - h0));
    ok(g.me('P1').hand.filter((c) => c.cid === 'x_keion_ct1').length === 1, '无茶：加入 1 张茶（手牌中至多 1 张）');
    ok(g.me('P1').discard.indexOf('x_keion_c1') >= 0, '放学后茶会未满 3 次使用：用后进弃牌区');
    const g2 = fresh(); g2.me('P1').ap = 9; giveHand(g2, 'P1', 'x_keion_ct1'); const j2 = giveHand(g2, 'P1', 'x_keion_c1'), h2 = g2.me('P1').hand.length;
    const r2 = g2.action('P1', { type: 'command', hand: j2 });
    ok(r2.ok && g2.me('P1').hand.length === h2 + 1, '已有茶：不加茶但仍抽 2（-1 指令 +2 抽），实际 ' + (g2.me('P1').hand.length - h2));
    ok(g2.me('P1').hand.filter((c) => c.cid === 'x_keion_ct1').length === 1, '已有茶：茶仍只有 1 张（不加第 2 张）');
    ok(g2.me('P1').discard.indexOf('x_keion_c1') >= 0, '已有茶时指令同样进弃牌区');
  }
  console.log('— keion-12：K-ON —');
  {
    const g = fresh(); const ritsu = put(g, 'P1', 'x_keion_5', 0), low = put(g, 'P1', 'u_yan_1', 1); const dev = device(g, 'P1', 'x_gqux_11'); const foe = put(g, 'P2', 'u_yan_1', 0);
    g.me('P1').ap = 2; const h0 = g.me('P1').hand.length; const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_keion_c2') });
    ok(r.ok && g.me('P1').ap === 0, 'K-ON 费用 2：AP 2→0，实际 ' + g.me('P1').ap);
    ok(g.me('P1').hand.length === h0 + 4, 'n=2（Ⅳ单位+Ⅲ装置）：抽 4 张（2n），实际 ' + (g.me('P1').hand.length - h0));
    ok(ritsu.atkMod === 20 && low.atkMod === 20 && dev.atkMod === 20 && foe.atkMod === 0, 'n=2：己方全体含装置 +20/+20（10×2），敌方不吃，实际 ' + ritsu.atkMod + '/' + low.atkMod + '/' + dev.atkMod + '/' + foe.atkMod);
    ok(g.me('P1').discard.indexOf('x_keion_c2') >= 0 && g.active === 'P2' && g.turn === 2, 'K-ON 用后进弃牌区并强制结束换人');
    const g2 = fresh(); put(g2, 'P1', 'u_yan_1', 0); g2.me('P1').ap = 2; const h2 = g2.me('P1').hand.length;
    const r2 = g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_keion_c2') });
    ok(r2.ok && g2.me('P1').hand.length === h2 && g2.active === 'P2' && g2.turn === 2, 'n=0：不加不抽但仍强制结束换人，实际手牌净 ' + (g2.me('P1').hand.length - h2));
    withHooks('u_yan_1', { onTurnForcedEnd: [{ op: 'draw', value: 1 }] }, () => {
      const g3 = fresh(); put(g3, 'P1', 'u_yan_1', 0); g3.me('P1').ap = 2; const h3 = g3.me('P1').hand.length;
      g3.action('P1', { type: 'command', hand: giveHand(g3, 'P1', 'x_keion_c2') });
      ok(g3.me('P1').hand.length === h3 + 1, 'n=0：仍触发「结束回合时」钩子（抽 1），实际 ' + (g3.me('P1').hand.length - h3));
    });
    const g4 = fresh(); const yu = put(g4, 'P1', 'x_keion_8', 0), low4 = put(g4, 'P1', 'u_yan_1', 1); g4.me('P1').ap = 2; const h4 = g4.me('P1').hand.length;
    g4.action('P1', { type: 'command', hand: giveHand(g4, 'P1', 'x_keion_c2') });
    ok(yu.atkMod === 20 && low4.atkMod === 20 && g4.me('P1').hand.length === h4 + 2, 'n=1：K-ON +10 与忧「结束回合时」+10 叠加为 20，且抽 2 张（2n），实际 ' + yu.atkMod + '/' + low4.atkMod);
    const g5 = fresh(); const tsumugi = put(g5, 'P1', 'x_keion_4', 0); g5.me('P1').ap = 2; const h5 = g5.me('P1').hand.length;
    g5.action('P1', { type: 'command', hand: giveHand(g5, 'P1', 'x_keion_c2') });
    ok(tsumugi.atkMod === 10 && g5.me('P1').hand.length === h5 + 3, 'n=1：紬「结束回合时」抽 1 与 K-ON 抽 2 都结算（+3）且吃到 +10，实际 +' + (g5.me('P1').hand.length - h5));
  }
  console.log('— keion-14：茶 —');
  {
    const g = fresh(); const u = put(g, 'P1', 'u_yan_1', 0); const dev = device(g, 'P1', 'x_gqux_11'); const foe = put(g, 'P2', 'u_yan_1', 0);
    g.me('P1').ap = 0; const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_keion_ct1') });
    ok(r.ok && u.atkMod === 10 && dev.atkMod === 10 && foe.atkMod === 0, '茶：己方部署槽单位与装置均 +10/+10、敌方不吃，实际 ' + u.atkMod + '/' + dev.atkMod + '/' + foe.atkMod);
    ok(g.active === 'P2' && g.turn === 2 && g.me('P1').exile.indexOf('x_keion_ct1') >= 0, '茶：强制结束换人推进回合，且一次性用后进除外区');
    const g2 = fresh(); const yu2 = put(g2, 'P1', 'x_keion_8', 0), al2 = put(g2, 'P1', 'u_yan_1', 1); g2.me('P1').ap = 0;
    g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'x_keion_ct1') });
    ok(yu2.atkMod === 20 && al2.atkMod === 20, '茶强制结束：在场的忧「结束回合时」+10/+10 结算（茶 +10 + 忧 +10 = 20），实际 ' + yu2.atkMod + '/' + al2.atkMod);
    const g3 = fresh(); const yu3 = put(g3, 'P1', 'x_keion_8', 0); g3.me('P1').ap = 0; g3.action('P1', { type: 'endTurn' });
    ok(yu3.atkMod === 0, '自然结束回合不触发「结束回合时」（忧不加 +10/+10），实际 ' + yu3.atkMod);
    const g4 = fresh(); put(g4, 'P1', 'u_yan_1', 0); put(g4, 'P1', 'u_yan_1', 1); g4.me('P1').ap = 9; giveHand(g4, 'P1', 'x_keion_ct1'); // 手里已有茶：紬部署时不再加茶（手牌中至多 1 张）
    const m4 = [g4.me('P1').field[0].uid, g4.me('P1').field[1].uid];
    ok(g4.action('P1', { type: 'upgrade', hand: giveHand(g4, 'P1', 'x_keion_4'), materials: m4, slot: 0 }).ok, '手里已有茶时琴吹紬仍可升变入场');
    ok(g4.me('P1').hand.filter((c) => c.cid === 'x_keion_ct1').length === 1, '手里已有茶时新加茶被跳过（仍 1 张）');
  }
};
