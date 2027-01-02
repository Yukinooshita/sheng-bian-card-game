'use strict';
/**
 * 少女终末旅行批次 B1 断言：
 *   shoujoend-01 效果失去行动点统计（apEffectLossThisTurn：行动点债 / 大雪 / 压制加耗 / 遏制加耗）
 *   shoujoend-02 自动机械（双方回合结束触发、队列顺序、交互弃牌续跑、亡计）
 *   shoujoend-03 废墟（亡计：双方下回合各少拿 1 点，可叠加）
 *   shoujoend-04 都市（4 张废墟进弃牌区、双方下回合各少拿 2 点、费用与除外）
 * 少女终末旅行批次 B2 断言：
 *   shoujoend-05 大雪（回合开始 -1、双方叠加、AP 0 不扣不计数、亡计 4 张废墟）
 *   shoujoend-06 神明（每发动 1 次亡计双方弃牌区顶进阵亡区、拥有者先、回合结束 ≥4 拿神明）
 *   shoujoend-07 千都（部署后敌方含装置耐久 -1、装置走损失耐久时、亡计按失去行动点弃 2 张）
 * 收尾批 B4（shoujoend-11：去实验标记、旧断言迁入并加严）的断言在 test/mechanics/shoujoend_b4.js（本文件已到 500 行上限后拆出）
 */
