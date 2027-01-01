'use strict';
/**
 * 未闻花名 B4 断言：
 * 宿海仁太（改名 + 部署前召回Ⅵ装置本间芽衣 + 己方亡计 2 次且不扩到阵亡时/进入阵亡区时）、
 * 十年后八月的重逢（眩晕双方受伤单位与装置 + 按上回合己方触发亡计次数加本间芽衣子）、
 * 本间芽衣（部署/回合开始 AOE、亡计修复己方全体含装置并免己方伤害）。
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const putDevice = (g, pid, cid) => {
    const d = g.makeUnit(cid, pid);
    d.sick = false; g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };
  const meiIn = (p, zone) => (p[zone] || []).filter((x) => (x && typeof x === 'object' ? x.cid : x) === 'x_anohana_1').length;

  console.log('— 未闻花名 B4：宿海仁太 —');
  {
    // 卡名改为「宿海仁太」
    ok(DB.cards['x_anohana_6'].name === '宿海仁太', 'x_anohana_6 卡名应为宿海仁太，实际 ' + DB.cards['x_anohana_6'].name);
    // 部署前召回 1 张「本间芽衣」= 生成 Ⅵ 装置 x_anohana_7 并完整入场（进装置区、不占槽、不耗行动点、触发部署 AOE）
    const g = fresh();
    const foeU = put(g, 'P2', 'u_yan_1', 0, 100);
    const foeDev = putDevice(g, 'P2', 'x_gqux_11');
    const ownU = put(g, 'P1', 'u_yan_1', 1, 100);
    const ap0 = g.me('P1').ap;
    g.beginDeploy('P1', g.makeUnit('x_anohana_6', 'P1'), { slot: 0, device: false, ascend: false, log: '' });
    const p1 = g.me('P1');
    const mei = p1.devices[0];
    ok(p1.devices.length === 1 && mei && mei.cardId === 'x_anohana_7', '部署宿海仁太应召出Ⅵ装置本间芽衣，实际装置区 ' + p1.devices.length);
    ok(p1.field[0] && p1.field[0].cardId === 'x_anohana_6' && p1.field.filter(Boolean).length === 2,
      '本间芽衣进装置区不占部署槽：部署槽只有宿海仁太与原有单位，实际 ' + p1.field.filter(Boolean).length);
    ok(g.me('P1').ap === ap0, '召回不耗行动点，实际 ' + g.me('P1').ap);
    ok(foeU.dmg === 10 && foeDev.dmg === 10, '本间芽衣部署 AOE 应对敌方单位与装置各 10，实际 ' + foeU.dmg + '/' + foeDev.dmg);
    ok(ownU.dmg === 10, '己方其它单位也吃 10，实际 ' + ownU.dmg);
    ok(p1.field[0].dmg === 0, '宿海仁太尚未入场，不应被本间芽衣的部署 AOE 打到，实际 dmg ' + p1.field[0].dmg);
  }
  {
    // 己方亡计 2 次：宿海在场时 onDeath 整体结算 2 次；移除宿海只 1 次
    const g = fresh(); put(g, 'P1', 'x_anohana_6', 0);
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P1').grave.push('x_anohana_1');
    ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '宿海仁太在场应能发动本间芽衣子亡计');
    ok(foe.dmg === 20, '宿海仁太在场时亡计整体结算 2 次（10×2），实际 ' + foe.dmg);
    ok(g.me('P1').deathrattleTimesThisTurn === 2, '本回合己方触发亡计按次数记 2，实际 ' + g.me('P1').deathrattleTimesThisTurn);
    const g2 = fresh();
    const foe2 = put(g2, 'P2', 'u_yan_1', 0, 100);
    g2.me('P1').grave.push('x_anohana_1');
    ok(g2.action('P1', { type: 'deathrattle', grave: 0 }).ok, '没有宿海时本间芽衣子仍能发动亡计');
    ok(foe2.dmg === 10 && g2.me('P1').deathrattleTimesThisTurn === 1,
      '移除宿海后亡计只结算 1 次，实际 dmg ' + foe2.dmg + ' / 次数 ' + g2.me('P1').deathrattleTimesThisTurn);
  }
  {
    // 不双倍阵亡时 / 进入阵亡区时
    const g = fresh(); put(g, 'P1', 'x_anohana_6', 0);
    g.me('P1').ap = 3;
    const bb = put(g, 'P1', 'x_blackbullet_7', 1);
    g.killUnit(bb, true);
    ok(g.me('P1').ap === 4, '亡计双倍不作用于阵亡时：蛭子小比奈阵亡时 +1 行动点只结算 1 次，实际 ap ' + g.me('P1').ap);
    g.me('P1').hand = [];
    const ns = put(g, 'P1', 'x_noesis_1', 2);
    g.killUnit(ns, true);
    ok(g.me('P1').hand.length === 1, '亡计双倍不作用于进入阵亡区时：遥只加 1 张人偶，实际手牌 ' + g.me('P1').hand.length);
  }

  console.log('— 未闻花名 B4：十年后八月的重逢 —');
  {
    // n=0：只眩晕双方受伤单位与装置，不加本间芽衣子
    const g = fresh(); g.me('P1').ap = 9;
    const ownW = put(g, 'P1', 'u_yan_1', 0, 100); ownW.dmg = 10;
    const ownDev = putDevice(g, 'P1', 'x_gqux_11'); ownDev.dmg = 5;
    const foeW = put(g, 'P2', 'u_yan_1', 0, 100); foeW.dmg = 10;
    const foeDev = putDevice(g, 'P2', 'x_gqux_11'); foeDev.dmg = 5;
    const ownFull = put(g, 'P1', 'u_yan_1', 1, 100);
    const foeImmStun = put(g, 'P2', 'u_yan_1', 1, 100); foeImmStun.dmg = 10; foeImmStun.kw.immuneStun = true;
    const foeImmCmd = put(g, 'P2', 'u_yan_1', 2, 100); foeImmCmd.dmg = 10; foeImmCmd.kw.immuneCmd = true;
    g.recalcAll();
    const ap0 = g.me('P1').ap;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_anohana_c3') });
    ok(r.ok, '十年后八月的重逢应能打出：' + (r.error || ''));
    ok(g.me('P1').ap === ap0 - 3, '消耗 3 点行动点，实际剩 ' + g.me('P1').ap);
    ok(ownW.stunned && foeW.stunned && ownDev.stunned && foeDev.stunned, '双方受伤单位与装置都应被眩晕 1 回合');
    ok(!ownFull.stunned, '满血单位不应被眩晕');
    ok(!foeImmStun.stunned, '免疫眩晕的单位应跳过');
    ok(!foeImmCmd.stunned, '敌方不受指令影响的单位应跳过');
    ok(meiIn(g.me('P1'), 'discard') === 0, '上回合己方未触发亡计（n=0）时不加本间芽衣子，实际 ' + meiIn(g.me('P1'), 'discard'));
  }
  {
    // 上回合己方亡计 3 次 → 弃牌区加 3 张；跨回合保存并清零
    const g = fresh();
    g.me('P1').grave.push('x_anohana_1', 'x_anohana_1', 'x_anohana_1');
    for (let k = 0; k < 3; k++) ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '第 ' + (k + 1) + ' 次亡计应能发动');
    ok(g.me('P1').deathrattleTimesThisTurn === 3, '本回合己方触发亡计记 3 次，实际 ' + g.me('P1').deathrattleTimesThisTurn);
    g.action('P1', { type: 'endTurn' }); g.action('P2', { type: 'endTurn' });
    ok(g.me('P1').deathrattleTimesLastTurn === 3 && g.me('P1').deathrattleTimesThisTurn === 0,
      '己方回合开始应保存上回合次数并清零本回合，实际 ' + g.me('P1').deathrattleTimesLastTurn + '/' + g.me('P1').deathrattleTimesThisTurn);
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_anohana_c3') }).ok, '十年后八月的重逢应能打出');
    ok(meiIn(g.me('P1'), 'discard') === 3, '上回合亡计 3 次应加 3 张本间芽衣子进弃牌区，实际 ' + meiIn(g.me('P1'), 'discard'));
    g.action('P1', { type: 'endTurn' }); g.action('P2', { type: 'endTurn' });
    ok(g.me('P1').deathrattleTimesLastTurn === 0, '再过一个己方回合，上回合未触发亡计应清零为 0，实际 ' + g.me('P1').deathrattleTimesLastTurn);
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_anohana_c3') }).ok, '清零后再打出十年后八月的重逢');
    ok(meiIn(g.me('P1'), 'discard') === 3, '清零后再打出不应再加本间芽衣子，实际 ' + meiIn(g.me('P1'), 'discard'));
  }
  {
    // 宿海在场双倍计 2：2 次亡计按 4 次算
    const g = fresh(); put(g, 'P1', 'x_anohana_6', 0);
    g.me('P1').grave.push('x_anohana_1', 'x_anohana_1');
    for (let k = 0; k < 2; k++) ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '宿海在场第 ' + (k + 1) + ' 次亡计应能发动');
    ok(g.me('P1').deathrattleTimesThisTurn === 4, '双倍亡计每次记 2 次，两次共 4，实际 ' + g.me('P1').deathrattleTimesThisTurn);
    g.action('P1', { type: 'endTurn' }); g.action('P2', { type: 'endTurn' });
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'x_anohana_c3') }).ok, '有宿海时十年后八月的重逢应能打出');
    ok(meiIn(g.me('P1'), 'discard') === 4, '双倍按 2 次计：两次亡计应加 4 张本间芽衣子，实际 ' + meiIn(g.me('P1'), 'discard'));
  }

  console.log('— 未闻花名 B4：本间芽衣（装置） —');
  {
    // 部署 AOE：双方单位与装置各 10，不含自身
    const g = fresh();
    const ownU = put(g, 'P1', 'u_yan_1', 0, 100);
    const foeU = put(g, 'P2', 'u_yan_1', 0, 100);
    const foeDev = putDevice(g, 'P2', 'x_gqux_11');
    g.beginDeploy('P1', g.makeUnit('x_anohana_7', 'P1'), { device: true, ascend: false, log: '' });
    const mei = g.me('P1').devices[0];
    ok(mei && mei.cardId === 'x_anohana_7' && g.me('P1').field.filter(Boolean).length === 1, '本间芽衣应在装置区且不占部署槽');
    ok(ownU.dmg === 10 && foeU.dmg === 10 && foeDev.dmg === 10, '部署 AOE 应打双方单位与装置各 10，实际 ' + ownU.dmg + '/' + foeU.dmg + '/' + foeDev.dmg);
    ok(mei.dmg === 0, '部署 AOE 不应打到自己，实际 ' + mei.dmg);
  }
  {
    // 己方回合开始：先耐久 -1，存活才触发 AOE
    const g = fresh();
    const ownU = put(g, 'P1', 'u_yan_1', 0, 100);
    const foeU = put(g, 'P2', 'u_yan_1', 0, 100);
    const mei = putDevice(g, 'P1', 'x_anohana_7');
    const dur0 = mei.dur;
    g.action('P1', { type: 'endTurn' }); g.action('P2', { type: 'endTurn' });
    ok(mei.dur === dur0 - 1, '己方回合开始先掉 1 点耐久，实际 ' + mei.dur);
    ok(ownU.dmg === 10 && foeU.dmg === 10 && mei.dmg === 0, '回合开始 AOE 应打双方其它单位各 10 且不含自身，实际 ' + ownU.dmg + '/' + foeU.dmg + '/' + mei.dmg);
  }
  {
    // 亡计：修复己方受伤单位与装置并触发鹤见；己方来源伤害为 0、敌方照常、下回合失效；发动后除外
    const g = fresh();
    put(g, 'P1', 'x_anohana_4', 0); // 鹤见知利子：己方单位被修复时 +20/+20
    const hurtU = put(g, 'P1', 'u_yan_1', 1, 100); hurtU.dmg = 10;
    const hurtDev = putDevice(g, 'P1', 'x_gqux_11'); hurtDev.dmg = 5;
    const foeU = put(g, 'P2', 'u_yan_1', 0, 100);
    g.recalcAll();
    g.me('P1').grave.push('x_anohana_7');
    ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '本间芽衣在阵亡区应能发动亡计');
    ok(hurtU.dmg === 0 && hurtDev.dmg === 0, '亡计应修复己方受伤单位与装置，实际 ' + hurtU.dmg + '/' + hurtDev.dmg);
    ok(hurtU.atkMod === 20 && hurtDev.atkMod === 20, '修复应触发鹤见 +20/+20，实际 ' + hurtU.atkMod + '/' + hurtDev.atkMod);
    ok(g.me('P1').immuneOwnDamageTurn === g.turn, '亡计应让本回合己方不再受到己方伤害');
    ok(g.damageUnit(hurtU, 10, { source: hurtU }) === 0, '本回合己方来源伤害应为 0');
    const foeDealt = g.damageUnit(hurtU, 10, { source: foeU });
    ok(foeDealt === 10, '敌方来源伤害照常吃 10，实际 ' + foeDealt);
    const graveHasMei = g.me('P1').grave.some((x) => (x && typeof x === 'object' ? x.cid : x) === 'x_anohana_7');
    const exileHas = g.me('P1').exile.some((x) => (x && typeof x === 'object' ? x.cid : x) === 'x_anohana_7');
    ok(!graveHasMei && exileHas, '发动亡计后本间芽衣应离开阵亡区并进除外区');
    g.action('P1', { type: 'endTurn' }); g.action('P2', { type: 'endTurn' });
    const ownNext = g.damageUnit(hurtU, 10, { source: hurtU });
    ok(ownNext === 10, '下回合免疫失效：己方来源伤害照常结算，实际 ' + ownNext);
  }
  {
    // 装置离场进阵亡区后可发动亡计；宿海在场时亡计（onDeath 整体）结算 2 次
    const g = fresh();
    const mei = putDevice(g, 'P1', 'x_anohana_7');
    g.destroyDevice(mei);
    ok(g.me('P1').grave.some((x) => (x && typeof x === 'object' ? x.cid : x) === 'x_anohana_7'), '装置离场应进阵亡区');
    let heals = 0;
    const origApply = g.applyEffect.bind(g);
    g.applyEffect = (pid, source, e, ctx) => { if (e && e.op === 'healFull') heals += 1; return origApply(pid, source, e, ctx); };
    ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '离场的本间芽衣应能发动亡计');
    ok(heals === 1, '宿海不在场时亡计只结算 1 次，实际 ' + heals);
    const g2 = fresh();
    put(g2, 'P1', 'x_anohana_6', 0); // 宿海仁太：己方亡计触发 2 次
    const mei2 = putDevice(g2, 'P1', 'x_anohana_7');
    g2.destroyDevice(mei2);
    let heals2 = 0;
    const origApply2 = g2.applyEffect.bind(g2);
    g2.applyEffect = (pid, source, e, ctx) => { if (e && e.op === 'healFull') heals2 += 1; return origApply2(pid, source, e, ctx); };
    ok(g2.action('P1', { type: 'deathrattle', grave: 0 }).ok, '宿海在场时离场的本间芽衣应能发动亡计');
    ok(heals2 === 2, '宿海在场时亡计整体结算 2 次，实际 ' + heals2);
  }
};
