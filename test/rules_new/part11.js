'use strict';

/**
 * 规则断言（十一）：部署位置选择
 * 升变传 slot 落指定空槽（含材料腾出的槽）；效果入场（衍生物 / 免费部署 / 除外返回）
 * 真人有 ≥2 空槽挂 slotPick、1 空槽或非交互自动落第一个空槽、满场跳过；
 * slotPick 非当前回合方可提交，进入 history、重放与视角同步。
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand } = t;
  const { Game, DECKS, replay } = require('../../engine/engine');

  console.log('— 断言 F：升变落槽：传 slot 落指定空槽（含材料腾出的槽），真人必须选，非交互取第一个空槽 —');
  {
    const g = fresh({ interactive: true });
    const mat = put(g, 'P1', 'u_yan_1', 0);
    const mate = put(g, 'P1', 'u_yan_1', 1);
    g.me('P1').ap = 5;
    const noSlot = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_2'), materials: [mat.uid] });
    ok(!noSlot.ok && /部署位置/.test(noSlot.error || ''), '真人升变未传 slot 应被拒绝并提示选位置：' + (noSlot.error || 'ok'));
    ok(g.me('P1').ap === 5 && g.me('P1').field[0] && g.me('P1').field[0].uid === mat.uid,
      '被拒绝时不扣 AP、材料仍在原位');
    const bad = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_2'), slot: 1, materials: [mat.uid] });
    ok(!bad.ok && g.me('P1').field[1] && g.me('P1').field[1].uid === mate.uid, '升变不能落到没有空出的槽（第 2 槽有友军）且不扣 AP');
    ok(g.me('P1').ap === 5, '非法落点被拒绝时行动点不变');
    const r2 = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_2'), slot: 2, materials: [mat.uid] });
    ok(r2.ok && g.me('P1').field[2] && g.me('P1').field[2].cardId === 'u_boc_2' && g.me('P1').field[0] === null,
      '传 slot=2 应落在第 3 槽、材料槽空出：' + (r2.error || ''));

    // 材料先离场：材料腾出的槽可选
    const g2 = fresh({ interactive: true });
    const mat2 = put(g2, 'P1', 'u_yan_1', 1);
    put(g2, 'P1', 'u_yan_1', 2);
    g2.me('P1').ap = 5;
    const r3 = g2.action('P1', { type: 'upgrade', hand: giveHand(g2, 'P1', 'u_boc_2'), slot: 1, materials: [mat2.uid] });
    ok(r3.ok && g2.me('P1').field[1] && g2.me('P1').field[1].cardId === 'u_boc_2',
      '材料腾出的槽应能作为升变落点：' + (r3.error || ''));

    // 非交互未传 slot：取第一个空槽（空槽 0 与材料槽 1 → 落 0，不保留材料槽）
    const g3 = fresh();
    const mat3 = put(g3, 'P1', 'u_yan_1', 1);
    g3.me('P1').ap = 5;
    const r4 = g3.action('P1', { type: 'upgrade', hand: giveHand(g3, 'P1', 'u_boc_2'), materials: [mat3.uid] });
    ok(r4.ok && g3.me('P1').field[0] && g3.me('P1').field[0].cardId === 'u_boc_2' && g3.me('P1').field[1] === null,
      '非交互未传 slot 应落第一个空槽（第 1 槽），不保留材料槽：' + (r4.error || ''));

    // 特殊升变同样加 slot：真人必须传，传空槽落指定槽
    const g4 = fresh({ interactive: true });
    const su = put(g4, 'P1', 'u_op_2', 1);
    put(g4, 'P1', 'u_yan_1', 0);
    g4.me('P1').hand = [{ cid: 'u_op_4', uses: 0 }];
    g4.me('P1').ap = 5;
    const sp0 = g4.action('P1', { type: 'specialUpgrade', uid: su.uid, hand: 0 });
    ok(!sp0.ok && /部署位置/.test(sp0.error || ''), '真人特殊升变未传 slot 应被拒绝：' + (sp0.error || 'ok'));
    const sp1 = g4.action('P1', { type: 'specialUpgrade', uid: su.uid, hand: 0, slot: 2 });
    ok(sp1.ok && g4.me('P1').field[2] && g4.me('P1').field[2].cardId === 'u_op_4' && g4.me('P1').field[1] === null,
      '特殊升变传 slot=2 应落第 3 槽、原槽空出：' + (sp1.error || ''));

    // 装置：特殊升变目标为装置卡时直接进装置区，不选槽（真人也不要求 slot）
    const g5 = fresh({ interactive: true });
    const suDev = put(g5, 'P1', 'u_op_2', 0);
    g5.me('P1').hand = [{ cid: 'x_gqux_8', uses: 0 }];
    g5.me('P1').ap = 5;
    const spDev = g5.action('P1', { type: 'specialUpgrade', uid: suDev.uid, hand: 0 });
    ok(spDev.ok && g5.me('P1').devices.length === 1 && g5.me('P1').devices[0].cardId === 'x_gqux_8' &&
      g5.me('P1').pending.length === 0,
      '特殊升变目标为装置时直接进装置区、不挂 slotPick：' + (spDev.error || ''));
  }

  console.log('— 断言 G：效果入场：真人有 ≥2 空槽挂 slotPick，1 空槽/非交互自动落位，满场跳过 —');
  {
    const g = fresh({ interactive: true });
    g.applyEffect('P1', null, { op: 'deployToken', cid: 'u_yan_1' }, {});
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'slotPick',
      '真人场上有 3 个空槽时，单位衍生物入场应挂起 slotPick');
    ok(g.me('P1').field.every((u) => !u), '选槽前衍生物不入场');
    const bad = g.action('P1', { type: 'slotPick', slot: 99 });
    ok(!bad.ok && g.me('P1').pending.length === 1, '非法槽位应被拒绝且待选保留');
    const r = g.action('P1', { type: 'slotPick', slot: 2 });
    ok(r.ok && g.me('P1').field[2] && g.me('P1').field[2].cardId === 'u_yan_1' && g.me('P1').pending.length === 0,
      '选第 3 槽后衍生物入场：' + (r.error || ''));

    // 仅 1 个空槽：自动落位不挂 pending
    const g2 = fresh({ interactive: true });
    put(g2, 'P1', 'u_yan_1', 0);
    put(g2, 'P1', 'u_yan_1', 1);
    g2.applyEffect('P1', null, { op: 'deployToken', cid: 'u_boc_2' }, {});
    ok(g2.me('P1').pending.length === 0 && g2.me('P1').field[2] && g2.me('P1').field[2].cardId === 'u_boc_2',
      '真人只有 1 个空槽时效果入场自动落位，不挂 pending');

    // 满场：效果放置跳过
    const g3 = fresh({ interactive: true });
    put(g3, 'P1', 'u_yan_1', 0);
    put(g3, 'P1', 'u_yan_1', 1);
    put(g3, 'P1', 'u_yan_1', 2);
    g3.applyEffect('P1', null, { op: 'deployToken', cid: 'u_boc_2' }, {});
    ok(g3.me('P1').pending.length === 0 && g3.me('P1').field.filter(Boolean).length === 3 &&
      g3.me('P1').field.every((u) => u && u.cardId === 'u_yan_1'), '满场时效果放置跳过，不挂 pending 也不覆盖已有单位');

    // 机器人 / 非交互：多空槽也自动落第一个空槽
    const g4 = fresh();
    g4.applyEffect('P1', null, { op: 'deployToken', cid: 'u_boc_2' }, {});
    ok(g4.me('P1').pending.length === 0 && g4.me('P1').field[0] && g4.me('P1').field[0].cardId === 'u_boc_2',
      '非交互多空槽也自动落第一个空槽');
    const g4b = fresh({ interactive: true, bot: { P1: true } });
    g4b.applyEffect('P1', null, { op: 'deployToken', cid: 'u_boc_2' }, {});
    ok(g4b.me('P1').pending.length === 0 && g4b.me('P1').field[0] && g4b.me('P1').field[0].cardId === 'u_boc_2',
      '机器人（bot）不走 slotPick，自动落第一个空槽');

    // 装置衍生物：直接进装置区，不选槽
    const g5 = fresh({ interactive: true });
    g5.applyEffect('P1', null, { op: 'deployToken', cid: 'x_blacksouls2_7' }, {});
    ok(g5.me('P1').pending.length === 0 && g5.me('P1').devices.length === 1,
      '装置衍生物直接进装置区，不挂 slotPick');

    // 免费部署（原肠生物固有）：杀死唯一友军后有两个空槽 → 挂 slotPick，选槽后入场
    const g6 = fresh({ interactive: true });
    const worm = put(g6, 'P1', 'x_blackbullet_1', 0);
    put(g6, 'P1', 'u_yan_1', 1);
    g6.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g6.me('P1').deck = [];
    const inh = g6.action('P1', { type: 'inherent', uid: worm.uid });
    ok(inh.ok && g6.me('P1').pending.length === 1 && g6.me('P1').pending[0].kind === 'slotPick',
      '免费部署前真人有 2 个空槽应挂起 slotPick：' + (inh.error || ''));
    ok(g6.me('P1').hand.length === 0 && g6.me('P1').field[1] === null && g6.me('P1').field[2] === null,
      '待选期间待部署的手牌离开手牌，空槽仍空');
    const sp = g6.action('P1', { type: 'slotPick', slot: 2 });
    ok(sp.ok && g6.me('P1').field[2] && g6.me('P1').field[2].cardId === 'u_yan_1' && g6.me('P1').pending.length === 0,
      '选槽后免费部署的单位入场到指定槽：' + (sp.error || ''));

    // 放逐召回（不可视境界线）：只回手牌不部署，即使场上有空槽也不挂 slotPick
    const g8 = fresh({ interactive: true });
    put(g8, 'P1', 'u_yan_1', 0);
    put(g8, 'P1', 'u_yan_1', 1);
    put(g8, 'P1', 'u_yan_1', 2);
    g8.me('P1').exile.push('u_boc_2');
    g8.applyEffect('P1', null, { op: 'recallExiledTemp' }, {});
    ok(g8.me('P1').pending.length === 0 && g8.me('P1').hand.some((h) => h.cid === 'u_boc_2') &&
      g8.me('P1').field.every((u) => u && u.cardId === 'u_yan_1'),
      '放逐召回只回手牌、不部署（满场也不改场上单位）');

    // 除外返回：单空槽自动落位；多空槽由断言 E 覆盖
    const g9 = fresh({ interactive: true, drawPerUnusedAp: false });
    put(g9, 'P1', 'u_yan_1', 0);
    const mid = put(g9, 'P1', 'u_yan_1', 1);
    put(g9, 'P1', 'u_yan_1', 2);
    ok(g9.exileUnit(mid, { returnTurn: g9.turn + 1 }), '中间单位应进入返回队列');
    ok(g9.action('P1', { type: 'endTurn' }).ok && g9.action('P2', { type: 'endTurn' }).ok, 'P1、P2 依次结束回合');
    ok(g9.me('P1').pending.length === 0, '返回时只有 1 个空槽不挂 slotPick');
    const back = g9.me('P1').field[1];
    ok(!!back && back.cardId === 'u_yan_1', '单空槽时除外返回自动落回原空槽（第 2 槽）');
  }

  console.log('— 断言 H：slotPick 非当前回合方可提交，进入 history / 视角 / 重放 —');
  {
    // 非当前回合方：P1 回合里 P2 的单位效果入场，待选挂在 P2 名下，P2 可自行提交
    const g = fresh({ interactive: true });
    put(g, 'P2', 'u_yan_1', 0);
    g.applyEffect('P2', null, { op: 'deployToken', cid: 'u_yan_1' }, {});
    ok(g.me('P2').pending.length === 1 && g.me('P2').pending[0].kind === 'slotPick',
      '效果入场待选挂在单位主人 P2 名下');
    ok(g.me('P1').pending.length === 0 && g.active === 'P1', 'P1 没有待选，回合仍属于 P1');
    const v2 = g.view('P2');
    ok(v2.me.pending.length === 1 && v2.me.pending[0].kind === 'slotPick', 'P2 视角能看到自己的 slotPick 待选');
    const v1 = g.view('P1');
    ok(v1.foe.pending === 1 && v1.me.pending.length === 0, 'P1 视角只看到对手有待选数量，不漏内容');
    ok(g.specView().me.pending.length === 0, '观战视角不暴露 pending 内容');
    const bad = g.action('P2', { type: 'slotPick', slot: 3 });
    ok(!bad.ok && g.me('P2').pending.length === 1, '越界槽位被拒绝且待选保留（快照回滚不丢 pending）');
    const r = g.action('P2', { type: 'slotPick', slot: 2 });
    ok(r.ok && g.me('P2').field[2] && g.me('P2').field[2].cardId === 'u_yan_1' && g.active === 'P1',
      '非当前回合方 P2 可以在自己 pending slotPick 中提交并入场：' + (r.error || ''));
    ok(g.history.some((x) => x.pid === 'P2' && x.action.type === 'slotPick' && x.action.slot === 2),
      'slotPick 动作进入 history');

    // 重放一致：用黑岩卡组自然走到「原肠生物固有 → slotPick → 选槽入场」
    const bb = DECKS.find((d) => d.id === 'blackbullet');
    let sample = null;
    for (let s = 1; s <= 200 && !sample; s++) {
      const gg = new Game({ p1: '回放甲', p2: '回放乙', deckP1: bb, deckP2: bb, seed: s, config: { interactive: true } });
      if (gg.first !== 'P1') continue;
      gg.action('P1', { type: 'mulligan', cards: [] });
      gg.action('P2', { type: 'mulligan', cards: [] });
      const worms = gg.me('P1').hand.map((h, i) => ({ h, i })).filter((x) => x.h.cid === 'x_blackbullet_1');
      if (worms.length < 3) continue;
      const d1 = gg.action('P1', { type: 'deploy', hand: worms[0].i, slot: 0 });
      const d2 = gg.action('P1', { type: 'deploy', hand: worms[1].i - 1, slot: 1 });
      if (!d1.ok || !d2.ok) continue;
      const inh = gg.action('P1', { type: 'inherent', uid: gg.me('P1').field[0].uid });
      if (!inh.ok || !gg.me('P1').pending.some((x) => x.kind === 'slotPick')) continue;
      const sp = gg.action('P1', { type: 'slotPick', slot: 2 });
      if (!sp.ok) continue;
      sample = gg;
    }
    ok(!!sample, '黑岩卡组样本里应能走到原肠生物固有 → slotPick → 选槽入场');
    if (sample) {
      const rec = sample.record();
      const back = replay(JSON.parse(JSON.stringify(rec)));
      ok(back.fingerprint() === rec.fingerprint,
        '含 slotPick 的对局重放后指纹应一致：' + back.fingerprint() + ' vs ' + rec.fingerprint);
      ok(back.me('P1').field[2] && back.me('P1').field[2].cardId === 'x_blackbullet_1',
        '重放后免费部署的单位仍在选定的第 3 槽');
    }
  }
};
