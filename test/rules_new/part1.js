'use strict';

/** 规则断言（上）：装备 / 连击 / 光环 / 压制 / 眩晕 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand } = t;

  console.log('— 装备：场上单位装备到己方另一个单位 —');
  {
    const g = fresh();
    const host = put(g, 'P1', 'u_op_2', 0); // 超新星 Ⅱ 25/25
    const src = put(g, 'P1', 'u_op_1', 1);  // 新人 Ⅰ 15/15
    const ap0 = g.me('P1').ap;
    const r = g.action('P1', { type: 'equip', uid: src.uid, host: host.uid });
    ok(r.ok, '场上的新人应能装备到 Ⅱ 级己方单位：' + (r.error || ''));
    ok(host.atk === 40 && host.hpMax === 40, '装备后 25/25 → 40/40，实际 ' + host.atk + '/' + host.hpMax);
    ok(host.equip.length === 1 && host.equip[0].cid === 'u_op_1', '装备应挂到宿主身上');
    ok(g.me('P1').ap === ap0, '单位装备不消耗行动点');
    ok(g.me('P1').field[1] === null, '装备后源单位离开部署槽');
    ok(src.dead === true, '装备后源单位不视为在场');

    // 宿主升变：材料不带「升变时，继承装备」描述时，装备不进新单位而是退回弃牌区（新规则）
    const gU = fresh();
    const mat = put(gU, 'P1', 'u_mad_2', 0); // 沙耶香 Ⅱ 20/30（普通材料，无继承描述）
    mat.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P1' }];
    gU.recalcAll();
    const upIdx = giveHand(gU, 'P1', 'u_op_3'); // 王下七武海 Ⅲ 50/50
    const rUp = gU.action('P1', { type: 'upgrade', hand: upIdx, materials: [mat.uid] });
    ok(rUp.ok, '带装备的普通材料应能升变：' + (rUp.error || ''));
    const nw = gU.me('P1').field.find((u) => u && u.cardId === 'u_op_3');
    ok(nw && nw.equip.length === 0 && nw.atk === 50 && nw.hpMax === 50,
      '材料无继承描述时新单位不继承装备（50/50、装备 0 件），实际 ' +
      (nw ? nw.atk + '/' + nw.hpMax + '，装备 ' + nw.equip.length : '无'));
    ok(gU.me('P1').discard.indexOf('u_op_1') >= 0, '材料原有装备应进弃牌区');

    // 手牌路径不存在：不能从手牌直接装备
    const g2 = fresh();
    const host2 = put(g2, 'P1', 'u_op_2', 0);
    const hi = giveHand(g2, 'P1', 'u_op_1');
    const handBefore = g2.me('P1').hand.length;
    const rHand = g2.action('P1', { type: 'equip', hand: hi, uid: host2.uid });
    ok(!rHand.ok, '手牌里的单位不能直接装备（装备只能从场上发动）');
    ok(g2.me('P1').hand.length === handBefore && g2.me('P1').field[0].equip.length === 0,
      '手牌路径不应消耗手牌或给宿主加成');

    // 目标等级限制与不能装备给自己
    const host1 = put(g2, 'P1', 'u_yan_1', 1); // Ⅰ 级
    const src2 = put(g2, 'P1', 'u_op_1', 2);
    const rLv = g2.action('P1', { type: 'equip', uid: src2.uid, host: host1.uid });
    ok(!rLv.ok, '不能装备到 Ⅰ 级单位上');
    const rSelf = g2.action('P1', { type: 'equip', uid: src2.uid, host: src2.uid });
    ok(!rSelf.ok, '不能把单位装备到自己身上');
    const f2 = g2.me('P1').field;
    ok(f2[2] && f2[2].uid === src2.uid && !f2[2].dead && f2[1].equip.length === 0,
      '失败的装备不改变场上状态');

    // 宿主阵亡：装备进弃牌区
    const g3 = fresh();
    const host3 = put(g3, 'P1', 'u_op_2', 0);
    const src3 = put(g3, 'P1', 'u_op_1', 1);
    ok(g3.action('P1', { type: 'equip', uid: src3.uid, host: host3.uid }).ok, '场上新人应能装备');
    g3.killUnit(host3, true);
    ok(g3.me('P1').discard.indexOf('u_op_1') >= 0, '宿主阵亡时，装备应进入弃牌区');

    // 源单位身上原有的装备随它离场进弃牌区
    const g4 = fresh();
    const lb = put(g4, 'P1', 'x_littlebusters_2', 0); // 黄毛 Ⅱ 可装备
    const host4 = put(g4, 'P1', 'x_littlebusters_7', 1); // 女主 Ⅳ
    lb.equip = [{ cid: 'u_op_1', atk: 15, hp: 15 }];
    g4.recalcAll();
    const r4 = g4.action('P1', { type: 'equip', uid: lb.uid, host: host4.uid });
    ok(r4.ok, '带装备的黄毛应能再装备到更高等级单位：' + (r4.error || ''));
    ok(g4.me('P1').discard.indexOf('u_op_1') >= 0, '被装备单位离场时，它身上原有的装备应进弃牌区');
    ok(lb.equip.length === 0 && host4.equip.length === 1, '原装备清空，宿主只获得黄毛本身');
  }

  console.log('— 连击（可攻击 2 次） —');
  {
    const g = fresh();
    const atk = put(g, 'P1', 'u_mad_4', 0); // 巴麻美 Ⅳ 50/30
    const def = put(g, 'P2', 'u_mad_1', 0); // 丘比 0/20
    def.baseHp = 200;                       // 撑大一点，别第一次就被打死
    def.dur = 99;
    g.recalcAll();
    g.me('P1').ap = 5;
    const r1 = g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: def.uid } });
    ok(r1.ok, '第一次攻击应当成功');
    ok(atk.attacksLeft === 1, '攻击 1 次后还剩 1 次');
    const r2 = g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: def.uid } });
    ok(r2.ok, '第二次攻击应当成功');
    ok(atk.attacksLeft === 0, '两次之后不能继续攻击');
    const r3 = g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: def.uid } });
    ok(!r3.ok, '第三次攻击应当被拒绝');
  }

  console.log('— 相邻光环 —');
  {
    const g = fresh();
    const me = put(g, 'P1', 'u_gak_2', 0);   // 直树美纪 Ⅱ 10/20，相邻 +15/+15
    const mate = put(g, 'P1', 'u_gak_1', 1); // 太郎丸 Ⅰ 15/15
    ok(mate.atk === 30 && mate.hpMax === 30, '相邻单位应 15/15 → 30/30，实际 ' + mate.atk + '/' + mate.hpMax);
    g.killUnit(me, true);
    ok(mate.atk === 15 && mate.hpMax === 15, '光环消失后应恢复 15/15，实际 ' + mate.atk + '/' + mate.hpMax);
  }

  console.log('— 唯一单位 —');
  {
    const g = fresh();
    const b = put(g, 'P1', 'u_boc_2', 0); // 山田凉 Ⅱ 15/25，唯一时 +15/+15
    ok(b.atk === 30 && b.hpMax === 40, '唯一单位应 15/25 → 30/40，实际 ' + b.atk + '/' + b.hpMax);
    put(g, 'P1', 'u_yan_1', 1);
    ok(b.atk === 15 && b.hpMax === 25, '不再是唯一单位，应回到 15/25，实际 ' + b.atk + '/' + b.hpMax);
  }

  console.log('— 山田凉：唯一时可直出 —');
  {
    const g = fresh();
    g.me('P1').ap = 5;
    const i = giveHand(g, 'P1', 'u_boc_2');
    const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
    ok(r.ok, '己方场上没有其它单位时，山田凉应能直接部署，实际 ' + (r.error || 'ok'));
    ok(g.me('P1').ap === 4, '直接部署应消耗 1 点行动点，实际剩 ' + g.me('P1').ap);
    const u = g.me('P1').field[0];
    ok(u && u.cardId === 'u_boc_2', '山田凉应落在第 1 个部署槽');
    ok(u.atk === 30 && u.hpMax === 40, '直出后是唯一单位，应 30/40，实际 ' + u.atk + '/' + u.hpMax);
  }
  {
    const g = fresh();
    g.me('P1').ap = 5;
    put(g, 'P1', 'u_yan_1', 0);
    const i = giveHand(g, 'P1', 'u_boc_2');
    const r = g.action('P1', { type: 'deploy', hand: i, slot: 1 });
    ok(!r.ok, '己方场上已有其它单位时，山田凉不能直接部署');
    ok(g.me('P1').ap === 5, '被拒绝时不应扣行动点，实际剩 ' + g.me('P1').ap);
  }
  {
    const g = fresh();
    g.me('P1').ap = 5;
    put(g, 'P1', 'u_yan_1', 0);
    g.soleAll = true; // 下北泽的暑假：所有单位视为唯一单位
    const i = giveHand(g, 'P1', 'u_boc_2');
    const r = g.action('P1', { type: 'deploy', hand: i, slot: 1 });
    ok(r.ok, '「所有单位视为唯一」时，山田凉也应能直接部署，实际 ' + (r.error || 'ok'));
    const u = g.me('P1').field[1];
    ok(u.atk === 30 && u.hpMax === 40, '视为唯一时也应吃 +15/+15，实际 ' + u.atk + '/' + u.hpMax);
  }

  console.log('— 压制 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0);
    const foe = put(g, 'P2', 'u_mad_1', 0);
    g.me('P1').ap = 3;
    g.applyEffect('P2', null, { op: 'suppress', value: 1, target: 'enemyUnitRandom' }, {});
    ok(u.suppress === 1, '应被压制 1 层');
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok && g.me('P1').ap === 1, '压制 1 层时攻击花 2 点，剩 1 点，实际剩 ' + g.me('P1').ap);
    g.applyEffect('P2', null, { op: 'suppress', value: 2, target: 'enemyUnitRandom' }, {});
    ok(u.suppress === 2, '应被压制到 2 层');
    g.me('P1').ap = 5;
    const r2 = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(!r2.ok, '压制 2 层不能攻击');
  }

  console.log('— 阴暗地爬行：任意单位目标 / 跳过 / 持续时间 —');
  {
    const g = fresh();
    const foe = put(g, 'P2', 'u_yan_1', 0);
    g.me('P1').ap = 3;
    const i = giveHand(g, 'P1', 'c_boc_1');
    const hand0 = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '阴暗地爬行应能压制敌方单位：' + r.error);
    ok(foe.suppress === 1, '目标应被压制 1 层');
    ok(g.me('P1').ap === 2, '应消耗 1 行动点');
    ok(g.me('P1').hand.length === hand0 + 1, '打出后净抽 1 张（抽 2、用掉 1）');
    ok(g.me('P1').discard.indexOf('c_boc_1') >= 0, '指令应进弃牌区');
    g.endTurn('P1');
    ok(foe.suppress === 1, '敌方回合开始时压制仍然生效');
    g.me('P2').ap = 3;
    const target = put(g, 'P1', 'u_yan_1', 1);
    const atk = g.action('P2', { type: 'attack', uid: foe.uid, target: { kind: 'unit', uid: target.uid } });
    ok(atk.ok && g.me('P2').ap === 1, '压制 1 层时敌方攻击花 2 点，实际剩 ' + g.me('P2').ap);
    g.endTurn('P2');
    ok(foe.suppress === 0, '敌方回合结束后压制解除');
  }
  {
    const g = fresh();
    const own = put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').ap = 3;
    const i = giveHand(g, 'P1', 'c_boc_1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: own.uid, side: 'ally' } });
    ok(r.ok, '阴暗地爬行应能压制己方单位：' + r.error);
    ok(own.suppress === 1, '己方单位也应被压制 1 层');
  }
  {
    const g = fresh();
    g.me('P1').ap = 3;
    const i = giveHand(g, 'P1', 'c_boc_1');
    const hand0 = g.me('P1').hand.length;
    const r = g.action('P1', { type: 'command', hand: i, skipTarget: true });
    ok(r.ok, '场上没有任何单位时也应能跳过压制打出：' + r.error);
    ok(g.me('P1').ap === 2, '跳过也应扣 1 行动点');
    ok(g.me('P1').hand.length === hand0 + 1, '跳过压制后仍应抽 2 张（净 +1）');
  }
  {
    const g = fresh();
    g.me('P1').ap = 3;
    const i = giveHand(g, 'P1', 'c_yan_1');
    const r = g.action('P1', { type: 'command', hand: i, skipTarget: true });
    ok(!r.ok, '没有后续独立效果的指令不能跳过目标');
    ok(g.me('P1').ap === 3, '被拒绝的跳过不扣行动点');
  }
  {
    const g = fresh();
    const tree = put(g, 'P2', 'u_yuyu_1', 0);
    tree.level = 2; // 犬吠埼树：当前等级 ≥Ⅱ 时自身吃光环“无法被压制”
    g.recalcAll();
    g.me('P1').ap = 3;
    const i = giveHand(g, 'P1', 'c_boc_1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: tree.uid } });
    ok(!r.ok, '不可压制的单位不能被选为目标');
    ok(g.me('P1').ap === 3, '非法目标不扣行动点');
  }
  {
    const g = fresh();
    const boss = put(g, 'P2', 'u_op_5', 0);
    g.me('P1').ap = 3;
    const i = giveHand(g, 'P1', 'c_boc_1');
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: boss.uid } });
    ok(r.ok, '不受敌方指令影响的单位仍可被选为目标（指令正常施放）：' + (r.error || ''));
    ok(boss.suppress === 0 && g.me('P1').ap === 2, '四皇不受影响但仍正常扣费，实际 压制 ' + boss.suppress + ' / AP ' + g.me('P1').ap);
  }

  console.log('— 虹夏：玩家选择压制，血量更低时再选一次 —');
  {
    const g = fresh({ interactive: true });
    const e1 = put(g, 'P2', 'u_op_2', 0); // 超新星 Ⅱ 25/25（血更少）
    const e2 = put(g, 'P2', 'u_boc_4', 1); // 喜多郁代 Ⅲ 30/30
    const e1Uid = e1.uid;
    const e2Uid = e2.uid;
    const mat = put(g, 'P1', 'u_boc_4', 0); // 喜多郁代 Ⅲ，升变 Ⅳ 的材料
    const i = giveHand(g, 'P1', 'u_boc_5');
    const r = g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    ok(r.ok, '虹夏应能由 Ⅲ 级升变：' + (r.error || ''));
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'suppress', '虹夏部署后应挂起选择压制目标的待选');
    const blocked = g.action('P1', { type: 'endTurn' });
    ok(!blocked.ok, '没选完压制目标前不能结束回合');
    // 被拒绝的动作会整局回滚（单位对象重新生成），后续按 uid 重新取
    const pick1 = g.action('P1', { type: 'suppressPick', uid: e2Uid });
    ok(pick1.ok, '应能选择玩家想压制的敌方单位：' + (pick1.error || ''));
    const f1 = g.foe('P1').field.filter(Boolean);
    ok(f1.find((u) => u.uid === e2Uid).suppress === 1 && f1.find((u) => u.uid === e1Uid).suppress === 0, '压制的是玩家选中的单位，而不是自动选血最少的单位');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'suppress', '选中单位 30 血低于虹夏 45 血，应再挂起第二次选择');
    const pick2 = g.action('P1', { type: 'suppressPick', uid: e2Uid });
    ok(pick2.ok, '第二次选择可以重复选同一张：' + (pick2.error || ''));
    const f2 = g.foe('P1').field.filter(Boolean);
    ok(f2.find((u) => u.uid === e2Uid).suppress === 2 && f2.find((u) => u.uid === e1Uid).suppress === 0, '重复选同一张应叠到 2 层压制');
    ok(g.me('P1').pending.length === 0, '第二次选完不再追问第三次');
  }
  {
    const g = fresh({ interactive: true });
    const e = put(g, 'P2', 'u_boc_5', 0); // 敌方虹夏 45/45，不比虹夏 45 血低
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const i = giveHand(g, 'P1', 'u_boc_5');
    g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    const pick = g.action('P1', { type: 'suppressPick', uid: e.uid });
    ok(pick.ok, '选择血量不比虹夏低的敌方单位应成功：' + (pick.error || ''));
    ok(g.foe('P1').field.filter(Boolean).find((u) => u.uid === e.uid).suppress === 1, '目标应被压制 1 层');
    ok(g.me('P1').pending.length === 0, '目标血量不更低时不再挂起第二次选择');
  }
  {
    const g = fresh({ interactive: true });
    const un = put(g, 'P2', 'u_yuyu_1', 0); un.level = 2; // 犬吠埼树：当前 ≥Ⅱ 才带“不可压制”光环（随后的 put 会重算）
    const e = put(g, 'P2', 'u_yan_1', 1); // Ⅰ 级友军不吃树的光环，仍可被压制（血 5 低于虹夏）
    const unUid = un.uid;
    const eUid = e.uid;
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const i = giveHand(g, 'P1', 'u_boc_5');
    g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    const bad = g.action('P1', { type: 'suppressPick', uid: unUid });
    ok(!bad.ok, '不可压制的单位不能被选为压制目标');
    ok(g.me('P1').pending.length === 1 && g.foe('P1').field.filter(Boolean).find((u) => u.uid === unUid).suppress === 0, '非法选择不消耗待选，也不施加压制');
    const pick = g.action('P1', { type: 'suppressPick', uid: eUid });
    ok(pick.ok && g.foe('P1').field.filter(Boolean).find((u) => u.uid === eUid).suppress === 1, '改选可压制单位应成功');
    ok(g.me('P1').pending.length === 1, '其血量更低，应挂起第二次选择');
    const skip = g.action('P1', { type: 'suppressPick', skip: true });
    ok(skip.ok, '第二次选择可以跳过：' + (skip.error || ''));
    ok(g.me('P1').pending.length === 0 && g.foe('P1').field.filter(Boolean).find((u) => u.uid === eUid).suppress === 1, '跳过后不再施加压制，待选清空');
  }
  {
    const g = fresh({ interactive: true });
    const e = put(g, 'P2', 'u_op_2', 0);
    const eUid = e.uid;
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const i = giveHand(g, 'P1', 'u_boc_5');
    g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    const skip = g.action('P1', { type: 'suppressPick', skip: true });
    ok(skip.ok, '第一次选择也可以跳过：' + (skip.error || ''));
    ok(g.me('P1').pending.length === 0 && g.foe('P1').field.filter(Boolean).find((u) => u.uid === eUid).suppress === 0, '跳过第一次后不压制，也不再挂起第二次');
  }
  {
    const g = fresh({ interactive: true });
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const i = giveHand(g, 'P1', 'u_boc_5');
    const r = g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    ok(r.ok, '敌方空场时虹夏也能正常部署：' + (r.error || ''));
    // 部署时机：部署时虹夏尚未入场，不是压制候选；双方场上都没有可压制的单位，不挂起选择
    ok(g.me('P1').pending.length === 0, '敌方空场且己方没有其它在场单位时没有可压制的目标，不挂起选择');
    const now = g.me('P1').field.filter(Boolean).find((u) => u.cardId === 'u_boc_5');
    ok(now && now.suppress === 0, '虹夏入场后不会成为自己部署时效果的压制目标');
  }
  {
    const g = fresh({ interactive: true });
    const un = put(g, 'P2', 'u_yuyu_1', 0); un.level = 2; // 只有不可压制单位（当前 ≥Ⅱ 的树）
    const unUid = un.uid;
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const i = giveHand(g, 'P1', 'u_boc_5');
    const r = g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    ok(r.ok, '敌方只有不可压制单位时虹夏也能正常部署：' + (r.error || ''));
    // 敌方不可压制单位不可选，部署中的虹夏自己又不在候选里 → 没有可压制目标，不挂起待选
    ok(g.me('P1').pending.length === 0, '敌方不可压制且虹夏尚未入场时没有可压制目标，不挂起选择');
    ok(g.foe('P1').field.filter(Boolean).find((u) => u.uid === unUid).suppress === 0, '不可压制的敌方单位未被压制');
    ok(g.me('P1').field.filter(Boolean).some((u) => u.cardId === 'u_boc_5'), '虹夏仍正常入场');
    const nope = g.action('P1', { type: 'suppressPick', skip: true });
    ok(!nope.ok, '没有待选时不能做压制选择');
  }
  {
    const g = fresh();
    const e = put(g, 'P2', 'u_op_2', 0); // 25/25 < 虹夏 45
    const eUid = e.uid;
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const i = giveHand(g, 'P1', 'u_boc_5');
    // 新规则：非交互从双方场上单位与装置随机（列表顺序 P1 在场单位 → P2 在场单位）；
    // 固定随机序列选到敌方单位两次，保留“血量更低再压制一次、可重复叠到 2 层”的覆盖点。
    const origInt = g.rng.int.bind(g.rng);
    const seq = [1, 1];
    g.rng.int = (n) => {
      const v = seq.length ? seq.shift() : origInt(n);
      return Math.min(Math.max(0, v), Math.max(0, n - 1));
    };
    const r = g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    g.rng.int = origInt;
    ok(r.ok, '非交互模式虹夏正常部署：' + (r.error || ''));
    ok(g.me('P1').pending.length === 0, '非交互模式不挂起选择');
    const eNow = g.foe('P1').field.filter(Boolean).find((u) => u.uid === eUid);
    ok(eNow.suppress === 2, '非交互模式随机选到敌方并因血量更低再压制 1 次（可重复），应为 2 层，实际 ' + eNow.suppress);
  }
  {
    const g = fresh();
    const un = put(g, 'P2', 'u_yuyu_1', 0); un.level = 2; // 当前 ≥Ⅱ 的树才不可被压制
    const unUid = un.uid;
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const i = giveHand(g, 'P1', 'u_boc_5');
    const r = g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
    ok(r.ok, '非交互模式遇到不可压制单位也不报错：' + (r.error || ''));
    ok(g.foe('P1').field.filter(Boolean).find((u) => u.uid === unUid).suppress === 0, '不可压制单位不会被压制');
  }

  console.log('— 压制每层单独计算到期回合 —');
  {
    const g = fresh();
    const u = put(g, 'P2', 'u_yan_1', 0);
    g.addSuppress(u, 1, 'P1');
    g.endTurn('P1');
    g.addSuppress(u, 1, 'P2');
    ok(u.suppress === 2, '两层压制应同时存在');
    g.endTurn('P2');
    ok(u.suppress === 1, '第一层应在第 2 回合结束到期');
    g.endTurn('P1');
    ok(u.suppress === 0, '第二层应在第 3 回合结束到期');
  }

  console.log('— 眩晕持续时间 —');
  {
    const g = fresh();
    const u = put(g, 'P2', 'u_yan_1', 0);
    g.addStun(u, 1, 'P1');
    g.endTurn('P1');
    ok(u.stunned, '敌方回合开始时仍然眩晕');
    g.endTurn('P2');
    ok(!u.stunned, '敌方回合结束后解除眩晕');

    const g2 = fresh();
    const v = put(g2, 'P2', 'u_yan_1', 0);
    g2.addStun(v, 2, 'P1');
    g2.endTurn('P1');
    ok(v.stunned, '第 1 个敌方回合应眩晕');
    g2.endTurn('P2');
    ok(v.stunned, '第 1 个敌方回合结束后仍应在第 2 个敌方回合眩晕');
    g2.endTurn('P1');
    ok(v.stunned, '第 2 个敌方回合应眩晕');
    g2.endTurn('P2');
    ok(!v.stunned, '第 2 个敌方回合结束后解除');
  }
};
