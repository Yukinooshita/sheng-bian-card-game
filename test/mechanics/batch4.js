'use strict';
/** 第四批机制断言：剩下 11 套全部接线 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  /* ================= 第四批：剩下 11 套全部接线 ================= */
  console.log('— 全部卡组转正 —');
  {
    const wip = DB.decks.filter((d) => d.wip);
    ok(wip.length === 0, '24 套卡组都不应再标“实验”，实际还剩 ' + wip.map((d) => d.id).join(','));
  }
  console.log('— 初始卡组：限制解除 —');
  {
    const g = fresh();
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 'x_starter_c3');
    ok(g.action('P1', { type: 'command', hand: i }).ok, '限制解除应当可用');
    ok(g.me('P1').limitBreak && g.me('P1').limitBreak.turns === 3, '应持续 3 回合');
    const u = put(g, 'P1', 'x_starter_4', 0);
    ok(u.atk === 75, '≥Ⅳ 单位应 +10，实际 ' + u.atk);
  }
  const putDevice = (g, pid, cid) => {
    const d = g.makeUnit(cid, pid);
    d.sick = false; g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };
  console.log('— 未闻花名：修复、亡计、受伤加成 —');
  {
    // 07 本间芽衣子：部署手选修复 1 张（候选含双方单位与装置、可跳过、跳过不回血）；亡计对双方单位与装置各 10
    const g = fresh({ interactive: true }); g.me('P1').ap = 9;
    const hurt0 = put(g, 'P1', 'x_anohana_2', 0); hurt0.dmg = 10; put(g, 'P1', 'x_anohana_4', 1); // 鹤见：己方单位被修复时 +20/+20
    const fdev = putDevice(g, 'P2', 'x_gqux_11'); fdev.dmg = 5; g.recalcAll();
    ok(g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'x_anohana_1'), slot: 2 }).ok, '本间芽衣子应可直接部署');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'repairPick' && g.me('P1').pending[0].devices === true && !g.me('P1').field[2], '部署应挂起带装置标记的修复待选，待选结束前未入场');
    ok(g.action('P1', { type: 'repairPick', uid: fdev.uid }).ok && fdev.dmg === 0 && g.me('P1').field[2].cardId === 'x_anohana_1', '待选可选敌方装置修复，选完续跑入场');
    ok(g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'x_anohana_1'), slot: 3 }).ok && g.me('P1').pending.length === 1, '第二次部署再挂起修复待选');
    ok(g.action('P1', { type: 'repairPick', uid: hurt0.uid }).ok && hurt0.dmg === 0 && hurt0.atkMod === 20 && hurt0.hpMod === 20, '手选己方受伤单位应修复并触发鹤见 +20/+20');
    ok(g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'x_anohana_1'), slot: 4 }).ok && g.me('P1').pending.length === 1, '第三次部署再挂起修复待选');
    const life0 = g.me('P1').life; ok(g.action('P1', { type: 'repairPick', skip: true }).ok && g.me('P1').life === life0, '跳过修复不回生命');
    const gN = fresh({ interactive: true }); gN.me('P1').ap = 9;
    ok(gN.action('P1', { type: 'deploy', hand: giveHand(gN, 'P1', 'x_anohana_1'), slot: 0 }).ok && gN.me('P1').pending.length === 0 && gN.me('P1').field[0].cardId === 'x_anohana_1', '没有候选时自动跳过修复并直接入场');
    const gR = fresh(); const hr = put(gR, 'P1', 'x_anohana_2', 0); hr.dmg = 10; gR.recalcAll();
    gR.beginDeploy('P1', gR.makeUnit('x_anohana_1', 'P1'), { slot: 1, device: false, ascend: false, log: '' });
    ok(hr.dmg === 0 && gR.me('P1').field[1] && gR.me('P1').field[1].cardId === 'x_anohana_1', '非交互机器人从同一候选池按 rng 修复后入场');
    const gD = fresh(); const mei0 = put(gD, 'P1', 'x_anohana_1', 0);
    const aD = put(gD, 'P1', 'u_yan_1', 1, 100); const adD = putDevice(gD, 'P1', 'x_gqux_11');
    const fD = put(gD, 'P2', 'u_yan_1', 0, 100); const fdD = putDevice(gD, 'P2', 'x_gqux_11');
    gD.fire(mei0, 'onDeath', {});
    ok(aD.dmg === 10 && adD.dmg === 10 && fD.dmg === 10 && fdD.dmg === 10, '亡计应对双方单位与装置各造成 10');
    const gT = fresh(); put(gT, 'P1', 'x_anohana_6', 0); gT.me('P1').grave.push({ cid: 'x_anohana_1' });
    const tT = put(gT, 'P2', 'u_yan_1', 0, 100);
    ok(gT.action('P1', { type: 'deathrattle', grave: 0 }).ok && tT.dmg === 20, '宿海仁太在场时亡计触发 2 次应叠加为 20');
    // 08 久川铁道：受到任意来源实际伤害抽 1；格挡/免疫 0 伤害不抽；致命伤害在阵亡结算前仍抽
    ok(DB.cards['x_anohana_2'].name === '久川铁道', 'x_anohana_2 卡名应为久川铁道');
    const g8 = fresh(), road = put(g8, 'P1', 'x_anohana_2', 0), f8 = put(g8, 'P2', 'u_yan_1', 0, 200); g8.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1']; g8.me('P1').hand = [];
    g8.damageUnit(road, 10, { source: f8 }); ok(g8.me('P1').hand.length === 1, '受到敌方实际伤害应抽 1 张');
    g8.damageUnit(road, 5, { source: road }); ok(g8.me('P1').hand.length === 2, '受到自身效果的实际伤害同样抽 1 张');
    road.blockGranted = true; ok(g8.damageUnit(road, 10, { source: f8 }) === 0 && g8.me('P1').hand.length === 2, '格挡使伤害为 0 不抽牌');
    const g8b = fresh(), road2 = put(g8b, 'P1', 'x_anohana_2', 0);
    g8b.me('P1').deck = ['u_yan_1', 'u_yan_1']; g8b.me('P1').hand = []; g8b.me('P1').immuneOwnDamageTurn = g8b.turn; // 本间芽衣免伤：己方来源伤害归 0
    ok(g8b.damageUnit(road2, 10, { source: road2 }) === 0 && g8b.me('P1').hand.length === 0, '免疫使伤害为 0 不抽牌');
    g8b.me('P1').immuneOwnDamageTurn = -1; g8b.damageUnit(road2, 9999, { source: road2 });
    ok(road2.dead && g8b.me('P1').hand.length === 1, '致命伤害在阵亡结算前仍抽 1 张');
    // 松雪集：冲击 50 首次攻击单位追加（攻击玩家不触发）；受伤 +10/+10，己方伤害恢复攻击次数与冲击
    const g9 = fresh(), song = put(g9, 'P1', 'x_anohana_5', 0), d9 = put(g9, 'P2', 'u_yan_1', 0, 300); g9.me('P1').ap = 9;
    ok(g9.action('P1', { type: 'attack', uid: song.uid, target: { kind: 'unit', uid: d9.uid } }).ok && d9.dmg === song.atk + 50, '首次攻击单位应追加 50 冲击伤害');
    song.tapped = false; song.attacksLeft = 1;
    ok(g9.action('P1', { type: 'attack', uid: song.uid, target: { kind: 'unit', uid: d9.uid } }).ok && d9.dmg === 2 * song.atk + 50, '第二次攻击不再追加冲击');
    const g9b = fresh(), song2 = put(g9b, 'P1', 'x_anohana_5', 0), life9 = g9b.me('P2').life; g9b.me('P1').ap = 9;
    ok(g9b.action('P1', { type: 'attack', uid: song2.uid, target: { kind: 'player' } }).ok && g9b.me('P2').life === life9 - song2.level && !song2.impactUsed, '攻击玩家不触发冲击，也不消耗冲击');
    const g9c = fresh(), song3 = put(g9c, 'P1', 'x_anohana_5', 0), foe9 = put(g9c, 'P2', 'u_yan_1', 0, 200);
    song3.attacksLeft = 0; song3.tapped = true; song3.impactUsed = true; g9c.damageUnit(song3, 10, { source: foe9 });
    ok(song3.atkMod === 10 && song3.hpMod === 10 && song3.attacksLeft === 0 && song3.tapped === true && song3.impactUsed === true, '受敌方伤害只 +10/+10，不恢复攻击次数与冲击');
    g9c.damageUnit(song3, 10, { source: song3 });
    ok(song3.atkMod === 20 && song3.attacksLeft === song3.maxAttacks && !song3.impactUsed && !song3.tapped, '受己方伤害应 +10/+10 并恢复攻击次数、冲击与 tapped');
    song3.attacksLeft = 0; song3.tapped = true; song3.impactUsed = true; g9c.damageUnit(song3, 10, { source: null });
    ok(song3.atkMod === 30 && song3.attacksLeft === 0 && song3.tapped === true && song3.impactUsed === true, '来源为空不算己方伤害：只 +10/+10，不恢复攻击次数与冲击');
    const g9d = fresh(), song4 = put(g9d, 'P1', 'x_anohana_5', 0); g9d.damageUnit(song4, song4.hp, { source: song4 });
    ok(!song4.dead && song4.hp === 10, '致命己方伤害先加 +10/+10 再判阵亡：松雪集存活');
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    foe.dmg = 10;
    const anjo = put(g, 'P1', 'x_anohana_3', 2);
    g.damageUnit(foe, 10, { source: anjo });
    ok(foe.dmg === 40, '受伤单位应多受 20（10+20），实际累计 ' + foe.dmg);
    // 敌方已受伤单位被“敌方自己的效果”伤害，同样 +20（不再要求来源是安城一方）
    const gEnemy = fresh(); put(gEnemy, 'P1', 'x_anohana_3', 0);
    const foeSelf = put(gEnemy, 'P2', 'u_yan_1', 0, 100);
    foeSelf.dmg = 10; gEnemy.recalcAll();
    const dealtSelf = gEnemy.damageUnit(foeSelf, 10, { source: foeSelf });
    ok(dealtSelf === 30 && foeSelf.dmg === 40, '敌方已受伤单位受敌方自身效果伤害也应 +20（10→30），实际 ' + dealtSelf);
    // 满血首击不加；受伤后再加；回满又不再加
    const gFull = fresh(); put(gFull, 'P1', 'x_anohana_3', 0);
    const full = put(gFull, 'P2', 'u_yan_1', 0, 100);
    ok(gFull.damageUnit(full, 10, { source: full }) === 10 && full.dmg === 10, '满血首击不加 +20');
    ok(gFull.damageUnit(full, 10, { source: full }) === 30, '受伤后再受击应 +20（10→30）');
    full.dmg = 0; gFull.recalcAll();
    ok(gFull.damageUnit(full, 10, {}) === 10, '回满血后不再 +20');
    // 多张安城叠加
    const gTwo = fresh(); put(gTwo, 'P1', 'x_anohana_3', 0); put(gTwo, 'P1', 'x_anohana_3', 1);
    const tw = put(gTwo, 'P2', 'u_yan_1', 0, 100);
    tw.dmg = 10; gTwo.recalcAll();
    const dealtTwo = gTwo.damageUnit(tw, 10, {});
    ok(dealtTwo === 50, '双安城叠加拿 +40（10+40），实际 ' + dealtTwo);
    // 目标为装置同样生效
    const gDev = fresh(); put(gDev, 'P1', 'x_anohana_3', 0);
    const pd = putDevice(gDev, 'P2', 'x_gqux_11');
    pd.dmg = 5; gDev.recalcAll();
    const dealtDev = gDev.damageUnit(pd, 10, {});
    ok(dealtDev === 30, '已受伤的敌方装置同样吃 +20（10→30），实际 ' + dealtDev);
    const g2 = fresh(); const doll = put(g2, 'P2', 'u_yan_1', 0, 100);
    const mei = putDevice(g2, 'P1', 'x_anohana_7');
    ok(g2.me('P1').devices.length === 1 && g2.me('P1').field.filter(Boolean).length === 0, '本间芽衣应在装置区，不应占槽');
    g2.fire(mei, 'onDeploy', {});
    ok(doll.dmg === 10, '装置部署应对其它单位造成 10');
  }
  console.log('— 未闻花名：冲突（双方部署槽与装置各 20 + 抽 1，来源为施放者）—');
  {
    // 基础：双方部署槽与装置各受 20，扣 1 费，抽 1 张
    const g = fresh();
    g.me('P1').ap = 9;
    const own = put(g, 'P1', 'u_yan_1', 0, 100);
    const ownDev = putDevice(g, 'P1', 'x_gqux_11');
    const foeU = put(g, 'P2', 'u_yan_1', 0, 100);
    const foeDev = putDevice(g, 'P2', 'x_gqux_11');
    const hand0 = g.me('P1').hand.length;
    const i = giveHand(g, 'P1', 'x_anohana_c1');
    const r = g.action('P1', { type: 'command', hand: i });
    ok(r.ok, '冲突应能打出：' + (r.error || ''));
    ok(g.me('P1').ap === 8, '冲突消耗 1 点行动点，实际剩 ' + g.me('P1').ap);
    ok(own.dmg === 20 && foeU.dmg === 20, '双方部署槽各受 20，实际 ' + own.dmg + '/' + foeU.dmg);
    ok(ownDev.dmg === 20 && foeDev.dmg === 20, '双方装置各受 20，实际 ' + ownDev.dmg + '/' + foeDev.dmg);
    ok(g.me('P1').hand.length === hand0 + 1, '结算后应抽 1 张牌，实际手牌 ' + g.me('P1').hand.length);
    // 空场也能打出并抽 1 张
    const gEmpty = fresh(); gEmpty.me('P1').ap = 9;
    const hEmpty0 = gEmpty.me('P1').hand.length;
    const rEmpty = gEmpty.action('P1', { type: 'command', hand: giveHand(gEmpty, 'P1', 'x_anohana_c1') });
    ok(rEmpty.ok && gEmpty.me('P1').ap === 8, '空场也能打出冲突并扣 1 费：' + (rEmpty.error || ''));
    ok(gEmpty.me('P1').hand.length === hEmpty0 + 1, '空场打出冲突也应抽 1 张牌');
    // 安城（施放者方）对已受伤敌方单位生效；己方满血单位不受加成
    const gAnjo = fresh(); gAnjo.me('P1').ap = 9;
    put(gAnjo, 'P1', 'x_anohana_3', 1);
    const wounded = put(gAnjo, 'P2', 'u_yan_1', 0, 100);
    wounded.dmg = 10;
    const ownFull = put(gAnjo, 'P1', 'u_yan_1', 0, 100);
    gAnjo.recalcAll();
    ok(gAnjo.action('P1', { type: 'command', hand: giveHand(gAnjo, 'P1', 'x_anohana_c1') }).ok, '有安城在场时冲突可打出');
    ok(wounded.dmg === 50, '敌方已受伤单位吃 20+20=40（累计 50），实际 ' + wounded.dmg);
    ok(ownFull.dmg === 20, '己方单位只吃 20（安城只加敌方），实际 ' + ownFull.dmg);
    // 伤害来源是施放者：松雪集（己方伤害才恢复攻击次数）被己方冲突打中后恢复
    const gMatsu = fresh(); gMatsu.me('P1').ap = 9;
    const matsu = put(gMatsu, 'P1', 'x_anohana_5', 0, 100);
    matsu.attacksLeft = 0; matsu.tapped = true; matsu.impactUsed = true;
    put(gMatsu, 'P2', 'u_yan_1', 0, 100);
    ok(gMatsu.action('P1', { type: 'command', hand: giveHand(gMatsu, 'P1', 'x_anohana_c1') }).ok, '有松雪集时冲突可打出');
    ok(matsu.dmg === 20 && matsu.attacksLeft === 1 && !matsu.impactUsed,
      '松雪集吃己方冲突应算己方伤害：恢复攻击次数与冲击（dmg ' + matsu.dmg + ' / 次数 ' + matsu.attacksLeft + '）');
    // 本间芽衣免伤：本回合己方不再受到己方伤害 → 己方单位与装置吃 0，敌方照常吃 20
    const gImmune = fresh(); gImmune.me('P1').ap = 9;
    gImmune.me('P1').immuneOwnDamageTurn = gImmune.turn;
    const own3 = put(gImmune, 'P1', 'u_yan_1', 0, 100);
    const ownDev3 = putDevice(gImmune, 'P1', 'x_gqux_11');
    const foe3 = put(gImmune, 'P2', 'u_yan_1', 0, 100);
    ok(gImmune.action('P1', { type: 'command', hand: giveHand(gImmune, 'P1', 'x_anohana_c1') }).ok, '免伤回合冲突可打出');
    ok(own3.dmg === 0 && ownDev3.dmg === 0, '免伤回合己方单位与装置不受己方冲突伤害，实际 ' + own3.dmg + '/' + ownDev3.dmg);
    ok(foe3.dmg === 20, '敌方仍受 20，实际 ' + foe3.dmg);
    // 敌方“不受指令影响”（四皇）跳过伤害
    const gImm = fresh(); gImm.me('P1').ap = 9;
    const own4 = put(gImm, 'P1', 'u_yan_1', 0, 100);
    const foeImm = put(gImm, 'P2', 'u_op_5', 0); // 四皇：不受敌方指令影响
    const foeDev4 = putDevice(gImm, 'P2', 'x_gqux_11');
    ok(gImm.action('P1', { type: 'command', hand: giveHand(gImm, 'P1', 'x_anohana_c1') }).ok, '对面有四皇时冲突仍可打出');
    ok(foeImm.dmg === 0, '不受敌方指令影响的四皇不应受伤，实际 ' + foeImm.dmg);
    ok(own4.dmg === 20 && foeDev4.dmg === 20, '四皇之外的单位与装置照常各受 20，实际 ' + own4.dmg + '/' + foeDev4.dmg);
  }
  console.log('— 凉宫：亡计补行动点、相邻加成、立即触发部署 —');
  {
    const g = fresh();
    g.me('P1').ap = 2;
    g.fireCard('P1', 'x_haruhi_1', 'onGrave');
    ok(g.me('P1').ap === 3, '己方回合进入墓地应 +1 AP');
    const mid = put(g, 'P1', 'x_haruhi_2', 1);
    put(g, 'P1', 'u_yan_1', 0);
    g.fire(mid, 'onAfterDeploy', {});
    ok(g.me('P1').field[0].atk === 20, '相邻单位应 +15（5→20）');
    const g2 = fresh();
    const god = put(g2, 'P1', 'x_haruhi_6', 0);
    put(g2, 'P1', 'x_haruhi_2', 1);
    const witness = put(g2, 'P1', 'u_yan_1', 2);
    g2.fire(god, 'onDeploy', {});
    ok(witness.atk > 5, '凉宫春日应触发其它单位的部署效果（相邻 +15）');
  }
  console.log('— 漆黑的子弹：失去生命 +1、敌方有单位时不能打脸 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_blackbullet_2', 0);
    const before = g.me('P2').life;
    g.damagePlayer('P2', 2);
    ok(before - g.me('P2').life === 3, '天童木更应让失去生命 +1');
    const g2 = fresh();
    const sp = put(g2, 'P1', 'x_blackbullet_4', 0);
    put(g2, 'P2', 'u_yan_1', 0);
    g2.me('P1').ap = 9;
    const r = g2.action('P1', { type: 'attack', uid: sp.uid, target: { kind: 'player' } });
    ok(!r.ok, '敌方场上有单位时，斯普朗特也不能攻击玩家：' + (r.error || ''));
    ok(g2.me('P1').ap === 9, '被拒绝的攻击不扣行动点');
    sp.attacksLeft = 1;
    g2.fire(sp, 'onGrave', {});
    ok(g2.me('P1').field.filter(Boolean).length === 1, '阵亡触发不应直接移除自己');
  }
  console.log('— NOeSIS：人偶装置、弃手牌加伤 —');
  {
    const g = fresh();
    const doll = put(g, 'P1', 'x_noesis_6', 0);
    ok(doll.maxAttacks === 0, '人偶是装置，不能攻击');
    const handBefore = g.me('P1').hand.length;
    g.fireCard('P1', 'x_noesis_1', 'onGrave');
    ok(g.me('P1').hand.length === handBefore + 1, '遥进墓地应拿 1 张人偶');
    const g2 = fresh();
    const yoru = put(g2, 'P1', 'x_noesis_4', 0);
    const hb = g2.me('P1').hand.length;
    g2.fire(yoru, 'onDeploy', {});
    g2.fire(yoru, 'onAttack', { attackIndex: 1, attackTarget: put(g2, 'P2', 'u_yan_1', 0, 200) });
    ok(g2.me('P1').hand.length <= hb, '攻击前应弃手牌换伤害');
  }
  console.log('— 少女终末旅行：行动点压制、亡计 —');
  {
    const g = fresh();
    g.fireCard('P1', 'x_shoujoend_1', 'onDeath');
    ok(g.me('P1').apDebt >= 1 && g.me('P2').apDebt >= 1, '废墟亡计应让双方下回合少 1 AP');
    const g2 = fresh();
    put(g2, 'P1', 'x_shoujoend_6', 0);
    g2.endTurn('P1');
    ok(g2.me('P2').ap === 2, '大雪应让回合开始失去 1 点行动点，实际 ' + g2.me('P2').ap);
  }
  console.log('— 摇曳百合：返回牌库顶、被返回成长 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_yuruyuri_1', 0);
    const foe = put(g, 'P2', 'u_yan_1', 0, 50);
    const handBeforeBounce = g.me('P2').hand.length;
    g.bounceUnit(foe, g.ownHasKw('P1', 'bounceToDeck'));
    ok(g.me('P2').deck[g.me('P2').deck.length - 1] === 'u_yan_1', '有池田千岁时返回牌库顶');
    ok(g.me('P2').hand.length === handBeforeBounce, '不应进入手牌');
    const g2 = fresh();
    const h = giveHand(g2, 'P1', 'x_yuruyuri_4');
    g2.me('P1').hand[h].hAtk = 0;
    const foe2 = put(g2, 'P2', 'u_yan_1', 0, 50);
    g2.bounceUnit(foe2, false);
    ok(g2.me('P1').hand[h].hAtk === 10, '双方每返回 1 张，绫乃应 +10/+10');
  }
  console.log('— 夏洛特：弃牌触发、放逐低等级与星之海学园两段 —');
  {
    // 乙坂步未：从手牌被弃才触发 +10/+10；从场上进弃牌区不触发
    const g = fresh();
    const step = put(g, 'P1', 'x_charlotte_1', 0);
    g.me('P1').hand = [{ cid: 'x_charlotte_1', uses: 0 }];
    g.discardNow('P1', 1, [0]);
    ok(step.atk >= 10, '步未从手牌被弃掉时应给己方单位 +10/+10，实际 ' + step.atk);
    const gField = fresh();
    const stepField = put(gField, 'P1', 'x_charlotte_1', 0);
    gField.me('P1').hand = [];
    gField.toDiscard('P1', 'x_charlotte_1');
    ok(stepField.atkMod === 0, '步未从场上进弃牌区不应触发弃掉时，实际 atkMod ' + stepField.atkMod);
    // 乙坂隼翼：从手牌被弃时抽到 6；从场上进弃牌区不触发
    const g2 = fresh();
    put(g2, 'P1', 'x_charlotte_2', 0);
    g2.me('P1').hand = [{ cid: 'x_charlotte_2', uses: 0 }];
    g2.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g2.discardNow('P1', 1, [0]);
    ok(g2.me('P1').hand.length === 6, '隼翼从手牌被弃掉时应抽到 6 张，实际 ' + g2.me('P1').hand.length);
    const g2b = fresh();
    put(g2b, 'P1', 'x_charlotte_2', 0);
    g2b.me('P1').hand = [];
    g2b.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g2b.toDiscard('P1', 'x_charlotte_2');
    ok(g2b.me('P1').hand.length === 0, '隼翼从场上进弃牌区不应触发弃掉时（不抽牌）');
    // 乙坂有宇：从手牌被弃时打 25；从场上进弃牌区不触发
    const g3 = fresh();
    put(g3, 'P1', 'x_charlotte_5', 0);
    const foe = put(g3, 'P2', 'u_yan_1', 0, 100);
    g3.me('P1').hand = [{ cid: 'x_charlotte_5', uses: 0 }];
    g3.discardNow('P1', 1, [0]);
    ok(foe.dmg === 25, '有宇从手牌被弃掉时应对敌方单位造成 25 伤害，实际 ' + foe.dmg);
    const g3b = fresh();
    put(g3b, 'P1', 'x_charlotte_5', 0);
    const foe2 = put(g3b, 'P2', 'u_yan_1', 0, 100);
    g3b.toDiscard('P1', 'x_charlotte_5');
    ok(foe2.dmg === 0, '有宇从场上进弃牌区不应触发弃掉时（不造成伤害）');
    const g4 = fresh();
    const nao = put(g4, 'P1', 'x_charlotte_4', 0);
    const low = put(g4, 'P2', 'u_yan_1', 0, 60);
    g4.me('P1').hand = [];
    g4.fire(nao, 'onDeploy', {});
    ok(g4.me('P2').exile.indexOf(low.cardId) >= 0, '友利奈绪应放逐敌方 ≤Ⅱ 单位');
    // 星之海学园作为指令打出：双方弃光手牌各抽 6，不放逐敌方 ≤Ⅱ，也不给己方 +10/+10
    const g5 = fresh();
    put(g5, 'P1', 'u_yan_2', 0);
    const foeLow = put(g5, 'P2', 'u_yan_1', 0, 100);
    g5.me('P1').hand = [{ cid: 'x_charlotte_c2', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g5.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g5.me('P1').deck = new Array(8).fill('u_yan_1');
    g5.me('P2').deck = new Array(8).fill('u_yan_1');
    g5.me('P1').ap = 5;
    const ownBefore = g5.me('P1').field[0].atk;
    const cr = g5.action('P1', { type: 'command', hand: 0 });
    ok(cr.ok, '星之海学园作为指令应可用：' + (cr.error || ''));
    ok(g5.me('P1').hand.length === 6 && g5.me('P2').hand.length === 6, '双方应弃光手牌后各抽 6，实际 ' + g5.me('P1').hand.length + '/' + g5.me('P2').hand.length);
    ok(g5.me('P2').field[0] === foeLow && foeLow.dead === false, '打出时不应放逐敌方 ≤Ⅱ 单位');
    ok(g5.me('P1').field[0].atk === ownBefore, '打出时不应给己方 +10/+10，实际 ' + g5.me('P1').field[0].atk);
    // 星之海学园从手牌被弃掉时：放逐敌方 ≤Ⅱ 单位；没有则己方 +10/+10
    const g6 = fresh();
    const low6 = put(g6, 'P2', 'u_yan_1', 0, 100);
    put(g6, 'P1', 'u_yan_2', 0);
    g6.me('P1').hand = [{ cid: 'x_charlotte_c2', uses: 0 }];
    g6.discardNow('P1', 1, [0]);
    ok(g6.me('P2').exile.indexOf(low6.cardId) >= 0, '星之海学园被弃掉时应放逐敌方 ≤Ⅱ 单位');
    const g7 = fresh();
    const own7 = put(g7, 'P1', 'u_yan_2', 0);
    g7.me('P1').hand = [{ cid: 'x_charlotte_c2', uses: 0 }];
    g7.discardNow('P1', 1, [0]);
    ok(own7.atkMod === 10 && own7.hpMod === 10, '没有可放逐的敌方单位时星之海学园应给己方 1 单位 +10/+10，实际 ' + own7.atkMod);
  }
  console.log('— 中二病：除外伤害、0 费指令双倍 —');
  {
    const g = fresh();
    const yuta = put(g, 'P1', 'x_chuunibyou_6', 0);
    put(g, 'P2', 'u_yan_1', 0, 100);
    g.fire(yuta, 'onExile', {});
    ok(g.me('P2').field[0].dmg === 25, '勇太除外时应打敌方全体 25');
    const g2 = fresh();
    put(g2, 'P1', 'x_chuunibyou_7', 0);
    const target = put(g2, 'P1', 'u_yan_1', 1);
    g2.me('P1').ap = 9;
    const i = giveHand(g2, 'P1', 'x_chuunibyou_ct1');
    g2.action('P1', { type: 'command', hand: i, target: { side: 'ally', uid: target.uid } });
    ok(target.atk === 35, '六花在场时 0 费指令应触发 2 次（+30），实际 ' + target.atk);
  }
  console.log('— Little Busters：装备防御、修复、迅速与幻象 —');
  {
    const g = fresh();
    const host = put(g, 'P1', 'u_op_3', 0); // 王下七武海 Ⅲ 50/50，无自身光环
    host.dmg = 20;
    g.me('P1').ap = 9;
    const src = put(g, 'P1', 'x_littlebusters_2', 1); // 黄毛 Ⅱ 0/30
    const ap0 = g.me('P1').ap;
    const r = g.action('P1', { type: 'equip', uid: src.uid, host: host.uid });
    ok(r.ok, '场上黄毛应能装备到更高等级单位：' + (r.error || ''));
    ok(host.equipDefBonus === 10, '应 +10 防御');
    ok(host.dmg === 0, '装备时应修复宿主');
    ok(host.atk === 50 && host.hpMax === 80, '黄毛应给宿主 +0/+30，实际 ' + host.atk + '/' + host.hpMax);
    ok(g.me('P1').ap === ap0, '黄毛装备不消耗行动点');
    ok(g.me('P1').field[1] === null, '黄毛离场后槽位空出');
    const g2 = fresh();
    const host2 = put(g2, 'P1', 'u_op_3', 0); // Ⅲ 50/50 无迅速
    const dur0 = host2.dur;
    const swiftSrc = put(g2, 'P1', 'x_littlebusters_3', 1); // 紫毛 Ⅱ 20/10 装备型（自身没有迅速）
    const rSwift = g2.action('P1', { type: 'equip', uid: swiftSrc.uid, host: host2.uid });
    ok(rSwift.ok, '场上紫毛应能装备到更高等级单位：' + (rSwift.error || ''));
    ok(host2.kw.swift === true && !host2.kw.flash, '紫毛装备后宿主获得迅速（不是闪击）');
    ok(host2.dur === dur0 - 1, '紫毛装备后宿主耐久 -1，实际 ' + host2.dur);
    ok(host2.atk === 70 && host2.hpMax === 60, '紫毛应给宿主 +20/+10，实际 ' + host2.atk + '/' + host2.hpMax);
    ok(g2.me('P1').field[1] === null, '紫毛离场后槽位空出');
    const ph = put(g, 'P1', 'x_littlebusters_7', 2);
    ph.kw.phantasm = true;
    g.endTurn('P1');
    ok(ph.dead === true && g.me('P1').exile.indexOf('x_littlebusters_7') >= 0, '幻象应在回合结束时除外');
  }
  console.log('— 少女歌剧：部署补 AP、冲击 60 —');
  {
    const g = fresh();
    put(g, 'P1', 'x_revuestar_5', 0);
    g.me('P1').ap = 2;
    const giraffe = put(g, 'P1', 'x_revuestar_1', 1);
    g.fire(giraffe, 'onDeploy', {});
    ok(g.me('P1').ap === 3, '有 ≥Ⅳ 时长颈鹿应 +1 AP');
    const g2 = fresh();
    const maya = put(g2, 'P1', 'x_revuestar_6', 0);
    const target = put(g2, 'P2', 'u_yan_1', 0, 100);
    g2.fire(maya, 'onAttack', { attackIndex: 1, attackTarget: target });
    ok(target.dmg === 60, '天堂真矢冲击应打 60，实际 ' + target.dmg);
  }
  console.log('— 固有：阿虚 / 原肠生物 / 那由多 / 六花 / 首席哥 —');
  {
    const g = fresh();
    const aru = put(g, 'P1', 'x_haruhi_4', 0);
    const cost = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').grave = ['x_haruhi_2'];
    g.me('P1').discard = [];
    g.me('P1').hand = [];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.fire(aru, 'onDeploy', {});
    ok(cost.dead === false && g.me('P1').hand.length === 0, '阿虚的固有不应再由部署自动触发');
    const r = g.action('P1', { type: 'inherent', uid: aru.uid });
    ok(r.ok, '阿虚应能手动发动固有：' + (r.error || ''));
    ok(cost.dead === true, '阿虚固有应消灭 1 张己方单位');
    ok(g.me('P1').hand.some((h) => h.cid === 'x_haruhi_2'), '应从阵亡区召回 1 张实玖瑠/刀锋女王');
    ok(g.me('P1').hand.some((h) => h.cid === 'u_yan_1'), '应抽 1 张牌');
    ok(g.me('P1').ap === 3, '阿虚固有不消耗行动点');
    ok(aru.inherentUsed === true, '阿虚本回合应已发动固有');
    ok(!g.action('P1', { type: 'inherent', uid: aru.uid }).ok, '阿虚同一张每回合只能发动一次');
  }
  {
    const g = fresh();
    const aru = put(g, 'P1', 'x_haruhi_4', 0);
    g.me('P1').hand = [];
    const deckBefore = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'inherent', uid: aru.uid });
    ok(!r.ok, '阿虚没有其它己方单位可消灭时应拒绝发动');
    ok(aru.inherentUsed === false && g.me('P1').hand.length === 0 && g.me('P1').deck.length === deckBefore, '拒绝时不消耗次数、不抽牌');
  }
  {
    const g = fresh();
    const worm = put(g, 'P1', 'x_blackbullet_1', 0);
    const cost = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g.me('P1').deck = ['u_yan_2', 'u_yan_2'];
    g.fire(worm, 'onDeploy', {});
    ok(cost.dead === false && g.me('P1').field[1] && g.me('P1').field[1].uid === cost.uid, '原肠生物的固有不应再由部署自动触发');
    const r = g.action('P1', { type: 'inherent', uid: worm.uid });
    ok(r.ok, '原肠生物应能手动发动固有：' + (r.error || ''));
    ok(cost.dead === true, '原肠生物固有应消灭 1 张友方单位');
    ok(g.me('P1').field.some((u) => u && u.cardId === 'u_yan_1' && u.uid !== cost.uid), '应免费部署手牌里的 Ⅰ 级单位');
    ok(g.me('P1').hand.length === 1 && g.me('P1').hand[0].cid === 'u_yan_2', '应抽 1 张牌，实际手牌 ' + g.me('P1').hand.length);
    ok(g.me('P1').ap === 3, '原肠生物固有不消耗行动点');
  }
  {
    const g = fresh();
    const worm = put(g, 'P1', 'x_blackbullet_1', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    const r = g.action('P1', { type: 'inherent', uid: worm.uid });
    ok(!r.ok, '原肠生物没有其它己方单位可消灭时应拒绝发动');
    ok(worm.inherentUsed === false && g.me('P1').hand.length === 1, '拒绝时不应消耗手牌或次数');
  }
  {
    const g = fresh();
    const nayu = put(g, 'P1', 'x_noesis_7', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.fire(nayu, 'onDeploy', {});
    ok(g.me('P1').hand.length === 3, '那由多的固有不应再由部署自动触发');
    const atk0 = nayu.atk;
    const hp0 = nayu.hpMax;
    const r = g.action('P1', { type: 'inherent', uid: nayu.uid });
    ok(r.ok, '那由多应能手动发动固有：' + (r.error || ''));
    ok(nayu.atk === atk0 + 20 && nayu.hpMax === hp0 + 20, '弃 2 张手牌应 +20/+20，实际 ' + nayu.atk + '/' + nayu.hpMax);
    ok(g.me('P1').hand.length === 3, '弃 2 张再抽 2 张，手牌数量应不变');
    ok(g.me('P1').ap === 3, '那由多固有不消耗行动点');
  }
  {
    const g = fresh();
    const nayu = put(g, 'P1', 'x_noesis_7', 0);
    g.me('P1').hand = [];
    const r = g.action('P1', { type: 'inherent', uid: nayu.uid });
    ok(!r.ok, '那由多没有手牌时应拒绝发动固有');
    ok(nayu.inherentUsed === false, '拒绝时不应消耗回合次数');
  }
  {
    const g = fresh();
    const rikka = put(g, 'P1', 'x_chuunibyou_7', 0);
    g.me('P1').hand = [];
    g.me('P1').discard = ['u_yan_1'];
    g.fire(rikka, 'onDeploy', {});
    ok(g.me('P1').discard.length === 1, '六花的固有不应再由部署自动触发');
    const r = g.action('P1', { type: 'inherent', uid: rikka.uid });
    ok(r.ok, '六花应能手动发动固有：' + (r.error || ''));
    ok(g.me('P1').discard.length === 0 && g.me('P1').exile.indexOf('u_yan_1') >= 0, '应除外弃牌区顶的牌');
    ok(g.me('P1').hand.filter((h) => h.cid === 'x_chuunibyou_ct1').length === 1, '应按被除外牌的等级（Ⅰ→1）加入妄想');
    ok(g.me('P1').ap === 3, '六花固有不消耗行动点');
  }
  {
    const g = fresh();
    const rikka = put(g, 'P1', 'x_chuunibyou_7', 0);
    g.me('P1').discard = [];
    const r = g.action('P1', { type: 'inherent', uid: rikka.uid });
    ok(!r.ok, '六花弃牌区为空时应拒绝发动固有');
    ok(rikka.inherentUsed === false, '拒绝时不应消耗回合次数');
  }
  {
    const g = fresh();
    const chief = put(g, 'P1', 'x_gqux_2', 0);
    g.me('P1').hand = [{ cid: 'x_gqux_7', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').deck = ['u_yan_2', 'u_yan_2', 'u_yan_2'];
    g.fire(chief, 'onDeploy', {});
    ok(g.me('P1').hand.length === 2 && g.me('P1').exile.length === 0, '首席哥的固有不应再由部署自动触发');
    const r = g.action('P1', { type: 'inherent', uid: chief.uid });
    ok(r.ok, '首席哥应能手动发动固有：' + (r.error || ''));
    ok(g.me('P1').exile.indexOf('x_gqux_7') >= 0, '应除外手牌里的装置');
    ok(g.me('P1').hand.length === 3, '手牌 2 张 - 1 张装置 + 抽 2 张 = 3 张，实际 ' + g.me('P1').hand.length);
    ok(g.me('P1').ap === 3, '首席哥固有不消耗行动点');
  }
  {
    const g = fresh();
    const chief = put(g, 'P1', 'x_gqux_2', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    const r = g.action('P1', { type: 'inherent', uid: chief.uid });
    ok(!r.ok, '首席哥手牌没有装置时应拒绝发动固有');
    ok(chief.inherentUsed === false && g.me('P1').hand.length === 1, '拒绝时不应消耗手牌或次数');
  }
};
