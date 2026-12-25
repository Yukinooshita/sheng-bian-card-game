'use strict';

/**
 * 规则断言（十四）：结城友奈是勇者——三好夏凜 / 东乡美森
 * 3. 三好夏凜：文案校准；部署时立即 +1 行动点并记下回合 1 点债务；迅速 + 可攻击 2 次；
 *    下回合 AP = max(0, 3 + 额外 - 债务)，债务可叠加并清零。
 * 4. 东乡美森：部署时（入场前）选双方场上当前等级 ≤Ⅱ 的单位或装置消灭（进阵亡区、不触发阵亡时、
 *    触发进入阵亡区时；不含自身，敌方按隐匿），随后敌方弃 2 张；无目标跳过；
 *    进入弃牌区时给己方 ≥Ⅳ（场上按当前等级、场外按印刷等级，含东乡自身）永久 -10/-10 账本。
 */
module.exports = function run(t) {
  const { ok, fresh, put } = t;

  // 把装置直接放进装置区（不占部署槽）
  function putDevice(g, pid, cid) {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  }
  function graveCidOf(raw) { return raw && typeof raw === 'object' ? raw.cid : raw; }

  console.log('— 断言 4：三好夏凜（迅速 / 攻击 2 次 / 行动点即时 +1 与下回合债务） —');
  {
    const g = fresh();
    const mat = put(g, 'P1', 'u_op_2', 0); // Ⅱ 25/25 升变材料（配方 Ⅱ×1 → Ⅲ）
    g.me('P1').hand = [{ cid: 'u_yuyu_3', uses: 0 }];
    g.me('P1').ap = 1;
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok, '三好夏凜应能由 Ⅱ 级材料升变：' + (r.error || ''));
    ok(g.me('P1').ap === 2 && g.me('P1').apDebt === 1, '部署时立即获得 1 点行动点并记 1 点下回合债务（AP 1 → 2，债务 1）');
    const s = g.me('P1').field[0];
    ok(s && s.cardId === 'u_yuyu_3' && s.kw.swift === true && s.kw.double === true && s.attacksLeft === 2,
      '夏凜应带迅速、可攻击 2 次（attacksLeft 2）');
    const badP = g.action('P1', { type: 'attack', uid: s.uid, target: { kind: 'player' } });
    ok(!badP.ok && String(badP.error || '').indexOf('迅速') >= 0, '迅速单位部署当回合不能攻击玩家：' + (badP.error || ''));
    ok(g.me('P1').ap === 2, '被拒绝的攻击不扣行动点');
  }
  {
    const g = fresh();
    const mat = put(g, 'P1', 'u_op_2', 0);
    const tank = put(g, 'P2', 'u_yuyu_5', 0); // Ⅴ 60/60
    g.me('P1').hand = [{ cid: 'u_yuyu_3', uses: 0 }];
    g.me('P1').ap = 1;
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok, '三好夏凜升变成功：' + (r.error || ''));
    const s = g.me('P1').field[0];
    const a1 = g.action('P1', { type: 'attack', uid: s.uid, target: { kind: 'unit', uid: tank.uid } });
    const a2 = g.action('P1', { type: 'attack', uid: s.uid, target: { kind: 'unit', uid: tank.uid } });
    ok(a1.ok && a2.ok, '部署当回合可攻击敌方单位 2 次：' + ((a1.error || a2.error) || 'ok'));
    ok(s.attacksLeft === 0 && tank.hp === 20 && g.me('P1').ap === 0,
      '两次攻击各 20 伤害（60 → 20），2 点行动点刚好用完，实际 ' + tank.hp + ' / AP ' + g.me('P1').ap);
    ok(!g.action('P1', { type: 'attack', uid: s.uid, target: { kind: 'unit', uid: tank.uid } }).ok,
      '攻击 2 次后本回合不能再攻击');
  }
  {
    // 下回合开始 AP 少 1；两张债务叠加；额外行动点与取 0
    const g = fresh();
    g.applyEffect('P1', null, { op: 'gainAp', value: 1, debt: 1 }, {});
    g.applyEffect('P1', null, { op: 'gainAp', value: 1, debt: 1 }, {});
    ok(g.me('P1').apDebt === 2, '两张夏凜的债务应叠加为 2，实际 ' + g.me('P1').apDebt);
    g.endTurn('P1');
    g.endTurn('P2');
    ok(g.me('P1').ap === 1, '下回合开始 AP = max(0, 3 + 0 - 2) = 1，实际 ' + g.me('P1').ap);
    ok(g.me('P1').apDebt === 0, '债务在回合开始时清零');

    const g2 = fresh();
    g2.me('P1').apDebt = 2;
    g2.me('P1').nextAp = 3;
    g2.endTurn('P1');
    g2.endTurn('P2');
    ok(g2.me('P1').ap === 4, '额外行动点参与结算：AP = max(0, 3 + 3 - 2) = 4，实际 ' + g2.me('P1').ap);

    const g3 = fresh();
    g3.me('P1').apDebt = 5;
    g3.endTurn('P1');
    g3.endTurn('P2');
    ok(g3.me('P1').ap === 0, '债务超过基础行动点时不小于 0：AP = max(0, 3 - 5) = 0，实际 ' + g3.me('P1').ap);
  }

  console.log('— 断言 5：东乡美森（部署时选 ≤Ⅱ 消灭 + 敌方弃 2；进入弃牌区永久 -10/-10） —');
  {
    // 交互：先选目标消灭，再敌方弃 2，最后东乡才入场；装置与己方单位都可选
    const g = fresh({ interactive: true });
    const mat = put(g, 'P1', 'u_boc_4', 0);   // Ⅲ 升变材料（配方 Ⅲ×1 → Ⅳ）
    const ownLow = put(g, 'P1', 'u_yan_1', 1); // 己方 Ⅰ 级（候选）
    const lowQb = put(g, 'P2', 'u_mad_1', 0);  // 敌方 Ⅰ 级丘比（候选；onGrave 抽 1 生命 +1）
    const hi = put(g, 'P2', 'u_op_3', 1);      // 敌方 Ⅲ 级（不候选）
    const dev = putDevice(g, 'P2', 'x_gqux_11');
    dev.level = 2; // 装置当前等级降到 Ⅱ（候选）
    g.recalcAll();
    g.me('P1').hand = [{ cid: 'u_yuyu_4', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P2').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P2').discard = [];
    g.me('P2').grave = [];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 2, materials: [mat.uid] });
    ok(r.ok, '东乡应能由 Ⅲ 级材料升变：' + (r.error || ''));
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'destroyLowPick',
      '真人有多个候选时应挂起 destroyLowPick 选择要消灭的单位');
    ok(!g.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_4'), '部署时效果（选目标与敌方弃牌）结算前东乡尚未入场');
    const item = g.me('P1').pending[0];
    const cands = g.destroyLowTargets('P1', item.sourceUid, 2);
    ok(cands.indexOf(ownLow) >= 0 && cands.indexOf(lowQb) >= 0 && cands.indexOf(dev) >= 0,
      '候选含己方 Ⅰ 级、敌方 Ⅰ 级与敌方装置（当前等级 ≤Ⅱ）');
    ok(cands.indexOf(hi) < 0, '当前等级 Ⅲ 的单位不在候选里');
    ok(g.destroyLowTargets('P1', ownLow.uid, 2).indexOf(ownLow) < 0, '候选排除来源自身');
    const badR = g.action('P1', { type: 'destroyLowPick', uid: hi.uid });
    ok(!badR.ok && g.me('P1').pending.length === 1, '选择等级 >Ⅱ 的单位被拒绝且待选保留');
    // 监听 fireCard 确认“不触发阵亡时、只触发进入阵亡区时”
    const fired = [];
    const origFireCard = g.fireCard;
    g.fireCard = function (pid, cid, hook, ctx) {
      fired.push(String(cid) + ':' + hook);
      return origFireCard.call(this, pid, cid, hook, ctx);
    };
    const pick = g.action('P1', { type: 'destroyLowPick', uid: lowQb.uid });
    g.fireCard = origFireCard;
    ok(pick.ok, '选择敌方 Ⅰ 级丘比消灭应成功：' + (pick.error || ''));
    ok(g.me('P2').grave.some((x) => graveCidOf(x) === 'u_mad_1') && g.me('P2').field[0] === null,
      '被消灭单位进入阵亡区并离开场上');
    ok(g.me('P2').discard.length === 0, '消灭进阵亡区，不进弃牌区');
    ok(fired.indexOf('u_mad_1:onGrave') >= 0 && fired.indexOf('u_mad_1:onDie') < 0,
      '消灭触发进入阵亡区时（onGrave），不触发阵亡时（onDie）');
    ok(g.me('P2').life === 11 && g.me('P2').hand.length === 4, '丘比 onGrave 生效：敌方生命 +1、抽 1 张（手牌 3 → 4）');
    ok(g.me('P2').pending.length === 1 && g.me('P2').pending[0].kind === 'discard' && g.me('P2').pending[0].n === 2,
      '消灭后敌方需要弃 2 张（由手牌所有者选择）');
    ok(!g.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_4'), '敌方弃牌完成前东乡仍未入场');
    const disc = g.action('P2', { type: 'discardPick', cards: [0, 1] });
    ok(disc.ok, '敌方弃 2 张应成功：' + (disc.error || ''));
    ok(g.me('P2').hand.length === 2, '敌方手牌 4 → 2');
    ok(g.me('P1').field[2] && g.me('P1').field[2].cardId === 'u_yuyu_4', '目标消灭与敌方弃牌都完成后东乡才入场（落在所选第 3 槽）');
  }
  {
    // 回归：部署时待选把「敌方弃牌」挂到对手身上时，入场事务没收尾前双方都不能结束回合或做其它动作；
    // 待选完成后东乡仍在发起方回合入场、落回原定槽位、当回合不能攻击。
    const g = fresh({ interactive: true });
    const mat = put(g, 'P1', 'u_boc_4', 0);    // Ⅲ 升变材料（配方 Ⅲ×1 → Ⅳ）
    const ownLow = put(g, 'P1', 'u_yan_1', 1); // 己方 Ⅰ 级（候选，凑出多个候选以便挂起选择）
    const lowQb = put(g, 'P2', 'u_mad_1', 0);  // 敌方 Ⅰ 级丘比（候选）
    const hi = put(g, 'P2', 'u_op_3', 1);      // 敌方 Ⅲ 级（不候选，攻击目标对照）
    g.me('P1').hand = [{ cid: 'u_yuyu_4', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.me('P2').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P2').discard = [];
    g.me('P2').grave = [];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 2, materials: [mat.uid] });
    ok(r.ok && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'destroyLowPick',
      '东乡升变后挂起消灭选择：' + (r.error || ''));
    ok((g.me('P1').deploySuspend || []).length === 1, '选择未完成时东乡保存在延迟入场上下文里');
    const turn0 = g.turn;
    const end0 = g.action('P1', { type: 'endTurn' });
    ok(!end0.ok && g.active === 'P1' && g.turn === turn0,
      '入场事务挂起的待选没做完前不能结束回合，实际 active=' + g.active + ' turn=' + g.turn);
    const dep0 = g.action('P1', { type: 'deploy', hand: 0, slot: 2 });
    ok(!dep0.ok && g.me('P1').hand.length === 1 && g.me('P1').field[2] === null,
      '待选没做完前也不能先部署另一张抢占东乡原定槽位：' + (dep0.error || ''));
    const pick = g.action('P1', { type: 'destroyLowPick', uid: lowQb.uid });
    ok(pick.ok && g.me('P2').pending.length === 1 && g.me('P2').pending[0].kind === 'discard',
      '选择敌方丘比消灭后敌方挂起弃 2 张：' + (pick.error || ''));
    ok((g.me('P1').deploySuspend || []).length === 1 && g.me('P2').pending[0].deployResume === true,
      '挂在对手身上的弃牌待选属于本次入场事务');
    const end1 = g.action('P1', { type: 'endTurn' });
    ok(!end1.ok && g.active === 'P1' && g.turn === turn0, '挂在对手身上的弃牌待选没做完前发起方也不能结束回合');
    const dep1 = g.action('P1', { type: 'deploy', hand: 0, slot: 2 });
    ok(!dep1.ok, '挂在对手身上的弃牌待选没做完前发起方不能做其它动作：' + (dep1.error || ''));
    const disc = g.action('P2', { type: 'discardPick', cards: [0, 1] });
    ok(disc.ok, '对手仍能完成本次入场事务的弃牌选择：' + (disc.error || ''));
    const dong = g.me('P1').field[2];
    ok(!!dong && dong.cardId === 'u_yuyu_4', '弃牌完成后东乡在原定第 3 槽入场');
    ok(g.active === 'P1' && g.turn === turn0, '东乡仍在发起方回合入场，回合没有被切走');
    ok(g.me('P1').deploySuspend === undefined && g.me('P2').pending.length === 0,
      '入场事务收尾后不残留延迟上下文与待选');
    ok(dong.sick === true, '续跑入场的东乡仍带部署当回合的召唤失调');
    const atk = g.action('P1', { type: 'attack', uid: dong.uid, target: { kind: 'unit', uid: hi.uid } });
    ok(!atk.ok && String(atk.error || '').indexOf('部署当回合') >= 0,
      '续跑入场的东乡当回合不能攻击：' + (atk.error || ''));
    ok(g.me('P1').field[1] && g.me('P1').field[1].uid === ownLow.uid, '未被选中的己方候选单位仍在场');
  }
  {
    // 回归（非交互路径）：不挂起待选，敌方立即随机弃 2 张，东乡当回合入场并带召唤失调
    const g = fresh();
    const mat = put(g, 'P1', 'u_boc_4', 0);
    put(g, 'P1', 'u_yan_1', 1);
    put(g, 'P2', 'u_mad_1', 0);
    const hi = put(g, 'P2', 'u_op_3', 1);
    g.me('P1').hand = [{ cid: 'u_yuyu_4', uses: 0 }];
    g.me('P2').discard = [];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 2, materials: [mat.uid] });
    ok(r.ok, '非交互路径东乡升变成功：' + (r.error || ''));
    ok(g.me('P1').pending.length === 0 && g.me('P2').pending.length === 0 && g.me('P1').deploySuspend === undefined,
      '非交互路径不挂起待选、不残留延迟上下文');
    ok(g.me('P2').discard.length === 2, '非交互路径敌方立即随机弃 2 张，实际 ' + g.me('P2').discard.length);
    const dong = g.me('P1').field[2];
    ok(!!dong && dong.cardId === 'u_yuyu_4' && dong.sick === true, '非交互路径东乡当回合入场并带召唤失调');
    const atk = g.action('P1', { type: 'attack', uid: dong.uid, target: { kind: 'unit', uid: hi.uid } });
    ok(!atk.ok && String(atk.error || '').indexOf('部署当回合') >= 0, '非交互路径东乡当回合不能攻击：' + (atk.error || ''));
  }
  {
    // 候选的隐匿口径：敌方有非隐匿单位时隐匿单位不可选
    const g = fresh();
    put(g, 'P1', 'u_boc_4', 0);
    const st = put(g, 'P2', 'u_ying_1', 0);  // 隐匿 Ⅰ
    const open = put(g, 'P2', 'u_yan_1', 1); // 非隐匿 Ⅰ
    ok(g.destroyLowTargets('P1', null, 2).indexOf(st) < 0 && g.destroyLowTargets('P1', null, 2).indexOf(open) >= 0,
      '敌方有非隐匿单位时隐匿单位不可选（按通用隐匿口径）');
    g.killUnit(open, true);
    ok(g.destroyLowTargets('P1', null, 2).indexOf(st) >= 0, '敌方只剩隐匿单位时可选');
  }
  {
    // 只有己方候选时挂起并可以选己方单位；敌方空手跳过弃牌
    const g = fresh({ interactive: true });
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const own1 = put(g, 'P1', 'u_yan_1', 1);
    put(g, 'P1', 'u_yan_1', 2);
    put(g, 'P2', 'u_op_3', 0); // Ⅲ，不可选
    g.me('P1').hand = [{ cid: 'u_yuyu_4', uses: 0 }];
    g.me('P2').hand = [];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'destroyLowPick',
      '只有己方 Ⅰ 级候选（≥2 张）时也应挂起选择：' + (r.error || ''));
    const pick = g.action('P1', { type: 'destroyLowPick', uid: own1.uid });
    ok(pick.ok && g.me('P1').grave.some((x) => graveCidOf(x) === 'u_yan_1'), '东乡可以消灭己方等级不大于Ⅱ的单位');
    ok(g.me('P1').pending.length === 0 && g.me('P2').pending.length === 0 &&
      g.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_4'), '敌方空手跳过弃牌并直接完成入场');
  }
  {
    // 敌方装置也能被消灭（单个候选时自动选择）
    const g = fresh({ interactive: true });
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const devLow = g.makeUnit('x_gqux_11', 'P2');
    devLow.sick = false;
    devLow.level = 2;
    g.me('P2').devices.push(devLow);
    put(g, 'P2', 'u_op_3', 0); // Ⅲ，不可选
    g.recalcAll();
    g.me('P1').hand = [{ cid: 'u_yuyu_4', uses: 0 }];
    g.me('P2').hand = [];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok, '东乡部署成功：' + (r.error || ''));
    ok(g.me('P2').devices.length === 0 && g.me('P2').grave.some((x) => graveCidOf(x) === 'x_gqux_11'),
      '东乡可消灭等级不大于Ⅱ的敌方装置并送入阵亡区');
    ok(g.me('P1').field[0] && g.me('P1').field[0].cardId === 'u_yuyu_4', '消灭装置后东乡正常入场');
  }
  {
    // 无目标跳过消灭，但仍令敌方弃牌（不足 2 张弃光）
    const g = fresh({ interactive: true });
    const mat = put(g, 'P1', 'u_boc_4', 0);
    put(g, 'P2', 'u_op_3', 0); // Ⅲ（不候选）
    putDevice(g, 'P2', 'x_gqux_12'); // Ⅴ 装置（不候选）
    g.me('P1').hand = [{ cid: 'u_yuyu_4', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }]; // 只剩 1 张
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 1, materials: [mat.uid] });
    ok(r.ok, '东乡部署成功：' + (r.error || ''));
    ok(g.me('P1').pending.length === 0, '场上没有 ≤Ⅱ 目标时不挂起消灭选择');
    ok(g.me('P2').pending.length === 1 && g.me('P2').pending[0].kind === 'discard' && g.me('P2').pending[0].n === 1,
      '无目标跳过消灭后仍令敌方弃牌（手牌只剩 1 张按实弃 1 张）');
    ok(!g.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_4'), '敌方弃牌前东乡尚未入场');
    const disc = g.action('P2', { type: 'discardPick', cards: [0] });
    ok(disc.ok && g.me('P2').hand.length === 0, '敌方弃光剩余手牌');
    ok(g.me('P1').field[1] && g.me('P1').field[1].cardId === 'u_yuyu_4', '无目标且弃牌完成后东乡正常入场');
  }
  {
    // 进入弃牌区时：己方 ≥Ⅳ（场上按当前等级、场外按印刷等级，含东乡自身）永久 -10/-10；<Ⅳ 不动；重复触发叠加
    const g = fresh();
    const dong = put(g, 'P1', 'u_yuyu_4', 0); // Ⅳ 80/50
    const yuyu = put(g, 'P1', 'u_yuyu_5', 1); // Ⅴ 60/60
    const low = put(g, 'P1', 'u_op_2', 2);    // Ⅱ 25/25
    const dev = putDevice(g, 'P1', 'x_gqux_12'); // Ⅴ 装置 60/60
    g.fireCard('P1', 'u_yuyu_4', 'onDiscard');
    ok(g.permBonus('P1', 'u_yuyu_4').atk === -10 && g.permBonus('P1', 'u_yuyu_4').hp === -10,
      '场外按印刷等级：东乡自身（Ⅳ）也吃 -10/-10');
    ok(g.permBonus('P1', 'u_yuyu_5').atk === -10 && g.permBonus('P1', 'u_mad_5').atk === -10 &&
      g.permBonus('P1', 'u_yuyu_3').atk === 0, '场外 ≥Ⅳ 牌永久 -10/-10，<Ⅳ 牌不动');
    ok(dong.atk === 70 && dong.hpMax === 40, '场上东乡按当前等级 Ⅳ 吃 -10/-10（80/50 → 70/40），实际 ' + dong.atk + '/' + dong.hpMax);
    ok(yuyu.atk === 50 && yuyu.hpMax === 50, '场上友奈 Ⅴ 60/60 → 50/50');
    ok(low.atk === 25 && low.hpMax === 25, '场上 Ⅱ 级 25/25 不动');
    ok(dev.atk === 50 && dev.hpMax === 50, '装置按当前等级 Ⅴ 吃 -10/-10（60/60 → 50/50）');
    ok(dong.atkMod === 0 && dong.hpMod === 0 && low.atkMod === 0, '永久账本不改场上临时加成（atkMod / hpMod 保持 0）');
    g.fireCard('P1', 'u_yuyu_4', 'onDiscard');
    ok(g.permBonus('P1', 'u_yuyu_4').atk === -20 && dong.atk === 60 && dong.hpMax === 30,
      '重复触发叠加（再 -10/-10：账本 -20/-20，东乡 60/30），实际 ' + dong.atk + '/' + dong.hpMax);
  }
  {
    // 当前等级口径：场上按当前等级，场外仍按印刷等级
    const g = fresh();
    put(g, 'P1', 'u_yuyu_4', 0); // 东乡 Ⅳ
    const raised = put(g, 'P1', 'u_mad_2', 1); // 印刷 Ⅱ 20/30
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 4 }, { chosenUnit: raised });
    const lowered = put(g, 'P1', 'u_yuyu_5', 2); // 印刷 Ⅴ 60/60
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 3 }, { chosenUnit: lowered });
    g.fireCard('P1', 'u_yuyu_4', 'onDiscard');
    ok(raised.atk === 10 && raised.hpMax === 20, '印刷 Ⅱ 被提到当前 Ⅳ 的场上单位吃 -10/-10（20/30 → 10/20），实际 ' + raised.atk + '/' + raised.hpMax);
    ok(lowered.atk === 60 && lowered.hpMax === 60, '印刷 Ⅴ 被降到当前 Ⅲ 的场上单位不吃账本（60/60 不变）');
    ok(g.permBonus('P1', 'u_yuyu_5').atk === -10, '场外仍按印刷等级 Ⅴ 吃 -10/-10');
  }
  {
    // 负血单位阵亡
    const g = fresh();
    put(g, 'P1', 'u_yuyu_4', 0);
    const u = put(g, 'P1', 'u_mad_2', 1); // 印刷 Ⅱ 20/30
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 4 }, { chosenUnit: u });
    g.damageUnit(u, 25, {});
    ok(u.hp === 5 && !u.dead, '受 25 伤害后剩 5 血仍在场，实际 ' + u.hp);
    g.fireCard('P1', 'u_yuyu_4', 'onDiscard'); // 上限 30 → 20，当前血 20 - 25 = -5
    ok(u.dead && g.me('P1').field[1] === null, '永久 -10/-10 后负血单位阵亡并离场');
    ok(g.me('P1').grave.some((x) => graveCidOf(x) === 'u_mad_2'), '阵亡单位进入阵亡区');
  }
  {
    // 任何来源进入弃牌区（鹿目圆让 ≥Ⅱ 阵亡改道进弃牌区）
    const g = fresh();
    put(g, 'P1', 'u_mad_6', 0); // 鹿目圆：己方 ≥Ⅱ 阵亡时进弃牌区
    const dong = put(g, 'P1', 'u_yuyu_4', 1);
    g.killUnit(dong, true);
    ok(g.me('P1').discard.some((x) => graveCidOf(x) === 'u_yuyu_4'), '东乡从场上阵亡改道进弃牌区时也触发进入弃牌区时');
    ok(g.permBonus('P1', 'u_yuyu_4').atk === -10 && g.permBonus('P1', 'u_mad_6').atk === -10,
      '进入弃牌区时加永久账本：≥Ⅳ 牌（含东乡自身与鹿目圆）永久 -10/-10');
  }
};
