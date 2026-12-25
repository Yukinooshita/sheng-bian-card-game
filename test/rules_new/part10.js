'use strict';

/**
 * 规则断言（十）：部署时机
 * 「部署时/部署前/战吼」入场前结算（期间单位不在场）；「部署后」入场并重算之后结算（可计入自身）；
 * 含待选的部署时效果中断后保存未入场单位，续跑保持「链完 → 入场 → 部署后」。
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;
  const { Game, DECKS, replay } = require('../../engine/engine');

  console.log('— 断言 A：部署时效果结算时单位不在场，且不能被自己的可选目标选中 —');
  {
    const g = fresh({ interactive: true });
    put(g, 'P2', 'u_yan_1', 0);
    put(g, 'P2', 'u_yan_1', 1);
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_5'), slot: 0, materials: [mat.uid] });
    ok(r.ok, '升变为虹夏应成功：' + (r.error || ''));
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'suppress', '部署时压制效果应挂起待选');
    const ctx = (g.me('P1').deploySuspend || [])[0];
    ok(!!ctx && ctx.unit && ctx.unit.cardId === 'u_boc_5', '待选期间虹夏应保存在未入场的延迟上下文里');
    const selfUid = ctx ? ctx.unit.uid : null;
    ok(g.unitOnField(selfUid) === null && g.me('P1').field.every((x) => !x), '部署时效果结算期间虹夏不在场');
    ok(g.suppressTargets('P1').every((u) => u.uid !== selfUid), '虹夏不在自己的压制候选里');
    const bad = g.action('P1', { type: 'suppressPick', uid: selfUid });
    ok(!bad.ok, '选择尚未入场的自己作为压制目标应被拒绝');
    ok(g.me('P1').pending.length === 1 && g.unitOnField(selfUid) === null,
      '被拒绝的选择不消耗待选，虹夏仍不入场');
  }

  console.log('— 断言 B1：「部署时」牌在入场前结算 —');
  {
    const g = fresh();
    const mat = put(g, 'P1', 'u_yan_1', 0);
    let saw = null;
    let calls = 0;
    const orig = g.draw.bind(g);
    g.draw = function draw(pid, n, reason) {
      calls++;
      if (saw === null) saw = g.me('P1').field.some((u) => u && u.cardId === 'x_revuestar_2');
      return orig(pid, n, reason);
    };
    const deck0 = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'x_revuestar_2'), materials: [mat.uid] });
    g.draw = orig;
    ok(r.ok && calls === 1, '露崎真昼部署时应抽 2 张（一次抽牌），实际调用 ' + calls + ' 次：' + (r.error || ''));
    ok(saw === false, '「部署时」效果结算时真昼尚未在场');
    ok(g.me('P1').deck.length === deck0 - 2, '应抽走 2 张牌，实际 ' + (deck0 - g.me('P1').deck.length));
    ok(g.me('P1').field.filter(Boolean).some((u) => u.cardId === 'x_revuestar_2'), '部署完成后真昼才入场');
  }

  console.log('— 断言 B2：「部署后」牌入场后结算，并可计入自身 —');
  {
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0);
    put(g, 'P1', 'u_yan_1', 1);
    put(g, 'P2', 'u_yan_1', 0);
    let saw = null;
    let calls = 0;
    const orig = g.draw.bind(g);
    g.draw = function draw(pid, n, reason) {
      calls++;
      if (saw === null) saw = g.me('P1').field.some((u) => u && u.cardId === 'u_gak_1');
      return orig(pid, n, reason);
    };
    const deck0 = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_gak_1'), slot: 2 });
    g.draw = orig;
    ok(r.ok && calls === 1, '太郎丸入场后场上单位总数 3+1=4，应抽 1 张：' + (r.error || ''));
    ok(saw === true, '「部署后」效果结算时太郎丸已经入场');
    ok(g.me('P1').deck.length === deck0 - 1, '应抽走 1 张牌，实际 ' + (deck0 - g.me('P1').deck.length));
  }
  {
    // 边界：入场前总数 2，计入自身后总数 3 < 4，不抽牌（证明计数里算上了自己而不是入场前）
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0);
    put(g, 'P2', 'u_yan_1', 0);
    const deck0 = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_gak_1'), slot: 1 });
    ok(r.ok && g.me('P1').deck.length === deck0,
      '太郎丸入场后场上单位总数只有 3，不抽牌，实际抽了 ' + (deck0 - g.me('P1').deck.length));
  }
  {
    // 鲁帕「部署后：己方场上所有单位 +10 防御」：入场后结算，自己也在受惠名单里
    const g = fresh();
    const mate = put(g, 'P1', 'u_yan_1', 0);
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'x_kessoku_1'), slot: 1 });
    ok(r.ok, '鲁帕应能直接部署：' + (r.error || ''));
    const rupa = g.me('P1').field.filter(Boolean).find((u) => u.cardId === 'x_kessoku_1');
    ok(!!rupa && rupa.kw.defense === 10 && mate.kw.defense === 10,
      '鲁帕「部署后」给己方所有单位 +10 防御（含自身），实际 鲁帕 ' +
      (rupa ? rupa.kw.defense : '未入场') + ' / 友军 ' + mate.kw.defense);
  }
  {
    // 实久瑠「部署时，相邻单位 +15/+15」：入场前没有落点，入场后按槽位找相邻
    const g = fresh();
    const left = put(g, 'P1', 'u_yan_1', 0);
    const right = put(g, 'P1', 'u_yan_1', 2);
    const mat = put(g, 'P1', 'u_yan_1', 1);
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'x_haruhi_2'), materials: [mat.uid] });
    ok(r.ok, '实久瑠应能升变入场：' + (r.error || ''));
    ok(left.atk === 20 && right.atk === 20,
      '实久瑠入场后两侧相邻单位各 +15/+15（5→20），实际 ' + left.atk + ' / ' + right.atk);
  }

  console.log('— 断言 C：含待选的部署时效果续跑后顺序正确（链完 → 入场 → 部署后） —');
  {
    const g = fresh({ interactive: true });
    put(g, 'P1', 'x_keion_1', 1); // 小佐和：己方单位部署后 +10/+10
    const e = put(g, 'P2', 'u_yan_1', 0); // 5 血，低于虹夏 45 血会追问第二次
    const mat = put(g, 'P1', 'u_boc_4', 0);
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_5'), slot: 0, materials: [mat.uid] });
    ok(r.ok && g.me('P1').pending.length === 1, '虹夏部署时挂起压制待选：' + (r.error || ''));
    const first = g.action('P1', { type: 'suppressPick', uid: e.uid });
    ok(first.ok && g.me('P1').pending.length === 1, '选到 5 血敌方单位后应追问第二次：' + (first.error || ''));
    ok(!g.me('P1').field.some((u) => u && u.cardId === 'u_boc_5'), '待选没做完之前虹夏不入场');
    const second = g.action('P1', { type: 'suppressPick', uid: e.uid });
    ok(second.ok && g.me('P1').pending.length === 0, '第二次选择完成后待选清空：' + (second.error || ''));
    const now = g.me('P1').field.filter(Boolean).find((u) => u.cardId === 'u_boc_5');
    ok(!!now && g.me('P1').field[0] === now, '待选完成后虹夏在落点（第 1 槽）入场');
    ok(g.me('P1').deploySuspend === undefined, '入场事务结束后不残留延迟上下文');
    ok(now.atkMod === 10 && now.hpMod === 10,
      '虹夏入场后才触发己方单位部署后（小佐和 +10/+10），实际 atkMod ' + now.atkMod + ' / hpMod ' + now.hpMod);
    ok(g.me('P2').field[0].suppress === 2, '两次压制都落在敌方单位上（2 层）');
    // 日志顺序证明：压制结算 → 入场 → 己方单位部署后
    const logs = g.logs;
    const iSup = logs.findIndex((s) => s.text.indexOf('被压制') >= 0);
    const iEnter = logs.findIndex((s) => s.text.indexOf('伊地知虹夏') >= 0 && s.text.indexOf('第 1 槽') >= 0);
    const iAlly = logs.findIndex((s) => s.text.indexOf('部署后攻击 +10') >= 0);
    ok(iSup >= 0 && iEnter > iSup && iAlly > iEnter,
      '日志顺序应为 压制 → 入场 → 部署后，实际下标 ' + iSup + ' / ' + iEnter + ' / ' + iAlly);
  }

  console.log('— 断言 D：含部署时待选的对局可重放且确定性一致 —');
  {
    const bocchi = DECKS.find((d) => d.id === 'bocchi');
    function answerPending(game, pid) {
      const me = game.me(pid);
      const item = (me.pending || [])[0];
      if (!item) return null;
      if (item.kind === 'suppress') {
        const list = game.suppressTargets(pid);
        if (!list.length) return game.action(pid, { type: 'suppressPick', skip: true });
        return game.action(pid, { type: 'suppressPick', uid: list[0].uid });
      }
      if (item.kind === 'discardPick') {
        const need = item.n || 1;
        const idxs = [];
        for (let i = 0; i < me.hand.length && idxs.length < need; i++) idxs.push(i);
        return game.action(pid, { type: 'discardPick', cards: idxs });
      }
      if (item.kind === 'slotPick') {
        const slot = (item.slots || []).find((s) => !me.field[s]);
        if (slot == null) return null;
        return game.action(pid, { type: 'slotPick', slot });
      }
      return null;
    }
    function runBocchi(seed) {
      const g = new Game({
        p1: '回放甲', p2: '回放乙',
        deckP1: bocchi, deckP2: bocchi,
        seed,
        config: { interactive: true }
      });
      g.action('P1', { type: 'mulligan', cards: [] });
      g.action('P2', { type: 'mulligan', cards: [] });
      let sawDeployPending = false;
      let guard = 0;
      while (g.phase === 'play' && guard++ < 400) {
        const pid = g.active;
        const me = g.me(pid);
        if (me.pending && me.pending.length) {
          const item = me.pending[0];
          if (item.kind === 'suppress' && item.sourceUid && g.unitOnField(item.sourceUid) === null) sawDeployPending = true;
          const pr = answerPending(g, pid);
          if (pr && pr.ok) continue;
          break;
        }
        let acted = false;
        const slot = me.field.findIndex((x) => !x);
        for (let i = 0; i < me.hand.length && !acted; i++) {
          const def = CARDS[me.hand[i].cid];
          if (!def || def.type !== 'unit') continue;
          if (def.level !== 1 && !(def.kw && (def.kw.directDeploy || def.kw.directDeployIfSole))) continue;
          if (slot < 0) break;
          const r = g.action(pid, { type: 'deploy', hand: i, slot });
          if (r.ok) acted = true;
        }
        if (acted) continue;
        const us = me.field.filter(Boolean);
        for (let i = 0; i < me.hand.length && !acted; i++) {
          const def = CARDS[me.hand[i].cid];
          if (!def || def.type !== 'unit' || def.level < 2) continue;
          for (let k = 0; k < us.length && !acted; k++) {
            if (!g.matchRecipe(def.level, [us[k]])) continue;
            // 材料先离场：可选落点 = 现有空槽 + 材料槽，取第一个（真人升变必须传 slot）
            const mats = new Set([us[k].uid]);
            let dest = -1;
            for (let s = 0; s < me.field.length; s++) {
              if (!me.field[s] || mats.has(me.field[s].uid)) { dest = s; break; }
            }
            if (dest < 0) continue;
            const r = g.action(pid, { type: 'upgrade', hand: i, slot: dest, materials: [us[k].uid] });
            if (r.ok) acted = true;
          }
        }
        if (acted) continue;
        const attacker = me.field.filter(Boolean).find((u) => (u.attacksLeft || 0) > 0 && !u.sick && !u.stunned);
        const target = g.foe(pid).field.filter(Boolean).find((u) => g.targetable(pid, u));
        if (attacker && target && me.ap >= g.cfg.attackCost) {
          const r = g.action(pid, { type: 'attack', uid: attacker.uid, target: { kind: 'unit', uid: target.uid } });
          if (r.ok) continue;
        }
        const end = g.action(pid, { type: 'endTurn' });
        if (!end.ok) break;
      }
      return { g, sawDeployPending };
    }
    let sample = null;
    for (let s = 1; s <= 40 && !sample; s++) {
      const out = runBocchi(s);
      if (out.sawDeployPending) sample = { seed: s, g: out.g };
    }
    ok(!!sample, '孤独摇滚对局样本里应至少出现一次部署时待选（虹夏升变入场）');
    if (sample) {
      const g = sample.g;
      const rec = g.record();
      const back = replay(JSON.parse(JSON.stringify(rec)));
      ok(back.fingerprint() === rec.fingerprint,
        '含部署时待选的对局重放后指纹应一致：' + back.fingerprint() + ' vs ' + rec.fingerprint);
      const again = runBocchi(sample.seed).g;
      ok(again.fingerprint() === g.fingerprint(), '同种子同动作重跑指纹应一致（确定性）');
    }
  }

  console.log('— 断言 E：回合开始的除外返回被待选打断后，续跑同批返回与回合开始余下步骤 —');
  {
    // 回归：虹夏（部署时压制，含待选）被除身后在其主人回合开始返回，会挂起回合开始流程；
    // 待选完成后必须接着把同批其余返回单位送入场，并补做回合开始抽牌、耐久 -1、回合开始时效果。
    const g = fresh({ interactive: true, drawPerUnusedAp: false });
    const hong = put(g, 'P1', 'u_boc_5', 0);   // 虹夏：部署时压制（含待选）
    const stay = put(g, 'P1', 'u_yan_1', 1);   // 留场对照：耐久应由 3 → 2
    const mate2 = put(g, 'P1', 'u_yan_1', 2);  // 同批另一个到点返回的单位
    const foe = put(g, 'P2', 'u_yan_1', 0);    // 5 血，低于虹夏 45 血，会追问第二次压制
    g.me('P1').hand = [];
    g.me('P1').deck = Array(20).fill('u_yan_1');
    ok(g.exileUnit(hong, { returnTurn: g.turn + 1 }) && g.exileUnit(mate2, { returnTurn: g.turn + 1 }),
      '虹夏与同批单位应进入返回队列');
    ok(g.action('P1', { type: 'endTurn' }).ok && g.action('P2', { type: 'endTurn' }).ok,
      'P1、P2 依次结束回合应成功');
    ok(g.active === 'P1' && g.turn === 3, '应进入 P1 第 3 回合，实际 active=' + g.active + ' turn=' + g.turn);
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'slotPick',
      '除外返回时场上空出两个槽：真人有 ≥2 空槽先挂起 slotPick 选落点');
    ok(!g.me('P1').field.some((u) => u && u.cardId === 'u_boc_5') && g.me('P1').field[2] === null,
      '选槽完成前虹夏与同批返回单位都不入场');
    ok(g.me('P1').deck.length === 20, '选槽完成前不得提前抽回合开始牌，实际牌库 ' + g.me('P1').deck.length);
    ok(stay.dur === 3, '选槽完成前不得提前结算耐久，实际留场单位耐久 ' + stay.dur);
    const fired = [];
    const origFire = g.fire.bind(g);
    g.fire = function fire(u, ev, ctx) {
      if (ev === 'onTurnStart') fired.push(u && u.uid);
      return origFire(u, ev, ctx);
    };
    const pickSlot = g.action('P1', { type: 'slotPick', slot: 0 });
    ok(pickSlot.ok && g.me('P1').field[0] === null && g.me('P1').pending.length === 1
      && g.me('P1').pending[0].kind === 'suppress',
    '选槽后虹夏开始入场并挂起部署时压制待选：' + (pickSlot.error || ''));
    ok(g.me('P1').field[2] === null && g.me('P1').deck.length === 20,
      '虹夏的部署时待选没做完前，同批返回单位与回合开始余下步骤继续等待');
    const first = g.action('P1', { type: 'suppressPick', uid: foe.uid });
    ok(first.ok && g.me('P1').pending.length === 1,
      '选到 5 血敌方单位后应追问第二次压制：' + (first.error || ''));
    const second = g.action('P1', { type: 'suppressPick', uid: foe.uid });
    g.fire = origFire;
    ok(second.ok && g.me('P1').pending.length === 0, '第二次选择完成后待选清空：' + (second.error || ''));
    const back = g.me('P1').field[0];
    ok(!!back && back.cardId === 'u_boc_5', '待选完成后虹夏应回到第 1 槽入场');
    ok(g.me('P1').field.filter(Boolean).length === 3 && g.me('P1').field[2] !== null,
      '同批其余返回单位也应接着入场（不丢、不拖到下一个己方回合），实际场上 ' + g.me('P1').field.filter(Boolean).length);
    ok(g.me('P1').deck.length === 18, '续跑后应抽回合开始 2 张（只抽一次），实际牌库 ' + g.me('P1').deck.length);
    ok(stay.dur === 2, '续跑后留场单位耐久应 -1（3→2），实际 ' + stay.dur);
    ok(back.dur === 2, '返回后入场并入场的虹夏耐久也应 -1（3→2），实际 ' + back.dur);
    ok(fired.length >= 3, '续跑后应触发场上单位的回合开始时效果，实际触发 ' + fired.length + ' 次');
    ok(g.me('P1').turnStartResume === undefined, '续跑结束后不残留回合开始延迟上下文');
  }
};
