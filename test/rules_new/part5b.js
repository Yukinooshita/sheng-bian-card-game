'use strict';
/**
 * 规则断言（五·续）：格挡区域持久化（弃牌/阵亡/牌库/除外/手牌）、
 * 除外返回触发部署时、眩晕装置回合开始不掉耐久
 */
module.exports = function run(t) {
  const { ok, fresh, put } = t;

  console.log('— 格挡跨区域持久化：单位/装备离场再入场仍带格挡并能再挡一次 —');
  {
    // 断言 1a：board.js bounce：带格挡单位被返回手牌（条目带 block），装备按主人进弃牌区保留 block，
    // 重新部署上场后恢复可用格挡并可再挡一次（消耗后第二次伤害照常结算）。
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0, 100);
    u.blockGranted = true;
    u.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P1', block: true }];
    g.me('P1').hand = [];
    g.me('P1').discard = [];
    g.applyEffect('P1', null, { op: 'bounce', target: 'chosen' }, { chosenUnit: u });
    ok(u.dead && g.me('P1').field[0] === null, 'bounce 后单位应离场');
    const he = g.me('P1').hand[0];
    ok(he && he.cid === 'u_yan_1' && he.block === true,
      'bounce 返回手牌条目应保留 block:true，实际 ' + JSON.stringify(he));
    const de = g.me('P1').discard[0];
    ok(de && typeof de === 'object' && de.cid === 'u_op_1' && de.block === true,
      'bounce 离场装备应进主人弃牌区并保留 block:true，实际 ' + JSON.stringify(de));
    g.me('P1').ap = 3;
    const rd = g.action('P1', { type: 'deploy', hand: 0, slot: 0 });
    ok(rd.ok, '带格挡手牌应能重新部署：' + (rd.error || ''));
    const nw = g.me('P1').field[0];
    ok(nw && nw.blockGranted === true && nw.blockUsed === false, '重新入场的新单位应恢复可用格挡');
    ok(g.damageUnit(nw, 100) === 0 && g.unitHasBlock(nw) === false, '重新入场后的格挡能再挡一次伤害');
    ok(g.damageUnit(nw, 5) === 5 && nw.dmg === 5, '格挡消耗后再次受伤应照常结算');

    // 断言 1b：zones.js bounceEnemyDraw：敌方带格挡单位被弹回手牌后条目保留 block，
    // 其身上属于 P1 的装备按 e.owner 进 P1 弃牌区并保留 block；P2 手牌 = 原手牌 +1（返回）+2（抽牌）。
    const g2 = fresh();
    const foeU = put(g2, 'P2', 'u_yan_1', 1, 100);
    foeU.blockGranted = true;
    foeU.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P1', block: true }];
    g2.me('P1').discard = [];
    g2.me('P2').discard = [];
    const handBefore = g2.me('P2').hand.length;
    g2.applyEffect('P1', null, { op: 'bounceEnemyDraw', value: 2 }, {});
    ok(foeU.dead && g2.me('P2').field[1] === null, 'bounceEnemyDraw 后敌方单位应离场');
    ok(g2.me('P2').hand.some((h) => h.cid === 'u_yan_1' && h.block === true),
      'bounceEnemyDraw 返回手牌条目应保留 block:true');
    ok(g2.me('P2').hand.length === handBefore + 3,
      'P2 手牌应为原手牌 +1（返回）+2（抽牌），实际 ' + g2.me('P2').hand.length + ' / 原 ' + handBefore);
    const ed = g2.me('P1').discard[0];
    ok(ed && typeof ed === 'object' && ed.cid === 'u_op_1' && ed.block === true && g2.me('P2').discard.length === 0,
      '返回单位装备应按主人 P1 进弃牌区并保留 block:true，实际 ' + JSON.stringify(ed));

    // 断言 1c：zones.js recall：弃牌区/阵亡区里的对象条目 {cid, block:true} 能被识别并召回，
    // 回手条目保留 block:true（旧实现直接拿对象当 cid 查 CARDS 会找不到牌）。
    const g3 = fresh();
    g3.me('P1').hand = [];
    g3.me('P1').discard = [{ cid: 'u_yan_1', block: true }];
    g3.me('P1').grave = [{ cid: 'u_yan_1', block: true }];
    g3.applyEffect('P1', null, { op: 'recall', from: 'discard', value: 1 }, {});
    const rh1 = g3.me('P1').hand[0];
    ok(g3.me('P1').hand.length === 1 && rh1 && rh1.cid === 'u_yan_1' && rh1.block === true,
      'recall 从弃牌区召回对象条目应保留 block:true，实际 ' + JSON.stringify(g3.me('P1').hand));
    g3.applyEffect('P1', null, { op: 'recall', from: 'grave', value: 1 }, {});
    const rh2 = g3.me('P1').hand[1];
    ok(g3.me('P1').hand.length === 2 && rh2 && rh2.cid === 'u_yan_1' && rh2.block === true,
      'recall 从阵亡区召回对象条目应保留 block:true，实际 ' + JSON.stringify(g3.me('P1').hand));
  }

  console.log('— 格挡标记：弃牌/阵亡/除外/牌库与手牌互换不丢失 —');
  {
    // 断言 2a：commands.js doMulligan：换牌阶段把手牌（带 block:true）换掉，弃牌区条目应保留 block:true。
    const g = fresh();
    g.phase = 'mulligan';
    g.me('P1').mullDone = false;
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0, block: true }];
    g.me('P1').discard = [];
    g.me('P1').deck = ['u_yan_1'];
    const r = g.action('P1', { type: 'mulligan', cards: [0] });
    ok(r.ok, '换牌应成功：' + (r.error || ''));
    const dm = g.me('P1').discard[0];
    ok(dm && typeof dm === 'object' && dm.cid === 'u_yan_1' && dm.block === true,
      'doMulligan 换牌进弃牌区应保留 block:true，实际 ' + JSON.stringify(dm));

    // 断言 2b：commands.js doDeathrattle：阵亡区对象条目用 cidOf 识别，发动后进除外区保留 block:true。
    const g2 = fresh();
    g2.me('P1').grave = [{ cid: 'u_yan_7', block: true }];
    const rd = g2.action('P1', { type: 'deathrattle', grave: 0 });
    ok(rd.ok, '阵亡区对象条目应能发动亡计：' + (rd.error || ''));
    const ex = g2.me('P1').exile[0];
    ok(ex && typeof ex === 'object' && ex.cid === 'u_yan_7' && ex.block === true,
      'doDeathrattle 进除外区应保留 block:true，实际 ' + JSON.stringify(ex));

    // 断言 2c：commands.js doCommand：带格挡指令手牌使用后进弃牌区保留 block:true（用无目标指令 c_yan_3）。
    const g3 = fresh();
    g3.me('P1').hand = [{ cid: 'c_yan_3', uses: 0, block: true }];
    g3.me('P1').discard = [];
    g3.me('P1').ap = 3;
    const rc = g3.action('P1', { type: 'command', hand: 0 });
    ok(rc.ok, '带格挡指令应能使用：' + (rc.error || ''));
    const cd = g3.me('P1').discard[0];
    ok(cd && typeof cd === 'object' && cd.cid === 'c_yan_3' && cd.block === true,
      'doCommand 指令进弃牌区应保留 block:true，实际 ' + JSON.stringify(cd));

    // 断言 2d：picks.js doHandToGravePick / doGraveUnitPick：手牌带 block 进阵亡区保留对象条目，
    // 再从阵亡区选回手仍保留 block:true，且选择时不会把对象当 cid 查 CARDS 失败。
    const g4 = fresh();
    g4.me('P1').hand = [{ cid: 'u_yan_1', uses: 0, block: true }];
    g4.me('P1').grave = [];
    g4.me('P1').pending.push({ kind: 'handToGravePick', reason: '测试：选 1 张手牌进墓地', cmd: null });
    const rp = g4.action('P1', { type: 'handToGravePick', hand: 0 });
    ok(rp.ok, 'handToGravePick 应成功：' + (rp.error || ''));
    const ge = g4.me('P1').grave[0];
    ok(ge && typeof ge === 'object' && ge.cid === 'u_yan_1' && ge.block === true,
      'doHandToGravePick 手牌进阵亡区应保留 block:true，实际 ' + JSON.stringify(ge));
    ok(g4.me('P1').pending.some((x) => x.kind === 'graveUnitPick'),
      '阵亡区有单位时（对象条目也能识别）应挂起 graveUnitPick');
    const rg = g4.action('P1', { type: 'graveUnitPick', index: 0 });
    ok(rg.ok, 'doGraveUnitPick 应成功：' + (rg.error || ''));
    const bh = g4.me('P1').hand[0];
    ok(bh && bh.cid === 'u_yan_1' && bh.block === true,
      'doGraveUnitPick 阵亡区对象回手应保留 block:true，实际 ' + JSON.stringify(bh));

    // 断言 2e：madoka.js miracleMagic（非交互）：手牌带 block 进墓地再被选回手，全链路保留 block:true；
    // 墓地候选识别对象条目（旧实现 CARDS[对象] 查不到会报错或跳过）。
    const g5 = fresh();
    g5.me('P1').hand = [{ cid: 'u_mad_4', uses: 0, block: true }];
    g5.me('P1').grave = [];
    g5.applyEffect('P1', null, { op: 'miracleMagic' }, {});
    const mb = g5.me('P1').hand[g5.me('P1').hand.length - 1];
    ok(mb && mb.cid === 'u_mad_4' && mb.block === true,
      'miracleMagic 非交互：带 block 牌进墓再回手应保留 block:true，实际 ' + JSON.stringify(mb));

    // 断言 2f：ops/basic.js discardToGrave 与 ops/hand.js millSelf：手牌带 block 进阵亡区保留对象条目。
    const g6 = fresh();
    g6.me('P1').hand = [{ cid: 'u_yan_1', uses: 0, block: true }];
    g6.me('P1').grave = [];
    g6.applyEffect('P1', null, { op: 'discardToGrave', value: 1 }, {});
    const bge = g6.me('P1').grave[0];
    ok(bge && typeof bge === 'object' && bge.cid === 'u_yan_1' && bge.block === true,
      'discardToGrave 手牌进阵亡区应保留 block:true，实际 ' + JSON.stringify(bge));
    const g7 = fresh();
    g7.me('P1').hand = [{ cid: 'u_yan_1', uses: 0, block: true }];
    g7.me('P1').grave = [];
    g7.applyEffect('P1', null, { op: 'millSelf', value: 1 }, {});
    const mge = g7.me('P1').grave[0];
    ok(mge && typeof mge === 'object' && mge.cid === 'u_yan_1' && mge.block === true,
      'millSelf 手牌进阵亡区应保留 block:true，实际 ' + JSON.stringify(mge));

    // 断言 2g：ops/summon.js clearFieldDraw（魔女之夜）：带 block 的单位/装置进弃牌区保留 block；
    // 单位装备（owner P1）与装置身上装备（owner P2）各回主人弃牌区并保留 block，且装备被清空。
    const g8 = fresh();
    const ownU = put(g8, 'P1', 'u_yan_1', 0, 100);
    ownU.blockGranted = true;
    ownU.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P1', block: true }];
    const foeU8 = put(g8, 'P2', 'u_yan_1', 0, 100);
    foeU8.blockGranted = true;
    const dev8 = g8.makeUnit('x_gqux_11', 'P1');
    dev8.blockGranted = true;
    dev8.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P2', block: true }];
    g8.me('P1').devices.push(dev8);
    g8.recalcAll();
    g8.applyEffect('P1', null, { op: 'clearFieldDraw' }, {});
    const isObj = (arr, cid) => arr.some((x) => x && typeof x === 'object' && x.cid === cid && x.block === true);
    ok(g8.me('P1').field.every((u) => !u) && g8.me('P2').field.every((u) => !u) && g8.me('P1').devices.length === 0,
      'clearFieldDraw 应清空双方场上单位与装置');
    ok(isObj(g8.me('P1').discard, 'u_yan_1') && isObj(g8.me('P2').discard, 'u_yan_1'),
      'clearFieldDraw：双方带格挡单位应进各自弃牌区并保留 block:true');
    ok(isObj(g8.me('P1').discard, 'x_gqux_11'), 'clearFieldDraw：带格挡装置应进弃牌区并保留 block:true');
    ok(isObj(g8.me('P1').discard, 'u_op_1') && isObj(g8.me('P2').discard, 'u_op_1'),
      'clearFieldDraw：单位装备（P1）与装置装备（owner P2）应各回主人弃牌区并保留 block:true');
    ok(ownU.equip.length === 0 && dev8.equip.length === 0, 'clearFieldDraw 后单位与装置身上的装备应清空');

    // 断言 2h：turn.js applyEndlessAugust：带格挡单位进牌库条目为 {cid, block:true}；
    // 弃牌区顶对象条目召回进手牌再被随机弃掉，全程保留 block:true。
    const g9 = fresh();
    const eu = put(g9, 'P1', 'u_yan_1', 0, 100);
    eu.blockGranted = true;
    g9.me('P1').hand = [];
    g9.me('P1').discard = [{ cid: 'u_yan_1', block: true }];
    g9.me('P1').deck = ['u_yan_1'];
    g9.applyEndlessAugust('P1');
    const top = g9.me('P1').deck[g9.me('P1').deck.length - 1];
    ok(top && typeof top === 'object' && top.cid === 'u_yan_1' && top.block === true,
      'applyEndlessAugust 单位进牌库应保留 {cid, block:true}，实际 ' + JSON.stringify(top));
    const rdisc = g9.me('P1').discard[g9.me('P1').discard.length - 1];
    ok(rdisc && typeof rdisc === 'object' && rdisc.cid === 'u_yan_1' && rdisc.block === true,
      'applyEndlessAugust 弃牌顶对象召回手牌后再弃应保留 block:true，实际 ' + JSON.stringify(rdisc));

    // 断言 2i：turn.js applyEndlessAugust：装备按 e.owner 退弃牌区并保留 block（owner P2 进 P2 弃牌区）。
    const g10 = fresh();
    const eu2 = put(g10, 'P1', 'u_yan_1', 0, 100);
    eu2.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P2', block: true }];
    g10.me('P1').hand = [];
    g10.me('P1').discard = [];
    g10.me('P2').discard = [];
    g10.me('P1').deck = ['u_yan_1'];
    g10.applyEndlessAugust('P1');
    ok(isObj(g10.me('P2').discard, 'u_op_1') && g10.me('P1').discard.length === 0,
      'applyEndlessAugust 装备应按 e.owner（P2）进弃牌区并保留 block:true，实际 P1=' +
      JSON.stringify(g10.me('P1').discard) + ' P2=' + JSON.stringify(g10.me('P2').discard));

    // 断言 2j：commands.js doCommand 暂停路径（交互模式「奇迹与魔法」）：暂停时 cmdMeta 必须带上
    // 手牌条目的 block，恢复后 finishCommandCard 才会把指令以 {cid, block:true} 放进弃牌区。
    const g11 = fresh({ interactive: true });
    g11.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'c_mad_2', uses: 0, block: true }];
    g11.me('P1').discard = [];
    g11.me('P1').ap = 3;
    ok(g11.action('P1', { type: 'command', hand: 1 }).ok, '交互模式奇迹与魔法应进入待选（手牌→墓地）');
    ok(g11.action('P1', { type: 'handToGravePick', hand: 0 }).ok, '选 1 张手牌进墓地应成功');
    ok(g11.action('P1', { type: 'graveUnitPick', index: 0 }).ok, '从墓地选单位回手应成功');
    const pd11 = g11.me('P1').discard[g11.me('P1').discard.length - 1];
    ok(pd11 && typeof pd11 === 'object' && pd11.cid === 'c_mad_2' && pd11.block === true,
      '暂停型指令恢复收尾应把指令以 {cid, block:true} 放进弃牌区，实际 ' + JSON.stringify(pd11));
  }

  console.log('— 放逐召回：回到场上触发部署时，并保留格挡标记 —');
  {
    // 断言 3：结城友奈（u_yuyu_5）部署时放逐带 blockGranted 的露崎真昼（x_revuestar_2，部署时抽 2）：
    // 待召回队列记录 block:true、放逐前等级与下回合；其主人下回合开始时先回手再部署：
    // blockGranted 恢复为 true，且 onDeploy 被触发（抽 2 张），加上回合开始抽 2 张，P2 手牌应为 0 + 2 + 2 = 4。
    const g = fresh();
    const y = put(g, 'P1', 'u_yuyu_5', 0); // 结城友奈 Ⅴ 50/60
    const foeU = put(g, 'P2', 'x_revuestar_2', 0); // 露崎真昼 Ⅱ 10/20，部署时抽 2
    foeU.blockGranted = true;
    g.me('P2').hand = [];
    g.me('P2').discard = [];
    g.me('P2').deck = Array(10).fill('u_yan_1');
    g.fire(y, 'onDeploy', {});
    ok(foeU.dead && g.me('P2').field[0] === null, '友奈 onDeploy 的放逐应把敌方单位移出场上');
    const rec = (g.me('P2').pendingRecall || []).find((r) => r.cid === 'x_revuestar_2');
    ok(rec && rec.block === true && rec.level === 2 && rec.turn === g.turn + 1,
      '待召回队列应记录 block:true、放逐前等级 2 与下回合召回，实际 ' + JSON.stringify(rec));
    ok((g.returns || []).length === 0, '放逐不再写入旧 returns 队列');
    const re = g.action('P1', { type: 'endTurn' });
    ok(re.ok, 'P1 结束回合应成功：' + (re.error || ''));
    const back = g.me('P2').field.find((u) => u && u.cardId === 'x_revuestar_2');
    ok(back && back.blockGranted === true && back.blockUsed === false,
      '放逐召回的新单位应保留可用格挡（blockGranted:true）');
    ok(g.me('P2').hand.length === 4 && g.me('P2').deck.length === 6,
      '返回入场应触发部署时抽 2（加回合开始抽 2）：手牌 4、牌库 6，实际 手牌 ' +
      g.me('P2').hand.length + '、牌库 ' + g.me('P2').deck.length);
    ok(g.damageUnit(back, 10) === 0 && g.unitHasBlock(back) === false,
      '返回入场后的格挡可再抵消一次伤害');
  }

  console.log('— 除外返回触发“部署后结束回合”：回合顺序不错乱 —');
  {
    // 断言 5：P1 友奈把带 blockGranted 的平泽唯（x_keion_7，部署后结束回合）除外，其返回 P2 回合开始触发
    // afterDeploy 的 endTurnAfterDeploy：P2 回合应立即结束、切到 P1 第 3 回合，外层 beginTurn 不得继续给 P2 抽牌。
    // 关掉 drawPerUnusedAp 以隔离「未使用行动点抽牌」（endTurn 既有行为），这样 P2 手牌/牌库数量可精确断言。
    const g = fresh({ drawPerUnusedAp: false });
    const y = put(g, 'P1', 'u_yuyu_5', 0);
    const wei = put(g, 'P2', 'x_keion_7', 0); // 平泽唯 Ⅴ，kw.endTurnAfterDeploy
    wei.blockGranted = true;
    g.me('P2').hand = [];
    g.me('P2').discard = [];
    g.me('P2').deck = Array(10).fill('u_yan_1');
    g.fire(y, 'onDeploy', {});
    ok(wei.dead && g.me('P2').field[0] === null, '友奈应把平泽唯除外');
    const re = g.action('P1', { type: 'endTurn' });
    ok(re.ok, 'P1 结束回合应成功：' + (re.error || ''));
    ok(g.active === 'P1' && g.turn === 3,
      'P2 回合应在返还触发后立刻结束并进入 P1 第 3 回合，实际 active=' + g.active + ' turn=' + g.turn);
    ok(g.me('P2').hand.length === 0 && g.me('P2').deck.length === 10,
      '外层 beginTurn 不得继续给 P2 抽回合开始牌：P2 手牌应 0、牌库应 10，实际 手牌 ' +
      g.me('P2').hand.length + '、牌库 ' + g.me('P2').deck.length);
    const idx3 = g.logs.findIndex((l) => l.text.indexOf('第 3 回合：A') >= 0);
    ok(idx3 >= 0, '日志应出现「第 3 回合：A」');
    const tail = g.logs.slice(idx3 + 1).map((l) => l.text);
    ok(!tail.some((t) => t.indexOf('B 抽') >= 0 && t.indexOf('回合开始') >= 0),
      '「第 3 回合：A」之后不应再出现 B 的回合开始抽牌日志，实际 ' + JSON.stringify(tail));
  }

  console.log('— 眩晕装置：回合开始不掉耐久 —');
  {
    // 断言 4：P1 两台同款装置（x_gqux_11），一台被眩晕、一台未眩晕作对照；
    // 经过 P1 结束 → P2 结束回到 P1 回合开始后，眩晕装置 dur 不变、对照装置 dur -1。
    const g = fresh();
    const stunnedDev = g.makeUnit('x_gqux_11', 'P1');
    const normalDev = g.makeUnit('x_gqux_11', 'P1');
    stunnedDev.stunned = true;
    g.me('P1').devices.push(stunnedDev, normalDev);
    g.recalcAll();
    ok(stunnedDev.dur === 3 && normalDev.dur === 3, '装置初始耐久应为 3');
    g.action('P1', { type: 'endTurn' });
    g.action('P2', { type: 'endTurn' });
    ok(g.active === 'P1', '经过双方各结束一次回合后应回到 P1 回合，实际 ' + g.active);
    ok(stunnedDev.dur === 3, '被眩晕的装置回合开始不应掉耐久，实际 dur=' + stunnedDev.dur);
    ok(normalDev.dur === 3 - g.cfg.durabilityDecayPerTurn,
      '未眩晕的对照装置回合开始应掉 ' + g.cfg.durabilityDecayPerTurn + ' 点耐久，实际 dur=' + normalDev.dur);
  }

  console.log('— 眩晕装置到期后恢复掉耐久 —');
  {
    // 断言 6：给装置 addStun(dev, 1, 'P1')：P1 回合（释放者即当前回合方）释放的 1 回合眩晕在本次 P1 结束后的
    // P2 回合结束时到期（status.js 语义 stunUntil = turn + 1）；再双方各结束一回合回到 P1 第 3 回合开始，
    // 眩晕已解除，装置恢复掉 1 点耐久（3 → 2），证明到期清理与恢复衰减衔接正确。
    const g = fresh();
    const dev = g.makeUnit('x_gqux_11', 'P1');
    g.me('P1').devices.push(dev);
    g.recalcAll();
    g.addStun(dev, 1, 'P1');
    ok(dev.stunned === true && dev.stunUntil === 2, 'addStun 1 回合后装置应眩晕且到期回合为 2，实际 ' + dev.stunUntil);
    g.action('P1', { type: 'endTurn' });
    g.action('P2', { type: 'endTurn' });
    ok(g.active === 'P1' && g.turn === 3, '双方各结束一回合后应回到 P1 第 3 回合，实际 ' + g.active + ' ' + g.turn);
    ok(dev.stunned === false, '眩晕应在 P2 第 2 回合结束时到期清除');
    ok(dev.dur === 2, '眩晕解除后的 P1 回合开始装置应恢复掉 1 点耐久（3 → 2），实际 dur=' + dev.dur);
  }
};
