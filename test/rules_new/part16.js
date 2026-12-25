'use strict';

/**
 * 规则断言（十六）：结城友奈是勇者——毁坏 / 勇者部
 * 3. 毁坏：1 费；敌方场上有单位/装置必选 1 个目标（不可跳过、隐匿按通用、四皇可选中但跳过伤害），
 *    敌方空场可不选目标直接打出；顺序：失 2 生命 → 弃 2 张（手牌所有者选，不足弃光、空手跳过）→
 *    对目标 80 伤害（已离场跳过）或敌方失去 4 生命（四皇在场不落入该分支）。
 * 4. 勇者部：2 费；无任何可放逐目标时入口拒绝不扣费不计次；放逐双方场上单位或装置 1 张（四皇可选中但跳过放逐）；
 *    实际放逐且放逐前当前等级 ≥Ⅳ：抽 4 → 选己方场上 1 张非装置单位（无法升变、回合结束阵亡、立即攻击 1 次），
 *    无友军只抽 4；无条件欠下回合 1 点行动点，可叠加；多步待选续跑进快照、同种子同动作指纹一致。
 */
module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const { Game } = require('../../engine/engine');
  const CARDS = DB.cards;

  function putDevice(g, pid, cid) {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  }
  function cidOf(raw) { return raw && typeof raw === 'object' ? raw.cid : raw; }

  console.log('— 断言 3：毁坏（敌方有目标必选、失血→弃牌→80 伤害/失去 4 生命） —');
  {
    const d = CARDS.c_yuyu_2;
    ok(d.name === '毁坏' && d.cost === 1 && d.target === 'enemyUnit' && d.deviceTargets === true,
      '毁坏：1 费，敌方场上单位或装置为目标（已改名）');
    ok(d.text === '失去 2 点生命，弃 2 张牌，对敌方场上 1 张单位造成 80 点伤害；若没有，敌方失去 4 点生命。',
      '毁坏文案');
    ok(d.optionalTargetIfNone === true && !d.effects.some((e) => e.target === 'chosen') && !d.effects.some((e) => e.op === 'ready'),
      '敌方空场可不选目标直接打出；没有“有目标效果+其它效果”的可跳过结构');
  }
  {
    const g = fresh({ interactive: true });
    const x = put(g, 'P2', 'u_op_2', 0); // Ⅱ 25/25
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'c_yuyu_2', uses: 0 }];
    g.me('P1').life = 10;
    g.me('P1').ap = 3;
    const noTgt = g.action('P1', { type: 'command', hand: 2 });
    ok(!noTgt.ok && String(noTgt.error || '').indexOf('需要选择') >= 0 && g.me('P1').ap === 3 && g.me('P1').life === 10,
      '敌方场上有单位时必须选 1 个目标（不选被拒绝、不扣费不扣血）：' + (noTgt.error || ''));
    const skip = g.action('P1', { type: 'command', hand: 2, skipTarget: true });
    ok(!skip.ok && g.me('P1').ap === 3 && g.me('P1').life === 10, '不可跳过目标（skipTarget 被拒绝）');
    // 被拒绝的行动整局回滚过，重新取一次当前目标
    const xNow = g.me('P2').field[0];
    const r = g.action('P1', { type: 'command', hand: 2, target: { kind: 'unit', uid: xNow.uid } });
    ok(r.ok, '毁坏打出成功：' + (r.error || ''));
    ok(g.me('P1').life === 8, '先失去 2 点生命（10 → 8）');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'discard' && g.me('P1').pending[0].n === 2,
      '接着由手牌所有者选 2 张弃掉（挂起待选）');
    ok(xNow.hp === 25 && !xNow.dead, '弃牌选完之前 80 伤害尚未结算（顺序：失血 → 弃牌 → 伤害）');
    const pk = g.action('P1', { type: 'discardPick', cards: [0, 1] });
    ok(pk.ok, '选择 2 张弃牌成功：' + (pk.error || ''));
    ok(g.me('P1').hand.length === 0 && g.me('P1').discard.filter((z) => cidOf(z) === 'u_yan_1').length === 2,
      '弃掉选中的 2 张手牌');
    ok(xNow.dead && g.me('P2').grave.some((z) => cidOf(z) === 'u_op_2'), '弃牌后对选中的敌方单位造成 80 伤害并击杀');
    ok(g.me('P2').life === 10, '有目标时不进入“敌方失去 4 生命”分支（敌方生命 10 不变）');
    ok(g.me('P1').pending.length === 0 && g.me('P1').commandUses.c_yuyu_2 === 1 && g.me('P1').ap === 2,
      '指令收尾：计次 1 次、扣 1 费、无遗留待选');
    ok(g.me('P1').discard.some((z) => cidOf(z) === 'c_yuyu_2'), '指令牌进弃牌区（未用满 3 次）');
  }
  {
    const g = fresh({ interactive: true });
    const x = put(g, 'P2', 'u_op_2', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'c_yuyu_2', uses: 0 }];
    const r = g.action('P1', { type: 'command', hand: 1, target: { kind: 'unit', uid: x.uid } });
    ok(r.ok && g.me('P1').pending.length === 1 && g.me('P1').pending[0].n === 1,
      '手牌不足 2 张时按实数挂起（剩 1 张只弃 1 张）');
    const pk = g.action('P1', { type: 'discardPick', cards: [0] });
    ok(pk.ok && g.me('P1').hand.length === 0 && x.dead, '弃掉仅剩的 1 张后继续结算 80 伤害');
  }
  {
    const g = fresh({ interactive: true });
    const x = put(g, 'P2', 'u_op_2', 0);
    g.me('P1').hand = [{ cid: 'c_yuyu_2', uses: 0 }];
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: x.uid } });
    ok(r.ok && g.me('P1').pending.length === 0, '空手时跳过弃牌（不挂待选）');
    ok(g.me('P1').life === 8 && x.dead, '空手仍然失去 2 点生命并对目标造成 80 伤害');
  }
  {
    const g = fresh();
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'c_yuyu_2', uses: 0 }];
    g.me('P1').life = 10;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 1 });
    ok(r.ok, '敌方场上没有单位与装置时可不选目标直接打出：' + (r.error || ''));
    ok(g.me('P1').life === 8 && g.me('P1').hand.length === 0, '失去 2 点生命并弃 2 张（手牌 2 → 0）');
    ok(g.me('P2').life === 6, '没有目标：敌方失去 4 点生命（10 → 6）');
    ok(g.me('P1').ap === 2 && g.me('P1').commandUses.c_yuyu_2 === 1, '费用 1 与计次 1 次正常');
  }
  {
    const g = fresh({ interactive: true });
    const boss = put(g, 'P2', 'u_op_5', 0); // 四皇 Ⅴ：不受敌方指令影响
    const hp0 = boss.hp;
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'c_yuyu_2', uses: 0 }];
    g.me('P1').life = 10;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 1, target: { kind: 'unit', uid: boss.uid } });
    ok(r.ok, '四皇可被选为毁坏的目标（指令正常施放）：' + (r.error || ''));
    const pk = g.action('P1', { type: 'discardPick', cards: [0] });
    ok(pk.ok && g.me('P1').life === 8 && g.me('P1').hand.length === 0, '失去 2 点生命并弃牌完成');
    ok(boss.dmg === 0 && boss.hp === hp0 && !boss.dead, '四皇不受敌方指令影响：80 伤害被跳过');
    ok(g.me('P2').life === 10, '场上有四皇目标时不落入“没有目标”分支：敌方不失去 4 生命');
    ok(g.me('P1').ap === 2 && g.me('P1').commandUses.c_yuyu_2 === 1, '照常扣 1 费并计次 1 次');
  }
  {
    const g = fresh({ interactive: true });
    const x = put(g, 'P2', 'u_op_2', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'c_yuyu_2', uses: 0 }];
    g.me('P1').life = 10;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 1, target: { kind: 'unit', uid: x.uid } });
    ok(r.ok && g.me('P1').pending.length === 1, '挂起弃牌待选');
    g.killUnit(x, true); // 目标在伤害结算前离场
    const pk = g.action('P1', { type: 'discardPick', cards: [0] });
    ok(pk.ok, '弃牌后继续结算：' + (pk.error || ''));
    ok(g.me('P2').life === 10 && g.me('P1').pending.length === 0,
      '当前目标已离场则跳过 80 伤害，也不会转为敌方失去 4 生命');
  }
  {
    const g = fresh();
    const dev = putDevice(g, 'P2', 'x_gqux_12'); // Ⅴ 装置 60/60（装置按耐久离场）
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'c_yuyu_2', uses: 0 }];
    g.me('P1').life = 10;
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 1, target: { kind: 'unit', uid: dev.uid } });
    ok(r.ok, '毁坏可选敌方装置为目标：' + (r.error || ''));
    ok(dev.dmg === 80 && dev.hp === -20, '装置承受 80 点伤害（60/60 → 血量 60-80=-20）');
    ok(g.me('P2').life === 10, '装置作目标时不落入“没有目标”分支（敌方生命 10 不变）');
  }
  {
    const g = fresh();
    const hidden = put(g, 'P2', 'u_ying_1', 0); // 隐匿 Ⅰ
    put(g, 'P2', 'u_yan_1', 1);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'c_yuyu_2', uses: 0 }];
    g.me('P1').life = 10;
    g.me('P1').ap = 3;
    const bad = g.action('P1', { type: 'command', hand: 1, target: { kind: 'unit', uid: hidden.uid } });
    ok(!bad.ok && String(bad.error || '').indexOf('隐匿') >= 0 && g.me('P1').ap === 3 && g.me('P1').life === 10,
      '隐匿单位按通用判定不可选（拒绝且不扣费不扣血）：' + (bad.error || ''));
  }

  console.log('— 断言 4：勇者部（放逐选目标、≥Ⅳ 抽 4 并让友军立即攻击、欠 1 点行动点） —');
  {
    const d = CARDS.c_yuyu_3;
    ok(d.name === '勇者部' && d.cost === 2 && !d.target && d.require && d.require.banishTarget,
      '勇者部：2 费、目标由放逐选择处理、入口检查场上可放逐目标');
    ok(d.text === '放逐场上 1 张单位。若其等级不小于Ⅳ，抽 4 张牌，使友方场上 1 张单位立即攻击 1 次，无法升变，回合结束阵亡。下回合开始时失去 1 点行动点。',
      '勇者部文案');
  }
  {
    const g = fresh();
    g.me('P1').hand = [{ cid: 'c_yuyu_3', uses: 0 }];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(!r.ok && String(r.error || '').indexOf('放逐') >= 0, '场上没有可放逐目标时入口拒绝：' + (r.error || ''));
    ok(g.me('P1').ap === 3 && !g.me('P1').commandUses.c_yuyu_3 && g.me('P1').hand.length === 1,
      '被拒绝时不扣费、不计次、指令留在手牌');
  }
  {
    const g = fresh();
    const low = put(g, 'P2', 'u_yan_1', 0); // Ⅰ
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'c_yuyu_3', uses: 0 }];
    g.me('P1').ap = 3;
    const deck0 = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'command', hand: 1 });
    ok(r.ok, '勇者部使用成功：' + (r.error || ''));
    ok(low.dead && g.me('P2').exile.some((z) => cidOf(z) === 'u_yan_1') && g.me('P2').pendingRecall.length === 1,
      '放逐场上 1 张单位（进所有者除外区并登记下回合召回）');
    ok(g.me('P1').hand.length === 1 && g.me('P1').deck.length === deck0,
      '放逐前当前等级 <Ⅳ：不抽牌（手牌与牌库不变）');
    ok(g.me('P1').ap === 1 && g.me('P1').apDebt === 1 && g.me('P1').commandUses.c_yuyu_3 === 1,
      '扣 2 费（3 → 1）、计次 1 次、无条件欠下回合 1 点行动点');
    ok(g.action('P1', { type: 'endTurn' }).ok && g.action('P2', { type: 'endTurn' }).ok && g.active === 'P1',
      '结束双方回合回到 P1 回合');
    ok(g.me('P1').ap === 2 && g.me('P1').apDebt === 0, '下回合行动点 = 3 - 1 债务 = 2，债务清零');
  }
  {
    const g = fresh({ interactive: true });
    const ally = put(g, 'P1', 'u_op_2', 0); // Ⅱ 25/25
    const beast = put(g, 'P2', 'u_yan_6', 0); // Ⅳ 20/25 放逐目标
    const low = put(g, 'P2', 'u_yan_1', 1);   // Ⅰ 20/20 立即攻击目标
    g.me('P1').hand = [{ cid: 'c_yuyu_3', uses: 0 }];
    g.me('P1').ap = 3;
    const deck0 = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '勇者部使用成功：' + (r.error || ''));
    ok(g.me('P1').ap === 1 && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'exilePick',
      '先扣 2 费，并挂起“选择要放逐的单位”');
    ok(g.banishTargets('P1', null).indexOf(ally) >= 0 && g.banishTargets('P1', null).indexOf(beast) >= 0
      && g.banishTargets('P1', null).indexOf(low) >= 0, '放逐候选含双方场上单位（按 03 口径）');
    const pick = g.action('P1', { type: 'exilePick', uid: beast.uid });
    ok(pick.ok, '选敌方 Ⅳ 级单位放逐成功：' + (pick.error || ''));
    ok(beast.dead && g.me('P2').exile.some((z) => cidOf(z) === 'u_yan_6'), '实际放逐（进所有者除外区）');
    ok(g.me('P1').hand.length === 4 && g.me('P1').deck.length === deck0 - 4,
      '放逐前当前等级 ≥Ⅳ：抽 4 张牌');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'ritualAllyPick',
      '接着挂起“选择要立即攻击的己方单位”（多步待选续跑）');
    const snap = g.snapshot();
    const pickAlly = g.action('P1', { type: 'ritualAllyPick', uid: ally.uid });
    ok(pickAlly.ok, '选择友军立即攻击成功：' + (pickAlly.error || ''));
    ok(ally.noUpgradeTurn === g.turn && ally.doomed === true,
      '被选中的友军标记本回合无法升变、回合结束阵亡');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'immediateAttackPick',
      '再挂起立即攻击目标选择（通用规则）');
    const badAtk = g.action('P1', { type: 'immediateAttackPick', target: { kind: 'player' } });
    ok(!badAtk.ok, '敌方场上还有单位时立即攻击不能打玩家：' + (badAtk.error || ''));
    // 被拒绝的行动整局回滚过，重新取一次当前对象
    const allyNow = g.me('P1').field[0];
    const lowNow = g.me('P2').field[1];
    const atk = g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: lowNow.uid } });
    ok(atk.ok, '立即攻击敌方 Ⅰ 级单位成功：' + (atk.error || ''));
    ok(lowNow.dead && allyNow.attacksLeft === 1 && g.me('P1').ap === 1,
      '立即攻击不耗行动点与次数（AP 仍 1、attacksLeft 仍 1）');
    ok(g.me('P1').pending.length === 0 && g.me('P1').apDebt === 1 && g.me('P1').commandUses.c_yuyu_3 === 1,
      '指令收尾：欠 1 点行动点、计次 1 次、无遗留待选');
    const fp = g.fingerprint();
    g.restore(snap);
    const ally2 = g.me('P1').field[0];
    const low2 = g.me('P2').field[1];
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'ritualAllyPick',
      '快照回滚后多步待选停在 ritualAllyPick 这一步');
    g.action('P1', { type: 'ritualAllyPick', uid: ally2.uid });
    g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: low2.uid } });
    ok(g.fingerprint() === fp, '同一多步待选链重跑后指纹一致（快照/回放可复现）');
    g.me('P1').hand.push({ cid: 'u_op_3', uses: 0 }); // Ⅲ，配方 Ⅱ×1
    const up = g.action('P1', { type: 'upgrade', hand: g.me('P1').hand.length - 1, slot: 0, materials: [ally2.uid] });
    ok(!up.ok && String(up.error || '').indexOf('无法参与升变') >= 0,
      '被标记的友军本回合不能参与升变：' + (up.error || ''));
    // 被拒绝的升变整局回滚过，重新取一次当前对象
    const allyEnd = g.me('P1').field[0];
    const e1 = g.action('P1', { type: 'endTurn' });
    ok(e1.ok, '结束 P1 回合：' + (e1.error || ''));
    ok(allyEnd.dead && g.me('P1').grave.some((z) => cidOf(z) === 'u_op_2') && g.me('P1').field[0] === null,
      '被标记的友军回合结束阵亡（进阵亡区、槽位清空）');
    const sp = g.action('P2', { type: 'slotPick', slot: 0 });
    ok(sp.ok, '放逐召回的落点由主人选（02 选槽）：' + (sp.error || ''));
    ok(g.me('P2').field.some((u) => u && u.cardId === 'u_yan_6'), '放逐的牌在主人下回合开始时召回回场');
  }
  {
    const g = fresh({ interactive: true });
    const boss = put(g, 'P2', 'u_op_5', 0); // 四皇 Ⅴ：不受敌方指令影响
    const ally = put(g, 'P1', 'u_op_2', 0);
    g.me('P1').hand = [{ cid: 'c_yuyu_3', uses: 0 }];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok && g.me('P1').pending[0].kind === 'exilePick', '挂起放逐选择');
    ok(g.banishTargets('P1', null).indexOf(boss) >= 0, '敌方四皇可被选为放逐目标（可选中）');
    const pick = g.action('P1', { type: 'exilePick', uid: boss.uid });
    ok(pick.ok, '选择四皇：' + (pick.error || ''));
    ok(!boss.dead && boss.dmg === 0 && g.me('P2').field[0] === boss,
      '四皇不受敌方指令影响：放逐整段跳过（仍在场）');
    ok(g.me('P1').hand.length === 0 && g.me('P1').pending.length === 0,
      '条件分支整段跳过：不抽 4 张、不挂立即攻击选择');
    ok(ally.noUpgradeTurn === undefined && !ally.doomed, '友军不被标记无法升变/阵亡');
    ok(g.me('P1').ap === 1 && g.me('P1').apDebt === 1 && g.me('P1').commandUses.c_yuyu_3 === 1,
      '仍扣 2 费、计次 1 次并欠下回合 1 点行动点');
  }
  {
    const g = fresh({ interactive: true });
    const beast = put(g, 'P2', 'u_yan_6', 0); // 唯一候选（敌方 Ⅳ）
    g.me('P1').hand = [{ cid: 'c_yuyu_3', uses: 0 }];
    g.me('P1').ap = 3;
    const deck0 = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '唯一候选自动放逐并续跑：' + (r.error || ''));
    ok(beast.dead && g.me('P1').hand.length === 4 && g.me('P1').deck.length === deck0 - 4, '等级 ≥Ⅳ 抽 4 张');
    ok(g.me('P1').pending.length === 0 && g.me('P1').apDebt === 1 && g.me('P1').commandUses.c_yuyu_3 === 1,
      '没有可立即攻击的己方单位时跳过并仍抽 4，指令收尾（欠 1 点行动点）');
  }
  {
    const g = fresh({ interactive: true });
    const dev = putDevice(g, 'P1', 'x_gqux_12'); // 己方装置：不是“己方场上单位”
    const beast = put(g, 'P2', 'u_yan_6', 0);
    g.me('P1').hand = [{ cid: 'c_yuyu_3', uses: 0 }];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'exilePick',
      '候选含双方场上单位与装置：挂起放逐选择');
    ok(g.banishTargets('P1', null).indexOf(dev) >= 0, '装置也是放逐候选（按 03 口径）');
    const pk = g.action('P1', { type: 'exilePick', uid: beast.uid });
    ok(pk.ok && beast.dead, '放逐敌方 Ⅳ 熔岩巨兽');
    ok(g.me('P1').hand.length === 4, '仍抽 4 张牌');
    ok(dev.dmg === 0 && !dev.doomed && dev.noUpgradeTurn === undefined && g.me('P1').pending.length === 0,
      '装置不算“己方场上单位”：不挂立即攻击选择、不标记装置');
  }
  {
    const g = fresh();
    const lowA = put(g, 'P2', 'u_yan_1', 0);
    g.me('P1').hand = [{ cid: 'c_yuyu_3', uses: 0 }, { cid: 'c_yuyu_3', uses: 0 }];
    g.me('P1').ap = 6;
    const r1 = g.action('P1', { type: 'command', hand: 0 });
    ok(r1.ok && lowA.dead && g.me('P1').ap === 4 && g.me('P1').apDebt === 1,
      '第一张勇者部（Ⅰ 级目标）：扣 2 费（6 → 4）并欠 1 点行动点：' + (r1.error || ''));
    const lowB = put(g, 'P2', 'u_yan_1', 1);
    const r2 = g.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok && lowB.dead && g.me('P1').ap === 2 && g.me('P1').apDebt === 2,
      '第二张勇者部：欠的行动点无条件叠加（债务 2）：' + (r2.error || ''));
    ok(g.action('P1', { type: 'endTurn' }).ok && g.action('P2', { type: 'endTurn' }).ok && g.active === 'P1',
      '结束双方回合回到 P1 回合');
    ok(g.me('P1').ap === 1 && g.me('P1').apDebt === 0, '下回合行动点 = max(0, 3 - 2 债务) = 1，债务清零');
  }
  {
    const mkSeed = (seed) => {
      const g = new Game({
        p1: 'A', p2: 'B',
        deckP1: t.deck('a', [['u_yan_1', 30]]), deckP2: t.deck('b', [['u_yan_1', 30]]),
        seed, config: { interactive: true }
      });
      g.first = 'P1';
      g.active = 'P1';
      g.action('P1', { type: 'mulligan', cards: [] });
      g.action('P2', { type: 'mulligan', cards: [] });
      return g;
    };
    const build = (seed) => {
      const g = mkSeed(seed);
      const ally = put(g, 'P1', 'u_op_2', 0);
      const beast = put(g, 'P2', 'u_yan_6', 0);
      const low = put(g, 'P2', 'u_yan_1', 1);
      g.me('P1').hand = [{ cid: 'c_yuyu_3', uses: 0 }];
      g.me('P1').ap = 3;
      g.action('P1', { type: 'command', hand: 0 });
      g.action('P1', { type: 'exilePick', uid: beast.uid });
      g.action('P1', { type: 'ritualAllyPick', uid: ally.uid });
      g.action('P1', { type: 'immediateAttackPick', target: { kind: 'unit', uid: low.uid } });
      return g;
    };
    const a = build(20261225);
    const b = build(20261225);
    ok(a.fingerprint() === b.fingerprint(), '同种子同动作（勇者部多步待选）指纹一致：' + a.fingerprint() + ' vs ' + b.fingerprint());
    ok(a.me('P1').apDebt === 1 && a.me('P2').life === 10, '该序列已走到收尾（欠 1 点行动点、未打玩家）');
  }
};
