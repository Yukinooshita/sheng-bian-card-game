'use strict';

/** 规则断言（下）：阵亡区 / 除外 / 衍生物 / 免疫 / 固有 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;

  console.log('— 进入阵亡区触发（丘比） —');
  {
    const g = fresh();
    const q = put(g, 'P1', 'u_mad_1', 0);
    const hand0 = g.me('P1').hand.length;
    const life0 = g.me('P1').life;
    g.killUnit(q, true);
    ok(g.me('P1').hand.length === hand0 + 1, '丘比进阵亡区应抽 1 张');
    ok(g.me('P1').life === life0 + 1, '丘比进阵亡区应回 1 点生命');
    ok(g.me('P1').grave.indexOf('u_mad_1') >= 0, '丘比应进入阵亡区');
  }

  console.log('— 放逐并下回合召回（结城友奈） —');
  {
    const g = fresh();
    const y = put(g, 'P1', 'u_yuyu_5', 0); // Ⅴ 50/60
    put(g, 'P2', 'u_yan_1', 1);
    g.fire(y, 'onDeploy', {});
    ok(g.me('P2').field.filter(Boolean).length === 0, '敌方单位应被放逐（移出场上）');
    ok(g.me('P2').exile.length === 1 && g.me('P2').exile[0] === 'u_yan_1', '被放逐的牌应立即进其所有者除外区');
    ok((g.me('P2').pendingRecall || []).length === 1, '应登记一条下回合待召回记录');
    ok((g.returns || []).length === 0, '放逐不再写入旧 returns 队列');
    g.action('P1', { type: 'endTurn' }); // 轮到 P2：下回合开始召回并部署
    ok(g.me('P2').field.filter(Boolean).length === 1, '被放逐的单位应在下回合开始时召回并部署');
  }

  console.log('— 丈枪由纪：部署时不拿“佐仓慈” —');
  {
    const g = fresh();
    const y = put(g, 'P1', 'u_gak_5', 0); // 丈枪由纪
    g.fire(y, 'onDeploy', {});
    const has = g.me('P1').hand.some((c) => /^t_gak_ci/.test(c.cid));
    ok(!has, '部署由纪不应拿“佐仓慈”（改由己方回合开始三选一加入手牌）');
  }

  console.log('— 魔女之夜 —');
  {
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0);
    put(g, 'P1', 'u_yan_1', 1);
    put(g, 'P2', 'u_yan_1', 0);
    const i = giveHand(g, 'P1', 'c_mad_1');
    g.me('P1').ap = 3;
    const hand0 = g.me('P1').hand.length - 1;
    const r = g.action('P1', { type: 'command', hand: i });
    ok(r.ok, '魔女之夜应当可用');
    ok(g.me('P1').field.filter(Boolean).length === 0 && g.me('P2').field.filter(Boolean).length === 0, '双方场上应清空');
    ok(g.me('P1').hand.length === hand0 + 3, '全场被清掉 3 个单位，双方各应抽 3 张，实际手牌 ' + g.me('P1').hand.length);
  }

  console.log('— 碎裂 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0);
    const i = giveHand(g, 'P1', 'c_mad_3');
    g.me('P1').ap = 3;
    const life0 = g.me('P1').life;
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: u.uid } });
    ok(r.ok, '碎裂应当可用');
    ok(g.me('P2').life === 9, '敌方空场时立即攻击玩家，应扣 1 血，实际 ' + g.me('P2').life);
    ok(u.doomed && u.noUpgradeTurn === g.turn, '应标记回合结束阵亡与无法升变');
    ok(g.me('P1').life === life0 + 1, '应回复等于印刷等级（1）的生命');
    g.action('P1', { type: 'endTurn' });
    ok(g.me('P1').field.filter(Boolean).length === 0, '回合结束应阵亡');
  }

  console.log('— 学院孤岛：第 2 张指令加成 —');
  {
    const g = fresh();
    const u1 = put(g, 'P1', 'u_yan_1', 0);
    const u2 = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').ap = 9;
    const a = giveHand(g, 'P1', 'c_gak_1');
    ok(g.action('P1', { type: 'command', hand: a, target: { kind: 'unit', uid: u1.uid, side: 'ally' } }).ok, '第 1 张指令应可用');
    const b = giveHand(g, 'P1', 'c_gak_3');
    ok(g.action('P1', { type: 'command', hand: b }).ok, '第 2 张指令应可用');
    ok(u1.atk === 5 + 15 + 60, '第 2 张指令应 +60 攻击（叠加第 1 张学院生活部的 +15），实际 ' + u1.atk);
    ok(u2.atk === 65, '其它单位也应 +60，实际 ' + u2.atk);
  }

  console.log('— 恰好第 2 张指令减费（若狭悠里） —');
  {
    // 1 张若狭悠里：恰好第 2 张 -1，第 1 张与第 3 张不减
    const g = fresh();
    const ur = put(g, 'P1', 'u_gak_4', 0);
    const tgt = { kind: 'unit', uid: ur.uid, side: 'ally' };
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: tgt }).ok, '第 1 张指令应可用');
    ok(g.me('P1').ap === 8, '第 1 张指令不减费（扣 1），实际剩 ' + g.me('P1').ap);
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: tgt }).ok, '第 2 张指令应可用');
    ok(g.me('P1').ap === 8, '第 2 张指令 -1 后 1 费变 0，实际剩 ' + g.me('P1').ap);
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: tgt }).ok, '第 3 张指令应可用');
    ok(g.me('P1').ap === 7, '第 3 张指令不再减费（扣 1），实际剩 ' + g.me('P1').ap);
  }
  {
    // 2 张若狭悠里：第 2 张 -2，最低 0
    const g = fresh();
    const ur = put(g, 'P1', 'u_gak_4', 0);
    put(g, 'P1', 'u_gak_4', 1);
    const tgt = { kind: 'unit', uid: ur.uid, side: 'ally' };
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: tgt }).ok, '第 1 张指令应可用');
    ok(g.me('P1').ap === 8, '第 1 张指令不减费（扣 1），实际剩 ' + g.me('P1').ap);
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_3') }).ok, '第 2 张指令应可用');
    ok(g.me('P1').ap === 7, '2 张若狭悠里让第 2 张 3 费指令 -2（扣 1），实际剩 ' + g.me('P1').ap);
    const g2 = fresh();
    const ur2 = put(g2, 'P1', 'u_gak_4', 0);
    put(g2, 'P1', 'u_gak_4', 1);
    const tgt2 = { kind: 'unit', uid: ur2.uid, side: 'ally' };
    g2.me('P1').ap = 9;
    g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'c_gak_1'), target: tgt2 });
    const ap1 = g2.me('P1').ap;
    ok(g2.action('P1', { type: 'command', hand: giveHand(g2, 'P1', 'c_gak_1'), target: tgt2 }).ok, '第 2 张指令应可用');
    ok(g2.me('P1').ap === ap1, '2 张若狭悠里时第 2 张 1 费指令减到 0，不扣行动点，实际剩 ' + g2.me('P1').ap);
  }
  {
    // 慈（衍生物指令）同样享受第 2 张指令减费
    const g = fresh();
    const ur = put(g, 'P1', 'u_gak_4', 0);
    const foeU = put(g, 'P2', 'u_yan_1', 0);
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: ur.uid, side: 'ally' } }).ok, '第 1 张指令应可用');
    const i = giveHand(g, 'P1', 't_gak_ci1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: foeU.uid } });
    ok(r.ok, '第 2 张指令（慈）应可用：' + (r.error || ''));
    ok(g.me('P1').ap === 8, '慈作为第 2 张指令同样 -1（1 费变 0），实际剩 ' + g.me('P1').ap);
  }
  {
    // 若狭悠里离场后减费失效
    const g = fresh();
    const ur = put(g, 'P1', 'u_gak_4', 0);
    const other = put(g, 'P1', 'u_yan_1', 1); // 留一个可选目标：若狭悠里离场后仍能打出学院生活部
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: ur.uid, side: 'ally' } }).ok, '第 1 张指令应可用');
    g.killUnit(ur, true);
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: { kind: 'unit', uid: other.uid, side: 'ally' } }).ok, '第 2 张指令应可用');
    ok(g.me('P1').ap === 7, '若狭悠里离场后第 2 张指令不再减费（扣 1），实际剩 ' + g.me('P1').ap);
  }
  {
    // 快照 / 回放一致：cmdDiscount 计数随快照序列化，恢复后减费口径不变
    const g = fresh();
    const ur = put(g, 'P1', 'u_gak_4', 0);
    const tgt = { kind: 'unit', uid: ur.uid, side: 'ally' };
    g.me('P1').ap = 9;
    const snap = g.snapshot();
    g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: tgt });
    g.restore(snap);
    ok(g.me('P1').field[0].cmdDiscount === 1, '快照恢复后 cmdDiscount 计数仍为 1，实际 ' + g.me('P1').field[0].cmdDiscount);
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: tgt }).ok, '恢复后第 1 张指令应可用');
    const apAfter = g.me('P1').ap;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_gak_1'), target: tgt }).ok, '恢复后第 2 张指令应可用');
    ok(g.me('P1').ap === apAfter, '快照恢复后第 2 张指令仍按 -1 减费（1 费变 0），实际剩 ' + g.me('P1').ap);
  }
  {
    // cmdIndexEq：仅恰好第 2 张指令满足条件
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0); // 5/5
    const eff = { op: 'buff', atk: 5, target: 'allAllies', cond: { cmdIndexEq: 2 } };
    g.applyEffect('P1', u, eff, { cmdIndex: 1 });
    ok(u.atk === 5, '第 1 张指令不满足 cmdIndexEq: 2，实际 atk=' + u.atk);
    g.applyEffect('P1', u, eff, { cmdIndex: 2 });
    ok(u.atk === 10, '恰好第 2 张指令满足 cmdIndexEq: 2，实际 atk=' + u.atk);
    g.applyEffect('P1', u, eff, { cmdIndex: 3 });
    ok(u.atk === 10, '第 3 张指令不满足 cmdIndexEq: 2，实际 atk=' + u.atk);
    g.applyEffect('P1', u, eff, {});
    ok(u.atk === 10, '非指令结算（无 cmdIndex）不满足 cmdIndexEq: 2，实际 atk=' + u.atk);
  }
  {
    // allAlliesWithDevices：己方部署槽全部单位 + 己方装置
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0); // 5/5
    const dev = g.makeUnit('x_gqux_11', 'P1');
    g.me('P1').devices.push(dev);
    g.recalcAll();
    const devAtk = dev.atk;
    const tt = g.resolveTargets('P1', u, 'allAlliesWithDevices', {}, {});
    ok(tt.units.includes(u) && tt.units.includes(dev), 'allAlliesWithDevices 应含己方部署槽单位与己方装置');
    g.applyEffect('P1', u, { op: 'buff', atk: 5, target: 'allAlliesWithDevices' }, {});
    ok(u.atk === 10 && dev.atk === devAtk + 5, 'allAlliesWithDevices 的增益应同时落到单位与装置，实际 单位 ' + u.atk + ' 装置 ' + dev.atk);
  }

  console.log('— 霸王色：无 Ⅳ 级前置，Ⅴ 在场减 1 费 —');
  {
    const g = fresh();
    g.me('P1').ap = 9;
    const i1 = giveHand(g, 'P1', 'c_op_3');
    const r1 = g.action('P1', { type: 'command', hand: i1 });
    ok(r1.ok, '没有 Ⅳ 级单位时也能用霸王色：' + (r1.error || ''));
    ok(g.me('P1').ap === 6, '无 Ⅴ 时扣 3 点，实际剩 ' + g.me('P1').ap);
    put(g, 'P1', 'u_op_5', 0); // 己方四皇 Ⅴ
    g.me('P1').ap = 9;
    const i2 = giveHand(g, 'P1', 'c_op_3');
    const r2 = g.action('P1', { type: 'command', hand: i2 });
    ok(r2.ok && g.me('P1').ap === 7, '己方 Ⅴ 在场时减 1 费（扣 2），实际剩 ' + g.me('P1').ap);
  }

  console.log('— 免疫敌方指令：可选中、正常扣费，四皇不受影响 —');
  {
    const g = fresh();
    const boss = put(g, 'P2', 'u_op_5', 0); // 四皇
    const i = giveHand(g, 'P1', 'c_yan_1');  // 烈焰弹
    g.me('P1').ap = 6;
    const hp0 = boss.hp;
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: boss.uid } });
    ok(r.ok, '四皇仍可被敌方指令选为目标（指令正常施放）：' + (r.error || ''));
    ok(boss.hp === hp0 && boss.dmg === 0, '四皇不受敌方指令效果影响（不掉血）');
    ok(g.me('P1').ap === 4 && g.me('P1').discard.indexOf('c_yan_1') >= 0, '指令正常扣费并进弃牌区');
  }
  {
    // 断言 1：敌方单目标指令（返回 / 伤害）选四皇均正常施放并扣费，四皇面板与状态不变。
    const g = fresh();
    const boss = put(g, 'P2', 'u_op_5', 0);
    g.me('P1').ap = 9;
    const iBounce = giveHand(g, 'P1', 'c_gak_2'); // 紧急状况应对手册：返回 + 弃牌
    const rB = g.action('P1', { type: 'command', hand: iBounce, target: { kind: 'unit', uid: boss.uid } });
    ok(rB.ok && boss.owner === 'P2' && g.me('P2').field[0] && g.me('P2').field[0].uid === boss.uid,
      '返回指令选四皇应正常施放但四皇留在场上：' + (rB.error || ''));
    const iDestroy = giveHand(g, 'P1', 'c_yuyu_2'); // 毁坏：对 1 个单位 80 伤害（1 费）
    const hp1 = boss.hp;
    const rD = g.action('P1', { type: 'command', hand: iDestroy, target: { kind: 'unit', uid: boss.uid } });
    ok(rD.ok && boss.dmg === 0 && boss.hp === hp1, '伤害指令选四皇应正常施放但四皇不掉血：' + (rD.error || ''));
    ok(g.me('P1').ap === 9 - 2 - 1, '两条指令应正常扣费（2 + 1 点），实际剩 ' + g.me('P1').ap);
  }
  {
    // 断言 2：敌方 clearFieldDraw 清场时四皇留场、不计入抽牌总数；敌方 stunEnemyAll 跳过四皇但眩晕其它敌方单位与装置。
    const g = fresh();
    g.me('P1').hand = [{ cid: 'c_mad_1', uses: 0 }];
    g.me('P2').hand = [];
    g.me('P1').deck = Array(10).fill('u_yan_1');
    g.me('P2').deck = Array(10).fill('u_yan_1');
    g.me('P1').ap = 3;
    put(g, 'P1', 'u_yan_1', 0);
    const boss = put(g, 'P2', 'u_op_5', 0);
    put(g, 'P2', 'u_yan_1', 1);
    const rC = g.action('P1', { type: 'command', hand: 0 });
    ok(rC.ok, '魔女之夜应可用：' + (rC.error || ''));
    ok(!boss.dead && g.me('P2').field[0] && g.me('P2').field[0].uid === boss.uid, '敌方指令清场应跳过四皇，四皇留场');
    ok(g.me('P1').field.every((u) => !u) && !g.me('P2').field[1], '其它单位仍被清场');
    ok(g.me('P1').hand.length === 2 && g.me('P2').hand.length === 2,
      '四皇不计入抽牌总数（清掉 2 张，双方各抽 2），实际 ' + g.me('P1').hand.length + '/' + g.me('P2').hand.length);

    const g2 = fresh();
    put(g2, 'P1', 'u_op_4', 0); // 满足旧霸王色 Ⅳ 级前置（也兼容 06 删除 require）
    const boss2 = put(g2, 'P2', 'u_op_5', 1);
    const small = put(g2, 'P2', 'u_yan_1', 0);
    const dev = g2.makeUnit('x_gqux_11', 'P2');
    g2.me('P2').devices.push(dev);
    g2.recalcAll();
    g2.me('P1').ap = 5;
    const iStun = giveHand(g2, 'P1', 'c_op_3');
    const rS = g2.action('P1', { type: 'command', hand: iStun });
    ok(rS.ok, '霸王色应可用：' + (rS.error || ''));
    ok(!boss2.stunned && small.stunned && dev.stunned,
      'stunEnemyAll 跳过敌方四皇，仍眩晕其它敌方单位与装置，实际 四皇' + boss2.stunned + ' 小兵' + small.stunned + ' 装置' + dev.stunned);
  }
  {
    // 断言 3：己方指令可正常增益己方四皇；敌方单位非指令效果（onDeploy 压制 / 亡计伤害）仍可影响四皇。
    const g = fresh();
    const myBoss = put(g, 'P1', 'u_op_5', 0);
    g.me('P1').ap = 3;
    const i = giveHand(g, 'P1', 'c_sen_1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: myBoss.uid } });
    ok(r.ok && myBoss.atk === 85 && myBoss.hpMax === 90, '己方指令可正常增益己方四皇（80/80 → 85/90），实际 ' + myBoss.atk + '/' + myBoss.hpMax);

    const g2 = fresh();
    const boss2 = put(g2, 'P1', 'u_op_5', 0);
    const enemy = put(g2, 'P2', 'x_gqux_9', 0); // 魔女：部署时压制 1 张敌方单位（单位效果，非指令）
    g2.fire(enemy, 'onDeploy', {});
    ok(boss2.suppress === 1, '敌方单位非指令效果仍可压制四皇，实际压制 ' + boss2.suppress);
    g2.applyEffect('P2', null, DB.cards.u_yan_7.effects.onDeath[0], {});
    ok(boss2.dmg === 10, '敌方单位亡计（非指令伤害）仍可伤害四皇，实际 dmg=' + boss2.dmg);
  }
  {
    // 断言 4：手牌中的四皇不在场，仍可被敌方指令放回牌库底；平泽唯 commandImmune 光环同样免疫敌方指令。
    const g = fresh();
    g.me('P2').hand = [{ cid: 'u_op_5', uses: 0 }];
    g.me('P2').deck = ['u_yan_1'];
    g.me('P1').ap = 3;
    const i = giveHand(g, 'P1', 'c_op_1');
    const r = g.action('P1', { type: 'command', hand: i, skipTarget: true });
    ok(r.ok && g.me('P2').hand.length === 0 && g.me('P2').deck[0] === 'u_op_5',
      '手牌中的四皇不在场，仍可被敌方指令放回牌库底：' + (r.error || ''));

    const g2 = fresh();
    put(g2, 'P2', 'x_keion_4', 0); // Ⅲ
    put(g2, 'P2', 'x_keion_5', 1); // Ⅳ
    const wei = put(g2, 'P2', 'x_keion_7', 2); // 平泽唯：≥3 张己方不受敌方指令影响
    ok(g2.me('P2').field.filter(Boolean).every((u) => u.kw.immuneCmd), '平泽唯光环应使己方全体带 immuneCmd');
    g2.me('P1').ap = 3;
    const i2 = giveHand(g2, 'P1', 'c_yan_1');
    const hp0 = wei.hp;
    const r2 = g2.action('P1', { type: 'command', hand: i2, target: { kind: 'unit', uid: wei.uid } });
    ok(r2.ok && wei.dmg === 0 && wei.hp === hp0, '平泽唯光环的 immuneCmd 同样免疫敌方指令效果：' + (r2.error || ''));
  }

  console.log('— 贝斯笑话：Ⅱ 级攻击免费（仅施放方，施放方/当前等级/升变等边界见 part9） —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_mad_2', 0);  // 沙耶香 Ⅱ
    const foe = put(g, 'P2', 'u_yan_1', 0);
    const i = giveHand(g, 'P1', 'c_boc_2');
    ok(g.action('P1', { type: 'command', hand: i }).ok, '贝斯笑话应当可用');
    g.me('P1').ap = 0;
    const r = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '0 行动点也应能攻击');
    // 旧断言只验证施放方自己 0 费攻击；新规则把「全局布尔」改为「记录施放方」，
    // 因此在这里再钉住对手视图为假，避免以后回退成双方都免费。
    ok(g.view('P1').freeLevel2 === true && g.view('P2').freeLevel2 === false,
      '贝斯笑话只对施放方生效：P1 视图为真、P2 视图为假');
  }

  console.log('— 进入弃牌区触发（晓美焰） —');
  {
    const g = fresh();
    const yan = put(g, 'P1', 'u_mad_5', 0); // 晓美焰 Ⅳ 40/40
    const other = put(g, 'P1', 'u_mad_4', 1); // 巴麻美 Ⅲ
    const i = giveHand(g, 'P1', 'u_mad_6');  // 鹿目圆 Ⅴ，用一张 Ⅳ 升变
    g.me('P1').ap = 3;
    other.equip = [{ cid: 'u_op_1', atk: 15, hp: 15 }];
    const r = g.action('P1', { type: 'upgrade', hand: i, materials: [yan.uid] });
    ok(r.ok, '一张 Ⅳ 应能升变 Ⅴ');
    const mad = g.me('P1').field[0];
    ok(mad && mad.cardId === 'u_mad_6', '新单位应为鹿目圆');
    ok(mad.atk === 65 && mad.hpMax === 65, '晓美焰进弃牌区后，新升变的鹿目圆应吃到 +5/+5（65/65），实际 ' + mad.atk + '/' + mad.hpMax);
    ok(other.atk === 65 && other.hpMax === 45, 'Ⅲ 级巴麻美不应被 +5/+5（仍为 50+15/30+15），实际 ' + other.atk + '/' + other.hpMax);
  }

  console.log('— 鹿目圆光环：Ⅱ 级及以上阵亡进弃牌区 —');
  {
    const g = fresh();
    put(g, 'P1', 'u_mad_6', 0); // 鹿目圆
    const three = put(g, 'P1', 'u_mad_4', 1); // 巴麻美 Ⅲ
    g.killUnit(three, true);
    ok(g.me('P1').discard.indexOf('u_mad_4') >= 0, 'Ⅲ 级单位阵亡应进弃牌区');
    ok(g.me('P1').grave.indexOf('u_mad_4') < 0, '不应进阵亡区');
  }

  console.log('— 王下七武海：固有（手动、每回合 1 次、1 行动点） —');
  {
    // 回合开始不再自动扣行动点 / 加耐久 / 抽牌
    const g = fresh();
    const u = put(g, 'P1', 'u_op_3', 0);
    g.me('P1').hand = [];
    g.me('P1').ap = 0;
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.endTurn('P1');
    g.endTurn('P2');
    ok(g.active === 'P1', '应回到 P1 回合');
    ok(g.me('P1').ap === 3, '回合开始不应被固有自动扣行动点，实际 ' + g.me('P1').ap);
    ok(u.dur === 2, '回合开始只应自然衰减 1 点耐久（不再自动回复），实际 ' + u.dur);
    ok(g.me('P1').hand.length === 2, '回合开始只抽 2 张，不应多抽固有那 1 张，实际 ' + g.me('P1').hand.length);
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_op_3', 0);
    u.dur = 1;
    g.me('P1').ap = 3;
    const handBefore = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'inherent', uid: u.uid });
    ok(r.ok, '王下七武海应能手动发动固有：' + (r.error || ''));
    ok(g.me('P1').ap === 2, '发动固有应消耗 1 点行动点，实际剩 ' + g.me('P1').ap);
    ok(u.dur === 2, '自身耐久应 +1（1→2），实际 ' + u.dur);
    ok(g.me('P1').hand.length === handBefore + 1, '应抽 1 张牌');
    ok(u.inherentUsed === true, '应标记本回合已发动');
    ok(g.view('P1').me.field[0].inherentUsed === true, '视图应暴露已发动状态');
    const r2 = g.action('P1', { type: 'inherent', uid: u.uid });
    ok(!r2.ok, '同一张卡每回合只能发动一次');
    const uAfter = g.me('P1').field[0];
    ok(g.me('P1').ap === 2 && uAfter.dur === 2 && g.me('P1').hand.length === handBefore + 1, '第二次失败不应再改状态');
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_op_3', 0);
    g.me('P1').ap = 3;
    ok(g.action('P1', { type: 'inherent', uid: u.uid }).ok, '先发动一次');
    u.dur = 3;
    g.me('P1').ap = 0;
    g.endTurn('P1');
    g.endTurn('P2');
    ok(g.active === 'P1' && u.inherentUsed === false, '下个己方回合应重置固有次数');
    g.me('P1').ap = 3;
    ok(g.action('P1', { type: 'inherent', uid: u.uid }).ok, '下回合应能再次发动固有');
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_op_3', 0);
    g.me('P1').ap = 0;
    const handBefore = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'inherent', uid: u.uid });
    ok(!r.ok, '行动点不足时不能发动固有');
    const uAfter = g.me('P1').field[0];
    ok(g.me('P1').ap === 0 && uAfter.dur === 3 && g.me('P1').hand.length === handBefore && uAfter.inherentUsed === false, '失败不应扣行动点/耐久/手牌/次数');
  }
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_op_3', 0);
    u.stunned = true;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'inherent', uid: u.uid });
    ok(!r.ok, '眩晕单位不能发动固有');
    const uAfter = g.me('P1').field[0];
    ok(g.me('P1').ap === 3 && uAfter.inherentUsed === false, '眩晕被拒也不应扣行动点');
    uAfter.stunned = false;
    uAfter.sick = true;
    uAfter.attacksLeft = 0;
    uAfter.tapped = true;
    uAfter.suppress = 1;
    const okR = g.action('P1', { type: 'inherent', uid: uAfter.uid });
    ok(okR.ok, '部署当回合 / 已行动 / 被压制时都应可发动固有：' + (okR.error || ''));
  }
  {
    const g = fresh();
    const mine = put(g, 'P1', 'u_op_3', 0);
    const foe = put(g, 'P2', 'u_op_3', 0);
    const plain = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').ap = 3;
    ok(!g.action('P2', { type: 'inherent', uid: foe.uid }).ok, '不是自己的回合不能发动固有');
    ok(!g.action('P1', { type: 'inherent', uid: foe.uid }).ok, '不能发动对手单位的固有');
    ok(!g.action('P1', { type: 'inherent', uid: plain.uid }).ok, '没有固有的单位不能发动固有');
    const mineAfter = g.me('P1').field[0];
    ok(mineAfter && mineAfter.uid === mine.uid && mineAfter.inherentUsed === false && g.me('P1').ap === 3, '这些失败都应保持状态不变');
  }
  {
    const g = fresh();
    const a = put(g, 'P1', 'u_op_3', 0);
    const b = put(g, 'P1', 'u_op_3', 1);
    g.me('P1').ap = 3;
    ok(g.action('P1', { type: 'inherent', uid: a.uid }).ok, '第 1 张七武海应可发动');
    ok(g.action('P1', { type: 'inherent', uid: b.uid }).ok, '第 2 张七武海也应可发动');
    ok(g.me('P1').ap === 1, '两张各消耗 1 点，实际剩 ' + g.me('P1').ap);
  }

  console.log('— 防御对一切伤害生效 —');
  {
    // 指令伤害：防御 10 的单位受 25 点指令伤害只掉 15
    const g = fresh();
    const u = put(g, 'P2', 'u_sen_3', 0); // 5/20，牌面防御 5
    u.kw.defense = 10;
    put(g, 'P2', 'u_yan_1', 1); // 多一个单位，避免“慈”的唯一单位加成抬到 50
    g.recalcAll();
    g.me('P1').ap = 9;
    const i = giveHand(g, 'P1', 't_gak_ci1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: u.uid } });
    ok(r.ok, '慈应能对敌方单位使用：' + (r.error || ''));
    ok(u.dmg === 15 && u.hp === 5, '防御 10 让 25 点指令伤害只掉 15（血量 20→5），实际 dmg=' + u.dmg + ' hp=' + u.hp);
  }
  {
    // 伤害不大于防御时掉 0 且不阵亡
    const g = fresh();
    const u = put(g, 'P2', 'u_sen_3', 0);
    u.kw.defense = 10;
    g.recalcAll();
    g.applyEffect('P1', null, { op: 'damage', value: 10, target: 'chosen' }, { chosenUnit: u, command: true });
    g.sweepDead();
    ok(u.dmg === 0 && u.hp === 20 && !u.dead,
      '10 点伤害被防御 10 完全抵消且不阵亡，实际 dmg=' + u.dmg + ' hp=' + u.hp + ' dead=' + !!u.dead);
  }
  {
    // 光环防御与装备防御同样生效
    const g = fresh();
    const ur = put(g, 'P1', 'u_gak_4', 0);   // 若狭悠里：自身每有 1 张相邻己方单位 +15 防御
    const mate = put(g, 'P1', 'u_yan_1', 1); // 焰苗 5/5，无光环，与若狭悠里相邻
    ok(ur.defBonus === 15 && mate.defBonus === 0,
      '若狭悠里自身相邻 1 张应 +15 防御且相邻单位不加防御，实际 ' + ur.defBonus + ' / ' + mate.defBonus);
    g.applyEffect('P2', null, { op: 'damage', value: 25, target: 'chosen' }, { chosenUnit: ur, command: true });
    ok(ur.dmg === 10 && ur.hp === 40, '光环防御 15 让 25 点指令伤害只掉 10（50→40），实际 dmg=' + ur.dmg + ' hp=' + ur.hp);

    const g2 = fresh();
    const host = put(g2, 'P2', 'u_yan_1', 0); // 5/5，本身没有防御
    host.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, defense: 10, owner: 'P2' }];
    g2.recalcAll();
    ok(host.equipDefBonus === 10, '装备应给 +10 防御，实际 ' + host.equipDefBonus);
    g2.applyEffect('P1', null, { op: 'damage', value: 25, target: 'chosen' }, { chosenUnit: host, command: true });
    ok(host.dmg === 15, '装备防御 10 让 25 点指令伤害只掉 15，实际 ' + host.dmg);
  }
  {
    // 反击伤害被防御扣减；攻击伤害仍按防御扣减（回归不变）
    const g = fresh();
    const atk = put(g, 'P1', 'u_sen_3', 0); // 5/20，防御 5
    atk.kw.defense = 10;
    const def = put(g, 'P2', 'x_kessoku_2', 0); // 小智 15/15，反击 10
    g.recalcAll();
    const r = g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: def.uid } });
    ok(r.ok, '攻击应成功：' + (r.error || ''));
    ok(def.dmg === 5, '攻击 5 点打在无防御的防守方身上应全额掉 5，实际 ' + def.dmg);
    ok(atk.dmg === 0 && atk.hp === 20, '反击 10 被攻击者的防御 10 完全抵消，实际 dmg=' + atk.dmg + ' hp=' + atk.hp);
  }
};
