'use strict';
/**
 * NOeSIS 批次 B3 断言（自 test/mechanics/noesis.js 拆出，避免单文件超过 500 行上限）：
 *   noesis-07 由羽：回合结束拥有者先、对方后各手选 1 张手牌入墓，选完拥有者拿 2 张人偶（不抽牌）
 *   noesis-08 人偶：进墓地先抽 1，再手选己方场上 1 张单位/装置受 10 伤换生命 +1，跳过或无候选生命 -1
 *   noesis-09 那由多：固有手选任意张手牌入墓、每张 +10/+10 抽 1；入墓与受伤各手选己方场上 1 张 +10/+10
 *   noesis-10 小夜美：受实际伤害手选场上 1 张压制 1 层（不可跳）；攻击单位前手选任意张手牌入墓，每张本次 +30
 */
const { Game, replay } = require('../../engine/engine');

module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  const countIn = (list, cid) => list.filter((x) => cidOf(x) === cid).length;

  // 测试用卡：装置与隐匿单位（只用于候选过滤；与 noesis.js 里的同名测试卡定义一致，本文件自足）
  DB.cards.t_noesis_dev = { id: 't_noesis_dev', name: '测试装置-共享', type: 'unit', level: 1, atk: 0, hp: 50, dur: 2, kw: { device: true }, text: '' };
  DB.cards.t_noesis_stealth = { id: 't_noesis_stealth', name: '测试隐匿-共享', type: 'unit', level: 1, atk: 0, hp: 50, kw: { stealth: true }, text: '' };

  // 同种子新局（不走 fresh，因为 fresh 每次是随机种子）
  const deckOf = (id) => ({ id, name: id, units: [['u_yan_1', 30]], commands: [], desc: '' });
  const sameSeed = (seed) => {
    const g = new Game({ p1: 'A', p2: 'B', deckP1: deckOf('a'), deckP2: deckOf('b'), seed });
    g.first = 'P1'; g.active = 'P1';
    g.action('P1', { type: 'mulligan', cards: [] });
    g.action('P2', { type: 'mulligan', cards: [] });
    return g;
  };

  console.log('— noesis-07：由羽回合结束时双方各手选 1 张入墓，选完拿 2 张人偶 —');
  {
    const g = fresh({ interactive: true });
    put(g, 'P1', 'x_noesis_2', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    g.me('P2').hand = [{ cid: 'u_yan_3', uses: 0 }, { cid: 'u_yan_4', uses: 0 }];
    g.me('P1').ap = 2;
    const deck0 = g.me('P1').deck.length;
    const graves = [];
    const origFireCard = g.fireCard.bind(g);
    g.fireCard = (pid, cid, hook, ctx) => { if (hook === 'onGrave') graves.push(cid); return origFireCard(pid, cid, hook, ctx); };
    ok(g.action('P1', { type: 'endTurn' }).ok, '由羽：结束回合应成功');
    const pd1 = g.me('P1').pending[0];
    ok(!!pd1 && pd1.kind === 'handToGravePick' && pd1.exact === true && pd1.max === 1, '先挂起拥有者手选 1 张手牌（必须选满）');
    ok(g.active === 'P1' && g.me('P1').ap === 2 && g.me('P1').deck.length === deck0, '挂起期间不换人、不抽牌、不清行动点');
    ok(!g.action('P1', { type: 'deploy', hand: 0, slot: 1 }).ok, '挂起期间禁止其它动作');
    ok(g.action('P1', { type: 'handToGravePick', cards: [0] }).ok, 'P1 选 1 张应成功');
    ok(countIn(g.me('P1').grave, 'u_yan_1') === 1 && g.me('P1').hand.length === 1, 'P1 选的 1 张进阵亡区');
    ok(graves.length === 1 && graves[0] === 'u_yan_1', '进墓触发 onGrave');
    ok(!!g.me('P2').pending[0] && countIn(g.me('P1').hand, 'x_noesis_6') === 0, 'P1 选完再挂起对方的手选，此时还没发人偶');
    ok(!g.action('P1', { type: 'endTurn' }).ok && !g.action('P2', { type: 'endTurn' }).ok, '对方待选未完成前双方都不能做其它动作');
    ok(g.action('P2', { type: 'handToGravePick', cards: [1] }).ok, 'P2 选 1 张应成功');
    ok(countIn(g.me('P2').grave, 'u_yan_4') === 1 && countIn(g.me('P1').hand, 'x_noesis_6') === 2, 'P2 选的 1 张进阵亡区，选完拥有者拿 2 张人偶');
    ok(g.active === 'P2' && g.me('P1').deck.length === deck0 - 2, '之后才按未用 2 点行动点抽 2 张并换 P2（由羽本身不抽牌）');

    // 非交互：只剩 1 张直选、空手跳过、多张由羽各触发、同 seed 一致
    const mk07 = () => {
      const gx = sameSeed(20260707);
      gx.me('P1').ap = 0;
      gx.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
      gx.me('P2').hand = [{ cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
      put(gx, 'P1', 'x_noesis_2', 0);
      return gx;
    };
    const a7 = mk07(), b7 = mk07();
    a7.action('P1', { type: 'endTurn' }); b7.action('P1', { type: 'endTurn' });
    ok(a7.me('P1').pending.length === 0 && a7.active === 'P2', '非交互不挂起、直接结算完并换人');
    ok(countIn(a7.me('P1').hand, 'x_noesis_6') === 2 && countIn(a7.me('P1').grave, 'u_yan_1') === 1, '只剩 1 张手牌直选入墓，拿 2 张人偶');
    ok(countIn(a7.me('P2').grave, 'u_yan_2') + countIn(a7.me('P2').grave, 'u_yan_3') === 1, '对方按 rng 选 1 张入墓');
    ok(a7.fingerprint() === b7.fingerprint(), '同一 seed 非交互结果一致（快照指纹相同）');
    const e7 = mk07();
    e7.me('P1').hand = [];
    e7.action('P1', { type: 'endTurn' });
    ok(countIn(e7.me('P1').hand, 'x_noesis_6') === 2 && e7.me('P1').grave.length === 0, '空手跳过弃牌，仍拿 2 张人偶');
    const m7 = mk07();
    m7.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    m7.me('P2').hand = [{ cid: 'u_yan_3', uses: 0 }, { cid: 'u_yan_4', uses: 0 }, { cid: 'u_yan_5', uses: 0 }];
    put(m7, 'P1', 'x_noesis_2', 1);
    m7.action('P1', { type: 'endTurn' });
    // 第二次由羽的随机弃牌可能正好弃掉刚拿到的人偶（进阵亡区并触发人偶的进墓效果），
    // 所以按「手牌 + 阵亡区里的人偶总数」统计才稳定证明两次触发各发 2 张
    ok(countIn(m7.me('P1').hand, 'x_noesis_6') + countIn(m7.me('P1').grave, 'x_noesis_6') === 4,
      '两张由羽各触发 1 次：共生成 4 张人偶，实际 ' + (countIn(m7.me('P1').hand, 'x_noesis_6') + countIn(m7.me('P1').grave, 'x_noesis_6')));
    ok(m7.me('P2').grave.length === 2, '两张由羽各让对方弃 1 张');

    // 快照/回放：挂起中恢复后重走一致；整局记录重放指纹一致
    const s7 = fresh({ interactive: true });
    put(s7, 'P1', 'x_noesis_2', 0);
    s7.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    s7.me('P2').hand = [{ cid: 'u_yan_3', uses: 0 }, { cid: 'u_yan_4', uses: 0 }];
    s7.me('P1').ap = 0;
    const snap7 = s7.snapshot();
    const run7 = (gg) => {
      gg.action('P1', { type: 'endTurn' });
      gg.action('P1', { type: 'handToGravePick', cards: [1] });
      gg.action('P2', { type: 'handToGravePick', cards: [0] });
    };
    run7(s7);
    const fp7 = s7.fingerprint();
    s7.restore(snap7);
    ok(s7.me('P1').pending.length === 0 && s7.active === 'P1' && !s7.me('P1').endTurnResume, '快照恢复后待选与续跑上下文都回到结束回合前');
    run7(s7);
    ok(s7.fingerprint() === fp7, '恢复后重走同一串动作结果一致：' + s7.fingerprint());
    const nd7 = { id: 't_noesis_07', name: 't_noesis_07', units: [['x_noesis_2', 10], ['u_yan_1', 10]], commands: [], desc: '' };
    DB.decks.push(nd7);
    let r7 = null;
    for (let sd = 1; sd <= 400 && !r7; sd++) {
      const gx = new Game({ p1: 'A', p2: 'B', deckP1: nd7, deckP2: nd7, seed: sd });
      gx.first = 'P1'; gx.active = 'P1';
      gx.action('P1', { type: 'mulligan', cards: [] });
      gx.action('P2', { type: 'mulligan', cards: [] });
      if (countIn(gx.me('P1').hand, 'x_noesis_2') && countIn(gx.me('P1').hand, 'u_yan_1')) r7 = gx;
    }
    ok(!!r7, '应能找到起手同时有由羽与 Ⅰ 级单位的种子');
    if (r7) {
      r7.action('P1', { type: 'deploy', hand: r7.me('P1').hand.findIndex((h) => h.cid === 'u_yan_1'), slot: 0 });
      const up = r7.action('P1', {
        type: 'upgrade', hand: r7.me('P1').hand.findIndex((h) => h.cid === 'x_noesis_2'), slot: 0,
        materials: [r7.me('P1').field[0].uid]
      });
      ok(up.ok, '由羽应能升变部署：' + (up.error || ''));
      r7.action('P1', { type: 'endTurn' });
      const rec = r7.record();
      ok(replay(JSON.parse(JSON.stringify(rec))).fingerprint() === rec.fingerprint, '含由羽回合末选牌的对局重放后指纹一致');
    }
  }

  console.log('— noesis-08：人偶进墓抽 1，手选己方单位 10 伤换生命 +1，否则生命 -1 —');
  {
    const g = fresh({ interactive: true });
    const tank = put(g, 'P1', 'u_yan_1', 0, 100);
    const thin = put(g, 'P1', 'u_yan_2', 1, 5);
    const nayu8 = put(g, 'P1', 'x_noesis_7', 2, 100);
    const doll = g.makeUnit('x_noesis_6', 'P1');
    g.me('P1').devices.push(doll);
    g.recalcAll();
    const deck0 = g.me('P1').deck.length, life0 = g.me('P1').life;
    g.destroyDevice(doll);
    ok(g.me('P1').deck.length === deck0 - 1, '装置离场的人偶进墓先抽 1 张');
    const it8 = g.me('P1').pending[0];
    ok(!!it8 && it8.kind === 'fieldPick' && it8.side === 'ally' && it8.devices === true && it8.skip === true, '再挂起己方场上目标手选（含装置、可跳过）');
    ok(g.fieldPickTargets('P1', it8).length === 3, '候选只含己方场上单位与装置（离场的人偶不在候选）');
    ok(g.action('P1', { type: 'fieldPick', uid: tank.uid }).ok && tank.dmg === 10 && g.me('P1').life === life0 + 1, '所选单位受 10 伤、己方生命 +1');
    const d2 = g.makeUnit('x_noesis_6', 'P1'); g.me('P1').devices.push(d2); g.recalcAll();
    g.destroyDevice(d2);
    ok(g.action('P1', { type: 'fieldPick', uid: thin.uid }).ok && thin.dead && g.me('P1').life === life0 + 2, '目标被 10 伤击杀仍生命 +1');
    const d3 = g.makeUnit('x_noesis_6', 'P1'); g.me('P1').devices.push(d3); g.recalcAll();
    g.destroyDevice(d3);
    ok(g.action('P1', { type: 'fieldPick', uid: nayu8.uid }).ok && g.me('P1').life === life0 + 3, '选那由多：她受 10 伤、生命 +1');
    ok(g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'fieldPick', '受伤连锁：人偶的己方伤害也触发那由多的受伤效果（另挂起 1 次手选）');
    g.action('P1', { type: 'fieldPick', skip: true });
    const d4 = g.makeUnit('x_noesis_6', 'P1'); g.me('P1').devices.push(d4); g.recalcAll();
    g.destroyDevice(d4);
    ok(g.action('P1', { type: 'fieldPick', skip: true }).ok && g.me('P1').life === life0 + 2, '跳过人偶的选择则生命 -1');

    // 手牌入墓 / 阵亡 / 装置离场各触发 1 次；己方场上没有单位时不询问直接 -1
    const g2 = fresh({ interactive: true });
    const own2 = put(g2, 'P1', 'u_yan_1', 0, 100);
    g2.me('P1').hand = [{ cid: 'x_noesis_6', uses: 0 }];
    g2.toGrave('P1', g2.me('P1').hand.pop());
    ok(g2.me('P1').pending.length === 1, '手牌里的人偶进墓同样触发 1 次');
    g2.action('P1', { type: 'fieldPick', skip: true });
    const life1 = g2.me('P1').life;
    g2.killUnit(put(g2, 'P1', 'x_noesis_6', 1), true);
    ok(g2.me('P1').pending.length === 1, '场上阵亡的人偶触发 1 次');
    g2.action('P1', { type: 'fieldPick', uid: own2.uid });
    ok(g2.me('P1').life === life1 + 1, '选中己方单位后生命 +1');
    const g3 = fresh({ interactive: true });
    g3.me('P1').devices.push(g3.makeUnit('x_noesis_6', 'P1')); g3.recalcAll();
    const life3 = g3.me('P1').life;
    g3.destroyDevice(g3.me('P1').devices[0]);
    ok(g3.me('P1').pending.length === 0 && g3.me('P1').life === life3 - 1, '己方场上没有单位时不询问、直接生命 -1');

    // 非交互：有目标按 rng 选 1 张（同 seed 一致）
    const mk08 = () => {
      const gx = sameSeed(20260808);
      const u1 = put(gx, 'P1', 'u_yan_1', 0, 100);
      const u2 = put(gx, 'P1', 'u_yan_2', 1, 100);
      gx.me('P1').devices.push(gx.makeUnit('x_noesis_6', 'P1'));
      gx.recalcAll();
      gx.destroyDevice(gx.me('P1').devices[0]);
      return { gx, u1, u2 };
    };
    const a88 = mk08(), b88 = mk08();
    ok(a88.gx.me('P1').pending.length === 0 && (a88.u1.dmg === 10) !== (a88.u2.dmg === 10), '非交互不挂起、按 rng 选 1 张受 10 伤');
    ok(a88.u1.dmg === b88.u1.dmg && a88.u2.dmg === b88.u2.dmg && a88.gx.fingerprint() === b88.gx.fingerprint(), '同一 seed 非交互结果一致');
    ok(a88.gx.me('P1').life === 11, '非交互选中目标后生命 +1，实际 ' + a88.gx.me('P1').life);
  }

  console.log('— noesis-09：那由多固有手选任意张弃牌，入墓/受伤手选己方 +10/+10 —');
  {
    const g = fresh({ interactive: true });
    const n1 = put(g, 'P1', 'x_noesis_7', 0);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    const deck0 = g.me('P1').deck.length, ap0 = g.me('P1').ap;
    ok(g.action('P1', { type: 'inherent', uid: n1.uid }).ok, '那由多应能发动固有');
    const it9 = g.me('P1').pending[0];
    ok(!!it9 && it9.kind === 'handToGravePick' && it9.any === true && it9.max === 3 && !it9.exact, '固有挂起手选任意张手牌（0~3 张，可不选）');
    ok(n1.inherentUsed === true && g.me('P1').ap === ap0, '发动固有消耗每回合次数、不耗行动点');
    ok(g.action('P1', { type: 'handToGravePick', cards: [] }).ok && n1.atk === 20 && n1.hpMax === 20, '选 0 张：不加属性');
    ok(g.me('P1').hand.length === 3 && g.me('P1').deck.length === deck0, '选 0 张：不抽牌、不动手牌');
    ok(!g.action('P1', { type: 'inherent', uid: n1.uid }).ok, '每回合只能发动 1 次');

    const g2 = fresh({ interactive: true });
    const n2 = put(g2, 'P1', 'x_noesis_7', 0);
    g2.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    const gv = [];
    const origF9 = g2.fireCard.bind(g2);
    g2.fireCard = (pid, cid, hook, ctx) => { if (hook === 'onGrave') gv.push(cid); return origF9(pid, cid, hook, ctx); };
    ok(g2.action('P1', { type: 'inherent', uid: n2.uid }).ok, '再发动一次固有');
    ok(g2.action('P1', { type: 'handToGravePick', cards: [0, 2] }).ok, '选 2 张应成功');
    ok(n2.atk === 40 && n2.hpMax === 40, '选 2 张：自身 +20/+20');
    ok(g2.me('P1').hand.length === 3 && gv.length === 2, '选 2 张入墓各触发 onGrave，再抽 2 张（手牌 3→1→3）');
    const g3 = fresh({ interactive: true });
    const n3 = put(g3, 'P1', 'x_noesis_7', 0);
    g3.me('P1').hand = [];
    ok(!g3.action('P1', { type: 'inherent', uid: n3.uid }).ok && n3.inherentUsed === false, '空手拒绝且不耗次数');

    // 入墓：两张那由多各触发 1 次；受伤（含致命、可含自身）；跳过不加
    const g4 = fresh({ interactive: true });
    const nA = put(g4, 'P1', 'x_noesis_7', 0);
    const nB = put(g4, 'P1', 'x_noesis_7', 1);
    const ally4 = put(g4, 'P1', 'u_yan_1', 2, 100);
    const hpMod4 = ally4.hpMod; // put(…, hp) 会把基准血量差记进 hpMod，所以按增量比对
    g4.killUnit(nA, true);
    g4.killUnit(nB, true);
    ok(g4.me('P1').pending.length === 2, '两张那由多先后入墓各触发 1 次（待选 2 次）');
    g4.action('P1', { type: 'fieldPick', uid: ally4.uid });
    ok(g4.action('P1', { type: 'fieldPick', uid: ally4.uid }).ok && ally4.atkMod === 20 && ally4.hpMod === hpMod4 + 20,
      '两次各给选中的友方 +10/+10（累计 +20/+20），实际 +' + ally4.atkMod + '/+' + (ally4.hpMod - hpMod4));
    const g5 = fresh({ interactive: true });
    const n5 = put(g5, 'P1', 'x_noesis_7', 0, 100);
    const a5 = put(g5, 'P1', 'u_yan_1', 1, 100);
    g5.damageUnit(n5, 10, { defer: true, source: { owner: 'P2', name: '测试' } });
    g5.sweepDead();
    const it5 = g5.me('P1').pending[0];
    ok(!!it5 && it5.kind === 'fieldPick' && it5.side === 'ally' && it5.devices === true && it5.skip === true, '受到实际伤害挂起己方场上目标手选（可跳过）');
    const c5 = g5.fieldPickTargets('P1', it5).map((u) => String(u.uid));
    ok(c5.indexOf(String(n5.uid)) >= 0 && c5.indexOf(String(a5.uid)) >= 0, '在场时侯选可含那由多自身与友方');
    ok(g5.action('P1', { type: 'fieldPick', skip: true }).ok && a5.atkMod === 0 && n5.atkMod === 0, '跳过则不加属性');
    const g6 = fresh({ interactive: true });
    // 先伤到只剩 1 点生命（put 的第 5 个参数会叠加基准血量差，20 血的那由多不能直接写 5）
    const n6 = put(g6, 'P1', 'x_noesis_7', 0);
    n6.dmg = 19; g6.recalcAll();
    put(g6, 'P1', 'u_yan_1', 1, 100);
    g6.damageUnit(n6, 50, { defer: true, source: { owner: 'P2', name: '测试' } });
    g6.sweepDead();
    ok(n6.dead === true && g6.me('P1').pending.length === 2,
      '致命伤害同样触发受伤手选，阵亡进墓再触发入墓手选（共 2 次待选），实际 ' + g6.me('P1').pending.length);
    const mk09 = () => {
      const gx = sameSeed(20260909);
      const n = put(gx, 'P1', 'x_noesis_7', 0, 100);
      put(gx, 'P1', 'u_yan_1', 1, 100);
      put(gx, 'P1', 'u_yan_2', 2, 100);
      gx.damageUnit(n, 10, { defer: true, source: { owner: 'P2', name: '测试' } });
      gx.sweepDead();
      return gx;
    };
    const a99 = mk09(), b99 = mk09();
    ok(a99.me('P1').pending.length === 0 && a99.fingerprint() === b99.fingerprint(), '非交互不挂起、同 seed 选目标结果一致（快照指纹相同）');
  }

  console.log('— noesis-10：小夜美受伤压制 1 层，攻击单位前手选弃牌每张本次 +30 —');
  {
    const g = fresh({ interactive: true });
    const yoru = put(g, 'P1', 'x_noesis_4', 0, 100);
    const ownDev = g.makeUnit('t_noesis_dev', 'P1'); g.me('P1').devices.push(ownDev);
    const foeUnit = put(g, 'P2', 'u_yan_1', 0, 100);
    const foeDev = g.makeUnit('t_noesis_dev', 'P2'); g.me('P2').devices.push(foeDev);
    const uns = put(g, 'P2', 'u_yan_2', 1, 100); uns.kw.unsuppressible = true;
    const stealth = put(g, 'P2', 't_noesis_stealth', 2, 100);
    g.recalcAll();
    g.damageUnit(yoru, 10, { defer: true, source: { owner: 'P2', name: '测试' } });
    g.sweepDead();
    const it10 = g.me('P1').pending[0];
    ok(!!it10 && it10.kind === 'fieldPick' && it10.side === 'any' && it10.devices === true && it10.skip === false, '受伤挂起场上目标手选（双方、含装置、不可跳过）');
    const cands = g.fieldPickTargets('P1', it10);
    const has = (u) => cands.some((x) => String(x.uid) === String(u.uid));
    ok(has(yoru) && has(ownDev) && has(foeUnit) && has(foeDev), '候选含双方单位与装置');
    ok(!has(uns) && !has(stealth), '不可压制单位与敌方隐匿单位不可选');
    ok(!g.action('P1', { type: 'fieldPick', skip: true }).ok, '小夜美的压制选择不允许跳过');
    ok(g.action('P1', { type: 'fieldPick', uid: foeUnit.uid }).ok && g.unitOnField(foeUnit.uid).suppress === 1, '选中的单位被压制 1 层');
    ok(g.unitOnField(foeUnit.uid).suppressLayers[0] === g.turn + 1, '压制记在小夜美方（当前回合方是 P1 时到期回合为 turn+1）');
    const g2 = fresh({ interactive: true });
    g2.applyEffect('P1', null, { op: 'onoSuppressPick' }, {});
    ok(g2.me('P1').pending.length === 0, '场上没有可压制目标时不挂起、直接跳过');
    const g3 = fresh({ interactive: true });
    // 小夜美 90 血：用 dmg 把它压到只剩 5 点生命，下面的 50 点才是致命伤
    const y3 = put(g3, 'P1', 'x_noesis_4', 0);
    y3.dmg = 85; g3.recalcAll();
    const foe3 = put(g3, 'P2', 'u_yan_1', 0, 100);
    g3.damageUnit(y3, 50, { defer: true, source: { owner: 'P2', name: '测试' } });
    ok(y3.dead === false && g3.me('P1').pending.length === 1, '致命伤害在阵亡结算前先挂起压制选择');
    g3.sweepDead();
    ok(g3.action('P1', { type: 'fieldPick', uid: foe3.uid }).ok && g3.unitOnField(foe3.uid).suppress === 1, '阵亡后选完照样压制 1 层');
    const g4 = fresh({ interactive: true });
    const y4 = put(g4, 'P1', 'x_noesis_4', 0, 100);
    y4.blockGranted = true;
    g4.damageUnit(y4, 10, { defer: true, source: { owner: 'P2', name: '测试' } });
    y4.blockGranted = false; y4.blockUsed = false;
    g4.damageUnit(y4, 0, { defer: true, source: { owner: 'P2', name: '测试' } });
    ok(g4.me('P1').pending.length === 0, '被格挡与 0 点伤害都不触发压制选择');

    // 攻击单位前手选任意张：选 2 张本次 +60（仅本次）；选 0 张无加成；攻击玩家不触发
    const g5 = fresh({ interactive: true });
    g5.me('P1').ap = 9;
    const y5 = put(g5, 'P1', 'x_noesis_4', 0, 100);
    const d5 = put(g5, 'P2', 'u_yan_1', 0, 200);
    g5.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    g5.recalcAll();
    const ap5 = g5.me('P1').ap;
    ok(g5.action('P1', { type: 'attack', uid: y5.uid, target: { kind: 'unit', uid: d5.uid } }).ok, '小夜美应能攻击单位');
    const it5b = g5.me('P1').pending[0];
    ok(!!it5b && it5b.kind === 'handToGravePick' && it5b.any === true && it5b.max === 3 && !it5b.exact, '攻击单位且手牌非空挂起手选任意张（可 0 张）');
    ok(g5.me('P1').ap === ap5 - 1 && g5.me('P1').field[0].attacksLeft === 0 && d5.dmg === 0, '挂起前只扣一次 AP 与攻击次数，伤害尚未结算');
    ok(g5.action('P1', { type: 'handToGravePick', cards: [0, 2] }).ok && d5.dmg === 60, '选 2 张入墓，每张本次 +30（共 60 伤）');
    ok(g5.me('P1').ap === ap5 - 1 && g5.me('P1').field[0].attacksLeft === 0, '续跑不再重复扣 AP 与攻击次数');
    const y5b = g5.me('P1').field[0];
    y5b.attacksLeft = 1; y5b.tapped = false;
    ok(g5.action('P1', { type: 'attack', uid: y5b.uid, target: { kind: 'unit', uid: d5.uid } }).ok, '小夜美再攻击一次');
    ok(g5.action('P1', { type: 'handToGravePick', cards: [] }).ok && d5.dmg === 60, '第二次选 0 张没有加成（上次的 +60 仅本次）');
    const g6 = fresh({ interactive: true });
    g6.me('P1').ap = 9;
    const y6 = put(g6, 'P1', 'x_noesis_4', 0, 100);
    g6.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
    const life6 = g6.me('P2').life;
    ok(g6.action('P1', { type: 'attack', uid: y6.uid, target: { kind: 'player' } }).ok && g6.me('P1').pending.length === 0, '攻击玩家不挂起弃牌选择');
    ok(g6.me('P2').life === life6 - 4 && g6.me('P1').hand.length === 1, '按等级 4 扣血且手牌不动');

    // 机器人按 noesis-01：随机张数（每张 +30），同 seed 一致
    const mk10 = () => {
      const gx = sameSeed(20261010);
      gx.me('P1').ap = 9;
      const y = put(gx, 'P1', 'x_noesis_4', 0, 100);
      const d = put(gx, 'P2', 'u_yan_1', 0, 200);
      gx.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
      gx.recalcAll();
      gx.action('P1', { type: 'attack', uid: y.uid, target: { kind: 'unit', uid: d.uid } });
      return gx;
    };
    const a100 = mk10(), b100 = mk10();
    const dropped = countIn(a100.me('P1').grave, 'u_yan_1') + countIn(a100.me('P1').grave, 'u_yan_2');
    ok(a100.me('P1').pending.length === 0 && a100.me('P1').hand.length + dropped === 2, '非交互按 noesis-01 随机弃牌、不挂起（2 张手牌在 手牌+阵亡区 之间守恒）');
    ok(a100.me('P2').field[0].dmg === dropped * 30, '每张 +30 本次伤害，实际 ' + a100.me('P2').field[0].dmg + '（弃 ' + dropped + ' 张）');
    ok(a100.fingerprint() === b100.fingerprint(), '同一 seed 非交互结果一致（快照指纹相同）');

    // 候选在答复前全部离场：不可跳的压制待选也必须按「无目标跳过」结掉，不能把玩家锁死
    const g8 = fresh({ interactive: true });
    const y8 = put(g8, 'P1', 'x_noesis_4', 0);
    g8.damageUnit(y8, 999, { defer: true, source: { owner: 'P2', name: '测试' } });
    ok(g8.me('P1').pending.length === 1, '致命伤先挂起压制选择（此时小夜美自己还算候选）');
    g8.sweepDead();
    ok(y8.dead === true && g8.fieldPickTargets('P1', { side: 'any', devices: true, suppressible: true }).length === 0,
      '小夜美阵亡后场上已没有任何可压制候选');
    ok(g8.me('P1').pending.length === 0, '唯一候选自己阵亡后待选自动按无目标跳过结掉，不残留无候选的待选');
    ok(g8.action('P1', { type: 'endTurn' }).ok, '待选结掉后玩家能正常操作（结束回合），不再被锁死');

    // 候选经不经过阵亡结算的离场路径清空（被弹回手牌）后玩家仍提交了选择：同样按无目标跳过，而不是报「选择不合法」
    const g9 = fresh({ interactive: true });
    const y9 = put(g9, 'P1', 'x_noesis_4', 0);
    g9.damageUnit(y9, 999, { defer: true, source: { owner: 'P2', name: '测试' } });
    g9.applyEffect('P1', y9, { op: 'bounce', target: 'self' }, {});
    const r9 = g9.action('P1', { type: 'fieldPick', uid: y9.uid });
    ok(g9.me('P1').pending.length === 0 && r9.ok, '候选用光后提交选择按无目标跳过并清空待选：' + (r9.error || 'ok'));
  }
};
