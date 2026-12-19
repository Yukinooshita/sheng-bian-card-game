'use strict';

/**
 * 规则断言（九）：贝斯笑话——施放方、当前等级与费用状态（bocchi-03）
 * 对应 spec.md 六·13。
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;
  // 施放贝斯笑话（0 费指令），返回 action 结果
  function castBass(g, pid) {
    const who = pid || 'P1';
    return g.action(who, { type: 'command', hand: giveHand(g, who, 'c_boc_2') });
  }
  // 摆一个指定当前血量的单位（挡攻击用，避免被打死影响后续断言）
  function putHp(g, pid, cid, slot, hp) {
    const u = put(g, pid, cid, slot);
    u.baseHp = hp;
    u.hpMod = 0;
    g.recalcAll();
    return u;
  }

  console.log('— 断言 13：贝斯笑话（0 费、仅施放方、当前等级、升变不免费、回合结束失效、快照/观战） —');
  { // 0 费：0 行动点也能施放；视图只对施放方为真；观战永远为假
    const g = fresh();
    ok(CARDS.c_boc_2.cost === 0, '贝斯笑话应为 0 消耗');
    g.me('P1').ap = 0;
    const r = castBass(g);
    ok(r.ok && g.me('P1').ap === 0 && g.freeLevel2Pid === 'P1',
      '0 行动点也能施放 0 费贝斯笑话并登记施放方为 P1：' + (r.error || ''));
    ok(g.view('P1').freeLevel2 === true && g.view('P2').freeLevel2 === false,
      '施放方 P1 视图 freeLevel2 为真，对手 P2 视图为假');
    ok(g.specView().freeLevel2 === false, '观战视角 specView.freeLevel2 必须为假');
  }

  { // 施放方当前等级 Ⅱ 的直接部署免费（山田凉 1→0 AP），Ⅰ 级仍扣 1 AP
    const g = fresh();
    g.me('P1').ap = 5;
    const c = castBass(g);
    ok(c.ok && g.me('P1').ap === 5, '贝斯笑话 0 费：施放后 P1 仍 5 AP：' + (c.error || ''));
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_boc_2'), slot: 0 });
    ok(r.ok && g.me('P1').ap === 5 && g.me('P1').field[0] && g.me('P1').field[0].cardId === 'u_boc_2',
      'P1 施放后当前等级 Ⅱ 的山田凉直接部署应 0 费（原本 1 AP）：' + (r.error || ''));
    const r1 = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_boc_1'), slot: 1 });
    ok(r1.ok && g.me('P1').ap === 4 && g.me('P1').field[1].cardId === 'u_boc_1',
      '贝斯笑话只免 Ⅱ 级：Ⅰ 级单位部署仍扣 1 AP：' + (r1.error || ''));
  }

  { // 施放方当前等级 Ⅱ 的攻击免费，且覆盖 1 层压制的额外费用（正常 1+1=2）
    const g = fresh();
    const u = put(g, 'P1', 'u_op_2', 0); // 超新星 Ⅱ
    const foe = putHp(g, 'P2', 'u_yan_1', 0, 200);
    g.addSuppress(u, 1, 'P2');
    g.me('P1').ap = 1;
    const c = castBass(g);
    ok(c.ok && g.me('P1').ap === 1, '贝斯笑话应可用且不花行动点：' + (c.error || ''));
    const r = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok && g.me('P1').ap === 1 && u.attacksUsedThisTurn === 1,
      '施放方当前等级 Ⅱ 的单位攻击（含 1 层压制额外费用）应 0 费：' + (r.error || ''));
  }

  { // 攻击玩家与攻击单位同样 0 费（费用判定按当前等级，与攻击目标无关）
    const g = fresh();
    const u = put(g, 'P1', 'u_op_2', 0); // 超新星 Ⅱ
    g.me('P2').life = 50; // 避免一次性打死玩家提前结束对局
    g.me('P1').ap = 1;
    ok(castBass(g).ok, '贝斯笑话应可用');
    const r = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'player' } });
    ok(r.ok && g.me('P1').ap === 1 && g.me('P2').life === 48,
      '施放方当前等级 Ⅱ 的单位攻击玩家也应 0 费（不扣行动点；玩家伤害按等级 2 点）：' + (r.error || ''));
  }

  { // 等级按当前等级：原 Ⅱ 被改为 Ⅲ → 攻击不免费
    const g = fresh();
    const u = put(g, 'P1', 'u_op_2', 0);
    u.level = 3; // 原 Ⅱ 被改为当前 Ⅲ
    const foe = putHp(g, 'P2', 'u_yan_1', 0, 200);
    g.me('P1').ap = 3;
    ok(castBass(g).ok, '贝斯笑话应可用');
    const r = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok && g.me('P1').ap === 2, '原 Ⅱ 级被改为当前 Ⅲ 级后攻击不免费，应扣 1 AP：' + (r.error || ''));
  }

  { // 等级按当前等级：原 Ⅲ 被改为 Ⅱ → 攻击免费
    const g = fresh();
    const u = put(g, 'P1', 'u_boc_4', 0); // 喜多郁代 Ⅲ
    u.level = 2; // 原 Ⅲ 被改为当前 Ⅱ
    const foe = putHp(g, 'P2', 'u_yan_1', 0, 200);
    g.me('P1').ap = 3;
    ok(castBass(g).ok, '贝斯笑话应可用');
    const r = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok && g.me('P1').ap === 3, '原 Ⅲ 级被改为当前 Ⅱ 级后攻击免费：' + (r.error || ''));
  }

  { // 只免施放方己方：P1 回合内 P2 的 Ⅱ 级攻击仍扣 1 AP
    const g = fresh();
    const p2u = put(g, 'P2', 'u_op_2', 0);
    const p1u = putHp(g, 'P1', 'u_yan_1', 0, 200);
    const c = castBass(g);
    ok(c.ok && g.freeLevel2Pid === 'P1', 'P1 施放贝斯笑话：' + (c.error || ''));
    ok(g.view('P2').freeLevel2 === false, 'P1 回合内 P2 视图 freeLevel2 为假');
    g.me('P2').ap = 3;
    const r = g.doAttack('P2', { uid: p2u.uid, target: { kind: 'unit', uid: p1u.uid } });
    ok(r.ok && g.me('P2').ap === 2, '同一回合内 P2 的当前 Ⅱ 级单位攻击仍扣 1 AP（只免施放方己方）：' + (r.error || ''));
  }

  { // P2 自己回合：beginTurn 清零，部署与攻击都不免费
    const g = fresh();
    const p2u = put(g, 'P2', 'u_op_2', 0);
    const p1u = putHp(g, 'P1', 'u_yan_1', 0, 200);
    ok(castBass(g).ok, 'P1 施放贝斯笑话');
    g.endTurn('P1'); // P2 回合开始，beginTurn 清零
    ok(g.freeLevel2Pid === null && g.view('P1').freeLevel2 === false && g.view('P2').freeLevel2 === false,
      '进入下一个 beginTurn 后 freeLevel2Pid 清零、双方视图都为假');
    g.me('P2').ap = 3;
    const atkR = g.action('P2', { type: 'attack', uid: p2u.uid, target: { kind: 'unit', uid: p1u.uid } });
    ok(atkR.ok && g.me('P2').ap === 2, 'P2 自己回合攻击仍扣 1 AP：' + (atkR.error || ''));
    g.killUnit(p2u, true);
    const dep = g.action('P2', { type: 'deploy', hand: giveHand(g, 'P2', 'u_boc_2'), slot: 0 });
    ok(dep.ok && g.me('P2').ap === 1 && g.me('P2').field[0].cardId === 'u_boc_2',
      'P2 自己回合直接部署山田凉仍扣 1 AP：' + (dep.error || ''));
  }

  { // 升变不免费：超新星 specialUpgrade 仍扣 1 AP
    const g = fresh();
    const su = put(g, 'P1', 'u_op_2', 0); // 超新星 Ⅱ：specialUpgrade { level: 4, cost: 1 }
    g.me('P1').ap = 5;
    const c = castBass(g);
    ok(c.ok && g.me('P1').ap === 5, '贝斯笑话应可用且不花行动点：' + (c.error || ''));
    const r = g.action('P1', { type: 'specialUpgrade', uid: su.uid, hand: giveHand(g, 'P1', 'u_op_4') });
    ok(r.ok && g.me('P1').ap === 4 && g.me('P1').field[0] && g.me('P1').field[0].cardId === 'u_op_4',
      '贝斯笑话不免升变：超新星 specialUpgrade 仍扣 1 AP：' + (r.error || ''));
  }

  { // 普通升变本就 0 费，不受贝斯笑话影响
    const g = fresh();
    const mat = put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').ap = 5;
    ok(castBass(g).ok, '贝斯笑话应可用');
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_2'), materials: [mat.uid] });
    ok(r.ok && g.me('P1').ap === 5 && g.me('P1').field[0] && g.me('P1').field[0].cardId === 'u_boc_2',
      '普通升变仍为 0 费且不受贝斯笑话影响：' + (r.error || ''));
  }

  { // 回合结束失效：下次施放方自己的回合（经过两个 beginTurn）攻击恢复扣 1 AP
    const g = fresh();
    const u = put(g, 'P1', 'u_op_2', 0);
    const foe = putHp(g, 'P2', 'u_yan_1', 0, 200);
    const c = castBass(g);
    ok(c.ok && g.freeLevel2Pid === 'P1', 'P1 施放贝斯笑话：' + (c.error || ''));
    g.endTurn('P1');
    g.endTurn('P2');
    ok(g.freeLevel2Pid === null && g.view('P1').freeLevel2 === false, 'P1 下个回合开始时失效');
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok && g.me('P1').ap === 2, '失效后 P1 的当前 Ⅱ 级单位攻击恢复扣 1 AP：' + (r.error || ''));
  }

  { // freeLevel2Pid 进快照/恢复：失败动作回滚保持状态；restore 到施放前快照会清除
    const g = fresh();
    g.me('P1').ap = 3;
    const before = g.snapshot();
    const c = castBass(g);
    ok(c.ok && g.freeLevel2Pid === 'P1', '施放后登记 freeLevel2Pid');
    ok(JSON.parse(g.snapshot()).freeLevel2Pid === 'P1', 'snapshot 必须包含 freeLevel2Pid');
    const after = g.snapshot();
    g.freeLevel2Pid = 'P2';
    g.restore(after);
    ok(g.freeLevel2Pid === 'P1' && g.view('P1').freeLevel2 === true && g.view('P2').freeLevel2 === false,
      'restore 应把 freeLevel2Pid 还原为快照里的施放方 P1');
    g.me('P1').ap = 0;
    const bad = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_yan_1'), slot: 0 });
    ok(!bad.ok && g.freeLevel2Pid === 'P1' && g.view('P1').freeLevel2 === true,
      '失败动作（Ⅰ 级部署行动点不足）回滚后应保持施放方 P1 的免费状态');
    g.restore(before);
    ok(g.freeLevel2Pid === null && g.view('P1').freeLevel2 === false,
      'restore 到施放前快照应清除 freeLevel2Pid');
  }

  // spec 六·13 的前端口径只做说明、不加断言（前端运行属 ui 档，engine/cards 档不启浏览器）：
  // public/js/actions.js 的 deployCost 在 S.view.freeLevel2 为真且 cd.type === 'unit' 且 (cd.level || 1) === 2 时
  // 返回 0，与 view(pid).freeLevel2 只对施放者为真的口径一致；该预览已在 bocchi-04（ui 卡）验证，实际判定仍由服务器。
};
