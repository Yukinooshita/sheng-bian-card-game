'use strict';
/**
 * 规则断言（六·续）：海贼王指令与蓝毛条件格挡——见闻色 / 武装色 / 霸王色 / 蓝毛格挡
 */
const RNG = require('../../engine/rng');

module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;

  console.log('— 见闻色：格挡 + 查看敌方手牌选 1 张放牌库底 —');
  {
    const g = fresh();
    g.me('P1').hand = [{ cid: 'c_op_1', uses: 0 }];
    g.me('P1').ap = 3;
    const own = put(g, 'P1', 'u_yan_1', 0);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_op_5', uses: 0 }, { cid: 'c_yan_3', uses: 0 }];
    g.me('P2').discard = [];
    g.me('P2').deck = ['u_yan_1'];
    g.rng.restore(12345);
    const R = RNG.create(0);
    R.restore(12345);
    const pickIdx = R.int(3);
    const expectCid = g.me('P2').hand[pickIdx].cid;
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: own.uid } });
    ok(r.ok, '见闻色应能打出：' + (r.error || ''));
    ok(own.blockGranted === true && g.unitHasBlock(own) === true && g.view('P1').me.field[0].kw.block === true, '目标己方单位应获得格挡并在视图显示');
    ok(g.me('P1').ap === 2, '见闻色应消耗 1 点行动点');
    ok(g.me('P1').hand.length === 0, '见闻色不应抽牌（打出手牌后手牌为 0）');
    ok(g.me('P2').hand.length === 2 && g.me('P2').deck[0] === expectCid && g.me('P2').discard.length === 0,
      '非交互模式应随机把 1 张敌方手牌放回其牌库底（不进弃牌），实际 ' + JSON.stringify(g.me('P2').deck[0]) + ' 期望 ' + expectCid);
    ok(g.logs.some((l) => l.text.indexOf(CARDS[expectCid].name) >= 0), '日志应显示被放回牌库底的牌名');
    ok(g.me('P1').discard.indexOf('c_op_1') >= 0 && g.me('P1').commandUses.c_op_1 === 1, '见闻色应进弃牌区并计 1 次使用');

    const gd = fresh();
    const dev = gd.makeUnit('x_gqux_11', 'P1');
    gd.me('P1').devices.push(dev);
    gd.recalcAll();
    gd.me('P1').hand = [{ cid: 'c_op_1', uses: 0 }];
    gd.me('P1').ap = 3;
    gd.me('P2').hand = [];
    const rd = gd.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: dev.uid } });
    ok(rd.ok && dev.blockGranted === true && gd.view('P1').me.devices[0].kw.block === true, '见闻色可选己方装置并授予格挡：' + (rd.error || ''));

    const ge = fresh();
    ge.me('P1').hand = [{ cid: 'c_op_1', uses: 0 }];
    ge.me('P1').ap = 3;
    ge.me('P2').hand = [];
    const re = ge.action('P1', { type: 'command', hand: 0, skipTarget: true });
    ok(re.ok && ge.me('P1').ap === 2, '没有己方单位时可跳过目标打出见闻色：' + (re.error || ''));

    // 交互模式：1 张仍需点选确认；pending 只给施放者；观战/对手不泄露
    const gi = fresh({ interactive: true });
    const ownI = put(gi, 'P1', 'u_yan_1', 0);
    gi.me('P1').hand = [{ cid: 'c_op_1', uses: 0 }];
    gi.me('P1').ap = 3;
    gi.me('P2').hand = [{ cid: 'u_op_5', uses: 0 }];
    gi.me('P2').deck = ['u_yan_1'];
    const ri = gi.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: ownI.uid } });
    ok(ri.ok && ownI.blockGranted === true, '交互模式见闻色选目标后应结算格挡并挂起查看手牌');
    const pend = gi.me('P1').pending;
    ok(pend.length === 1 && pend[0].kind === 'viewHandBottomPick' && pend[0].cards.length === 1 && pend[0].cards[0].cid === 'u_op_5',
      '敌方手牌只有 1 张也应挂起 viewHandBottomPick 并带快照');
    const v1 = gi.view('P1');
    ok(v1.me.pending.length === 1 && v1.me.pending[0].cards && v1.me.pending[0].cards[0].cid === 'u_op_5', '施放者视图应能看到待选敌方手牌快照');
    const v2 = gi.view('P2');
    ok(typeof v2.foe.pending === 'number' && JSON.stringify(v2.foe).indexOf('viewHandBottomPick') < 0 && JSON.stringify(v2.foe).indexOf('u_op_5') < 0,
      '对手视图不应泄露待选快照内容');
    const sv = gi.specView();
    ok(sv.me.hand === null && Array.isArray(sv.me.pending) && sv.me.pending.length === 0 && JSON.stringify(sv).indexOf('u_op_5') < 0,
      '观战视图不应泄露待选敌方手牌快照');
    ok(!gi.action('P1', { type: 'endTurn' }).ok, '未完成查看选择前不能进行其它操作');
    ok(!gi.action('P1', { type: 'viewHandBottomPick', index: 5 }).ok && gi.me('P1').pending.length === 1, '非法下标应被拒绝且保留待选');
    const rp = gi.action('P1', { type: 'viewHandBottomPick', index: 0 });
    ok(rp.ok, '点选敌方手牌应完成选择：' + (rp.error || ''));
    ok(gi.me('P1').pending.length === 0 && gi.me('P2').hand.length === 0 && gi.me('P2').deck[0] === 'u_op_5', '选中的牌应进敌方牌库底');
    ok(gi.me('P2').discard.length === 0 && gi.me('P1').hand.length === 0, '选中牌不进弃牌区、不抽牌');
    ok(gi.logs.some((l) => l.text.indexOf('四皇') >= 0 && l.text.indexOf('牌库底') >= 0), '日志应写出查看并放回的具体牌名');
    ok(gi.me('P1').discard.indexOf('c_op_1') >= 0 && gi.me('P1').commandUses.c_op_1 === 1, '选完后指令正常收尾进弃牌区并计次');

    const gs = fresh({ interactive: true });
    const ownS = put(gs, 'P1', 'u_yan_1', 0);
    gs.me('P1').hand = [{ cid: 'c_op_1', uses: 0 }];
    gs.me('P1').ap = 3;
    gs.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    gs.me('P2').deck = ['u_yan_1'];
    gs.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: ownS.uid } });
    const rs = gs.action('P1', { type: 'viewHandBottomPick', skip: true });
    ok(rs.ok && gs.me('P1').pending.length === 0 && gs.me('P2').hand.length === 1 && gs.me('P2').deck[0] === 'u_yan_1',
      '放弃此步后不移动敌方手牌且待选清空');
    ok(gs.me('P1').discard.indexOf('c_op_1') >= 0 && gs.me('P1').commandUses.c_op_1 === 1, '放弃此步仍正常收尾并计次');

    const g3 = fresh({ interactive: true });
    const own3 = put(g3, 'P1', 'u_yan_1', 0);
    g3.me('P1').hand = [{ cid: 'c_op_1', uses: 0 }];
    g3.me('P1').ap = 3;
    g3.me('P2').hand = [];
    const r3 = g3.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: own3.uid } });
    ok(r3.ok && g3.me('P1').pending.length === 0 && g3.me('P1').discard.indexOf('c_op_1') >= 0, '敌方手牌为空时直接跳过查看并正常收尾');

    const g4 = fresh();
    g4.me('P1').ap = 20;
    g4.me('P2').hand = [];
    for (let k = 1; k <= 3; k++) {
      g4.me('P1').hand = [{ cid: 'c_op_1', uses: 0 }];
      const rk = g4.action('P1', { type: 'command', hand: 0, skipTarget: true });
      ok(rk.ok, '第 ' + k + ' 次见闻色应可用：' + (rk.error || ''));
      if (k < 3) {
        const n = g4.me('P1').discard.filter((x) => (x && x.cid ? x.cid : x) === 'c_op_1').length;
        ok(n === k, '第 ' + k + ' 次应进弃牌区，实际弃牌区 ' + n + ' 张');
      }
    }
    ok(g4.me('P1').exile.indexOf('c_op_1') >= 0, '第 3 次使用后应除外');
  }

  console.log('— 武装色：任意单位 +50%/+50%、耐久 +1、抽 1、直到离场 —');
  {
    const g = fresh();
    g.me('P1').hand = [{ cid: 'c_op_2', uses: 0 }];
    g.me('P1').ap = 3;
    g.me('P1').deck = Array(5).fill('u_yan_1');
    const u = put(g, 'P1', 'u_op_2', 0); // 超新星 25/25
    u.dmg = 5;
    g.recalcAll();
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: u.uid, side: 'ally' } });
    ok(r.ok, '武装色应能对己方单位使用：' + (r.error || ''));
    ok(g.me('P1').ap === 1, '武装色应消耗 2 点行动点');
    ok(u.atk === 40 && u.hpMax === 40 && u.hp === 35 && u.dmg === 5,
      '25 的 50% 向上取到 5 为 15 → 40/40，最大与当前血同升（dmg 5 → hp 35）且不修复，实际 ' + u.atk + '/' + u.hpMax + '/' + u.hp);
    ok(u.dur === 4, '耐久应 +1（3 → 4）');
    ok(g.me('P1').hand.length === 1 && g.me('P1').hand[0].cid === 'u_yan_1', '施放者应抽 1 张牌');

    // 持续到离场：新人 15/15 → 武装色 25/25，回手再部署恢复 15/15
    const g1b = fresh();
    g1b.me('P1').hand = [{ cid: 'c_op_2', uses: 0 }];
    g1b.me('P1').ap = 3;
    g1b.me('P1').deck = Array(5).fill('u_yan_1');
    const nb = put(g1b, 'P1', 'u_op_1', 0);
    ok(g1b.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: nb.uid, side: 'ally' } }).ok, '武装色应能对新人使用');
    ok(nb.atk === 25 && nb.hpMax === 25 && nb.dur === 4, '新人 15/15 的 50% 取整 10 → 25/25、耐久 4，实际 ' + nb.atk + '/' + nb.hpMax + ' 耐 ' + nb.dur);
    g1b.bounceUnit(nb, false);
    g1b.me('P1').ap = 3;
    const rd = g1b.action('P1', { type: 'deploy', hand: g1b.me('P1').hand.length - 1, slot: 0 });
    const back = g1b.me('P1').field[0];
    ok(rd.ok && back && back.atk === 15 && back.hpMax === 15 && back.dur === 3, '武装色加成直到离场，再次入场恢复卡面数值');

    const g2 = fresh();
    g2.me('P1').hand = [{ cid: 'c_op_2', uses: 0 }];
    g2.me('P1').ap = 3;
    g2.me('P1').deck = Array(5).fill('u_yan_1');
    const foeU = put(g2, 'P2', 'u_yan_1', 0); // 5/5 + 新人 15/15 = 20/20
    foeU.stunned = true; foeU.tapped = true; foeU.sick = true;
    foeU.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P2' }];
    g2.recalcAll();
    const r2 = g2.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: foeU.uid } });
    ok(r2.ok && foeU.atk === 30 && foeU.hpMax === 30 && foeU.dur === 4,
      '武装色可选敌方（含眩晕/已行动/被装备）单位：20 的 50% 取整 10 → 30/30，实际 ' + foeU.atk + '/' + foeU.hpMax + ' 耐 ' + foeU.dur);
    ok(g2.me('P1').hand.length === 1, '选敌方目标时施放者仍抽 1 张');

    const g3 = fresh();
    g3.me('P1').hand = [{ cid: 'c_op_2', uses: 0 }];
    g3.me('P1').ap = 3;
    g3.me('P1').deck = Array(5).fill('u_yan_1');
    const dev = g3.makeUnit('x_gqux_11', 'P1');
    dev.dur = 994;
    g3.me('P1').devices.push(dev);
    g3.recalcAll();
    const r3 = g3.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: dev.uid, side: 'ally' } });
    ok(r3.ok && dev.atk === 60 && dev.hpMax === 60 && dev.dur === 995,
      '武装色可选己方装置并生效：40/40 → 60/60、耐久 994→995，实际 ' + dev.atk + '/' + dev.hpMax + ' 耐 ' + dev.dur);

    const g4 = fresh();
    g4.me('P1').hand = [{ cid: 'c_op_2', uses: 0 }];
    g4.me('P1').ap = 3;
    g4.me('P1').deck = Array(5).fill('u_yan_1');
    const r4 = g4.action('P1', { type: 'command', hand: 0, skipTarget: true });
    ok(r4.ok && g4.me('P1').ap === 1 && g4.me('P1').hand.length === 1, '场上无单位时可跳过目标打出武装色并只抽 1 张');

    const g5 = fresh();
    const boss = put(g5, 'P2', 'u_op_5', 0);
    g5.me('P1').hand = [{ cid: 'c_op_2', uses: 0 }];
    g5.me('P1').ap = 3;
    g5.me('P1').deck = Array(5).fill('u_yan_1');
    const r5 = g5.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: boss.uid } });
    ok(r5.ok && boss.atk === 80 && boss.hpMax === 80 && boss.dur === 3 && g5.me('P1').hand.length === 1,
      '武装色选敌方四皇应允许施放但跳过效果、仍抽 1 张：' + (r5.error || ''));
  }

  console.log('— 霸王色：费用条件（含装置/眩晕）、范围与重复眩晕 —');
  {
    const g = fresh();
    g.me('P1').hand = [{ cid: 'c_op_3', uses: 0 }];
    g.me('P1').ap = 5;
    const r1 = g.action('P1', { type: 'command', hand: 0 });
    ok(r1.ok && g.me('P1').ap === 2, '无 Ⅴ 时霸王色扣 3 点，实际剩 ' + g.me('P1').ap);

    const g2 = fresh();
    const boss = put(g2, 'P1', 'u_op_5', 0);
    boss.stunned = true;
    g2.me('P1').hand = [{ cid: 'c_op_3', uses: 0 }];
    g2.me('P1').ap = 5;
    const r2 = g2.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok && g2.me('P1').ap === 3, '己方 Ⅴ（即使被眩晕）在场时霸王色扣 2 点，实际剩 ' + g2.me('P1').ap);

    const g3 = fresh();
    const dev = g3.makeUnit('x_gqux_14', 'P1'); // 始祖 Ⅴ 装置
    g3.me('P1').devices.push(dev);
    g3.recalcAll();
    g3.me('P1').hand = [{ cid: 'c_op_3', uses: 0 }];
    g3.me('P1').ap = 5;
    const r3 = g3.action('P1', { type: 'command', hand: 0 });
    ok(r3.ok && g3.me('P1').ap === 3, '己方 Ⅴ 级装置在场也触发减费（扣 2），实际剩 ' + g3.me('P1').ap);

    const g4 = fresh();
    g4.me('P1').hand = [{ cid: 'c_op_3', uses: 0 }, { cid: 'u_op_5', uses: 0 }];
    g4.me('P1').discard = ['u_op_5'];
    put(g4, 'P2', 'u_op_5', 0);
    g4.me('P1').ap = 5;
    const r4 = g4.action('P1', { type: 'command', hand: 0 });
    ok(r4.ok && g4.me('P1').ap === 2, 'Ⅴ 只在手牌/弃牌区或敌方场上时不减费（扣 3），实际剩 ' + g4.me('P1').ap);

    const g5 = fresh();
    const e1 = put(g5, 'P2', 'u_yan_1', 0);
    const eBoss = put(g5, 'P2', 'u_op_5', 1);
    const eDev = g5.makeUnit('x_gqux_11', 'P2');
    g5.me('P2').devices.push(eDev);
    g5.recalcAll();
    g5.me('P1').hand = [{ cid: 'c_op_3', uses: 0 }];
    g5.me('P1').ap = 5;
    const r5 = g5.action('P1', { type: 'command', hand: 0 });
    ok(r5.ok && e1.stunned && eDev.stunned && !eBoss.stunned, '霸王色眩晕敌方单位与装置并跳过敌方四皇');
    ok(e1.stunUntil === g5.turn + 3, '霸王色眩晕 2 回合到期应为 turn+3，实际 ' + e1.stunUntil);

    const g6 = fresh();
    g6.me('P1').hand = [{ cid: 'c_op_3', uses: 0 }];
    g6.me('P1').ap = 5;
    const r6 = g6.action('P1', { type: 'command', hand: 0 });
    ok(r6.ok && g6.me('P1').ap === 2, '敌方空场时霸王色仍可用');

    const g7 = fresh();
    const e7 = put(g7, 'P2', 'u_yan_1', 0);
    g7.addStun(e7, 3, 'P1');
    const until3 = e7.stunUntil;
    g7.me('P1').hand = [{ cid: 'c_op_3', uses: 0 }];
    g7.me('P1').ap = 5;
    g7.action('P1', { type: 'command', hand: 0 });
    ok(e7.stunned && e7.stunUntil === until3, '重复眩晕应取较晚到期（原 3 回合不被 2 回合覆盖）');
  }

  console.log('— 蓝毛：具有装备时获得格挡（条件光环，消耗后不因重算恢复） —');
  {
    const g = fresh();
    const blue = put(g, 'P1', 'x_gqux_5', 0); // 蓝毛 Ⅳ 40/40
    ok(!g.unitHasBlock(blue) && !g.view('P1').me.field[0].kw.block, '蓝毛没有装备时没有格挡');
    ok(g.damageUnit(blue, 10) === 10, '没有装备时伤害照常结算');
    blue.dmg = 0;
    g.recalcAll();
    const nb = put(g, 'P1', 'u_op_1', 1);
    ok(g.action('P1', { type: 'equip', uid: nb.uid, host: blue.uid }).ok, '新人应能装备给蓝毛');
    ok(g.unitHasBlock(blue) && g.view('P1').me.field[0].kw.block === true, '蓝毛有装备时获得格挡并在视图显示');
    ok(g.damageUnit(blue, 30) === 0 && blue.dmg === 0 && blue.blockUsed === true, '蓝毛的格挡抵消一次伤害并消耗');
    ok(!g.unitHasBlock(blue) && !g.view('P1').me.field[0].kw.block, '消耗后视图不再显示格挡');
    g.recalcAll();
    ok(!g.unitHasBlock(blue), '仍满足条件时重算不应把已消耗的格挡恢复');
    const saved = blue.equip;
    blue.equip = [];
    g.recalcAll();
    ok(!g.unitHasBlock(blue), '失去装备后格挡失效');
    blue.equip = saved;
    g.recalcAll();
    ok(g.unitHasBlock(blue) && g.damageUnit(blue, 30) === 0 && blue.dmg === 0, '重新获得装备后格挡恢复并可再挡一次');
    g.bounceUnit(blue, false);
    ok(g.unitHasBlock(blue) === false, '蓝毛离场后格挡失效');
  }
};
