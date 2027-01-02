'use strict';
/**
 * 摇曳百合（娱乐部）断言：
 *   yuruyuri-01 离场时触发与槽位：fire 放行 onLeaveField，各移场路径触发 1 次并带离场前槽位
 *   yuruyuri-02 被返回计数（notifyReturn 按次数）与手牌放回牌库顶（handToDeckPick）
 *   yuruyuri-03 池田千岁：bounceUnit 内部按被返回单位的对手场上千岁改道牌库顶
 *   yuruyuri-04 吉川千夏：离场时按离场前槽位给左右相邻己方 +10/+10 并抽 1
 *   yuruyuri-05 杉浦绫乃：离场让敌方 1 张手牌进其牌库顶（计 1 次被返回、空手跳过）
 *   yuruyuri-06 岁纳京子：部署手选返回 ≤Ⅱ 的单位或装置，选己方 +10/+10 并获闪击
 *   yuruyuri-07 船见结衣：部署手选返回 1 张，选己方 +35/+35 并抽 2
 *   yuruyuri-08 赤座灯里：每击杀 1 张单位，敌方 1 张手牌进其牌库顶
 *   yuruyuri-12 旧断言迁移加严：千岁 bounceToDeck 关键词与牌库顶落点、双方返回都计入绫乃成长
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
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

  console.log('— yuruyuri-05：杉浦绫乃（离场让敌方 1 张手牌进其牌库顶）—');
  {
    // 阵亡 / 进弃牌区两条离场路径：敌方手牌少 1 张、其牌库顶就是那张；手牌中绫乃按 1 次被返回 +10/+10
    [['阵亡', true], ['进弃牌区', false]].forEach(([name, toGrave]) => {
      const g = fresh();
      const aino = put(g, 'P1', 'x_yuruyuri_4', 0, 100);
      g.me('P1').hand = [];
      const hi = giveHand(g, 'P1', 'x_yuruyuri_4');
      g.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
      g.me('P2').deck = [];
      const hits = watchLeave(g);
      g.killUnit(aino, toGrave);
      const top = g.me('P2').deck[0], left = g.me('P2').hand[0];
      ok(hits.length === 1, name + '：绫乃 onLeaveField 只触发 1 次（离场后结算、不重复触发），实际 ' + hits.length);
      ok(g.me('P2').hand.length === 1 && g.me('P2').deck.length === 1 && !!top && !!left && cidOf(top) !== cidOf(left),
        name + '：敌方手牌少 1 张且那张进其牌库顶，实际手牌 ' + g.me('P2').hand.length + ' 牌库顶 ' + cidOf(top));
      ok(g.me('P1').hand[hi].hAtk === 10 && g.me('P1').hand[hi].hHp === 10,
        name + '：敌方返回 1 张手牌计 1 次被返回，手牌中绫乃 +10/+10，实际 +' + g.me('P1').hand[hi].hAtk);
    });
    // 刚被返回的绫乃自身也吃成长：自身返回手牌 1 次 + 离场让敌方返回手牌 1 次 = +20/+20
    const g3 = fresh();
    const aino3 = put(g3, 'P1', 'x_yuruyuri_4', 0, 100);
    g3.me('P1').hand = [];
    g3.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g3.me('P2').deck = [];
    g3.bounceUnit(aino3, false);
    const back = g3.me('P1').hand[0];
    ok(cidOf(back) === 'x_yuruyuri_4' && back.hAtk === 20 && back.hHp === 20,
      '刚被返回的绫乃自身进手牌后同样吃成长（共 +20/+20），实际 +' + back.hAtk);
    ok(g3.me('P2').hand.length === 1 && g3.me('P2').deck.length === 1, '返回手牌离场时敌方 1 张手牌进其牌库顶');
    // 敌方空手：跳过、不挂起、牌库不动
    const g4 = fresh({ interactive: true });
    const aino4 = put(g4, 'P1', 'x_yuruyuri_4', 0, 100);
    g4.me('P2').hand = [];
    const deck0 = g4.me('P2').deck.length;
    g4.killUnit(aino4, true);
    ok(g4.me('P2').pending.length === 0 && g4.me('P2').deck.length === deck0,
      '敌方空手时跳过：不挂起待选、牌库不动，实际 pending ' + g4.me('P2').pending.length);
  }

  // 部署测试用单位：走完整入场事务（先部署时效果与待选，再落位）
  const deployTo = (g, cid, slot) => g.beginDeploy('P1', g.makeUnit(cid, 'P1'), { slot, device: false, ascend: false, log: '' });

  console.log('— yuruyuri-06：岁纳京子（部署手选返回 ≤Ⅱ，己方 +10/+10 并获闪击）—');
  {
    // 交互：挂起待选；候选 = 双方部署槽单位与装置（等级 ≤Ⅱ），排除敌方隐匿与超等级；选己方 → +10/+10 且闪击
    const g = fresh({ interactive: true });
    const ownU = put(g, 'P1', 'u_yan_1', 0, 100), ownDev = g.makeUnit('x_noesis_6', 'P1');
    g.me('P1').devices.push(ownDev);
    const foeU = put(g, 'P2', 'u_yan_1', 0, 100);
    const foeHide = put(g, 'P2', 'u_ying_1', 1, 100); // 隐匿 Ⅰ 级：敌方有别的非隐匿单位时不可选
    const foeHigh = put(g, 'P2', 'u_yan_5', 2, 100);  // Ⅲ 级：超出 ≤Ⅱ
    g.recalcAll(); deployTo(g, 'x_yuruyuri_3', 1);
    const it = g.me('P1').pending[0];
    ok(!!it && it.kind === 'fieldPick' && it.side === 'any' && it.devices === true && it.skip === true, '京子部署挂起 fieldPick（side=any、含装置、可跳过），实际 ' + JSON.stringify(it && [it.kind, it.side, it.devices, it.skip]));
    ok(g.me('P1').field[1] === null, '待选期间京子还没落位');
    const cands = g.fieldPickTargets('P1', it);
    ok(cands.length === 3 && cands.indexOf(ownU) >= 0 && cands.indexOf(ownDev) >= 0 && cands.indexOf(foeU) >= 0, '候选含双方部署槽单位与装置（等级 ≤Ⅱ），实际 ' + cands.map((u) => u.cardId).join(','));
    ok(cands.indexOf(foeHide) < 0 && cands.indexOf(foeHigh) < 0, '敌方隐匿单位与等级 >Ⅱ 的单位不在候选');
    ok(g.action('P1', { type: 'fieldPick', uid: ownU.uid }).ok, '选己方单位应成功');
    const kyo = g.me('P1').field[1];
    ok(ownU.dead && g.me('P1').hand.some((h) => cidOf(h) === 'u_yan_1'), '选中的己方单位返回手牌');
    ok(!!kyo && kyo.cardId === 'x_yuruyuri_3' && kyo.atkMod === 10 && kyo.hpMod === 10 && kyo.kw.flash === true, '选己方 → 京子落位并 +10/+10 且获闪击，实际 +' + (kyo ? kyo.atkMod + '/' + kyo.hpMod : ''));
    g.recalcAll();
    ok(kyo.atkMod === 10 && kyo.hpMod === 10 && kyo.kw.flash === true, '加成记在单位身上，重算后仍保留到离场');
    // 选己方装置同样加成
    const gd = fresh({ interactive: true }), dev2 = gd.makeUnit('x_noesis_6', 'P1');
    gd.me('P1').devices.push(dev2); gd.recalcAll(); deployTo(gd, 'x_yuruyuri_3', 0);
    ok(gd.action('P1', { type: 'fieldPick', uid: dev2.uid }).ok, '选己方装置应成功');
    ok(dev2.dead && gd.me('P1').devices.length === 0 && gd.me('P1').hand.some((h) => cidOf(h) === 'x_noesis_6') && gd.me('P1').field[0].atkMod === 10 && gd.me('P1').field[0].kw.flash === true, '选己方装置：装置返回手牌，京子同样 +10/+10 并获闪击');
    // 选敌方 → 无加成
    const g2 = fresh({ interactive: true }), foe2 = put(g2, 'P2', 'u_yan_1', 0, 100);
    g2.me('P2').hand = []; deployTo(g2, 'x_yuruyuri_3', 0);
    ok(g2.action('P1', { type: 'fieldPick', uid: foe2.uid }).ok, '选敌方单位应成功');
    const kyo2 = g2.me('P1').field[0];
    ok(foe2.dead && g2.me('P2').hand.some((h) => cidOf(h) === 'u_yan_1') && kyo2.atkMod === 0 && !kyo2.kw.flash, '选敌方：敌方单位返回其手牌，京子无加成无闪击');
    // 跳过 → 不返回、无加成；场上无 ≤Ⅱ 目标 → 自动跳过不挂起
    const g3 = fresh({ interactive: true });
    const own3 = put(g3, 'P1', 'u_yan_1', 0, 100), foe3 = put(g3, 'P2', 'u_yan_1', 0, 100);
    deployTo(g3, 'x_yuruyuri_3', 1);
    ok(g3.action('P1', { type: 'fieldPick', skip: true }).ok && !own3.dead && !foe3.dead && g3.me('P1').field[1].atkMod === 0 && !g3.me('P1').field[1].kw.flash, '跳过：不返回任何牌、京子无加成');
    const g4 = fresh({ interactive: true }), big = put(g4, 'P2', 'u_yan_5', 0, 100);
    deployTo(g4, 'x_yuruyuri_3', 0);
    ok(g4.me('P1').pending.length === 0 && !!g4.me('P1').field[0] && g4.me('P1').field[0].atkMod === 0 && !big.dead, '无合法目标自动跳过（不挂起），京子照常入场且无加成');
    // 千岁在场：选敌方时被返回的敌方单位进其牌库顶
    const g5 = fresh({ interactive: true });
    put(g5, 'P1', 'x_yuruyuri_1', 0, 100);
    const foe5 = put(g5, 'P2', 'u_yan_1', 0, 100);
    g5.me('P2').hand = []; g5.me('P2').deck = []; deployTo(g5, 'x_yuruyuri_3', 1);
    ok(g5.action('P1', { type: 'fieldPick', uid: foe5.uid }).ok && foe5.dead && g5.me('P2').deck.length === 1 && g5.me('P2').hand.length === 0, '千岁在场：被返回的敌方单位进其牌库顶');
    // 非交互（rng）：唯一候选是己方单位 → 京子照样 +10/+10 并获闪击（同步续跑时京子还没落位也不在 deploySuspend）
    const g6 = fresh(), own6 = put(g6, 'P1', 'u_yan_1', 0, 100);
    deployTo(g6, 'x_yuruyuri_3', 1);
    const kyo6 = g6.me('P1').field[1];
    ok(g6.me('P1').pending.length === 0 && own6.dead && !!kyo6 && kyo6.cardId === 'x_yuruyuri_3' && kyo6.atkMod === 10 && kyo6.hpMod === 10 && kyo6.kw.flash === true, '非交互 rng 选己方：己方单位返回手牌、京子 +10/+10 且获闪击，实际 +' + (kyo6 ? kyo6.atkMod + '/' + kyo6.hpMod + ' 闪击 ' + !!kyo6.kw.flash : '未落位'));
    // 非交互（rng）：唯一候选是敌方单位 → 返回敌方，京子无加成无闪击
    const g7 = fresh(), foe7 = put(g7, 'P2', 'u_yan_1', 0, 100);
    deployTo(g7, 'x_yuruyuri_3', 0);
    const kyo7 = g7.me('P1').field[0];
    ok(foe7.dead && !!kyo7 && kyo7.atkMod === 0 && !kyo7.kw.flash, '非交互 rng 选敌方：敌方单位返回手牌、京子无加成无闪击');
  }

  console.log('— yuruyuri-07：船见结衣（部署手选返回，己方 +35/+35 并抽 2）—');
  {
    // 选己方装置：结衣 +35/+35 且拥有者抽 2 张
    const g = fresh({ interactive: true }), dev = g.makeUnit('x_noesis_6', 'P1');
    g.me('P1').devices.push(dev); g.me('P1').hand = [];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.recalcAll(); deployTo(g, 'x_yuruyuri_5', 0);
    const it = g.me('P1').pending[0];
    ok(!!it && it.kind === 'fieldPick' && it.skip === true, '结衣部署挂起场上手选（可跳过）');
    ok(g.action('P1', { type: 'fieldPick', uid: dev.uid }).ok, '选己方装置应成功');
    const yui = g.me('P1').field[0];
    ok(dev.dead && g.me('P1').hand.some((h) => cidOf(h) === 'x_noesis_6') && !!yui && yui.cardId === 'x_yuruyuri_5', '选中的己方装置返回手牌、结衣落位');
    ok(yui.atkMod === 35 && yui.hpMod === 35 && g.me('P1').hand.filter((h) => cidOf(h) === 'u_yan_1').length === 2, '选己方 → 结衣 +35/+35 且拥有者抽 2 张，实际 +' + yui.atkMod + '/' + yui.hpMod);
    // 选敌方 → 无加成、不抽牌
    const g2 = fresh({ interactive: true }), foe2 = put(g2, 'P2', 'u_yan_1', 0, 100);
    g2.me('P1').hand = []; g2.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    deployTo(g2, 'x_yuruyuri_5', 0);
    ok(g2.action('P1', { type: 'fieldPick', uid: foe2.uid }).ok && foe2.dead && g2.me('P1').field[0].atkMod === 0 && g2.me('P1').hand.length === 0, '选敌方：返回敌方单位，结衣无加成不抽牌');
    // 跳过 → 无加成、不抽牌；场上无目标 → 自动跳过不挂起
    const g3 = fresh({ interactive: true });
    put(g3, 'P2', 'u_yan_1', 0, 100);
    g3.me('P1').hand = []; g3.me('P1').deck = ['u_yan_1', 'u_yan_1'];
    deployTo(g3, 'x_yuruyuri_5', 0);
    ok(g3.action('P1', { type: 'fieldPick', skip: true }).ok && g3.me('P1').field[0].atkMod === 0 && g3.me('P1').hand.length === 0, '跳过：无加成、不抽牌');
    const g4 = fresh({ interactive: true });
    g4.me('P1').hand = []; g4.me('P1').deck = ['u_yan_1', 'u_yan_1'];
    deployTo(g4, 'x_yuruyuri_5', 0);
    ok(g4.me('P1').pending.length === 0 && !!g4.me('P1').field[0] && g4.me('P1').field[0].atkMod === 0 && g4.me('P1').hand.length === 0, '场上没有单位或装置：自动跳过不挂起，结衣正常入场且无加成不抽牌');
    // 卡面文案同步为「抽2张牌」
    ok(/抽2张牌/.test(DB.cards.x_yuruyuri_5.text), '结衣卡面已改为「抽2张牌」，实际 ' + DB.cards.x_yuruyuri_5.text);
    // 非交互（rng）：唯一候选是己方装置 → 结衣照样 +35/+35 且拥有者抽 2（同步续跑时结衣还没落位）
    const g5 = fresh(), dev5 = g5.makeUnit('x_noesis_6', 'P1');
    g5.me('P1').devices.push(dev5); g5.me('P1').hand = [];
    g5.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
    g5.recalcAll(); deployTo(g5, 'x_yuruyuri_5', 0);
    const yui5 = g5.me('P1').field[0];
    ok(g5.me('P1').pending.length === 0 && dev5.dead && g5.me('P1').devices.length === 0 && !!yui5 && yui5.cardId === 'x_yuruyuri_5' && yui5.atkMod === 35 && yui5.hpMod === 35 && g5.me('P1').hand.filter((h) => cidOf(h) === 'u_yan_1').length === 2, '非交互 rng 选己方装置：装置返回手牌、结衣 +35/+35 且拥有者抽 2，实际 +' + (yui5 ? yui5.atkMod + '/' + yui5.hpMod : '未落位'));
    // 非交互（rng）：唯一候选是敌方单位 → 返回敌方，结衣无加成不抽牌
    const g6 = fresh(), foe6 = put(g6, 'P2', 'u_yan_1', 0, 100);
    g6.me('P1').hand = []; g6.me('P1').deck = ['u_yan_1', 'u_yan_1'];
    deployTo(g6, 'x_yuruyuri_5', 0);
    ok(foe6.dead && g6.me('P1').field[0].atkMod === 0 && g6.me('P1').hand.length === 0, '非交互 rng 选敌方：返回敌方单位、结衣无加成不抽牌');
  }

  console.log('— yuruyuri-08：赤座灯里（每击杀 1 张单位，敌方 1 张手牌进其牌库顶）—');
  {
    // 击杀：敌方手牌少 1、其牌库顶为该牌、手牌中绫乃 +10/+10
    const g = fresh();
    const akira = put(g, 'P1', 'x_yuruyuri_6', 0);
    const foeU = put(g, 'P2', 'u_yan_1', 0, 10);
    g.me('P1').hand = [];
    const hi = giveHand(g, 'P1', 'x_yuruyuri_4');
    g.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }]; g.me('P2').deck = [];
    g.resolveAttack('P1', akira, { kind: 'unit', unit: foeU });
    const top = g.me('P2').deck[0], left = g.me('P2').hand[0];
    ok(foeU.dead && g.me('P2').hand.length === 1 && g.me('P2').deck.length === 1 && !!top && !!left && cidOf(top) !== cidOf(left),
      '灯里击杀敌方单位：敌方手牌少 1 张且那张进其牌库顶，实际手牌 ' + g.me('P2').hand.length + ' 牌库顶 ' + cidOf(top));
    ok(g.me('P1').hand[hi].hAtk === 10 && g.me('P1').hand[hi].hHp === 10,
      '敌方返回 1 张手牌计 1 次被返回：手牌中绫乃 +10/+10，实际 +' + g.me('P1').hand[hi].hAtk);
    // 同归于尽也算击杀
    const g2 = fresh();
    const akira2 = put(g2, 'P1', 'x_yuruyuri_6', 0);
    const foeC = put(g2, 'P2', 'u_yan_1', 0, 10);
    foeC.kw.counter = 60;
    g2.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }]; g2.me('P2').deck = [];
    g2.resolveAttack('P1', akira2, { kind: 'unit', unit: foeC });
    ok(akira2.dead && foeC.dead && g2.me('P2').hand.length === 1 && g2.me('P2').deck.length === 1,
      '同归于尽也算击杀：灯里与敌方单位都阵亡，敌方仍返回 1 张手牌进其牌库顶');
    // 非灯里参与的攻击击杀不触发
    const g3 = fresh();
    const other = put(g3, 'P1', 'u_yan_5', 0);
    const foe3 = put(g3, 'P2', 'u_yan_1', 0, 10);
    g3.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g3.resolveAttack('P1', other, { kind: 'unit', unit: foe3 });
    ok(foe3.dead && g3.me('P2').hand.length === 2, '非灯里参与的攻击击杀不触发（敌方手牌不变）');
    // 效果阵亡（非攻击）不触发
    const g4 = fresh(); put(g4, 'P1', 'x_yuruyuri_6', 0);
    const foe4 = put(g4, 'P2', 'u_yan_1', 0, 10);
    g4.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g4.damageUnit(foe4, 50);
    ok(foe4.dead && g4.me('P2').hand.length === 2, '效果造成的阵亡不触发（敌方手牌不变）');
    // 敌方空手：跳过、不挂起
    const g5 = fresh({ interactive: true });
    const akira5 = put(g5, 'P1', 'x_yuruyuri_6', 0);
    const foe5 = put(g5, 'P2', 'u_yan_1', 0, 10);
    g5.me('P2').hand = [];
    g5.resolveAttack('P1', akira5, { kind: 'unit', unit: foe5 });
    ok(foe5.dead && g5.me('P2').pending.length === 0, '敌方空手时跳过：不挂起待选');
    // 可攻击两次：两次各击杀各触发 1 次
    const g6 = fresh(); const akira6 = put(g6, 'P1', 'x_yuruyuri_6', 0);
    const e1 = put(g6, 'P2', 'u_yan_1', 0, 10);
    const e2 = put(g6, 'P2', 'u_yan_1', 1, 10);
    g6.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }, { cid: 'u_yan_2', uses: 0 }]; g6.me('P2').deck = [];
    g6.resolveAttack('P1', akira6, { kind: 'unit', unit: e1 });
    g6.resolveAttack('P1', akira6, { kind: 'unit', unit: e2 });
    ok(e1.dead && e2.dead && g6.me('P2').hand.length === 1 && g6.me('P2').deck.length === 2,
      '两次击杀各触发 1 次：敌方手牌 3→1、其牌库顶 2 张，实际手牌 ' + g6.me('P2').hand.length + ' 牌库 ' + g6.me('P2').deck.length);
  }
  console.log('— yuruyuri-12：旧断言迁移加严（千岁改道牌库顶、双方返回都计数）—');
  {
    const g = fresh(); put(g, 'P1', 'x_yuruyuri_1', 0, 100); const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P2').deck = ['u_yan_2', 'u_yan_3']; g.me('P2').hand = [{ cid: 'u_yan_4', uses: 0 }];
    ok(g.ownHasKw('P1', 'bounceToDeck') === true && g.ownHasKw('P2', 'bounceToDeck') === false, 'bounceToDeck 只由在场千岁提供给拥有者方');
    ok(g.bounceUnit(foe, g.ownHasKw('P1', 'bounceToDeck')) === true, 'bounceUnit 应返回该敌方单位');
    ok(g.me('P2').deck.length === 3 && cidOf(g.me('P2').deck[2]) === 'u_yan_1' && cidOf(g.me('P2').deck[0]) === 'u_yan_2' && cidOf(g.me('P2').deck[1]) === 'u_yan_3',
      '有千岁时被返回的敌方单位落在牌库顶（末位），原牌库顺序不变');
    ok(g.me('P2').hand.length === 1 && cidOf(g.me('P2').hand[0]) === 'u_yan_4', '返回牌库顶不进手牌，敌方手牌不变');
    const g2 = fresh(); const hi = giveHand(g2, 'P1', 'x_yuruyuri_4');
    const foe2 = put(g2, 'P2', 'u_yan_1', 0, 100); const own2 = put(g2, 'P1', 'u_yan_1', 0, 100);
    g2.me('P2').deck = []; g2.me('P2').hand = []; g2.bounceUnit(foe2, false);
    ok(g2.me('P1').hand[hi].hAtk === 10 && g2.me('P1').hand[hi].hHp === 10, '敌方单位被返回手牌：手牌绫乃 +10/+10');
    g2.bounceUnit(own2, false);
    ok(g2.me('P1').hand[hi].hAtk === 20 && g2.me('P1').hand[hi].hHp === 20, '己方单位被返回手牌同样计 1 次：手牌绫乃累计 +20/+20');
  }
};
