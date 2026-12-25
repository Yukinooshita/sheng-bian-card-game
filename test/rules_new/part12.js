'use strict';

/**
 * 规则断言（十二）：放逐（除外 → 当前回合号 + 1 的回合开始时召回并部署）
 * 1. 放逐目标在双方场上单位与装置中由玩家选择（不含来源自身，敌方按隐匿判定，排除 noExile）；
 * 2. 目标立即进所有者除外区并触发 onExile，记下放逐前当前等级与格挡，登记下回合待召回；
 * 3. 下回合开始召回步骤早于抽牌与耐久：先除外区回手牌，再按通用选位部署（装置直接入装置区），
 *    无空槽留手牌；部署不耗 AP、不看等级配方，走完整部署流程（触发部署时/部署后）；取消等级≥Ⅳ眩晕；
 * 4. 非交互使用随机源可复现；待召回队列进快照；非当前回合方可以提交 slotPick。
 */
module.exports = function run(t) {
  const { ok, fresh, put } = t;
  const { Game } = require('../../engine/engine');

  console.log('— 放逐：选择目标、立即进除外区、触发 onExile、登记待召回 —');
  {
    const g = fresh({ interactive: true, drawPerUnusedAp: false });
    const y = put(g, 'P1', 'u_yuyu_5', 0); // 结城友奈 Ⅴ
    const own = put(g, 'P1', 'u_yan_1', 1);
    const foeU = put(g, 'P2', 'x_chuunibyou_5', 0); // 凸守早苗 Ⅲ：除外时拿 2 张妄想
    foeU.blockGranted = true;
    g.recalcAll();
    g.me('P2').hand = [];
    g.fire(y, 'onDeploy', {});
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'exilePick',
      '真人有多个候选时应挂起 exilePick 让玩家选择放逐目标');
    ok(g.banishTargets('P1', y.uid).indexOf(own) >= 0 && g.banishTargets('P1', y.uid).indexOf(foeU) >= 0,
      '放逐候选应包含双方场上单位（不含来源自身）');
    ok(g.banishTargets('P1', y.uid).indexOf(y) < 0, '放逐候选应排除来源自身');
    const selfPick = g.action('P1', { type: 'exilePick', uid: y.uid });
    ok(!selfPick.ok && g.me('P1').pending.length === 1, '选择来源自身放逐应被拒绝且待选保留');
    const pick = g.action('P1', { type: 'exilePick', uid: foeU.uid });
    ok(pick.ok, '选择敌方单位放逐应成功：' + (pick.error || ''));
    const ownNow = g.unitOnField(own.uid);
    ok(g.me('P2').field[0] === null && g.unitOnField(foeU.uid) === null && !!ownNow && !ownNow.dead,
      '被放逐单位应立即移出场上，其它单位不受影响');
    ok(g.me('P2').exile.length === 1 && g.me('P2').exile[0] && g.me('P2').exile[0].cid === 'x_chuunibyou_5' &&
      g.me('P2').exile[0].block === true,
    '被放逐的牌应立即进入其所有者除外区并保留格挡标记');
    ok(g.me('P2').hand.filter((h) => h.cid === 'x_chuunibyou_ct1').length === 2,
      '放逐应立即触发被放逐牌的 onExile 效果（凸守早苗拿 2 张妄想）');
    const rec = (g.me('P2').pendingRecall || [])[0];
    ok(rec && rec.cid === 'x_chuunibyou_5' && rec.turn === g.turn + 1 && rec.level === 3 && rec.block === true,
      '待召回队列应记录 cid、下回合、放逐前当前等级与格挡，实际 ' + JSON.stringify(rec));
    ok((g.returns || []).length === 0, '放逐不再写入旧 returns 队列');
  }

  console.log('— 放逐候选排除 noExile 与按隐匿规则不可选的敌方单位 —');
  {
    const g = fresh({ interactive: true });
    const y = put(g, 'P1', 'u_yuyu_5', 0);
    const noEx = put(g, 'P2', 'x_chuunibyou_2', 0); // 小鸟游十花：noExile
    const visible = put(g, 'P2', 'u_yan_1', 1);
    const hidden = put(g, 'P2', 'x_haruhi_1', 2); // 古河：隐匿
    put(g, 'P1', 'u_yan_1', 1); // 再添一个己方候选，让真人挂起选择
    g.fire(y, 'onDeploy', {});
    const list = g.banishTargets('P1', y.uid);
    ok(list.indexOf(noEx) < 0, 'noExile 单位不能作为放逐目标');
    ok(list.indexOf(visible) >= 0 && list.indexOf(hidden) < 0,
      '敌方场上还有非隐匿单位时，隐匿单位不能被选为放逐目标');
    const badNoEx = g.action('P1', { type: 'exilePick', uid: noEx.uid });
    ok(!badNoEx.ok && /不能被放逐/.test(badNoEx.error || ''), '选择 noExile 目标应被拒绝：' + (badNoEx.error || 'ok'));
    const badHidden = g.action('P1', { type: 'exilePick', uid: hidden.uid });
    ok(!badHidden.ok && /隐匿/.test(badHidden.error || ''), '选择隐匿目标应被拒绝：' + (badHidden.error || 'ok'));
    ok(g.me('P1').pending.length === 1, '非法选择后待选保留');
    const r = g.action('P1', { type: 'exilePick', uid: visible.uid });
    ok(r.ok && g.unitOnField(visible.uid) === null && g.me('P1').pending.length === 0,
      '选择合法敌方单位放逐应成功：' + (r.error || ''));
  }

  console.log('— 放逐召回：非当前回合方选槽、等级/格挡跨区保留、不耗 AP、续跑回合开始 —');
  {
    const g = fresh({ interactive: true, drawPerUnusedAp: false });
    const y = put(g, 'P1', 'u_yuyu_5', 0);
    const origin = put(g, 'P1', 'u_yan_1', 1); // Ⅰ 级，用 buff 改成当前等级 Ⅲ
    origin.blockGranted = true;
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 3, atk: 0, hp: 0 }, { chosenUnit: origin });
    g.recalcAll();
    ok(origin.level === 3, '放逐前单位当前等级应为 Ⅲ');
    g.fire(y, 'onDeploy', {}); // 唯一候选（己方 origin）走自动放逐
    ok(origin.dead && g.me('P1').field[1] === null, '唯一候选应自动被放逐');
    const rec0 = (g.me('P1').pendingRecall || [])[0];
    ok(rec0 && rec0.level === 3 && rec0.block === true && rec0.turn === g.turn + 1,
      '待召回队列应记下放逐前当前等级 Ⅲ 与格挡，实际 ' + JSON.stringify(rec0));
    const p2Deck0 = g.me('P2').deck.length;
    const end = g.action('P1', { type: 'endTurn' });
    ok(end.ok && g.active === 'P2' && g.turn === 2, '应进入 P2 第 2 回合：' + (end.error || ''));
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'slotPick',
      '被放逐牌主人 P1（非当前回合方）有 ≥2 空槽时应挂起 slotPick');
    const v1 = g.view('P1');
    ok(v1.me.pending.length === 1 && v1.me.pending[0].kind === 'slotPick', 'P1 视角能看到自己的 slotPick 待选');
    ok(g.view('P2').foe.pending === 1 && g.specView().me.pending.length === 0, '对手与观战视角不暴露待选内容');
    ok(g.me('P1').field[1] === null && g.me('P1').field[2] === null && g.me('P1').exile.length === 0,
      '待选完成前：牌已从除外区取出、尚未入场');
    ok(g.me('P2').deck.length === p2Deck0, '待选完成前不得提前抽回合开始牌，实际牌库 ' + g.me('P2').deck.length);
    const badSlot = g.action('P1', { type: 'slotPick', slot: 0 });
    ok(!badSlot.ok && g.me('P1').pending.length === 1, '选已被占用的槽应被拒绝且待选保留');
    const ap0 = g.me('P1').ap;
    const sp = g.action('P1', { type: 'slotPick', slot: 2 });
    ok(sp.ok, '非当前回合方 P1 可以在自己 pending slotPick 中提交：' + (sp.error || ''));
    const back = g.me('P1').field[2];
    ok(back && back.cardId === 'u_yan_1', '放逐召回的非装置单位应部署到所选空槽（第 3 槽）');
    ok(back && back.level === 3, '放逐召回部署应保留放逐前当前等级 Ⅲ，实际 ' + (back && back.level));
    ok(back && back.blockGranted === true && back.blockUsed === false, '放逐召回应保留可用格挡');
    ok(back && back.stunned === false, '放逐召回不再眩晕');
    ok(g.me('P1').ap === ap0, '放逐召回部署不消耗行动点');
    ok(g.me('P2').deck.length === p2Deck0 - g.cfg.drawPerTurn,
      '选槽完成后应续跑回合开始抽牌（抽 ' + g.cfg.drawPerTurn + ' 张），实际牌库 ' + g.me('P2').deck.length);
    ok(g.me('P1').turnStartResume === undefined && g.me('P2').turnStartResume === undefined,
      '续跑结束后不残留回合开始延迟上下文');
    ok(g.history.some((x) => x.pid === 'P1' && x.action.type === 'slotPick' && x.action.slot === 2),
      '非当前回合方的 slotPick 动作进入 history');
  }

  console.log('— 放逐召回：装置直接落装置区、不挂 slotPick —');
  {
    const g = fresh({ interactive: true, drawPerUnusedAp: false });
    const y = put(g, 'P1', 'u_yuyu_5', 0);
    const dev = g.makeUnit('x_blacksouls2_7', 'P2'); // 怀表：装置
    dev.blockGranted = true;
    g.me('P2').devices.push(dev);
    g.recalcAll();
    g.fire(y, 'onDeploy', {});
    ok(dev.dead && g.me('P2').devices.length === 0, '放逐可以选中装置并把它移出装置区');
    const rec = (g.me('P2').pendingRecall || [])[0];
    ok(rec && rec.cid === 'x_blacksouls2_7' && rec.block === true, '装置放逐同样登记待召回并保留格挡');
    const deck0 = g.me('P2').deck.length;
    const end = g.action('P1', { type: 'endTurn' });
    ok(end.ok, 'P1 结束回合应成功：' + (end.error || ''));
    ok(g.me('P2').pending.length === 0, '装置放逐召回不挂 slotPick');
    ok(g.me('P2').devices.length === 1 && g.me('P2').devices[0].cardId === 'x_blacksouls2_7',
      '装置放逐召回应直接落装置区');
    ok(g.me('P2').devices[0] && g.me('P2').devices[0].blockGranted === true, '装置放逐召回保留格挡');
    ok(g.me('P2').hand.every((h) => h.cid !== 'x_blacksouls2_7'), '装置放逐召回不应留在手牌');
    ok(g.me('P2').deck.length === deck0 - g.cfg.drawPerTurn,
      '装置放逐召回落场后应续跑回合开始抽牌，实际牌库 ' + g.me('P2').deck.length);
  }

  console.log('— 放逐召回：没有空部署槽时留在手牌 —');
  {
    const g = fresh({ interactive: true, drawPerUnusedAp: false });
    const y = put(g, 'P1', 'u_yuyu_5', 0);
    const target = put(g, 'P2', 'u_yan_1', 0);
    g.fire(y, 'onDeploy', {}); // P2 仅 1 个单位：自动放逐
    ok(target.dead, '唯一候选应自动被放逐');
    put(g, 'P2', 'u_yan_1', 0);
    put(g, 'P2', 'u_yan_1', 1);
    put(g, 'P2', 'u_yan_1', 2);
    g.me('P2').hand = [];
    const end = g.action('P1', { type: 'endTurn' });
    ok(end.ok, 'P1 结束回合应成功：' + (end.error || ''));
    ok(g.me('P2').pending.length === 0, '满场时放逐召回不应挂 slotPick');
    ok(g.me('P2').field.every((u) => u && u.cardId === 'u_yan_1'), '满场时不应覆盖已有单位');
    ok(g.me('P2').hand.some((h) => h.cid === 'u_yan_1'), '没有空槽时被放逐的牌应留在所有者手牌');
    ok(g.me('P2').exile.length === 0, '召回后应从除外区移除');
  }

  console.log('— 放逐召回：取消等级 ≥ Ⅳ 眩晕，部署时仍触发 —');
  {
    const g = fresh({ interactive: true, drawPerUnusedAp: false });
    const y = put(g, 'P1', 'u_yuyu_5', 0);
    const boss = put(g, 'P2', 'u_op_5', 0); // 四皇 Ⅴ：部署时眩晕双方 ≤Ⅱ
    const low = put(g, 'P2', 'u_yan_1', 1);
    g.me('P2').hand = [];
    g.fire(y, 'onDeploy', {}); // P2 有 boss 与 low 两个候选：真人挂起选择
    const pick = g.action('P1', { type: 'exilePick', uid: boss.uid });
    ok(pick.ok && boss.dead, '选择四皇放逐应成功：' + (pick.error || ''));
    const end = g.action('P1', { type: 'endTurn' });
    ok(end.ok && g.active === 'P2' && g.turn === 2, '应进入 P2 第 2 回合：' + (end.error || ''));
    ok(g.me('P2').pending.length === 1 && g.me('P2').pending[0].kind === 'slotPick',
      '放逐召回的非装置单位有 ≥2 空槽时应按通用选位选槽');
    const sp = g.action('P2', { type: 'slotPick', slot: 0 });
    ok(sp.ok, '选槽部署应成功：' + (sp.error || ''));
    const back = g.me('P2').field[0];
    ok(back && back.cardId === 'u_op_5', '放逐召回的四皇应部署到选定槽位');
    ok(back && back.stunned === false, '等级 ≥Ⅳ 的被放逐牌召回不再眩晕');
    ok(low.stunned === true, '放逐召回部署走完整部署流程：触发四皇部署时眩晕双方 ≤Ⅱ 单位');
  }

  console.log('— 放逐召回：部署后效果同样触发 —');
  {
    const g = fresh({ interactive: true, drawPerUnusedAp: false });
    const y = put(g, 'P1', 'u_yuyu_5', 0);
    const har = put(g, 'P2', 'x_haruhi_2', 0); // 凉宫：部署后相邻己方 +15/+15
    const ally = put(g, 'P2', 'u_yan_1', 1);
    const atk0 = ally.atk;
    const hp0 = ally.hpMax;
    g.fire(y, 'onDeploy', {});
    const pick = g.action('P1', { type: 'exilePick', uid: har.uid });
    ok(pick.ok && har.dead, '选择凉宫放逐应成功：' + (pick.error || ''));
    const end = g.action('P1', { type: 'endTurn' });
    ok(end.ok && g.active === 'P2', '应进入 P2 第 2 回合：' + (end.error || ''));
    const sp = g.action('P2', { type: 'slotPick', slot: 0 });
    ok(sp.ok, '选槽部署应成功：' + (sp.error || ''));
    ok(g.me('P2').field[0] && g.me('P2').field[0].cardId === 'x_haruhi_2', '凉宫应回到第 1 槽');
    ok(ally.atk === atk0 + 15 && ally.hpMax === hp0 + 15,
      '放逐召回走完整部署流程应触发部署后效果：相邻己方 +15/+15，实际 ' + ally.atk + '/' + ally.hpMax);
  }

  console.log('— 放逐：非交互走随机源可复现，待召回队列进快照/回滚 —');
  {
    const mk = (seed) => {
      const g = new Game({
        p1: 'A', p2: 'B',
        deckP1: t.deck('a', [['u_yan_1', 20]]),
        deckP2: t.deck('b', [['u_yan_1', 20]]),
        seed,
        config: {}
      });
      g.first = 'P1';
      g.active = 'P1';
      g.action('P1', { type: 'mulligan', cards: [] });
      g.action('P2', { type: 'mulligan', cards: [] });
      const y = put(g, 'P1', 'u_yuyu_5', 0);
      put(g, 'P1', 'u_yan_1', 1);
      put(g, 'P2', 'u_yan_1', 0);
      put(g, 'P2', 'u_yan_1', 1);
      g.fire(y, 'onDeploy', {});
      return g;
    };
    const gA = mk(20261225);
    const gB = mk(20261225);
    ok(gA.me('P1').pending.length === 0 && gA.me('P2').pending.length === 0, '非交互放逐不挂起待选');
    ok(gA.fingerprint() === gB.fingerprint(), '同种子非交互放逐结果应一致（可复现）');
    const totalRecalls = gA.me('P1').pendingRecall.length + gA.me('P2').pendingRecall.length;
    ok(totalRecalls === 1, '非交互放逐应登记一条待召回记录，实际 ' + totalRecalls);
    const bad = gA.action('P1', { type: 'deploy', hand: 99 });
    ok(!bad.ok, '非法操作应被拒绝');
    ok(gA.me('P1').pendingRecall.length + gA.me('P2').pendingRecall.length === 1,
      '待召回队列随玩家状态进入快照，回滚后不丢');
  }
};
