'use strict';

/** 规则断言（下）：阵亡区 / 除外 / 衍生物 / 免疫 / 固有 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand } = t;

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

  console.log('— 除外并返回（结城友奈） —');
  {
    const g = fresh();
    const y = put(g, 'P1', 'u_yuyu_5', 0); // Ⅴ 60/60
    const enemy = put(g, 'P2', 'u_yan_1', 1);
    g.fire(y, 'onDeploy', {});
    ok(g.me('P2').field.filter(Boolean).length === 0, '敌方单位应被除外');
    ok(g.returns.length === 1, '应有一条返回记录');
    g.action('P1', { type: 'endTurn' }); // 轮到 P2
    ok(g.me('P2').field.filter(Boolean).length === 1, '敌方单位应在其回合开始时返回');
  }

  console.log('— 衍生物“慈” —');
  {
    const g = fresh();
    const y = put(g, 'P1', 'u_gak_5', 0); // 丈枪由纪
    g.fire(y, 'onDeploy', {});
    const has = g.me('P1').hand.some((c) => c.cid === 't_gak_ci');
    ok(has, '部署由纪应拿到 1 张“慈”');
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
    ok(g.action('P1', { type: 'command', hand: a }).ok, '第 1 张指令应可用');
    const b = giveHand(g, 'P1', 'c_gak_3');
    ok(g.action('P1', { type: 'command', hand: b }).ok, '第 2 张指令应可用');
    ok(u1.atk === 5 + 60, '第 2 张指令应 +60 攻击，实际 ' + u1.atk);
    ok(u2.atk === 65, '其它单位也应 +60，实际 ' + u2.atk);
  }

  console.log('— 霸王色：需要 Ⅳ 级在场 —');
  {
    const g = fresh();
    g.me('P1').ap = 9;
    const i1 = giveHand(g, 'P1', 'c_op_3');
    const r1 = g.action('P1', { type: 'command', hand: i1 });
    ok(!r1.ok, '没有 Ⅳ 级单位时不能用霸王色');
    const big = put(g, 'P1', 'u_op_4', 0); // 皇副 Ⅳ
    g.me('P1').ap = 9;
    const i2 = giveHand(g, 'P1', 'c_op_3');
    const r2 = g.action('P1', { type: 'command', hand: i2 });
    ok(r2.ok, '有 Ⅳ 级单位后应当可用');
    ok(big.level === 4, '测试用单位等级应为 4');
  }

  console.log('— 免疫敌方指令 —');
  {
    const g = fresh();
    const boss = put(g, 'P2', 'u_op_5', 0); // 四皇
    const i = giveHand(g, 'P1', 'c_yan_1');  // 烈焰弹
    g.me('P1').ap = 6;
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: boss.uid } });
    ok(!r.ok, '四皇不受敌方指令影响，应被拒绝');
  }

  console.log('— 贝斯笑话：Ⅱ 级攻击免费 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_mad_2', 0);  // 沙耶香 Ⅱ
    const foe = put(g, 'P2', 'u_yan_1', 0);
    const i = giveHand(g, 'P1', 'c_boc_2');
    ok(g.action('P1', { type: 'command', hand: i }).ok, '贝斯笑话应当可用');
    g.me('P1').ap = 0;
    const r = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '0 行动点也应能攻击');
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
};