module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  const countIn = (list, cid) => list.filter((x) => cidOf(x) === cid).length;

  // 测试用卡：即时攻击（免费攻击的压制加耗不计）与只有己方回合结束钩子的单位（对方回合结束不触发）
  DB.cards.t_shoujo_immediate = {
    id: 't_shoujo_immediate', name: '测试：即时攻击', type: 'unit', level: 1,
    atk: 10, hp: 10, dur: 3, kw: { immediate: true }, text: ''
  };
  DB.cards.t_shoujo_ownend = {
    id: 't_shoujo_ownend', name: '测试：仅己方回合结束', type: 'unit', level: 1,
    atk: 0, hp: 10, dur: 3, kw: {}, text: '',
    effects: { onTurnEnd: [{ op: 'addCard', cid: 'u_yan_5', to: 'hand', value: 1 }] }
  };

  console.log('— shoujoend-01：效果失去行动点统计（apEffectLossThisTurn）—');
  {
    // 普通部署 / 攻击 / 指令 / 固有 / 装备都只扣费，不计入“因效果失去的行动点”
    const g1 = fresh();
    g1.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g1.me('P1').ap = 3;
    ok(g1.action('P1', { type: 'deploy', hand: 0, slot: 0 }).ok, '部署 Ⅰ 级单位应成功');
    ok(g1.me('P1').ap === 2 && g1.me('P1').apEffectLossThisTurn === 0, '普通部署扣 1 点但不计入');

    const g2 = fresh();
    const atk = put(g2, 'P1', 'u_yan_1', 0);
    g2.me('P1').ap = 3;
    ok(g2.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'player' } }).ok, '普通攻击应成功');
    ok(g2.me('P1').ap === 2 && g2.me('P1').apEffectLossThisTurn === 0, '普通攻击扣 1 点但不计入');

    const g3 = fresh();
    g3.me('P1').hand = [{ cid: 'c_yan_3', uses: 0 }];
    g3.me('P1').ap = 3;
    ok(g3.action('P1', { type: 'command', hand: 0 }).ok, '指令应成功');
    ok(g3.me('P1').ap === 2 && g3.me('P1').apEffectLossThisTurn === 0, '指令普通消耗不计入');

    const g4 = fresh();
    const inh = put(g4, 'P1', 'u_op_3', 0);
    g4.me('P1').ap = 3;
    ok(g4.action('P1', { type: 'inherent', uid: inh.uid }).ok, '固有应成功');
    ok(g4.me('P1').ap === 2 && g4.me('P1').apEffectLossThisTurn === 0, '固有消耗不计入');

    const g5 = fresh();
    const host = put(g5, 'P1', 'u_yan_1', 0);
    const dev = g5.makeUnit('x_gqux_11', 'P1');
    g5.me('P1').devices.push(dev);
    g5.recalcAll();
    g5.me('P1').ap = 3;
    ok(g5.action('P1', { type: 'attach', uid: dev.uid, host: host.uid }).ok, '装置装备应成功');
    ok(g5.me('P1').ap === 2 && g5.me('P1').apEffectLossThisTurn === 0, '装备消耗 1 点不计入');
  }
  {
    // 压制加耗：攻击每层 +1，计入；即时与免费的那次攻击不花行动点，连带压制加耗也不计
    const g = fresh();
    const atk = put(g, 'P1', 'u_yan_1', 0);
    atk.suppress = 1;
    g.me('P1').ap = 3;
    ok(g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'player' } }).ok, '压制 1 层的攻击应成功');
    ok(g.me('P1').ap === 1, '1 层压制攻击共扣 2 点（基础 1 + 压制 1），实际剩 ' + g.me('P1').ap);
    ok(g.me('P1').apEffectLossThisTurn === 1, '压制加耗 1 计入本回合失去的行动点');

    const gi = fresh();
    const imm = put(gi, 'P1', 't_shoujo_immediate', 0);
    imm.suppress = 1;
    gi.me('P1').ap = 3;
    ok(gi.action('P1', { type: 'attack', uid: imm.uid, target: { kind: 'player' } }).ok, '即时单位攻击应成功');
    ok(gi.me('P1').ap === 3 && gi.me('P1').apEffectLossThisTurn === 0, '即时攻击不花行动点，压制加耗也不计');

    const gf = fresh();
    const lv2 = put(gf, 'P1', 'u_yan_4', 0);
    lv2.suppress = 1;
    gf.freeLevel2Pid = 'P1';
    gf.me('P1').ap = 3;
    ok(gf.action('P1', { type: 'attack', uid: lv2.uid, target: { kind: 'player' } }).ok, '免费 Ⅱ 级单位攻击应成功');
    ok(gf.me('P1').ap === 3 && gf.me('P1').apEffectLossThisTurn === 0, '免费攻击的压制加耗不计入');
  }
  {
    // 遏制加耗：升变（upgradeCost 0 + 遏制 1）与特殊升变（cost 1 + 遏制 1）的遏制部分各计 1
    const g = fresh();
    const mat = put(g, 'P1', 'u_yan_1', 0);
    mat.pressure = 1;
    g.me('P1').hand = [{ cid: 'u_yan_4', uses: 0 }];
    g.me('P1').ap = 3;
    ok(g.action('P1', { type: 'upgrade', hand: 0, materials: [mat.uid], slot: 0 }).ok, '1 层遏制升变应成功');
    ok(g.me('P1').ap === 2 && g.me('P1').apEffectLossThisTurn === 1, '升变的遏制加耗 1 计入（升变本身不花 AP）');

    const gs = fresh();
    const base = put(gs, 'P1', 'u_op_2', 0);
    base.pressure = 1;
    gs.me('P1').hand = [{ cid: 'u_yan_6', uses: 0 }];
    gs.me('P1').ap = 3;
    ok(gs.action('P1', { type: 'specialUpgrade', uid: base.uid, hand: 0, slot: 0 }).ok, '1 层遏制特殊升变应成功');
    ok(gs.me('P1').ap === 1, '特殊升变共扣 2 点（卡面 1 + 遏制 1），实际剩 ' + gs.me('P1').ap);
    ok(gs.me('P1').apEffectLossThisTurn === 1, '特殊升变只把遏制加耗 1 计入');
  }
  {
    // 行动点债：实际少拿点数计入；超过基础 3 点时只计实际少拿的 3 点
    const g = fresh();
    g.me('P1').apDebt = 2;
    g.beginTurn();
    ok(g.me('P1').ap === 1 && g.me('P1').apEffectLossThisTurn === 2 && g.me('P1').apDebt === 0,
      'apDebt 2：本回合少拿 2 点（AP 3→1）并记 2、债务清零');

    const g5 = fresh();
    g5.me('P1').apDebt = 5;
    g5.beginTurn();
    ok(g5.me('P1').ap === 0 && g5.me('P1').apEffectLossThisTurn === 3,
      'apDebt 5（基础 3）：只实际少拿 3 点并记 3，实际记 ' + g5.me('P1').apEffectLossThisTurn);
  }
  {
    // 大雪：双方场上每张各扣 1（AP ≥1 才扣、扣到 0 为止）
    const g1 = fresh();
    put(g1, 'P1', 'x_shoujoend_6', 0);
    g1.endTurn('P1');
    ok(g1.me('P2').ap === 2 && g1.me('P2').apEffectLossThisTurn === 1, '1 张大雪：回合开始少拿 1 点并记 1');

    const g2 = fresh();
    put(g2, 'P1', 'x_shoujoend_6', 0);
    put(g2, 'P2', 'x_shoujoend_6', 0);
    g2.endTurn('P1');
    ok(g2.me('P2').ap === 1 && g2.me('P2').apEffectLossThisTurn === 2, '双方各 1 张大雪：少拿 2 点并记 2');

    const g3 = fresh();
    put(g3, 'P1', 'x_shoujoend_6', 0);
    put(g3, 'P2', 'x_shoujoend_6', 1);
    g3.me('P2').apDebt = 2;
    g3.endTurn('P1');
    ok(g3.me('P2').ap === 0 && g3.me('P2').apEffectLossThisTurn === 3,
      '债 2 后只剩 1 点：两张大雪只扣到 0 为止，合计记 2 + 1 = 3，实际记 ' + g3.me('P2').apEffectLossThisTurn);

    // 先手自己的回合开始同样 -1（基础 3 点 → 2 点）
    const g0 = fresh();
    put(g0, 'P1', 'x_shoujoend_6', 0);
    g0.beginTurn();
    ok(g0.me('P1').ap === 2 && g0.me('P1').apEffectLossThisTurn === 1,
      '先手回合开始 AP 3→2 并记 1，实际 AP ' + g0.me('P1').ap);

    // 回合开始行动点已经是 0（债 3）：大雪不扣也不计入
    const gz = fresh();
    put(gz, 'P1', 'x_shoujoend_6', 0);
    gz.me('P1').apDebt = 3;
    gz.beginTurn();
    ok(gz.me('P1').ap === 0 && gz.me('P1').apEffectLossThisTurn === 3,
      'AP 已为 0 时大雪不扣不计数（只留债务记的 3），实际 AP ' + gz.me('P1').ap + ' 记 ' + gz.me('P1').apEffectLossThisTurn);

    // 亡计：4 张废墟进拥有者弃牌区，大雪本身经亡计发动进除外区
    const gd = fresh();
    gd.me('P1').grave = ['x_shoujoend_6'];
    ok(gd.action('P1', { type: 'deathrattle', grave: 0 }).ok, '发动大雪亡计应成功');
    ok(countIn(gd.me('P1').discard, 'x_shoujoend_1') === 4 && countIn(gd.me('P2').discard, 'x_shoujoend_1') === 0,
      '4 张废墟进拥有者弃牌区，实际 P1 ' + countIn(gd.me('P1').discard, 'x_shoujoend_1')
      + ' / P2 ' + countIn(gd.me('P2').discard, 'x_shoujoend_1'));
    ok(countIn(gd.me('P1').exile, 'x_shoujoend_6') === 1 && gd.me('P1').grave.length === 0,
      '大雪发动亡计后进除外区并离开阵亡区');
  }
  {
    // 未用行动点换牌不计；对方回合不清别家的统计，己方回合开始清零重计
    const g = fresh();
    g.me('P1').ap = 2;
    const deck0 = g.me('P1').deck.length;
    g.endTurn('P1');
    ok(g.me('P1').ap === 0 && g.me('P1').deck.length === deck0 - 2 && g.me('P1').apEffectLossThisTurn === 0,
      '未用行动点换牌抽 2 张，但不计入因效果失去的行动点');

    const gc = fresh();
    gc.me('P1').apEffectLossThisTurn = 4;
    gc.me('P1').ap = 0;
    gc.endTurn('P1');
    ok(gc.me('P1').apEffectLossThisTurn === 4, '对方回合不清别家的统计');
    gc.me('P2').ap = 0;
    gc.endTurn('P2');
    ok(gc.me('P1').apEffectLossThisTurn === 0, '己方回合开始清零重计，实际 ' + gc.me('P1').apEffectLossThisTurn);

    // 亡计结算读新字段：千都按本回合失去的行动点让敌方弃 2 张
    const gp = fresh();
    gp.me('P1').apEffectLossThisTurn = 2;
    gp.me('P2').hand = new Array(6).fill(null).map(() => ({ cid: 'u_yan_1', uses: 0 }));
    gp.fireCard('P1', 'x_shoujoend_4', 'onDeath');
    ok(gp.me('P2').hand.length === 2, '千都亡计按失去的 2 点行动点让敌方弃 4 张，实际剩 ' + gp.me('P2').hand.length);
  }

  console.log('— shoujoend-02：自动机械（双方回合结束触发、队列顺序、交互弃牌续跑、亡计）—');
  {
    // 自动机械在双方各自回合结束各触发一次；只带 onTurnEnd 的单位不在对方回合触发
    const g = fresh();
    put(g, 'P1', 'x_shoujoend_2', 0);
    g.me('P1').ap = 0;
    const d1 = g.me('P1').discard.length, d2 = g.me('P2').discard.length;
    g.endTurn('P1');
    ok(g.me('P1').discard.length === d1 + 1 && g.me('P2').discard.length === d2 + 1,
      '己方回合结束：自动机械让双方各抽 1 弃 1');
    g.me('P2').ap = 0;
    g.endTurn('P2');
    ok(g.me('P1').discard.length === d1 + 2 && g.me('P2').discard.length === d2 + 2,
      '对方回合结束：场上的自动机械同样触发 1 次（双方再各抽 1 弃 1）');

    const go = fresh();
    put(go, 'P1', 't_shoujo_ownend', 0);
    go.me('P1').ap = 0;
    go.endTurn('P1');
    ok(countIn(go.me('P1').hand, 'u_yan_5') === 1, '己方回合结束触发 onTurnEnd');
    go.me('P2').ap = 0;
    go.endTurn('P2');
    ok(countIn(go.me('P1').hand, 'u_yan_5') === 1, '对方回合结束不触发 onTurnEnd（只有 onAnyTurnEnd 会在对方回合触发）');
  }
  {
    // 双方各 1 张：当前回合方槽序（先 onTurnEnd 再 onAnyTurnEnd）→ 对方槽序（仅 onAnyTurnEnd）
    const g = fresh();
    put(g, 'P1', 'x_shoujoend_2', 1);
    put(g, 'P2', 'x_shoujoend_2', 0);
    g.me('P1').ap = 0;
    const fired = [];
    const origFire = g.fire.bind(g);
    g.fire = (u, hook, ctx) => {
      if (hook === 'onTurnEnd' || hook === 'onAnyTurnEnd') fired.push(hook + ':' + u.owner + ':' + u.cardId);
      return origFire(u, hook, ctx);
    };
    g.endTurn('P1');
    ok(fired.join('|') === 'onTurnEnd:P1:x_shoujoend_2|onAnyTurnEnd:P1:x_shoujoend_2|onAnyTurnEnd:P2:x_shoujoend_2',
      '顺序应为当前回合方先 onTurnEnd 再 onAnyTurnEnd、再对方单位，实际 ' + fired.join('|'));
    ok(g.me('P1').discard.length === 2 && g.me('P2').discard.length === 2, '两张自动机械各让双方抽 1 弃 1（各弃 2 张）');
  }
  {
    // 交互弃牌挂 discard 待选：挂起期间不换人，待选清空后按剩余队列续跑，全部结算完才换人
    const g = fresh({ interactive: true });
    g.me('P1').ap = 0;
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    g.me('P2').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    put(g, 'P1', 'x_shoujoend_2', 0);
    put(g, 'P2', 'x_shoujoend_2', 0);
    ok(g.action('P1', { type: 'endTurn' }).ok, '结束回合应成功');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'discard'
      && g.me('P2').pending.length === 1 && g.me('P2').pending[0].kind === 'discard',
      '自动机械的双方弃牌各挂 1 个 discard 待选');
    ok(g.active === 'P1' && !!g.me('P1').endTurnResume && g.me('P1').endTurnResume.queue.length === 1,
      '挂起期间不换人，剩余队列（对方那张自动机械）存进 endTurnResume');
    ok(g.action('P1', { type: 'discardPick', cards: [0] }).ok, 'P1 选 1 张弃掉应成功');
    ok(g.active === 'P1' && g.me('P1').discard.length === 1, 'P1 弃完还有对方待选：不换人');
    ok(g.action('P2', { type: 'discardPick', cards: [0] }).ok, 'P2 选 1 张弃掉应成功');
    ok(g.active === 'P1' && g.me('P2').discard.length === 1, '待选清空后续跑队列：仍不换人');
    ok(g.me('P2').pending.length === 1 && g.me('P2').pending[0].kind === 'discard'
      && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'discard',
      '队列里的第 2 张自动机械继续挂起双方各弃 1');
    ok(g.action('P2', { type: 'discardPick', cards: [0] }).ok && g.action('P1', { type: 'discardPick', cards: [0] }).ok,
      '双方把第 2 次的弃牌各自选完应成功');
    ok(g.active === 'P2' && g.me('P1').discard.length === 2 && g.me('P2').discard.length === 2,
      '队列全部结算完才换人：双方各弃 2 张，实际 P1 ' + g.me('P1').discard.length + ' / P2 ' + g.me('P2').discard.length);
  }
  {
    // 亡计：1 张废墟进拥有者弃牌区；双方各手选弃 2（拥有者先、对方后，不足弃光、空手跳过）
    const g = fresh();
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
    g.fireCard('P1', 'x_shoujoend_2', 'onDeath');
    ok(countIn(g.me('P1').discard, 'x_shoujoend_1') === 1 && countIn(g.me('P2').discard, 'x_shoujoend_1') === 0,
      '1 张废墟进拥有者弃牌区（对方弃牌区没有废墟）');
    ok(g.me('P1').hand.length === 1 && g.me('P2').hand.length === 0,
      '非交互：拥有者 3 张弃 2 剩 1，对方 1 张弃光');

    const gi = fresh({ interactive: true });
    gi.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    gi.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    const order = [];
    const origPush = gi.pushPending.bind(gi);
    gi.pushPending = (q, item) => {
      if (item && item.kind === 'discard') order.push(q + ':' + item.n);
      return origPush(q, item);
    };
    gi.fireCard('P1', 'x_shoujoend_2', 'onDeath');
    ok(order.join('|') === 'P1:2|P2:2', '双方各挂起手选弃 2，拥有者先、对方后，实际 ' + order.join('|'));
    ok(countIn(gi.me('P1').discard, 'x_shoujoend_1') === 1 && gi.action('P1', { type: 'discardPick', cards: [0, 1] }).ok,
      '拥有者先手选 2 张弃掉应成功');
    ok(gi.me('P1').hand.length === 1 && gi.me('P1').discard.length === 3, '拥有者弃 2 张（含废墟共 3 张在弃牌区）');
    ok(gi.action('P2', { type: 'discardPick', cards: [0, 1] }).ok, '对方再手选 2 张弃掉应成功');
    ok(gi.me('P2').hand.length === 0 && gi.me('P2').discard.length === 2, '对方 2 张手牌弃光');
  }

  console.log('— shoujoend-03：废墟（亡计：双方下回合各少拿 1 点，可叠加）—');
  {
    const g = fresh();
    g.me('P1').grave = ['x_shoujoend_1'];
    ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '发动废墟亡计应成功');
    ok(g.me('P1').apDebt === 1 && g.me('P2').apDebt === 1, '亡计后双方 apDebt 各 +1');
    ok(g.me('P1').grave.length === 0 && countIn(g.me('P1').exile, 'x_shoujoend_1') === 1, '结算后废墟进除外区');
    g.me('P1').ap = 0;
    g.endTurn('P1');
    ok(g.me('P2').ap === 2 && g.me('P2').apEffectLossThisTurn === 1 && g.me('P2').apDebt === 0,
      '对方下一回合 AP 3→2、apEffectLossThisTurn 记 1、债务清零');
    g.me('P2').ap = 0;
    g.endTurn('P2');
    ok(g.me('P1').ap === 2 && g.me('P1').apEffectLossThisTurn === 1 && g.me('P1').apDebt === 0,
      '拥有者自己的下一回合同样 AP 3→2、记 1、债务清零');
  }
  {
    const g = fresh();
    g.me('P1').grave = ['x_shoujoend_1', 'x_shoujoend_1'];
    ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok && g.action('P1', { type: 'deathrattle', grave: 0 }).ok,
      '连续发动 2 张废墟亡计应成功');
    ok(g.me('P1').apDebt === 2 && g.me('P2').apDebt === 2 && countIn(g.me('P1').exile, 'x_shoujoend_1') === 2,
      '两张废墟叠加：双方 apDebt 各 +2，两张都进除外区');
    g.me('P1').ap = 0;
    g.endTurn('P1');
    ok(g.me('P2').ap === 1 && g.me('P2').apEffectLossThisTurn === 2, '叠加后下一回合少拿 2 点（AP 3→1）并记 2');
  }

  console.log('— shoujoend-04：都市（4 张废墟进弃牌区、双方下回合各少拿 2 点）—');
  {
    const g = fresh();
    g.me('P1').ap = 5;
    g.me('P1').hand = [{ cid: 'x_shoujoend_c2', uses: 0 }];
    const foeDiscard = g.me('P2').discard.length;
    const foeHand = g.me('P2').hand.length;
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '施放都市应成功');
    ok(countIn(g.me('P1').discard, 'x_shoujoend_1') === 4, '4 张废墟进施放者弃牌区，实际 '
      + countIn(g.me('P1').discard, 'x_shoujoend_1'));
    ok(countIn(g.me('P1').discard, 'x_shoujoend_c2') === 1 && g.me('P1').commandUses.x_shoujoend_c2 === 1,
      '都市结算后进弃牌区并累计使用次数');
    ok(g.me('P2').discard.length === foeDiscard && g.me('P2').hand.length === foeHand, '对方弃牌区与手牌不变');
    ok(g.me('P1').ap === 3, '消耗 2 点行动点，实际剩 ' + g.me('P1').ap);
    ok(g.me('P1').apDebt === 2 && g.me('P2').apDebt === 2, '双方 apDebt 各 +2');
    g.me('P1').ap = 0;
    g.endTurn('P1');
    ok(g.me('P2').ap === 1 && g.me('P2').apEffectLossThisTurn === 2, '对方下一回合 AP 3→1 并计入 apEffectLossThisTurn 2');
    g.me('P2').ap = 0;
    g.endTurn('P2');
    ok(g.me('P1').ap === 1 && g.me('P1').apEffectLossThisTurn === 2, '施放者下一回合同样 AP 3→1 并计入 2');
  }
  {
    // 费用不足拒绝且不扣费、不产生废墟与债务
    const g = fresh();
    g.me('P1').ap = 1;
    g.me('P1').hand = [{ cid: 'x_shoujoend_c2', uses: 0 }];
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(!r.ok && /行动点不足/.test(r.error || ''), '费用不足应被拒绝：' + (r.error || '通过'));
    ok(g.me('P1').ap === 1 && g.me('P1').apDebt === 0 && g.me('P2').apDebt === 0
      && countIn(g.me('P1').discard, 'x_shoujoend_1') === 0 && countIn(g.me('P1').hand, 'x_shoujoend_c2') === 1,
      '被拒绝时不扣费、不产生废墟与债务，指令留在手牌');
  }
  {
    // 默认第 3 次使用后进除外区（前 2 次进弃牌区）
    const g = fresh();
    g.me('P1').ap = 20;
    g.me('P1').hand = [0, 1, 2].map(() => ({ cid: 'x_shoujoend_c2', uses: 0 }));
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '第 1 次使用都市应成功');
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '第 2 次使用都市应成功');
    ok(countIn(g.me('P1').discard, 'x_shoujoend_c2') === 2 && countIn(g.me('P1').exile, 'x_shoujoend_c2') === 0,
      '前 2 次使用后进弃牌区');
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '第 3 次使用都市应成功');
    ok(countIn(g.me('P1').exile, 'x_shoujoend_c2') === 1 && g.me('P1').commandUses.x_shoujoend_c2 === 3,
      '第 3 次使用后进除外区并累计使用次数 3');
  }

  console.log('— shoujoend-06：神明（每发动 1 次亡计双方弃牌区顶进阵亡区；回合结束 ≥4 拿 1 张神明）—');
  {
    // 手动发动亡计：神明先于被发动的亡计效果结算，拥有者先、对方后各把弃牌区顶（最新进入）1 张放进阵亡区
    const g = fresh(); put(g, 'P1', 'x_shoujoend_3', 0);
    const p1 = g.me('P1'), p2 = g.me('P2');
    p1.discard = ['u_yan_1', 'x_noesis_1']; p2.discard = ['x_noesis_1'];
    p1.grave = ['x_shoujoend_6']; // 大雪亡计：会往拥有者弃牌区加 4 张废墟
    const graveOrder = [], origToGrave = g.toGrave.bind(g);
    g.toGrave = (q, raw, r, b) => { graveOrder.push(q + ':' + cidOf(raw)); return origToGrave(q, raw, r, b); };
    ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '发动大雪亡计应成功');
    ok(graveOrder.join('|') === 'P1:x_noesis_1|P2:x_noesis_1', '神明按拥有者先、对方后各把弃牌区顶 1 张放进阵亡区，实际 ' + graveOrder.join('|'));
    ok(countIn(p1.grave, 'x_noesis_1') === 1 && countIn(p2.grave, 'x_noesis_1') === 1, '双方取的都是各自弃牌区最新进入的那张');
    ok(countIn(p1.hand, 'x_noesis_6') === 1 && countIn(p2.hand, 'x_noesis_6') === 1, '进阵亡区各自触发进入阵亡区时（遥 → 各拿 1 张人偶）');
    ok(countIn(p1.discard, 'x_shoujoend_1') === 4 && countIn(p1.discard, 'x_noesis_1') === 0,
      '神明先结算：弃牌区顶在亡计加 4 张废墟之前取走（取到 x_noesis_1，不是新加的废墟）');
    // 对方弃牌区为空：跳过对方，只处理拥有者自己的弃牌区
    const ge = fresh(); put(ge, 'P1', 'x_shoujoend_3', 0);
    ge.me('P1').discard = ['x_noesis_1']; ge.me('P1').grave = ['x_shoujoend_1'];
    ok(ge.action('P1', { type: 'deathrattle', grave: 0 }).ok, '发动废墟亡计应成功');
    ok(countIn(ge.me('P1').grave, 'x_noesis_1') === 1 && ge.me('P2').grave.length === 0 && countIn(ge.me('P2').hand, 'x_noesis_6') === 0,
      '对方弃牌区为空时跳过（不报错、不产生墓地牌）');
  }
  {
    // 回合结束：本回合发动 4 次拿 1 张神明，3 次不拿；场上两张神明各拿 1 张
    const shr = (n) => {
      const g = fresh(); put(g, 'P1', 'x_shoujoend_3', 0);
      g.me('P1').grave = new Array(n).fill('x_shoujoend_1');
      for (let k = 0; k < n; k++) ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '发动废墟亡计应成功');
      return g;
    };
    const g4 = shr(4);
    ok(g4.me('P1').deathrattleCount === 4, '本回合发动亡计次数记 4，实际 ' + g4.me('P1').deathrattleCount);
    g4.me('P1').ap = 0; g4.endTurn('P1');
    ok(countIn(g4.me('P1').hand, 'x_shoujoend_3') === 1, '4 次后回合结束拿 1 张神明，实际 ' + countIn(g4.me('P1').hand, 'x_shoujoend_3'));
    ok(countIn(g4.me('P2').hand, 'x_shoujoend_3') === 0, '只有神明的拥有者拿到神明');
    const g3 = shr(3); g3.me('P1').ap = 0; g3.endTurn('P1');
    ok(countIn(g3.me('P1').hand, 'x_shoujoend_3') === 0, '3 次不足阈值 4，回合结束不拿神明');
    const g2 = shr(4); put(g2, 'P1', 'x_shoujoend_3', 2); g2.me('P1').ap = 0; g2.endTurn('P1');
    ok(countIn(g2.me('P1').hand, 'x_shoujoend_3') === 2, '场上两张神明各拿 1 张，实际 ' + countIn(g2.me('P1').hand, 'x_shoujoend_3'));
  }
  {
    // 回合结束效果只在拥有者自己的回合触发：对方回合结束时己方神明不结算
    const g = fresh(); put(g, 'P1', 'x_shoujoend_3', 0);
    g.me('P1').ap = 0; g.me('P2').ap = 0;
    g.endTurn('P1'); g.me('P1').deathrattleCount = 4; // 模拟 P1 已在己方回合发动 4 次
    g.endTurn('P2'); ok(countIn(g.me('P1').hand, 'x_shoujoend_3') === 0, '对方回合结束不触发己方神明的回合结束效果');
  }
  {
    // 回忆：触发场上己方有亡计的单位的亡计（单位留场、计入次数、先触发神明），再从弃牌区取 1 张单位回手
    const g = fresh(); put(g, 'P1', 'x_shoujoend_3', 0); put(g, 'P1', 'x_shoujoend_1', 1);
    const p1 = g.me('P1'), p2 = g.me('P2');
    p1.discard = ['u_yan_1', 'x_noesis_1']; p2.discard = ['x_noesis_1'];
    p1.ap = 5; p1.hand = [{ cid: 'x_shoujoend_c1', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '施放回忆应成功');
    ok(p1.field.filter(Boolean).length === 2, '回忆触发亡计后单位留在场上');
    ok(p1.deathrattleCount === 1 && countIn(p1.grave, 'x_noesis_1') === 1 && countIn(p2.grave, 'x_noesis_1') === 1,
      '废墟的亡计计入次数并先触发神明，让双方弃牌区顶进阵亡区');
    ok(countIn(p1.hand, 'u_yan_1') === 1, '再从弃牌区取回 1 张单位牌，实际 ' + JSON.stringify(p1.hand.map((h) => h.cid)));
  }

  console.log('— shoujoend-07：千都（部署后敌方全体含装置耐久 -1；亡计按失去的行动点让敌方弃 2 张）—');
  {
    // 部署后：敌方全部部署槽单位与装置各耐久 -1，己方不受影响
    const g = fresh();
    const a = put(g, 'P2', 'u_yan_1', 0), b = put(g, 'P2', 'u_yan_2', 1);
    const dev = g.makeUnit('x_gqux_11', 'P2'); g.me('P2').devices.push(dev);
    const ally = put(g, 'P1', 'u_yan_1', 2);
    a.dur = 5; b.dur = 5; dev.dur = 5; ally.dur = 5; g.recalcAll();
    g.beginDeploy('P1', g.makeUnit('x_shoujoend_4', 'P1'), { slot: 1, device: false, ascend: false, log: '' });
    ok(g.me('P1').field[1] && g.me('P1').field[1].cardId === 'x_shoujoend_4', '千都应完成部署');
    ok(a.dur === 4 && b.dur === 4, '敌方两个部署槽单位各耐久 -1，实际 ' + a.dur + '/' + b.dur);
    ok(dev.dur === 4, '敌方装置同样耐久 -1，实际 ' + dev.dur);
    ok(ally.dur === 5, '己方单位不受影响');
  }
  {
    // 敌方耐久归零：非凋亡单位进弃牌区；装置按装置规则进阵亡区并触发损失耐久时
    const g = fresh();
    const u2 = put(g, 'P2', 'u_yan_1', 0); u2.dur = 1;
    const dev2 = g.makeUnit('x_blacksouls2_7', 'P2'); // 怀表：损失耐久时对所有敌方单位造成 10 点伤害
    g.me('P2').devices.push(dev2); dev2.dur = 1;
    g.recalcAll();
    const d0 = g.me('P2').discard.length;
    g.beginDeploy('P1', g.makeUnit('x_shoujoend_4', 'P1'), { slot: 0, device: false, ascend: false, log: '' });
    const qian = g.me('P1').field[0];
    ok(countIn(g.me('P2').discard, 'u_yan_1') === 1 && g.me('P2').discard.length === d0 + 1, '非凋亡敌方单位耐久归零进弃牌区');
    ok(g.me('P2').devices.length === 0 && countIn(g.me('P2').grave, 'x_blacksouls2_7') === 1, '敌方装置耐久归零按装置规则进阵亡区');
    ok(qian.dmg === 10, '装置损失耐久时触发（怀表：对全体敌方单位 10 点伤害），实际 ' + qian.dmg);
  }
  {
    // 亡计：本回合效果失去 2 点 → 敌方每 1 点弃 2 张；普通部署 / 攻击消耗不计
    const g = fresh();
    const atk1 = put(g, 'P1', 'u_yan_1', 0), atk2 = put(g, 'P1', 'u_yan_2', 1);
    atk1.suppress = 1; atk2.suppress = 1;
    const p1 = g.me('P1'), p2 = g.me('P2');
    p1.ap = 6;
    ok(g.action('P1', { type: 'attack', uid: atk1.uid, target: { kind: 'player' } }).ok, '第 1 次 1 层压制攻击应成功');
    ok(g.action('P1', { type: 'attack', uid: atk2.uid, target: { kind: 'player' } }).ok, '第 2 次 1 层压制攻击应成功');
    ok(p1.ap === 2 && p1.apEffectLossThisTurn === 2, '两次攻击共花 4 点、其中效果失去 2 点，实际 AP ' + p1.ap + ' 记 ' + p1.apEffectLossThisTurn);
    p2.hand = new Array(6).fill(null).map(() => ({ cid: 'u_yan_1', uses: 0 }));
    p2.discard = []; p1.grave = ['x_shoujoend_4'];
    ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '发动千都亡计应成功');
    ok(p2.hand.length === 2, '失去 2 点 → 敌方 6 张弃 4 张剩 2，实际 ' + p2.hand.length);
    ok(p2.discard.length === 4, '弃掉的 4 张进敌方弃牌区，实际 ' + p2.discard.length);
    const gn = fresh();
    const n1 = gn.me('P1'), n2 = gn.me('P2');
    n2.hand = new Array(4).fill(null).map(() => ({ cid: 'u_yan_1', uses: 0 }));
    n1.ap = 3; n1.hand = [{ cid: 'u_yan_1', uses: 0 }];
    ok(gn.action('P1', { type: 'deploy', hand: 0, slot: 0 }).ok, '普通部署应成功');
    const u = n1.field[0]; u.sick = false;
    ok(gn.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'player' } }).ok, '普通攻击应成功');
    ok(n1.apEffectLossThisTurn === 0 && n1.ap === 1, '普通部署与攻击各花 1 点但不计入效果失去，实际 AP ' + n1.ap + ' 记 ' + n1.apEffectLossThisTurn);
    const handBefore = n2.hand.length;
    n1.grave = ['x_shoujoend_4'];
    ok(gn.action('P1', { type: 'deathrattle', grave: 0 }).ok, '发动千都亡计应成功');
    ok(n2.hand.length === handBefore, '普通消耗不计 → 亡计不弃牌，实际 ' + n2.hand.length + ' 张（原 ' + handBefore + ' 张）');
  }
  {
    // 交互下：按每 1 点失去的行动点各挂 1 个敌方 discard 待选（每个 2 张、不足弃光）
    const g = fresh({ interactive: true }); g.me('P1').apEffectLossThisTurn = 2;
    g.me('P2').hand = new Array(3).fill(null).map(() => ({ cid: 'u_yan_1', uses: 0 }));
    g.me('P1').grave = ['x_shoujoend_4'];
    ok(g.action('P1', { type: 'deathrattle', grave: 0 }).ok, '发动千都亡计应成功');
    const p2 = g.me('P2');
    ok(p2.pending.length === 2 && p2.pending.every((x) => x.kind === 'discard' && x.n === 2),
      '敌方挂 2 个 discard 待选（分 2 次手选、每次 2 张），实际 ' + JSON.stringify(p2.pending.map((x) => [x.kind, x.n])));
    ok(g.action('P2', { type: 'discardPick', cards: [0, 1] }).ok && p2.hand.length === 1, '第 1 次手选弃 2 张');
    ok(p2.pending.length === 1 && g.action('P2', { type: 'discardPick', cards: [0] }).ok && p2.hand.length === 0, '第 2 次只剩 1 张：不足弃光');
    ok(p2.discard.length === 3, '共弃 3 张进敌方弃牌区，实际 ' + p2.discard.length);
  }
};
