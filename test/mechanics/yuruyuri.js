'use strict';
/**
 * 摇曳百合（娱乐部）断言：
 *   yuruyuri-01 离场时触发与槽位：fire 放行 onLeaveField，各移场路径触发 1 次并带离场前槽位
 *   yuruyuri-02 被返回计数（notifyReturn 按次数）与手牌放回牌库顶（handToDeckPick）
 *   yuruyuri-03 池田千岁：bounceUnit 内部按被返回单位的对手场上千岁改道牌库顶
 *   yuruyuri-04 吉川千夏：离场时按离场前槽位给左右相邻己方 +10/+10 并抽 1
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  // 记录 onLeaveField 触发（cid 与 ctx.slot）
  const watchLeave = (g) => {
    const hits = [];
    const orig = g.fire.bind(g);
    g.fire = (u, hook, ctx) => {
      if (hook === 'onLeaveField') hits.push({ cid: u.cardId, slot: ctx ? ctx.slot : null });
      return orig(u, hook, ctx);
    };
    return hits;
  };
  // 记录抽牌次数（按玩家）
  const watchDraw = (g) => {
    const list = [];
    const orig = g.draw.bind(g);
    g.draw = (pid, n, reason, opts) => { list.push({ pid, n }); return orig(pid, n, reason, opts); };
    return list;
  };
  // 记录单位当前 atkMod / hpMod（摆位时可能带 hp 覆盖，所以按增量比较）
  const modOf = (u) => ({ atk: u.atkMod, hp: u.hpMod });
  const bumped = (u, base) => u.atkMod === base.atk + 10 && u.hpMod === base.hp + 10;
  const same = (u, base) => u.atkMod === base.atk && u.hpMod === base.hp;
  // 五条离场路径（返回手牌 / 阵亡 / 进弃牌区 / 除外 / 放逐）
  const LEAVE_PATHS = [
    ['返回手牌', (g, u) => g.bounceUnit(u, false)],
    ['阵亡', (g, u) => g.killUnit(u, true)],
    ['进弃牌区', (g, u) => g.killUnit(u, false)],
    ['除外', (g, u) => g.exileUnit(u)],
    ['放逐', (g, u) => g.banishUnit(u)]
  ];

  console.log('— yuruyuri-01：离场时触发与离场前槽位 —');
  {
    // 千夏：五条离场路径各触发 1 次 onLeaveField，ctx.slot 为离场前槽位，左右相邻己方各 +10/+10，拥有者抽 1
    LEAVE_PATHS.forEach(([name, go]) => {
      const g = fresh();
      const left = put(g, 'P1', 'u_yan_1', 0, 100);
      const nana = put(g, 'P1', 'x_yuruyuri_2', 1, 100);
      const right = put(g, 'P1', 'u_yan_2', 2, 100);
      const hits = watchLeave(g);
      const draws = watchDraw(g);
      const l0 = modOf(left), r0 = modOf(right), n0 = modOf(nana);
      go(g, nana);
      ok(hits.length === 1 && hits[0].cid === 'x_yuruyuri_2' && hits[0].slot === 1,
        name + '：千夏 onLeaveField 应只触发 1 次并带离场前槽位 1，实际 ' + JSON.stringify(hits));
      ok(bumped(left, l0) && bumped(right, r0),
        name + '：离场前槽位左右相邻己方各 +10/+10，实际左 +' + (left.atkMod - l0.atk) + '/' + (left.hpMod - l0.hp)
        + ' 右 +' + (right.atkMod - r0.atk) + '/' + (right.hpMod - r0.hp));
      ok(same(nana, n0), name + '：千夏自身不吃自己的相邻加成');
      ok(draws.some((d) => d.pid === 'P1' && d.n === 1), name + '：千夏离场后拥有者抽 1 张');
    });

    // 绫乃：五条离场路径各触发 1 次 onLeaveField（离场时敌方返回 1 张手牌）
    LEAVE_PATHS.forEach(([name, go]) => {
      const g = fresh();
      put(g, 'P1', 'u_yan_1', 0, 100);
      const aino = put(g, 'P1', 'x_yuruyuri_4', 1, 100);
      g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
      const hits = watchLeave(g);
      go(g, aino);
      ok(hits.length === 1 && hits[0].cid === 'x_yuruyuri_4' && hits[0].slot === 1,
        name + '：绫乃 onLeaveField 应只触发 1 次并带离场前槽位 1，实际 ' + JSON.stringify(hits));
      ok(g.me('P2').hand.length === 2, name + '：绫乃离场让敌方返回 1 张手牌，实际剩 ' + g.me('P2').hand.length);
    });

    // 大场奈奈离场 +1 AP 并记 1 点下回合 AP 债（证明 fire 放行 dead 后 onLeaveField 真的结算）
    const g = fresh();
    const nana2 = put(g, 'P1', 'x_revuestar_5', 0, 100);
    g.me('P1').ap = 3;
    g.bounceUnit(nana2, false);
    ok(g.me('P1').ap === 4, '大场奈奈离场 +1 AP，实际 ' + g.me('P1').ap);
    ok(g.me('P1').apDebt === 1, '大场奈奈离场记 1 点下回合 AP 债，实际 ' + g.me('P1').apDebt);

    // 神乐光离场拿 1 张爱城华恋
    const g2 = fresh();
    const kaguya = put(g2, 'P1', 'x_revuestar_8', 0, 100);
    g2.me('P1').hand = [];
    g2.killUnit(kaguya, true);
    ok(g2.me('P1').hand.some((h) => cidOf(h) === 'x_revuestar_7'), '神乐光离场后拿 1 张爱城华恋');
  }

  console.log('— yuruyuri-02：被返回计数与手牌回牌库顶 —');
  {
    // 上场→手牌：+10/+10
    const g = fresh();
    const hi = giveHand(g, 'P1', 'x_yuruyuri_4');
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    g.bounceUnit(foe, false);
    ok(g.me('P1').hand[hi].hAtk === 10 && g.me('P1').hand[hi].hHp === 10,
      '单位返回手牌计 1 次：绫乃 +10/+10，实际 ' + g.me('P1').hand[hi].hAtk);

    // 上场→牌库顶：+20/+20
    const g2 = fresh();
    const hi2 = giveHand(g2, 'P1', 'x_yuruyuri_4');
    const foe2 = put(g2, 'P2', 'u_yan_1', 0, 100);
    g2.bounceUnit(foe2, true);
    ok(g2.me('P1').hand[hi2].hAtk === 20 && g2.me('P1').hand[hi2].hHp === 20,
      '单位返回牌库顶计 2 次：绫乃 +20/+20，实际 ' + g2.me('P1').hand[hi2].hAtk);

    // 手牌→牌库顶 2 张：真人手选（必选满），靠前者在顶，每张计 1 次被返回
    const g3 = fresh({ interactive: true });
    const hi3 = giveHand(g3, 'P1', 'x_yuruyuri_4');
    g3.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g3.me('P2').deck = [];
    g3.applyEffect('P1', null, { op: 'handToDeckTop', side: 'foe', value: 2 }, {});
    const pd = g3.me('P2').pending[0];
    ok(!!pd && pd.kind === 'handToDeckPick' && pd.max === 2 && pd.exact === true,
      '真人手牌所有者挂起 handToDeckPick（必须选满 2 张），实际 ' + JSON.stringify(pd && [pd.kind, pd.max, pd.exact]));
    ok(!g3.action('P2', { type: 'handToDeckPick', cards: [0] }).ok, '不足 2 张应被拒绝');
    ok(g3.action('P2', { type: 'handToDeckPick', cards: [0, 2] }).ok, '选满 2 张应成功');
    const deck = g3.me('P2').deck;
    ok(deck.length === 2 && cidOf(deck[1]) === 'u_yan_1' && cidOf(deck[0]) === 'u_yan_3',
      '逐张进牌库顶（数组末尾）且靠前者在顶，实际 ' + JSON.stringify(deck));
    ok(g3.me('P1').hand[hi3].hAtk === 20, '手牌→牌库顶 2 张各计 1 次被返回：绫乃 +20，实际 ' + g3.me('P1').hand[hi3].hAtk);

    // 绫乃被返回手牌：自身进手牌后 +10/+10（清空敌方手牌，隔离绫乃自身离场效果的那次被返回计数）
    const g4 = fresh();
    const ainoU = put(g4, 'P1', 'x_yuruyuri_4', 0, 100);
    g4.me('P1').hand = [];
    g4.me('P2').hand = [];
    g4.bounceUnit(ainoU, false);
    const back = g4.me('P1').hand[0];
    ok(cidOf(back) === 'x_yuruyuri_4' && back.hAtk === 10 && back.hHp === 10,
      '绫乃被返回手牌：自身 +10/+10，实际 ' + JSON.stringify(back));

    // 绫乃被返回牌库顶：自身不加、手牌里其它绫乃 +20（同上，清空敌方手牌隔离离场效果）
    const g5 = fresh();
    const ainoTop = put(g5, 'P1', 'x_yuruyuri_4', 0, 100);
    const hi5 = giveHand(g5, 'P1', 'x_yuruyuri_4');
    g5.me('P1').deck = [];
    g5.me('P2').hand = [];
    g5.bounceUnit(ainoTop, true);
    const top = g5.me('P1').deck[g5.me('P1').deck.length - 1];
    ok(cidOf(top) === 'x_yuruyuri_4' && !top.hAtk, '返回牌库顶的绫乃不给自己加，实际 ' + JSON.stringify(top));
    ok(g5.me('P1').hand[hi5].hAtk === 20, '手牌里其它绫乃按 2 次 +20，实际 ' + g5.me('P1').hand[hi5].hAtk);

    // 不足全选：手牌只有 1 张、要放回 2 张 → 全选，不挂起
    const g6 = fresh({ interactive: true });
    g6.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g6.me('P1').deck = [];
    g6.applyEffect('P1', null, { op: 'handToDeckTop', value: 2 }, {});
    ok(g6.me('P1').pending.length === 0, '手牌不足时全选不挂起');
    ok(g6.me('P1').hand.length === 0 && g6.me('P1').deck.length === 1, '不足全选：1 张进牌库顶');

    // 空手跳过：不挂起，after 续跑照样执行
    const g7 = fresh({ interactive: true });
    g7.me('P1').hand = [];
    g7.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3'];
    g7.applyEffect('P1', null, { op: 'handToDeckTop', value: 2, after: [{ op: 'draw', value: 1 }] }, {});
    ok(g7.me('P1').pending.length === 0 && g7.me('P1').hand.length === 1, '空手跳过但续跑效果仍执行（抽 1）');

    // 快照还原 + 续跑
    const g8 = fresh({ interactive: true });
    g8.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g8.me('P1').deck = [];
    g8.applyEffect('P1', null, { op: 'handToDeckTop', value: 2, after: [{ op: 'draw', value: 1 }] }, {});
    const snap = g8.snapshot();
    g8.restore(snap);
    const pend8 = g8.me('P1').pending[0];
    ok(!!pend8 && pend8.kind === 'handToDeckPick' && pend8.max === 2
      && Array.isArray(pend8.after) && pend8.after.length === 1,
      '待选态快照/恢复后 pending 与续跑效果都保留');
    ok(g8.action('P1', { type: 'handToDeckPick', cards: [1, 2] }).ok, '恢复后选满 2 张应成功');
    ok(g8.me('P1').deck.length === 1 && g8.me('P1').hand.length === 2 && cidOf(g8.me('P1').deck[0]) === 'u_yan_3',
      '放回 2 张后由 after 续跑抽 1 张，实际 牌库 ' + g8.me('P1').deck.length + ' 手牌 ' + g8.me('P1').hand.length);

    // 非交互：按 rng 选满
    const g9 = fresh();
    g9.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }, { cid: 'u_yan_4', uses: 0 }];
    g9.me('P1').deck = [];
    g9.applyEffect('P1', null, { op: 'handToDeckTop', value: 2 }, {});
    ok(g9.me('P1').pending.length === 0 && g9.me('P1').deck.length === 2 && g9.me('P1').hand.length === 2,
      '非交互按 rng 选满 2 张放回牌库顶');
  }

  console.log('— yuruyuri-03：池田千岁（敌方单位返回改牌库顶）—');
  {
    // 己方有千岁：敌方单位返回进牌库顶；己方单位（含千岁自身）返回进手牌
    const g = fresh();
    const sen = put(g, 'P1', 'x_yuruyuri_1', 0, 100);
    const own = put(g, 'P1', 'u_yan_1', 1, 100);
    const foeU = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P2').deck = [];
    g.me('P2').hand = [];
    g.bounceUnit(foeU);
    ok(g.me('P2').deck.length === 1 && cidOf(g.me('P2').deck[0]) === 'u_yan_1' && g.me('P2').hand.length === 0,
      '有千岁：敌方单位被返回进牌库顶（不进手牌）');
    g.bounceUnit(own);
    ok(g.me('P1').hand.some((h) => cidOf(h) === 'u_yan_1'), '己方单位返回进手牌');
    g.bounceUnit(sen);
    ok(g.me('P1').hand.some((h) => cidOf(h) === 'x_yuruyuri_1'), '千岁自身返回进手牌');
    // 千岁离场后不再改道
    const foeU2 = put(g, 'P2', 'u_yan_2', 1, 100);
    g.me('P2').hand = [];
    g.me('P2').deck = [];
    g.bounceUnit(foeU2);
    ok(g.me('P2').hand.length === 1 && g.me('P2').deck.length === 0, '千岁离场后不再改道，敌方单位返回手牌');

    // 含敌方自己效果：敌方效果返回其自己单位，因对面有千岁仍进牌库顶
    const g2 = fresh();
    put(g2, 'P1', 'x_yuruyuri_1', 0, 100);
    const p2u = put(g2, 'P2', 'u_yan_1', 0, 100);
    g2.me('P2').deck = [];
    g2.me('P2').hand = [];
    g2.applyEffect('P2', null, { op: 'bounceOwnGainAp', value: 1, ap: 4 }, {});
    ok(p2u.dead && g2.me('P2').deck.length === 1 && g2.me('P2').hand.length === 0,
      '敌方自己的效果返回其单位：因对面有千岁仍进牌库顶');

    // 双方都有千岁：双方单位返回都进牌库顶
    const g3 = fresh();
    put(g3, 'P1', 'x_yuruyuri_1', 0, 100);
    put(g3, 'P2', 'x_yuruyuri_1', 0, 100);
    const a3 = put(g3, 'P1', 'u_yan_1', 1, 100);
    const b3 = put(g3, 'P2', 'u_yan_2', 1, 100);
    g3.me('P1').deck = []; g3.me('P2').deck = [];
    g3.me('P1').hand = []; g3.me('P2').hand = [];
    g3.bounceUnit(a3);
    g3.bounceUnit(b3);
    ok(g3.me('P1').deck.length === 1 && g3.me('P2').deck.length === 1
      && g3.me('P1').hand.length === 0 && g3.me('P2').hand.length === 0,
      '双方都有千岁：双方单位返回都进牌库顶');

    // 千岁改道时绫乃手牌成长按 2 次（+20/+20）
    const g4 = fresh();
    put(g4, 'P1', 'x_yuruyuri_1', 0, 100);
    const hi4 = giveHand(g4, 'P1', 'x_yuruyuri_4');
    const f4 = put(g4, 'P2', 'u_yan_1', 0, 100);
    g4.me('P2').deck = [];
    g4.bounceUnit(f4);
    ok(g4.me('P1').hand[hi4].hAtk === 20 && g4.me('P1').hand[hi4].hHp === 20,
      '千岁改道牌库顶：绫乃按 2 次被返回 +20/+20，实际 ' + g4.me('P1').hand[hi4].hAtk);
  }

  console.log('— yuruyuri-04：吉川千夏（离场时相邻 +10/+10 并抽 1）—');
  {
    // 阵亡：左右相邻己方各 +10/+10；千夏自身与装置区不受影响；拥有者抽 1
    const g = fresh();
    const left = put(g, 'P1', 'u_yan_1', 0, 100);
    const nana = put(g, 'P1', 'x_yuruyuri_2', 1, 100);
    const right = put(g, 'P1', 'u_yan_2', 2, 100);
    const dev = g.makeUnit('x_gqux_11', 'P1');
    g.me('P1').devices.push(dev);
    g.recalcAll();
    const dev0 = modOf(dev), l0 = modOf(left), r0 = modOf(right), n0 = modOf(nana);
    const draws = watchDraw(g);
    g.killUnit(nana, true);
    ok(bumped(left, l0) && bumped(right, r0),
      '千夏阵亡：左右相邻己方各 +10/+10，实际左 +' + (left.atkMod - l0.atk) + '/' + (left.hpMod - l0.hp)
      + ' 右 +' + (right.atkMod - r0.atk) + '/' + (right.hpMod - r0.hp));
    ok(same(nana, n0), '千夏自身不受加成');
    ok(same(dev, dev0), '装置区不相邻、不受加成');
    ok(draws.some((d) => d.pid === 'P1' && d.n === 1), '千夏阵亡后拥有者抽 1 张');
    // 离场后加成保留在邻居身上直到其离场
    g.recalcAll();
    ok(bumped(left, l0) && bumped(right, r0), '离场后加成保留在邻居身上');

    // 返回手牌：同样触发（空槽断开：隔着空槽的己方不加）
    const g2 = fresh();
    const far = put(g2, 'P1', 'u_yan_1', 0, 100);
    const nana2 = put(g2, 'P1', 'x_yuruyuri_2', 2, 100);
    const near = put(g2, 'P1', 'u_yan_2', 3, 100);
    const f0 = modOf(far), nr0 = modOf(near);
    g2.bounceUnit(nana2, false);
    ok(same(far, f0), '空槽断开：隔着空槽的己方单位不加');
    ok(bumped(near, nr0), '紧邻右侧己方单位 +10/+10，实际 +' + (near.atkMod - nr0.atk) + '/' + (near.hpMod - nr0.hp));

    // 进弃牌区 + 无相邻单位：仍抽 1
    const g3 = fresh();
    const nana3 = put(g3, 'P1', 'x_yuruyuri_2', 0, 100);
    const draws3 = watchDraw(g3);
    g3.killUnit(nana3, false);
    ok(draws3.some((d) => d.pid === 'P1' && d.n === 1), '无相邻单位时千夏离场仍抽 1 张');
  }
};
