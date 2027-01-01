'use strict';
/**
 * 规则断言（三）：魔法少女小圆重做 + 通用触发词 / 回合顺序 / 永久效果
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;

  function endTwoTurns(g, pid) {
    // 让 pid 的回合开始：PID 结束 -> 对手结束 -> PID 回合开始
    const other = pid === 'P1' ? 'P2' : 'P1';
    g.action(pid, { type: 'endTurn' });
    g.action(other, { type: 'endTurn' });
  }

  console.log('— 丘比：进入阵亡区时（任何区域） —');
  {
    const g = fresh();
    const q = put(g, 'P1', 'u_mad_1', 0);
    const hand0 = g.me('P1').hand.length;
    const life0 = g.me('P1').life;
    g.killUnit(q, true);
    ok(g.me('P1').hand.length === hand0 + 1, '场上阵亡进阵亡区应抽 1');
    ok(g.me('P1').life === life0 + 1, '场上阵亡进阵亡区应生命 +1');
    ok(g.me('P1').grave.indexOf('u_mad_1') >= 0, '应进入阵亡区');
  }
  {
    // 从手牌被奇迹与魔法放入墓地：触发「进入阵亡区时」
    const g = fresh();
    g.me('P1').hand = [{ cid: 'u_mad_1', uses: 0 }, { cid: 'c_mad_2', uses: 0 }];
    g.me('P1').deck = [];
    g.me('P1').discard = [];
    g.me('P1').life = 5;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 1 });
    ok(r.ok, '手牌为空也能发动奇迹与魔法：' + (r.error || ''));
    ok(g.me('P1').life === 6, '丘比从手牌进墓地应触发抽 1 生命 +1，实际 ' + g.me('P1').life);
    ok(g.me('P1').hand.some((c) => c.cid === 'u_mad_1'), '墓地选中的丘比应加入手牌');
  }
  {
    // 升变材料进弃牌区不触发丘比
    const g = fresh();
    const q = put(g, 'P1', 'u_mad_1', 0);
    const i = giveHand(g, 'P1', 'u_mad_2');
    g.me('P1').hand = [{ cid: 'u_mad_2', uses: 0 }];
    g.me('P1').life = 5;
    const hand0 = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'upgrade', hand: 0, materials: [q.uid] });
    ok(r.ok, '丘比可作为升变材料：' + (r.error || ''));
    ok(g.me('P1').life === 5 && g.me('P1').hand.length === 0, '进弃牌区不触发丘比（不抽不回血）');
    ok(g.me('P1').discard.indexOf('u_mad_1') >= 0, '材料应进弃牌区');
  }

  console.log('— 美树沙耶香：回合开始顺序 / 修复选择 / 否则 —');
  {
    // 回合开始顺序：抽牌 -> 耐久 -1 -> 回合开始时效果
    const g = fresh();
    const s = put(g, 'P1', 'u_mad_2', 0);
    s.dur = 1; // 耐久 -1 后离场
    g.me('P1').hand = [];
    g.me('P1').deck = [];
    g.me('P1').discard = ['u_yan_1']; // 抽牌时洗回并只抽到 1 张
    g.me('P1').life = 5;
    endTwoTurns(g, 'P1');
    ok(g.me('P1').hand.length === 1, '抽牌先于耐久 -1：只抽到洗回前弃牌区的 1 张，实际 ' + g.me('P1').hand.length);
    ok(g.me('P1').field.filter(Boolean).length === 0, '耐久归零应离场');
    ok(g.me('P1').life === 5, '沙耶香在耐久步骤离场，不应触发回合开始时效果');
    ok(g.me('P1').discard.indexOf('u_mad_2') >= 0, '离场单位应进弃牌区');
  }
  {
    // 交互：可选任意场上单位（含敌方），也可跳过
    const g = fresh({ interactive: true });
    put(g, 'P1', 'u_mad_2', 0);
    const ally = put(g, 'P1', 'u_mad_1', 1);
    const foeU = put(g, 'P2', 'u_mad_1', 0);
    ally.dmg = 5; ally.hp = ally.hpMax - 5;
    foeU.dmg = 8; foeU.hp = foeU.hpMax - 8;
    g.me('P1').field.forEach((u) => { if (u) u.dur = 99; });
    g.me('P2').field.forEach((u) => { if (u) u.dur = 99; });
    g.me('P1').hand = [];
    g.me('P1').deck = [];
    g.me('P1').life = 5;
    endTwoTurns(g, 'P1');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'repairPick', '沙耶香应挂起修复选择');
    const r = g.action('P1', { type: 'repairPick', uid: foeU.uid });
    ok(r.ok, '应能修复敌方场上单位：' + (r.error || ''));
    ok(foeU.dmg === 0 && foeU.hp === foeU.hpMax, '敌方单位应被修复回满');
    ok(g.me('P1').life === 5, '执行了修复不应生命 +1');
  }
  {
    // 选择满血目标：仍走「已选择修复」分支（不获得生命 +1），但不触发修复联动也不记修复日志
    const g = fresh({ interactive: true });
    put(g, 'P1', 'u_mad_2', 0);
    const full = put(g, 'P1', 'x_anohana_4', 1); // 鹤见知利子：己方单位修复时 +20/+20
    g.me('P1').field.forEach((u) => { if (u) u.dur = 99; });
    g.me('P2').field.forEach((u) => { if (u) u.dur = 99; });
    g.me('P1').hand = []; g.me('P1').deck = []; g.me('P1').life = 5;
    endTwoTurns(g, 'P1');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'repairPick', '沙耶香应挂起修复选择');
    const logs0 = g.logs.length;
    const r = g.action('P1', { type: 'repairPick', uid: full.uid });
    ok(r.ok, '选择满血目标应视为已选择修复：' + (r.error || ''));
    ok(g.me('P1').life === 5 && full.atkMod === 0 && full.hpMod === 0,
      '满血目标不获得生命 +1 也不触发修复联动，实际 life ' + g.me('P1').life + ' atkMod ' + full.atkMod);
    ok(g.logs.length === logs0 + 1, '满血目标只应记一条“选择修复”，实际新增 ' + (g.logs.length - logs0) + ' 条');
  }
  {
    // 交互：跳过 -> 生命 +1；两张沙耶香各自单独结算
    const g = fresh({ interactive: true });
    put(g, 'P1', 'u_mad_2', 0);
    put(g, 'P1', 'u_mad_2', 1);
    g.me('P1').field.forEach((u) => { if (u) u.dur = 99; });
    g.me('P1').hand = [];
    g.me('P1').deck = [];
    g.me('P1').life = 5;
    endTwoTurns(g, 'P1');
    ok(g.me('P1').pending.length === 2, '两张沙耶香应各挂起一个选择，实际 ' + g.me('P1').pending.length);
    ok(g.action('P1', { type: 'repairPick', skip: true }).ok, '第一次应能跳过');
    ok(g.me('P1').life === 6, '跳过修复应生命 +1');
    ok(g.action('P1', { type: 'repairPick', skip: true }).ok, '第二次应能跳过');
    ok(g.me('P1').life === 7 && g.me('P1').pending.length === 0, '两张各自结算共 +2 生命');
  }
  {
    // 自动模式：无伤 -> 生命 +1
    const g = fresh();
    put(g, 'P1', 'u_mad_2', 0);
    g.me('P1').field.forEach((u) => { if (u) u.dur = 99; });
    g.me('P1').hand = [];
    g.me('P1').deck = [];
    g.me('P1').life = 5;
    endTwoTurns(g, 'P1');
    ok(g.me('P1').life === 6, '没有受伤目标自动跳过应生命 +1，实际 ' + g.me('P1').life);
  }

  console.log('— 佐仓杏子：升变时 = 因升变进入弃牌区时 —');
  {
    // 她作为新单位升变登场不触发；别的单位升变也不触发她
    const g = fresh();
    const one = put(g, 'P1', 'u_yan_1', 0);
    const xz = put(g, 'P1', 'u_mad_3', 1); // 场上的杏子
    g.me('P1').hand = [{ cid: 'u_mad_3', uses: 0 }, { cid: 'u_mad_4', uses: 0 }, { cid: 'u_mad_2', uses: 0 }];
    g.me('P1').ap = 5;
    const r1 = g.action('P1', { type: 'upgrade', hand: 0, materials: [one.uid] }); // Ⅰ -> 杏子（新单位登场）
    ok(r1.ok, '杏子作为新单位升变登场应成功：' + (r1.error || ''));
    ok(g.me('P1').hand.length === 2, '杏子作为新单位登场不触发弃牌');
    // 再让别的单位升变（Ⅰ -> Ⅱ），场上的杏子不触发
    const g2 = fresh();
    const m = put(g2, 'P1', 'u_yan_1', 0);
    put(g2, 'P1', 'u_mad_3', 1);
    g2.me('P1').hand = [{ cid: 'u_mad_2', uses: 0 }, { cid: 'u_mad_4', uses: 0 }];
    g2.me('P1').ap = 5;
    const r2 = g2.action('P1', { type: 'upgrade', hand: 0, materials: [m.uid] });
    ok(r2.ok, '别的单位升变应成功：' + (r2.error || ''));
    ok(g2.me('P1').hand.length === 1, '场上杏子不应被别的单位升变触发');
  }
  {
    // 弃掉的牌进入弃牌区触发的效果会连发（弃晓美焰）
    const g = fresh({ interactive: true });
    const mat = put(g, 'P1', 'u_mad_3', 0); // 作为材料的杏子
    const host = put(g, 'P1', 'u_mad_6', 1); // 鹿目圆（Ⅴ）场上用于验证 +5
    const up = giveHand(g, 'P1', 'u_mad_4'); // Ⅲ 升级目标
    g.me('P1').hand = [{ cid: 'u_mad_4', uses: 0 }, { cid: 'u_mad_5', uses: 0 }];
    g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok, '升变应成功：' + (r.error || ''));
    ok(g.me('P1').pending[0] && g.me('P1').pending[0].filter, '杏子应挂起筛选弃牌');
    // 手牌只剩晓美焰（合法）
    const pick = g.action('P1', { type: 'discardPick', cards: [0] });
    ok(pick.ok, '弃掉晓美焰应合法：' + (pick.error || ''));
    ok(g.me('P1').discard.indexOf('u_mad_5') >= 0, '晓美焰应进弃牌区');
    ok(g.me('P1').field[1].atk === 65 && g.me('P1').field[1].hpMax === 65,
      '弃晓美焰应触发其 +5/+5，鹿目圆 60→65，实际 ' + g.me('P1').field[1].atk);
  }

  console.log('— 巴麻美：可攻击 2 次 + 立即攻击额外触发 1 次 —');
  {
    ok(CARDS.u_mad_4.level === 3 && CARDS.u_mad_4.atk === 50 && CARDS.u_mad_4.hp === 30, '巴麻美应为 Ⅲ 50/30');
    ok(CARDS.u_mad_4.kw && CARDS.u_mad_4.kw.double && CARDS.u_mad_4.kw.immediateExtra, '应有连击与立即攻击额外触发');
  }
  {
    // 本回合正常攻击 2 次后，再碎裂 -> 立即攻击 2 次（每次选目标），共 4 次
    const g = fresh({ interactive: true });
    const b = put(g, 'P1', 'u_mad_4', 0);
    const foe1 = put(g, 'P2', 'u_yan_1', 0); foe1.baseHp = 500; foe1.hpMax = 500; foe1.hp = 500; foe1.dur = 99;
    const foe2 = put(g, 'P2', 'u_mad_1', 1); foe2.baseHp = 500; foe2.hpMax = 500; foe2.hp = 500; foe2.dur = 99;
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }];
    g.me('P1').ap = 10;
    const a1 = g.action('P1', { type: 'attack', uid: b.uid, target: { kind: 'unit', uid: foe1.uid } });
    const a2 = g.action('P1', { type: 'attack', uid: b.uid, target: { kind: 'unit', uid: foe1.uid } });
    ok(a1.ok && a2.ok, '巴麻美应能正常攻击 2 次');
    ok(b.attacksLeft === 0, '正常攻击 2 次后次数耗尽');
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: b.uid } });
    ok(r.ok && g.me('P1').pending[0] && g.me('P1').pending[0].remaining === 2, '碎裂应触发 2 次立即攻击');
    const p1 = g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: foe2.uid } });
    ok(p1.ok && g.me('P1').pending[0].remaining === 1, '第一次立即攻击后剩 1 次');
    const p2 = g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: foe2.uid } });
    ok(p2.ok && g.me('P1').pending.length === 0, '第二次后结束');
    ok(foe1.hp === 500 - 100 && foe2.hp === 500 - 100, '正常 2 次 + 立即 2 次 = 共 4 次攻击，各 100 伤害');
    ok(b.attacksLeft === 0, '立即攻击不改变正常剩余次数');
  }
  {
    // 旧版第二击 +5 已移除；纯碎裂非交互 AP/次数不变
    const g = fresh();
    const b = put(g, 'P1', 'u_mad_4', 0);
    const foe = put(g, 'P2', 'u_yan_1', 0); foe.baseHp = 500; foe.hpMax = 500; foe.hp = 500; foe.dur = 99;
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: b.uid } });
    ok(r.ok, '碎裂应可用');
    ok(foe.hp === 400, '巴麻美立即攻击两次共 100 伤害（无额外 +5），实际伤害 ' + (500 - foe.hp));
    ok(b.attacksLeft === 2 && g.me('P1').ap === 2, '立即攻击不耗 AP 与攻击次数');
    ok(g.me('P1').life === 13, '碎裂按印刷等级Ⅲ回复 3 生命');
  }

  console.log('— 晓美焰：全区域永久 +5+5 / 然后若 —');
  {
    const g = fresh();
    const y = put(g, 'P1', 'u_mad_5', 0);
    const mad = put(g, 'P1', 'u_mad_6', 1);
    const b = put(g, 'P1', 'u_mad_4', 2);
    g.me('P1').ap = 0;
    g.toDiscard('P1', y.cardId, '测试'); // 触发 onDiscard；随后移除场上原实例
    g.me('P1').field[0] = null; y.dead = true; g.recalcAll();
    ok(mad.atk === 65 && mad.hpMax === 65, '场上Ⅴ级鹿目圆应 65/65，实际 ' + mad.atk + '/' + mad.hpMax);
    ok(b.atk === 50, 'Ⅲ级巴麻美不应被加成');
    ok(g.permBonus('P1', 'u_mad_4').atk === 0, '印刷等级 Ⅲ 不命中 ≥Ⅳ');
    ok(g.permBonus('P1', 'u_mad_5').atk === 5, '印刷等级 Ⅳ 命中（含晓美焰自身）');
    ok(g.makeUnit('u_mad_6', 'P1').atk === 65, '新从手牌/牌库上场的鹿目圆也带着 +5');
  }
  {
    // 然后若：+5 之后检查当前面板攻击力；110→115? 用预置永久 55 使 60+55+5=120
    const g = fresh();
    const y = put(g, 'P1', 'u_mad_5', 0);
    g.addPermRule('P1', { mode: 'levelAtLeast', level: 4, atk: 55, hp: 0 });
    g.me('P1').hand = [{ cid: 'u_mad_6', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'upgrade', hand: 0, materials: [y.uid] });
    ok(r.ok, '升变鹿目圆应成功：' + (r.error || ''));
    const mad = g.me('P1').field[0];
    ok(mad && mad.cardId === 'u_mad_6' && mad.atk === 120, '鹿目圆当前攻击力应为 120，实际 ' + (mad && mad.atk));
    ok(g.me('P1').hand.length === 4, '达标后应抽 4 张，实际 ' + g.me('P1').hand.length);
  }
  {
    // 当前面板攻击力含临时加成；+5 后刚好 115→120 抽 4
    const g = fresh();
    const y = put(g, 'P1', 'u_mad_5', 0);
    const mad = put(g, 'P1', 'u_mad_6', 1); // Ⅴ 60
    g.me('P1').hand = [];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.buffTempOn(mad, 55, 0, 1); // 60+55=115
    g.toDiscard('P1', y.cardId, '测试'); // +5 -> 120，刚好达标
    g.me('P1').field[0] = null; y.dead = true; g.recalcAll();
    ok(mad.atk === 120, '临时攻击 55 + 永久 5 应到 120，实际 ' + mad.atk);
    g.drainThen();
    ok(g.me('P1').hand.length === 4, '当前面板（含临时）达标应抽 4，实际 ' + g.me('P1').hand.length);
  }
  {
    // 不达标不抽（非交互走升级真实 action）
    const g = fresh();
    const y = put(g, 'P1', 'u_mad_5', 0);
    g.me('P1').hand = [{ cid: 'u_mad_6', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'upgrade', hand: 0, materials: [y.uid] });
    ok(r.ok, '升变应成功');
    ok(g.me('P1').hand.length === 0, '攻击力 65 不达标不应抽牌，实际手牌 ' + g.me('P1').hand.length);
  }
  {
    // 耐久耗尽进弃牌区也触发；两张独立叠加
    const g = fresh();
    const y = put(g, 'P1', 'u_mad_5', 0); y.dur = 1;
    put(g, 'P1', 'u_mad_6', 1);
    g.me('P1').field.forEach((u) => { if (u && u.cardId === 'u_mad_6') u.dur = 99; });
    g.me('P1').hand = []; g.me('P1').deck = [];
    endTwoTurns(g, 'P1');
    ok(g.me('P1').discard.indexOf('u_mad_5') >= 0, '耐久耗尽应进弃牌区');
    ok(g.me('P1').field[1].atk === 65, '耐久耗尽进弃牌区应触发 +5（鹿目圆 65），实际 ' + g.me('P1').field[1].atk);
  }

  console.log('— 鹿目圆：≥Ⅱ 阵亡改道（含自己）/ 触发词区分 —');
  {
    const g = fresh();
    const mad = put(g, 'P1', 'u_mad_6', 0);
    const y = put(g, 'P1', 'u_mad_5', 1);
    const q = put(g, 'P1', 'u_mad_1', 2);
    g.killUnit(y, true); // 阵亡 -> 改道进弃牌区，同时触发晓美焰 onDiscard
    ok(g.me('P1').discard.indexOf('u_mad_5') >= 0, 'Ⅳ级晓美焰阵亡应改道进弃牌区');
    ok(g.me('P1').grave.indexOf('u_mad_5') < 0, '不应进阵亡区');
    ok(mad.atk === 65, '改道进弃牌区应触发晓美焰 onDiscard，鹿目圆 60→65，实际 ' + mad.atk);
    g.me('P1').life = 10;
    const hand0 = g.me('P1').hand.length;
    g.killUnit(q, true);
    ok(g.me('P1').grave.indexOf('u_mad_1') >= 0, 'Ⅰ级丘比不在 ≥Ⅱ 范围，进阵亡区');
    ok(g.me('P1').hand.length === hand0 + 1, '丘比进入阵亡区仍触发抽 1');
    // 鹿目圆自己阵亡也改道
    const g2 = fresh();
    const mad2 = put(g2, 'P1', 'u_mad_6', 0);
    g2.killUnit(mad2, true);
    ok(g2.me('P1').discard.indexOf('u_mad_6') >= 0 && g2.me('P1').grave.indexOf('u_mad_6') < 0, '鹿目圆自己阵亡应进弃牌区');
    // 离场后光环失效
    const g3 = fresh();
    put(g3, 'P1', 'u_mad_4', 0);
    const other = put(g3, 'P1', 'u_mad_2', 1);
    g3.killUnit(other, true);
    ok(g3.me('P1').grave.indexOf('u_mad_2') >= 0, '没有鹿目圆时正常进阵亡区');
  }
  {
    // 改道：触发「阵亡时」、不触发「进入阵亡区时」
    const g = fresh();
    put(g, 'P1', 'u_mad_6', 0);
    const x = put(g, 'P1', 'x_another_2', 1); // 藤冈未咲 Ⅱ「进入墓地时：双方抽2」挂在 onGrave
    ok(CARDS.x_another_2.level >= 2, '测试用卡应为 ≥Ⅱ');
    const h1 = g.me('P1').hand.length, h2 = g.me('P2').hand.length;
    g.killUnit(x, true);
    ok(g.me('P1').discard.indexOf('x_another_2') >= 0, '应被改道进弃牌区');
    ok(g.me('P1').hand.length === h1 && g.me('P2').hand.length === h2, '改道不触发进入阵亡区时（双方不抽2）');
    // 抽牌事件粒度：正常进阵亡区时，双方各抽 2 张 = 每方一次抽牌事件（不按张拆分）
    const gEvt = fresh();
    const fuj = put(gEvt, 'P1', 'x_another_2', 0, 100);
    const calls = [];
    const origDraw = gEvt.draw.bind(gEvt);
    gEvt.draw = (pid, n, reason, opts) => {
      calls.push({ pid, n: Number(n) || 0 });
      return origDraw(pid, n, reason, opts);
    };
    gEvt.killUnit(fuj, true);
    ok(calls.length === 2 && calls.every((c) => c.n === 2), '进入墓地时双方各抽 2 应为每方一次抽牌事件，实际 ' + JSON.stringify(calls));
    // onDie 触发：蛭子小比奈 Ⅲ 阵亡时 +1 AP
    const g2 = fresh();
    put(g2, 'P1', 'u_mad_6', 0);
    const bb = put(g2, 'P1', 'x_blackbullet_7', 1);
    g2.me('P1').ap = 1;
    g2.killUnit(bb, true);
    ok(g2.me('P1').discard.indexOf('x_blackbullet_7') >= 0, '小比奈应改道进弃牌区');
    ok(g2.me('P1').ap === 2, '改道仍触发阵亡时（+1 AP），实际 AP ' + g2.me('P1').ap);
  }

  console.log('— 碎裂：无条件立即攻击 / 回血 / 无法升变 / 标记消除 —');
  {
    // 目标已行动/眩晕/压制/当回合部署也能立即攻击；只花 1 AP
    const g = fresh();
    const u = put(g, 'P1', 'u_mad_2', 0); // 20/30
    u.sick = true; u.stunned = true; u.suppress = 2; u.attacksLeft = 0;
    const foe = put(g, 'P2', 'u_yan_1', 0); foe.baseHp = 100; foe.hpMax = 100; foe.hp = 100; foe.dur = 99;
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }];
    g.me('P1').ap = 2;
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: u.uid } });
    ok(r.ok, '无条件立即攻击应可用：' + (r.error || ''));
    ok(foe.hp === 80, '应造成 20 伤害，实际血 ' + foe.hp);
    ok(g.me('P1').ap === 1, '碎裂只花 1 点行动点');
    ok(g.me('P1').life === 12, '按印刷等级Ⅱ回 2 生命，实际 ' + g.me('P1').life);
    ok(u.doomed && u.noUpgradeTurn === g.turn, '应标记阵亡与无法升变');
  }
  {
    // 无法升变只限制被碎裂单位本回合；其它单位仍可升变
    const g = fresh();
    const a = put(g, 'P1', 'u_yan_1', 0);
    const bUnit = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }, { cid: 'u_mad_2', uses: 0 }];
    g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: a.uid } });
    ok(r.ok, '碎裂应可用');
    const bad = g.action('P1', { type: 'upgrade', hand: 0, materials: [a.uid] });
    ok(!bad.ok, '被碎裂的单位本回合不能参与升变');
    const good = g.action('P1', { type: 'upgrade', hand: 0, materials: [bUnit.uid] });
    ok(good.ok, '其它单位仍可正常升变：' + (good.error || ''));
  }
  {
    // 反伤致死仍回血
    const g = fresh();
    const q = put(g, 'P1', 'u_mad_2', 0); // 美树沙耶香 Ⅱ 20/30
    const foe = put(g, 'P2', 'u_yan_1', 0);
    foe.kw.counter = 50;
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }];
    g.me('P1').ap = 2;
    const life0 = g.me('P1').life;
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: q.uid } });
    ok(r.ok, '碎裂应可用');
    ok(q.dead === true, '沙耶香应被反击打死');
    ok(g.me('P1').life === life0 + 2, '即使反伤致死，仍回复印刷等级Ⅱ的 2 点生命，实际 ' + g.me('P1').life);
  }
  {
    // 离场后标记消除（回手再上场是新单位）
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P1').ap = 5;
    g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: u.uid } });
    const r = g.action('P1', { type: 'upgrade', hand: 0, materials: [u.uid] });
    ok(!r.ok, '被碎裂标记时不能升变');
    g.bounceUnit(u, false);
    const handIdx = g.me('P1').hand.findIndex((c) => c.cid === 'u_yan_1');
    g.me('P1').ap = 3;
    const dep = g.action('P1', { type: 'deploy', hand: handIdx, slot: 0 });
    ok(dep.ok, '返回手牌后可重新部署：' + (dep.error || ''));
    const nu = g.me('P1').field[0];
    ok(nu && nu.uid !== u.uid && !nu.doomed && nu.noUpgradeTurn == null, '重新部署的单位不带碎裂标记');
  }
  {
    // 回合结束阵亡触发「阵亡时」（战轮妖精 onDie：双方各弃 1）
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_1', 0);
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g.me('P2').deck = [];
    g.me('P2').discard = [];
    g.me('P2').noDrawTurns = 1; // 避免回合开始抽牌干扰手牌计数
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: u.uid } });
    ok(r.ok, '碎裂应可用');
    g.me('P1').ap = 0;
    g.action('P1', { type: 'endTurn' });
    ok(g.me('P1').field.filter(Boolean).length === 0, '回合结束应阵亡');
    ok(g.me('P2').hand.length === 0, '阵亡时（onDie）应触发双方各弃 1，P2 手牌应少 1');
  }
  {
    // 0 攻立即攻击玩家仍按等级扣生命
    const g = fresh();
    const q = put(g, 'P1', 'u_mad_1', 0);
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }];
    g.me('P1').ap = 2;
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: q.uid } });
    ok(r.ok, '碎裂应可用');
    ok(g.me('P2').life === 9, '0 攻丘比立即攻击玩家仍扣 1 生命，实际 ' + g.me('P2').life);
  }

  console.log('— 未闻花名：只对实际受伤才修复 / 鹤见知利子 +20+20 / 烟火 —');
  {
    const addDev = (g, pid, cid) => { const d = g.makeUnit(cid, pid); d.sick = false; g.me(pid).devices.push(d); g.recalcAll(); return d; };
    ok(CARDS.x_anohana_4.name === '鹤见知利子', '卡名应为鹤见知利子，实际 ' + CARDS.x_anohana_4.name);
    // 受伤单位修复：dmg 清零、hp=hpMax、鹤见联动 +20/+20 同步攻击/最大血量/当前血量
    const g = fresh(); put(g, 'P1', 'x_anohana_4', 0);
    const hurt = put(g, 'P1', 'u_yan_1', 1, 100);
    hurt.dmg = 30; g.recalcAll();
    const a0 = hurt.atk, h0 = hurt.hpMax;
    g.repairUnit(hurt);
    ok(hurt.dmg === 0 && hurt.atk === a0 + 20 && hurt.hpMax === h0 + 20 && hurt.hp === h0 + 20,
      '修复应回满并触发鹤见 +20/+20（攻击/最大血量/当前血量同步），实际 ' + hurt.atk + '/' + hurt.hp + '/' + hurt.hpMax);
    // 满血与已离场目标：不修复、不联动、不记日志
    const g2 = fresh(); put(g2, 'P1', 'x_anohana_4', 0);
    const full = put(g2, 'P1', 'u_yan_1', 1);
    const n0 = g2.logs.length;
    ok(g2.repairUnit(full) === false && full.atkMod === 0 && full.hpMod === 0 && g2.logs.length === n0, '满血目标不修复不联动不记日志');
    const gone = put(g2, 'P1', 'u_yan_1', 2); gone.dmg = 3; gone.dead = true;
    ok(g2.repairUnit(gone) === false && g2.logs.length === n0, '已离场目标不修复也不记日志');
    // onRepair 钩子只在实际修复时触发（临时给垫场卡挂上 onRepair 效果）
    const g3 = fresh(); const u3 = put(g3, 'P1', 'u_yan_1', 0);
    u3.dmg = 3; g3.recalcAll(); const def = CARDS.u_yan_1, oldFx = def.effects;
    def.effects = Object.assign({}, oldFx || {}, { onRepair: [{ op: 'buff', atk: 10, hp: 10, target: 'self' }] });
    try { g3.repairUnit(u3); } finally { if (oldFx === undefined) delete def.effects; else def.effects = oldFx; }
    ok(u3.atkMod === 10 && u3.hpMod === 10 && u3.hp === u3.hpMax, '实际修复应触发 onRepair 且保持回满，实际 ' + u3.atkMod);
    // 两张鹤见叠加 +40/+40；装置被修复也生效；鹤见自身被修复触发自身；对手修复只由对手场上的鹤见触发
    const g4 = fresh();
    put(g4, 'P1', 'x_anohana_4', 0); put(g4, 'P1', 'x_anohana_4', 1);
    const h2 = put(g4, 'P1', 'u_yan_1', 2);
    const d4 = addDev(g4, 'P1', 'x_gqux_11');
    h2.dmg = 3; d4.dmg = 10; g4.recalcAll();
    g4.repairUnit(h2);
    ok(h2.atkMod === 40 && h2.hpMod === 40, '两张鹤见一次修复应 +40/+40，实际 ' + h2.atkMod + '/' + h2.hpMod);
    g4.repairUnit(d4);
    ok(d4.dmg === 0 && d4.hp === d4.hpMax && d4.atkMod === 40 && d4.hpMod === 40, '装置被修复也触发鹤见（双鹤见 +40/+40），实际 ' + d4.atkMod);
    const g5 = fresh(); const ken = put(g5, 'P1', 'x_anohana_4', 0);
    ken.dmg = 10; g5.recalcAll();
    g5.repairUnit(ken);
    ok(ken.dmg === 0 && ken.atkMod === 20 && ken.hp === ken.hpMax, '鹤见自身被修复应触发自身 +20/+20，实际 ' + ken.atkMod);
    const g6 = fresh();
    put(g6, 'P1', 'x_anohana_4', 0); put(g6, 'P2', 'x_anohana_4', 0);
    const oh = put(g6, 'P2', 'u_yan_1', 1);
    oh.dmg = 3; g6.recalcAll(); g6.repairUnit(oh);
    ok(oh.atkMod === 20 && oh.hpMod === 20, '对手修复其己方单位只由对手场上的鹤见触发一次，实际 ' + oh.atkMod);
    // 烟火：2 费；1 单位 + 1 装置受伤 -> 回满、全体己方单位与装置 +20/+20（满血单位不计 n 但仍加成）、生命 +2
    const gc = fresh(); gc.me('P1').ap = 9;
    const cu = put(gc, 'P1', 'u_yan_1', 0, 100);
    const cd = addDev(gc, 'P1', 'x_gqux_11');
    const cf = put(gc, 'P1', 'u_yan_1', 1, 100);
    cu.dmg = 30; cd.dmg = 10; gc.recalcAll();
    const cuA = cu.atk, cuH = cu.hpMax, cdA = cd.atk, cfA = cf.atk, life0 = gc.me('P1').life;
    const rc = gc.action('P1', { type: 'command', hand: giveHand(gc, 'P1', 'x_anohana_c2') });
    ok(rc.ok && gc.me('P1').ap === 7, '烟火应能打出并消耗 2：' + (rc.error || ''));
    ok(cu.dmg === 0 && cu.hp === cu.hpMax && cd.dmg === 0 && cd.hp === cd.hpMax, '受伤单位与装置都应被修复回满');
    ok(cu.atk === cuA + 20 && cu.hpMax === cuH + 20 && cd.atk === cdA + 20 && cf.atk === cfA + 20,
      'n=2 时全体己方单位与装置 +20/+20（满血单位也吃），实际 +' + (cu.atk - cuA) + '/+' + (cd.atk - cdA) + '/+' + (cf.atk - cfA));
    ok(gc.me('P1').life === life0 + 2, '生命应 +2，实际 +' + (gc.me('P1').life - life0));
    // n=0 不加成不加血；每个被修复单位各触发一次鹤见
    const gz = fresh(); gz.me('P1').ap = 9;
    const zu = put(gz, 'P1', 'u_yan_1', 0); const lz = gz.me('P1').life;
    ok(gz.action('P1', { type: 'command', hand: giveHand(gz, 'P1', 'x_anohana_c2') }).ok, '满血时烟火也能打出');
    ok(zu.atkMod === 0 && zu.hpMod === 0 && gz.me('P1').life === lz, 'n=0 不应给加成也不加生命');
    const gk = fresh(); gk.me('P1').ap = 9;
    const kk = put(gk, 'P1', 'x_anohana_4', 0);
    const ku = put(gk, 'P1', 'u_yan_1', 1, 100);
    const kd = addDev(gk, 'P1', 'x_gqux_11'); ku.dmg = 20; kd.dmg = 10; gk.recalcAll();
    ok(gk.action('P1', { type: 'command', hand: giveHand(gk, 'P1', 'x_anohana_c2') }).ok, '有鹤见时烟火可打出');
    ok(ku.atkMod === 40 && kd.atkMod === 40, '每个被修复单位各触发一次鹤见再加烟火 +20/+20，实际 ' + ku.atkMod + '/' + kd.atkMod);
    ok(kk.atkMod === 20 && kk.hpMod === 20, '满血鹤见不被修复（只吃烟火 +20/+20），实际 ' + kk.atkMod + '/' + kk.hpMod);
  }
};
