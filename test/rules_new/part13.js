'use strict';

/**
 * 规则断言（十三）：结城友奈是勇者——犬吠埼树 / 犬吠埼风（含四张卡面文案与卡组数量）
 * 1. 犬吠埼树：光环给己方场上当前等级 ≥Ⅱ 的单位与装置 +5/+5 并授予“不可压制”（含被提到 ≥Ⅱ 的自己）；
 *    已有压制层不移除且仍生效，只免疫新的压制；光环消失或目标降到 Ⅰ 级后撤销并恢复可压制。
 * 2. 犬吠埼风：部署时（入场前）若自身当前等级是己方唯一最高（含装置；空场满足）抽 4 张，
 *    再从抽到的牌里选 1 张放入阵亡区（保留格挡，只触发 onGrave，不进弃牌区）。
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;
  const { Game, replay } = require('../../engine/engine');

  // 把装置直接放进装置区（不占部署槽）
  function putDevice(g, pid, cid) {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  }
  function graveCidOf(raw) { return raw && typeof raw === 'object' ? raw.cid : raw; }

  console.log('— 断言 1：四张卡面文案与卡组数量 —');
  {
    const tree = CARDS.u_yuyu_1;
    ok(tree && tree.name === '犬吠埼树' && tree.text === '光环：己方等级不小于Ⅱ的单位 +5/+5，无法被压制。',
      '犬吠埼树文案应为新口径');
    ok(!(tree.kw && tree.kw.unsuppressible), '犬吠埼树应移除自身静态 kw.unsuppressible');
    ok(Array.isArray(tree.aura) && tree.aura.length === 1 && tree.aura[0].scope === 'ownFieldBaseLevelAtLeast' &&
      tree.aura[0].level === 2 && tree.aura[0].includeSelf === true && tree.aura[0].atk === 5 && tree.aura[0].hp === 5 &&
      tree.aura[0].grantKw && tree.aura[0].grantKw.unsuppressible === true,
    '犬吠埼树光环应为：己方场上当前等级 ≥Ⅱ（含自己）+5/+5 并授予不可压制');
    ok(CARDS.u_yuyu_2.text === '部署时：若具有己方唯一最高等级，抽 4 张牌，将其中 1 张加入墓地。', '犬吠埼风文案应为新口径');
    const yuyuDeck = (DB.decks || []).find((d) => d.id === 'yuyuyu');
    ok(!!yuyuDeck && yuyuDeck.units.some((pair) => pair[0] === 'u_yuyu_2' && pair[1] === 6),
      '犬吠埼风卡组数量应保持 Ⅱ×6');
    ok(CARDS.u_yuyu_3.text === '迅速，可攻击 2 次。部署时：获得 1 点行动点，下回合开始时失去 1 点行动点。',
      '三好夏凜文案应校准为新口径');
    ok(CARDS.u_yuyu_4.text === '部署时：消灭 1 个等级不大于Ⅱ的单位，敌方弃 2 张牌。进入弃牌区时：己方所有等级不小于Ⅳ的单位永久 -10/-10。',
      '东乡美森文案应为新口径');
    const dong = CARDS.u_yuyu_4;
    const od = (dong.effects && dong.effects.onDeploy ? dong.effects.onDeploy : [])
      .concat(dong.effects && dong.effects.onDiscard ? dong.effects.onDiscard : []);
    ok(od.some((e) => e.op === 'destroyLowAny') && od.some((e) => e.op === 'permBuff' && e.atk === -10 && e.hp === -10 && e.level === 4),
      '东乡美森应为 destroyLowAny + 永久 -10/-10 账本');
  }

  console.log('— 断言 2：犬吠埼树光环（+5/+5 与授予不可压制） —');
  {
    const g = fresh();
    const tree = put(g, 'P1', 'u_yuyu_1', 0); // Ⅰ 级树 0/25
    const ally2 = put(g, 'P1', 'u_op_2', 1);  // Ⅱ 级 25/25
    const ally1 = put(g, 'P1', 'u_yan_1', 2); // Ⅰ 级 5/5
    const dev = putDevice(g, 'P1', 'x_gqux_11'); // Ⅲ 级装置 40/40
    ok(tree.atk === 0 && tree.hpMax === 25 && !(tree.kw && tree.kw.unsuppressible),
      'Ⅰ 级树自身不吃光环（0/25，且不不可压制），实际 ' + tree.atk + '/' + tree.hpMax);
    ok(ally2.atk === 30 && ally2.hpMax === 30 && ally2.kw.unsuppressible === true,
      'Ⅱ 级友军 +5/+5 且获得不可压制（25/25 → 30/30），实际 ' + ally2.atk + '/' + ally2.hpMax);
    ok(dev.atk === 45 && dev.hpMax === 45 && dev.kw.unsuppressible === true,
      'Ⅲ 级装置也吃 +5/+5 与不可压制（40/40 → 45/45），实际 ' + dev.atk + '/' + dev.hpMax);
    ok(ally1.atk === 5 && ally1.hpMax === 5 && !(ally1.kw && ally1.kw.unsuppressible),
      'Ⅰ 级友军不加攻血也不可压制');
    ok(g.addSuppress(tree, 1, 'P2') === 1 && tree.suppress === 1, 'Ⅰ 级树可被压制');
    ok(g.addSuppress(ally1, 1, 'P2') === 1 && ally1.suppress === 1, 'Ⅰ 级友军可被压制');
    ok(g.addSuppress(ally2, 1, 'P2') === 0 && ally2.suppress === 0, '≥Ⅱ 友军免疫新的压制');
    ok(g.addSuppress(dev, 1, 'P2') === 0 && dev.suppress === 0, '≥Ⅱ 装置免疫新的压制');
  }
  {
    // 已有压制保留并仍生效；新压制免疫；树离场后恢复
    const g = fresh();
    const friend = put(g, 'P1', 'u_op_2', 1); // Ⅱ 25/25
    ok(g.addSuppress(friend, 1, 'P2') === 1 && friend.suppress === 1, '树入场前 Ⅱ 级友军可被压制 1 层');
    const tree = put(g, 'P1', 'u_yuyu_1', 0);
    ok(friend.suppress === 1 && (friend.suppressLayers || []).length === 1, '树入场后已压制层保留（不移除）');
    ok(friend.kw.unsuppressible === true && friend.atk === 30 && friend.hpMax === 30, '树在场时 Ⅱ 级友军获得 +5/+5 与不可压制');
    ok(g.addSuppress(friend, 1, 'P2') === 0 && friend.suppress === 1, '新压制被免疫，压制层仍为 1');
    // 已有压制仍生效：攻击费用 = 基础 1 + 压制层数 1
    g.me('P1').ap = 3;
    const before = g.me('P2').life;
    const atkR = g.action('P1', { type: 'attack', uid: friend.uid, target: { kind: 'player' } });
    ok(atkR.ok && g.me('P1').ap === 1 && g.me('P2').life === before - friend.level,
      '已有 1 层压制仍生效：攻击费用 1+1=2（行动点 3 → 1），实际 ' + g.me('P1').ap);
    g.killUnit(tree, true);
    ok(!(friend.kw && friend.kw.unsuppressible) && friend.atk === 25 && friend.hpMax === 25,
      '树离场后光环撤销（友军回到 25/25 且不再不可压制）');
    ok(g.addSuppress(friend, 1, 'P2') === 1 && friend.suppress === 2, '树离场后恢复可压制（可再叠 1 层）');
  }
  {
    // 目标当前等级降到 Ⅰ 级后光环撤销
    const g = fresh();
    put(g, 'P1', 'u_yuyu_1', 0);
    const friend = put(g, 'P1', 'u_op_2', 1);
    ok(friend.kw.unsuppressible === true && friend.atk === 30, '树在场时 Ⅱ 级友军不可压制且 +5/+5');
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 1 }, { chosenUnit: friend });
    ok(friend.level === 1 && !(friend.kw && friend.kw.unsuppressible) && friend.atk === 25 && friend.hpMax === 25,
      '目标当前等级降到 Ⅰ 后光环撤销（回到 25/25 且可被压制）');
    ok(g.addSuppress(friend, 1, 'P2') === 1 && friend.suppress === 1, '降到 Ⅰ 后恢复可压制');
  }
  {
    // 树被满开提到 Ⅲ 级后自身吃光环
    const g = fresh();
    const tree = put(g, 'P1', 'u_yuyu_1', 0); // Ⅰ 0/25
    ok(tree.level === 1 && tree.atk === 0 && !(tree.kw && tree.kw.unsuppressible), '初始 Ⅰ 级树不吃自身光环');
    const i = giveHand(g, 'P1', 'c_yuyu_1'); // 满开：+30/+20，等级变为 Ⅲ
    const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: tree.uid } });
    ok(r.ok, '满开应能把树提到 Ⅲ 级：' + (r.error || ''));
    ok(tree.level === 3, '树当前等级为 Ⅲ，实际 ' + tree.level);
    ok(tree.atk === 35 && tree.hpMax === 50,
      '提级后自身吃光环 +5/+5（0+30+5=35，25+20+5=50），实际 ' + tree.atk + '/' + tree.hpMax);
    ok(tree.kw.unsuppressible === true && g.addSuppress(tree, 1, 'P2') === 0 && tree.suppress === 0,
      'Ⅲ 级树获得不可压制并免疫新压制');
  }

  console.log('— 断言 3：犬吠埼风（部署时唯一最高等级 → 抽 4 选 1 进墓地） —');
  {
    // 非交互：升变材料离场后己方空场（满足唯一最高）→ 抽 4 选 1 进阵亡区，手牌净 +3
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0); // 升变材料 Ⅰ
    g.me('P1').hand = [{ cid: 'u_yuyu_2', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', { cid: 'u_yan_1', block: true }, 'u_op_1', 'u_op_2'];
    g.me('P1').discard = [];
    const mat = g.me('P1').field[0];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok, '风应能由 Ⅰ 级材料升变部署：' + (r.error || ''));
    ok(g.me('P1').pending.length === 0, '非交互模式直接按随机源选 1 张入墓，不挂起待选');
    ok(g.me('P1').hand.length === 3, '抽 4 张再从所抽 4 张里选 1 张进阵亡区：手牌净 +3（实际 ' + g.me('P1').hand.length + '）');
    ok(g.me('P1').grave.length === 1 && g.me('P1').discard.length === 1,
      '选中的 1 张进阵亡区，不进弃牌区（弃牌区只有升变材料 1 张，实际 ' + g.me('P1').discard.length + '）');
    const gc = graveCidOf(g.me('P1').grave[0]);
    ok(['u_yan_1', 'u_op_1', 'u_op_2'].indexOf(gc) >= 0, '进墓的牌来自刚抽到的 4 张，实际 ' + gc);
    ok(g.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_2'), '风已入场');
  }
  {
    // 己方场上最高只有 Ⅰ 级友军时同样满足“唯一最高等级”
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0); // 升变材料 Ⅰ
    put(g, 'P1', 'u_yan_1', 1); // 留下的 Ⅰ 级友军
    g.me('P1').hand = [{ cid: 'u_yuyu_2', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
    const mat = g.me('P1').field[0];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok, '己方有 Ⅰ 级友军时风也能部署：' + (r.error || ''));
    ok(g.me('P1').grave.length === 1 && g.me('P1').hand.length === 3 && g.me('P1').pending.length === 0,
      '己方场上最高仅 Ⅰ 级时满足条件：抽 4 选 1 进阵亡区，手牌净 +3');
  }
  {
    // 非交互随机源决定选哪一张
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').hand = [{ cid: 'u_yuyu_2', uses: 0 }];
    g.me('P1').deck = ['u_yan_1', 'u_op_1', 'u_op_2', 'u_op_3']; // 抽到顺序：u_op_3、u_op_2、u_op_1、u_yan_1
    const mat = g.me('P1').field[0];
    const origInt = g.rng.int.bind(g.rng);
    g.rng.int = () => 1; // 固定随机源选第 2 张
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    g.rng.int = origInt;
    ok(r.ok && g.me('P1').grave.length === 1, '风部署后按随机源选 1 张入墓：' + (r.error || ''));
    ok(graveCidOf(g.me('P1').grave[0]) === 'u_op_2', '非交互从所抽 4 张里按随机源选第 2 张（u_op_2），实际 ' + graveCidOf(g.me('P1').grave[0]));
  }
  {
    // 交互：待选中断入场、按快照选牌、保留格挡、只触发 onGrave、不改弃牌区
    const g = fresh({ interactive: true });
    put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').hand = [{ cid: 'u_yuyu_2', uses: 0 }];
    g.me('P1').deck = [{ cid: 'u_yan_1', block: true }, 'u_op_1', 'u_op_2', 'u_op_3'];
    g.me('P1').discard = [];
    g.me('P1').grave = [];
    const mat = g.me('P1').field[0];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok, '风升变部署成功：' + (r.error || ''));
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'drawGravePick', '真人待选：挂起 drawGravePick');
    const item = g.me('P1').pending[0];
    ok(Array.isArray(item.cards) && item.cards.length === 4 &&
      item.cards.map((c) => c.cid).join(',') === 'u_op_3,u_op_2,u_op_1,u_yan_1',
    '待选快照 = 刚抽到的 4 张（按抽到顺序）');
    ok(item.cards[3].block === true, '待选快照保留抽到牌的格挡标记');
    ok(!g.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_2'), '待选未完成前风尚未入场（部署时效果先结算）');
    ok(!g.action('P1', { type: 'endTurn' }).ok, '待选未完成前不能结束回合');
    const badPick = g.action('P1', { type: 'drawGravePick', index: 9 });
    ok(!badPick.ok && g.me('P1').pending.length === 1, '非法下标被拒绝且待选保留');
    const pick = g.action('P1', { type: 'drawGravePick', index: 3 });
    ok(pick.ok, '从所抽 4 张里选第 4 张入墓应成功：' + (pick.error || ''));
    ok(g.me('P1').grave.length === 1 && g.me('P1').grave[0] && g.me('P1').grave[0].cid === 'u_yan_1' &&
      g.me('P1').grave[0].block === true, '进墓牌为所选中的那张并保留格挡标记');
    ok(g.me('P1').discard.length === 1 && graveCidOf(g.me('P1').discard[0]) === 'u_yan_1',
      '进墓牌不进弃牌区（弃牌区只有离场的升变材料 1 张）');
    ok(g.me('P1').hand.length === 3 && g.me('P1').hand.every((c) => !(c.cid === 'u_yan_1' && c.block)),
      '手牌剩 3 张且已移除带格挡的选中的那张（净 +3）');
    ok(g.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_2'), '待选完成后风入场');
  }
  {
    // 进阵亡区触发 onGrave（丘比：抽 1 张、生命 +1）
    const g = fresh();
    put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').hand = [{ cid: 'u_yuyu_2', uses: 0 }];
    g.me('P1').deck = ['u_mad_1', 'u_mad_1', 'u_mad_1', 'u_mad_1'];
    g.me('P1').life = 5;
    g.me('P1').discard = [];
    g.me('P1').grave = [];
    const mat = g.me('P1').field[0];
    const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
    ok(r.ok, '风部署成功：' + (r.error || ''));
    ok(g.me('P1').grave.length === 1 && g.me('P1').life === 6, '进阵亡区的牌触发 onGrave（丘比：生命 +1）');
    ok(g.me('P1').discard.length === 0, '进墓牌不触发弃牌效果（不进弃牌区）');
  }
  {
    // 己方场上有同级 / 更高单位或装置（当前等级 ≥Ⅱ）时不触发
    const cases = [
      ['同级 Ⅱ 级友军', (g) => put(g, 'P1', 'u_op_2', 1)],
      ['更高 Ⅲ 级友军', (g) => put(g, 'P1', 'u_op_3', 1)],
      ['装置当前等级 ≥ Ⅱ', (g) => putDevice(g, 'P1', 'x_gqux_11')]
    ];
    cases.forEach(([name, add]) => {
      const g = fresh();
      put(g, 'P1', 'u_yan_1', 0); // 升变材料
      add(g);
      g.me('P1').hand = [{ cid: 'u_yuyu_2', uses: 0 }];
      g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
      const mat = g.me('P1').field[0];
      const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
      ok(r.ok, name + '时风也能部署：' + (r.error || ''));
      ok(g.me('P1').hand.length === 0 && g.me('P1').grave.length === 0 && g.me('P1').deck.length === 4 &&
        g.me('P1').pending.length === 0, name + '时不触发抽牌与入墓');
    });
  }
  {
    // 同种子 + 同动作（含 drawGravePick）可复现
    const mk = (seed) => {
      const g = new Game({
        p1: 'A', p2: 'B',
        deckP1: t.deck('a', [['u_yan_1', 20]]),
        deckP2: t.deck('b', [['u_yan_1', 20]]),
        seed,
        config: { interactive: true }
      });
      g.first = 'P1';
      g.active = 'P1';
      g.action('P1', { type: 'mulligan', cards: [] });
      g.action('P2', { type: 'mulligan', cards: [] });
      put(g, 'P1', 'u_yan_1', 0);
      g.me('P1').hand = [{ cid: 'u_yuyu_2', uses: 0 }];
      g.me('P1').deck = [{ cid: 'u_yan_1', block: true }, 'u_op_1', 'u_op_2', 'u_op_3'];
      const mat = g.me('P1').field[0];
      g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
      g.action('P1', { type: 'drawGravePick', index: 2 });
      return g;
    };
    const gA = mk(20261225);
    const gB = mk(20261225);
    ok(gA.fingerprint() === gB.fingerprint() && gA.me('P1').grave.length === 1,
      '同种子同动作（含 drawGravePick）结算结果应一致');
  }
  {
    // 真实记录重放：用友奈卡组从开局打出来，含 drawGravePick 的对局重放指纹一致
    const yuyu = DB.decks.find((d) => d.id === 'yuyuyu');
    let sample = null;
    for (let s = 1; s <= 400 && !sample; s++) {
      const gg = new Game({ p1: '友奈甲', p2: '友奈乙', deckP1: yuyu, deckP2: yuyu, seed: s, config: { interactive: true } });
      if (gg.first !== 'P1') continue;
      gg.action('P1', { type: 'mulligan', cards: [] });
      gg.action('P2', { type: 'mulligan', cards: [] });
      const hand = gg.me('P1').hand;
      if (!hand.some((c) => c.cid === 'u_yuyu_1') || !hand.some((c) => c.cid === 'u_yuyu_2')) continue;
      const iTree = hand.findIndex((c) => c.cid === 'u_yuyu_1');
      const dTree = gg.action('P1', { type: 'deploy', hand: iTree, slot: 0 });
      if (!dTree.ok) continue;
      const iWind = gg.me('P1').hand.findIndex((c) => c.cid === 'u_yuyu_2');
      if (iWind < 0) continue;
      const up = gg.action('P1', { type: 'upgrade', hand: iWind, slot: 0, materials: [gg.me('P1').field[0].uid] });
      if (!up.ok) continue;
      const item = (gg.me('P1').pending || [])[0];
      if (!item || item.kind !== 'drawGravePick' || (item.cards || []).length < 2) continue;
      const pk = gg.action('P1', { type: 'drawGravePick', index: 1 });
      if (!pk.ok) continue;
      sample = gg;
    }
    ok(!!sample, '友奈卡组样本里应能走到 风升变 → drawGravePick → 选 1 张入墓');
    if (sample) {
      const rec = sample.record();
      const back = replay(JSON.parse(JSON.stringify(rec)));
      ok(back.fingerprint() === rec.fingerprint, '含 drawGravePick 的对局重放后指纹应一致：' + back.fingerprint() + ' vs ' + rec.fingerprint);
      ok(back.me('P1').grave.length === 1 && back.me('P1').field.some((u) => u && u.cardId === 'u_yuyu_2'),
        '重放后阵亡区 1 张且风仍在场');
    }
  }
};
