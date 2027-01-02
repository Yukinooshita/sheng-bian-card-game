'use strict';
/**
 * 摇曳百合（娱乐部）B3 断言：
 *   yuruyuri-09 阿卡林！：敌方 2 张手牌回其牌库顶（02 共享待选），再独立判定己方场上没有单位（带隐匿不计入、装置计入）→ 抽 2
 *   yuruyuri-10 大混战！：拥有者方先、对方后，槽序→装置序返回双方 ≤Ⅲ 单位与装置，再连续 N 次手选 +10/+10
 *   yuruyuri-11 娱乐部！：手选返回 1 张单位或装置，敌方下 2 个自己的回合内所有抽牌被封（递减移到回合结束）
 */
module.exports = function run(t) {
  const { ok, fresh, put } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  // 放一张装置进装置区（装置不占部署槽）
  const addDevice = (g, pid, cid) => {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };

  console.log('— yuruyuri-09：阿卡林！返回 2 张敌方手牌后按己方场上单位判定抽 2 —');
  {
    // 敌方 3 张手牌：挂起选 2 → 2 张进其牌库顶；待选完成后己方场上没有单位 → 抽 2
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c1', uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3'];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g.me('P2').deck = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '阿卡林！可用');
    const pd = g.me('P2').pending.find((x) => x.kind === 'handToDeckPick');
    ok(!!pd && pd.max === 2 && pd.exact === true,
      '敌方手牌所有者挂起 handToDeckPick（必须选满 2 张），实际 ' + JSON.stringify(pd && [pd.kind, pd.max, pd.exact]));
    ok(g.me('P1').hand.length === 0, '待选未完成前不抽牌（先返回、后判定）');
    ok(!g.action('P2', { type: 'handToDeckPick', cards: [0] }).ok, '不足 2 张应被拒绝');
    ok(g.action('P2', { type: 'handToDeckPick', cards: [0, 1] }).ok, '选满 2 张应成功');
    ok(g.me('P2').deck.length === 2 && g.me('P2').hand.length === 1,
      '敌方 2 张进其牌库顶、剩 1 张手牌，实际 牌库 ' + g.me('P2').deck.length + ' 手牌 ' + g.me('P2').hand.length);
    ok(g.me('P1').hand.length === 2, '己方场上没有单位 → 待选完成后抽 2 张，实际 ' + g.me('P1').hand.length);
  }
  {
    // 敌方手牌 1 张：全选 1 张、不挂起，仍抽 2
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c1', uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3'];
    g.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }];
    g.me('P2').deck = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '阿卡林！可用（敌方 1 张手牌）');
    ok(g.me('P2').pending.length === 0, '敌方手牌不足 2 张：全选、不挂起');
    ok(g.me('P2').hand.length === 0 && g.me('P2').deck.length === 1, '敌方那 1 张手牌进其牌库顶');
    ok(g.me('P1').hand.length === 2, '敌方手牌不足不影响抽牌 → 仍抽 2 张');
  }
  {
    // 敌方空手：跳过返回、不挂起，仍抽 2
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c1', uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3'];
    g.me('P2').hand = [];
    g.me('P2').deck = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '阿卡林！可用（敌方空手）');
    ok(g.me('P2').pending.length === 0 && g.me('P2').deck.length === 0, '敌方空手：跳过返回、不挂起');
    ok(g.me('P1').hand.length === 2, '敌方空手仍抽 2 张');
  }
  {
    // 己方场上只有带隐匿的灯里：视为没有单位 → 抽 2
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c1', uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3'];
    put(g, 'P1', 'x_yuruyuri_6', 0, 100);
    g.me('P2').hand = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '阿卡林！可用（己方只有隐匿灯里）');
    ok(g.me('P1').hand.length === 2, '带隐匿的单位不计入 → 视为没有单位，抽 2 张，实际 ' + g.me('P1').hand.length);
  }
  {
    // 己方有非隐匿单位：不抽
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c1', uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3'];
    put(g, 'P1', 'u_yan_1', 0, 100);
    g.me('P2').hand = [];
    g.me('P2').deck = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '阿卡林！可用（己方有单位）');
    ok(g.me('P1').hand.length === 0, '己方场上有非隐匿单位 → 不抽牌，实际 ' + g.me('P1').hand.length);
  }
  {
    // 己方只有装置：装置计入单位 → 不抽
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c1', uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P1').deck = ['u_yan_1', 'u_yan_2', 'u_yan_3'];
    addDevice(g, 'P1', 'x_gqux_11');
    g.me('P2').hand = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '阿卡林！可用（己方只有装置）');
    ok(g.me('P1').hand.length === 0, '装置计入单位 → 不抽牌，实际 ' + g.me('P1').hand.length);
  }
  {
    // 两段独立：敌方 3 张手牌照常返回 2 张，己方有单位所以不抽
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c1', uses: 0 }];
    g.me('P1').ap = 9;
    put(g, 'P1', 'u_yan_1', 0, 100);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g.me('P2').deck = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '阿卡林！可用（两段独立）');
    ok(g.me('P2').pending.length === 1 && g.action('P2', { type: 'handToDeckPick', cards: [0, 2] }).ok, '敌方照常手选 2 张');
    ok(g.me('P2').deck.length === 2 && g.me('P1').hand.length === 0, '返回与抽牌两段独立：返回照常、不抽牌');
  }

  console.log('— yuruyuri-10：大混战！返回 ≤Ⅲ 单位与装置后连续 N 次 +10/+10 —');
  {
    // 返回顺序：拥有者方先（槽序→装置序）、对方后；敌方「不受敌方指令影响」跳过，>Ⅲ 留场；每张立即触发千夏 / 绫乃离场时
    const g = fresh();
    put(g, 'P1', 'x_yuruyuri_2', 0, 100);            // 千夏 Ⅱ：离场给相邻 +10/+10 并抽 1
    put(g, 'P1', 'x_yuruyuri_4', 1, 100);            // 绫乃 Ⅲ：离场敌方返回 1 张手牌
    const ownBig = put(g, 'P1', 'x_yuruyuri_6', 2, 100); // 灯里 Ⅴ：留场
    addDevice(g, 'P1', 'x_gqux_11');                 // 冰箱：装置 Ⅲ
    put(g, 'P2', 'u_yan_2', 0, 100);                 // Ⅰ：被返回
    const imm = put(g, 'P2', 'u_yan_1', 1, 100);
    imm.kw.immuneCmd = true;                          // 敌方「不受敌方指令影响」：跳过
    const foeBig = put(g, 'P2', 'x_yuruyuri_5', 2, 100); // 结衣 Ⅳ：留场
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c2', uses: 0 }];
    g.me('P1').ap = 9;
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    g.me('P2').deck = [];
    const order = [], left = [];
    const origBounce = g.bounceUnit.bind(g), origFire = g.fire.bind(g);
    g.bounceUnit = (u, top) => { order.push(cidOf(u.cardId)); return origBounce(u, top); };
    g.fire = (u, hook, ctx) => {
      if (hook === 'onLeaveField') left.push(cidOf(u.cardId));
      return origFire(u, hook, ctx);
    };
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '大混战！可用');
    ok(order.join(',') === ['x_yuruyuri_2', 'x_yuruyuri_4', 'x_gqux_11', 'u_yan_2'].join(','),
      '返回顺序应为拥有者方槽序→装置序、对方后（敌方免疫指令跳过、>Ⅲ 留场），实际 ' + order.join(','));
    ok(!ownBig.dead && !foeBig.dead && !imm.dead && g.me('P2').field[1] === imm,
      '>Ⅲ 的单位与敌方「不受敌方指令影响」的单位留在场上');
    ok(left.join(',') === ['x_yuruyuri_2', 'x_yuruyuri_4', 'x_gqux_11', 'u_yan_2'].join(','),
      '每张返回都立即触发离场时（千夏 / 绫乃各 1 次），实际 ' + left.join(','));
    ok(g.me('P2').hand.length === 2 && g.me('P2').deck.length === 1,
      '绫乃离场：敌方 1 张手牌进其牌库顶（另 1 张是随后返回手牌的 u_yan_2），实际 手牌 '
      + g.me('P2').hand.length + ' 牌库 ' + g.me('P2').deck.length);
    // 非交互：4 次加成按 rng 分给场上剩余 3 张（灯里 / 结衣 / 免疫单位），总量应正好 4×10
    const sum = [ownBig, foeBig, imm].reduce((n, u) => n + u.atkMod, 0);
    ok(sum === 40, '返回 4 张 → 共 4 次 +10/+10，实际场上总攻击加成 ' + sum);
  }
  {
    // 交互：返回后挂起 N 次 fieldPick（side=any、含装置、可跳过、可重复），跳过只略过该次，加成持续到离场
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c2', uses: 0 }];
    g.me('P1').ap = 9;
    const own = put(g, 'P1', 'u_yan_1', 0, 100);          // Ⅰ：被返回
    const big = put(g, 'P1', 'x_yuruyuri_6', 1, 100);     // Ⅴ：留场，可被加成
    const dev = addDevice(g, 'P1', 'x_gqux_11');          // 装置 Ⅲ：被返回
    put(g, 'P2', 'u_yan_2', 0, 100);                      // Ⅰ：被返回
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '大混战！可用');
    ok(own.dead && dev.dead && !big.dead, '己方 Ⅰ 单位与 Ⅲ 装置被返回，Ⅴ 单位留场');
    ok(g.me('P1').pending.length === 1, '返回 3 张 → 挂起 3 次加成选择');
    const it = g.me('P1').pending[0];
    ok(it.kind === 'fieldPick' && it.side === 'any' && it.devices === true && it.skip === true,
      '挂起 fieldPick（side=any、含装置、可跳过），实际 ' + JSON.stringify([it.kind, it.side, it.devices, it.skip]));
    const cands = g.fieldPickTargets('P1', it).map((u) => u.uid);
    ok(cands.length === 1 && cands[0] === big.uid, '候选为双方场上任意单位或装置（敌方已被返回），实际 ' + cands.length);
    const a0 = big.atkMod, h0 = big.hpMod;
    ok(g.action('P1', { type: 'fieldPick', skip: true }).ok && big.atkMod === a0 && big.hpMod === h0,
      '跳过只略过该次：不加成，实际 +' + (big.atkMod - a0) + '/+' + (big.hpMod - h0));
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'fieldPick', '跳过仍挂起剩余 2 次');
    ok(g.action('P1', { type: 'fieldPick', uid: big.uid }).ok && big.atkMod === a0 + 10 && big.hpMod === h0 + 10,
      '选中即 +10/+10，实际 +' + (big.atkMod - a0) + '/+' + (big.hpMod - h0));
    ok(g.action('P1', { type: 'fieldPick', uid: big.uid }).ok && big.atkMod === a0 + 20 && big.hpMod === h0 + 20,
      '可重复选同一张（第 3 次仍 +10/+10），实际 +' + (big.atkMod - a0) + '/+' + (big.hpMod - h0));
    ok(g.me('P1').pending.length === 0, '3 次选完后不再挂起');
    ok(!big.tempBuffs, '加成记在 atkMod/hpMod 上而不是限时临时加成（持续到离场）');
  }
  {
    // N=0：没有 ≤Ⅲ 的目标 → 不挂起、无加成
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c2', uses: 0 }];
    g.me('P1').ap = 9;
    const ownBig = put(g, 'P1', 'x_yuruyuri_6', 0, 100);  // Ⅴ
    const foeBig = put(g, 'P2', 'x_yuruyuri_5', 0, 100);  // Ⅳ
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '大混战！可用（没有 ≤Ⅲ 的目标）');
    ok(g.me('P1').pending.length === 0, '返回 0 张 → 不挂起加成选择');
    ok(!ownBig.dead && !foeBig.dead && ownBig.atkMod === 0 && foeBig.atkMod === 0, '没有返回就没有加成');
  }
  {
    // 千岁改道：敌方（P2）场上有千岁 → 己方被返回的单位进己方牌库顶；改道牌库顶的那张仍按 1 张计
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c2', uses: 0 }];
    g.me('P1').ap = 9;
    put(g, 'P1', 'u_yan_1', 0, 100);
    const big = put(g, 'P1', 'x_yuruyuri_6', 1, 100);
    const sen = put(g, 'P2', 'x_yuruyuri_1', 0, 100);
    g.me('P1').deck = [];
    g.me('P2').hand = [];
    g.me('P2').deck = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '大混战！可用（敌方有千岁）');
    ok(g.me('P1').deck.length === 1 && cidOf(g.me('P1').deck[0]) === 'u_yan_1',
      '敌方有千岁：己方被返回的单位改道进己方牌库顶，实际 ' + JSON.stringify(g.me('P1').deck));
    ok(sen.dead && g.me('P2').hand.length === 1 && cidOf(g.me('P2').hand[0]) === 'x_yuruyuri_1', '千岁自身返回手牌');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'fieldPick',
      '返回 2 张（含改道牌库顶的 1 张）仍按每张 1 次挂起 2 次加成');
    ok(g.action('P1', { type: 'fieldPick', uid: big.uid }).ok && big.atkMod === 10, '第 1 次加成生效');
    ok(g.me('P1').pending.length === 1, '改道牌库顶的那张也计 1 次 → 仍有第 2 次加成');
    ok(g.action('P1', { type: 'fieldPick', uid: big.uid }).ok && big.atkMod === 20, '第 2 次加成生效');
  }

  console.log('— yuruyuri-11：娱乐部！返回 1 张后敌方下 2 个自己的回合内所有抽牌被封 —');
  {
    // 手选返回 1 张（可跳过）；敌方第 1、2 个自己的回合内回合开始抽、效果抽、结束换抽均封，第 3 回合恢复
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c3', uses: 0 }];
    g.me('P1').ap = 9;
    const own = put(g, 'P1', 'u_yan_1', 0, 100);
    const foeU = put(g, 'P2', 'u_yan_2', 0, 100);
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '娱乐部！可用');
    const it = g.me('P1').pending[0];
    ok(!!it && it.kind === 'fieldPick' && it.skip === true,
      '挂起场上手选（可跳过），实际 ' + JSON.stringify(it && [it.kind, it.skip]));
    const cands = g.fieldPickTargets('P1', it).map((u) => u.uid);
    ok(cands.indexOf(own.uid) >= 0 && cands.indexOf(foeU.uid) >= 0, '双方场上的单位都是合法候选');
    ok(g.action('P1', { type: 'fieldPick', uid: foeU.uid }).ok && foeU.dead && g.me('P2').hand.length === 3,
      '返回选中的敌方单位（进其手牌）');
    ok(g.me('P2').noDrawTurns === 2, '敌方下 2 个自己的回合无法抽牌，实际 ' + g.me('P2').noDrawTurns);
    // P2 第 1 个自己的回合
    g.action('P1', { type: 'endTurn' });
    let d = g.me('P2').totalDraw;
    ok(g.active === 'P2' && g.me('P2').totalDraw === d, 'P2 第 1 个自己的回合：回合开始抽牌被封');
    g.draw('P2', 1, '效果');
    ok(g.me('P2').totalDraw === d, 'P2 第 1 个自己的回合：效果抽牌被封');
    g.me('P2').ap = 3;
    g.action('P2', { type: 'endTurn' });
    ok(g.me('P2').totalDraw === d, 'P2 第 1 个自己的回合：结束未用行动点换抽也被封');
    ok(g.me('P2').noDrawTurns === 1, '回合结束才递减：第 1 个自己的回合结束后剩 1');
    // P2 第 2 个自己的回合
    g.action('P1', { type: 'endTurn' });
    d = g.me('P2').totalDraw;
    ok(g.active === 'P2' && g.me('P2').noDrawTurns === 1 && g.me('P2').totalDraw === d,
      'P2 第 2 个自己的回合：回合开始抽牌仍被封');
    g.draw('P2', 1, '效果');
    g.me('P2').ap = 2;
    g.action('P2', { type: 'endTurn' });
    ok(g.me('P2').totalDraw === d, 'P2 第 2 个自己的回合：效果抽与结束换抽都被封');
    ok(g.me('P2').noDrawTurns === 0, '第 2 个自己的回合结束后递减到 0');
    // P2 第 3 个自己的回合恢复
    g.action('P1', { type: 'endTurn' });
    ok(g.active === 'P2' && g.me('P2').totalDraw === d + 2,
      'P2 第 3 个自己的回合恢复正常抽 2 张，实际 +' + (g.me('P2').totalDraw - d));
  }
  {
    // 跳过返回仍封锁；重复施放刷新为 2 不叠加
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c3', uses: 0 }, { cid: 'x_yuruyuri_c3', uses: 0 }];
    g.me('P1').ap = 9;
    const own = put(g, 'P1', 'u_yan_1', 0, 100);
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '娱乐部！可用（第 1 次）');
    ok(g.action('P1', { type: 'fieldPick', skip: true }).ok && !own.dead, '跳过返回：不返回任何牌');
    ok(g.me('P2').noDrawTurns === 2, '跳过返回仍封锁敌方 2 个自己的回合');
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '娱乐部！可用（第 2 次）');
    ok(g.me('P2').noDrawTurns === 2, '重复施放刷新为 2、不叠加，实际 ' + g.me('P2').noDrawTurns);
    ok(g.action('P1', { type: 'fieldPick', skip: true }).ok, '第 2 次也可跳过返回');
  }
  {
    // 无目标自动跳过仍封锁；敌方隐匿与「不受敌方指令影响」者不可选
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c3', uses: 0 }];
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '娱乐部！可用（场上无目标）');
    ok(g.me('P1').pending.length === 0, '没有可返回的目标：不挂起（自动跳过）');
    ok(g.me('P2').noDrawTurns === 2, '无目标自动跳过仍封锁敌方 2 个自己的回合');

    const g2 = fresh({ interactive: true });
    g2.me('P1').hand = [{ cid: 'x_yuruyuri_c3', uses: 0 }];
    g2.me('P1').ap = 9;
    put(g2, 'P2', 'x_yuruyuri_6', 0, 100);   // 灯里：隐匿（其所在方另有非隐匿单位时不可选）
    const imm = put(g2, 'P2', 'u_yan_1', 1, 100);
    imm.kw.immuneCmd = true;                  // 敌方「不受敌方指令影响」：不可选
    ok(g2.action('P1', { type: 'command', hand: 0 }).ok, '娱乐部！可用（敌方全不可选）');
    ok(g2.me('P1').pending.length === 0, '敌方隐匿与不受敌方指令影响的单位都不可选 → 自动跳过');
    ok(g2.me('P2').noDrawTurns === 2, '无合法目标仍封锁敌方 2 个自己的回合');
  }
  {
    // 千岁改道：己方有千岁时，选中的敌方单位进其牌库顶
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_yuruyuri_c3', uses: 0 }];
    g.me('P1').ap = 9;
    put(g, 'P1', 'x_yuruyuri_1', 0, 100);
    const foeU = put(g, 'P2', 'u_yan_2', 0, 100);
    g.me('P2').hand = [];
    g.me('P2').deck = [];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '娱乐部！可用（己方有千岁）');
    ok(g.action('P1', { type: 'fieldPick', uid: foeU.uid }).ok, '选敌方单位应成功');
    ok(foeU.dead && g.me('P2').deck.length === 1 && cidOf(g.me('P2').deck[0]) === 'u_yan_2'
      && g.me('P2').hand.length === 0, '己方千岁在场：被返回的敌方单位进其牌库顶');
    ok(g.me('P2').noDrawTurns === 2, '返回后仍封锁 2 个自己的回合');
  }
};
