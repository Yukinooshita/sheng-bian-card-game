'use strict';
/**
 * 共享待选（noesis 批）机制断言：
 *   1. noesis-01 手选任意张手牌加入墓地（handToGravePick 的 any 模式）
 *   2. noesis-02 场上目标手选待选（fieldPick）
 *   3. noesis-03 指令耐久上限（usesBeforeExile）
 *   4. noesis-05 迁移自 batch4 的 NOeSIS 旧断言（人偶装置、遥进墓地、小夜美弃手牌加伤）
 *   5. noesis-15 追杀：8 张那由多进弃牌区（不进墓地、不触发入墓），洗回牌库后仍能抽到并部署
 * 批次 B3（noesis-07..10）的断言在 test/mechanics/noesis_b3.js（本文件超 500 行后拆出）
 */
const { Game, replay } = require('../../engine/engine');

module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  const countIn = (list, cid) => list.filter((x) => cidOf(x) === cid).length;

  // 测试用卡：装置与隐匿单位（不写 op，只用于候选过滤）
  DB.cards.t_noesis_dev = { id: 't_noesis_dev', name: '测试装置-共享', type: 'unit', level: 1, atk: 0, hp: 50, dur: 2, kw: { device: true }, text: '' };
  DB.cards.t_noesis_stealth = { id: 't_noesis_stealth', name: '测试隐匿-共享', type: 'unit', level: 1, atk: 0, hp: 50, kw: { stealth: true }, text: '' };
  DB.cards.t_noesis_dur1 = { id: 't_noesis_dur1', name: '测试耐久1', type: 'command', cost: 0, usesBeforeExile: 1, text: '' };

  // 同种子新局（不走 fresh，因为 fresh 每次是随机种子）
  const deckOf = (id) => ({ id, name: id, units: [['u_yan_1', 30]], commands: [], desc: '' });
  const sameSeed = (seed) => {
    const g = new Game({ p1: 'A', p2: 'B', deckP1: deckOf('a'), deckP2: deckOf('b'), seed });
    g.first = 'P1'; g.active = 'P1';
    g.action('P1', { type: 'mulligan', cards: [] });
    g.action('P2', { type: 'mulligan', cards: [] });
    return g;
  };

  console.log('— noesis-01：手选任意张手牌加入墓地（any 模式）—');
  {
    const g = fresh({ interactive: true });
    const life0 = g.me('P1').life;
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }];
    const graveHooks = [];
    const origFireCard = g.fireCard.bind(g);
    g.fireCard = (pid, cid, hook, ctx) => { if (hook === 'onGrave') graveHooks.push(cid); return origFireCard(pid, cid, hook, ctx); };
    const after = [{ op: 'healPlayer', value: 5 }];

    g.handToGraveAny('P1', { max: 2, reason: '测试：选任意张手牌入墓', after });
    const item = g.me('P1').pending[0];
    ok(!!item && item.kind === 'handToGravePick' && item.any === true && item.max === 2,
      '任意张模式应挂起 handToGravePick（any/max），实际 ' + JSON.stringify(item && { kind: item.kind, any: item.any, max: item.max }));

    const over = g.action('P1', { type: 'handToGravePick', cards: [0, 1, 2] });
    ok(!over.ok && g.me('P1').pending.length === 1 && g.me('P1').hand.length === 3, '超过上限应被拒绝，待选与手牌都不动');
    const out = g.action('P1', { type: 'handToGravePick', cards: [3] });
    ok(!out.ok && g.me('P1').hand.length === 3, '越界下标应被拒绝');

    const zero = g.action('P1', { type: 'handToGravePick', cards: [] });
    ok(zero.ok, '选 0 张确认应成功：' + (zero.error || ''));
    ok(g.me('P1').hand.length === 3 && g.me('P1').grave.length === 0 && g.me('P1').pending.length === 0,
      '选 0 张确认：不动手牌、不产生阵亡区、待选清空');
    ok(graveHooks.length === 0, '0 张不触发 onGrave');
    ok(g.me('P1').life === life0 + 5, '选 0 张确认后仍按 after 续跑（生命 +5），实际 ' + (g.me('P1').life - life0));

    g.handToGraveAny('P1', { max: 2, reason: '测试：选任意张手牌入墓', after });
    const two = g.action('P1', { type: 'handToGravePick', cards: [0, 2] });
    ok(two.ok, '选 2 张应成功：' + (two.error || ''));
    ok(g.me('P1').hand.length === 1 && g.me('P1').hand[0].cid === 'u_yan_2' && g.me('P1').grave.length === 2,
      '选 2 张进阵亡区且只留没选的 1 张手牌');
    ok(g.me('P1').pending.length === 0, '选完后待选清空');
    ok(graveHooks.length === 2 && graveHooks[0] === 'u_yan_3' && graveHooks[1] === 'u_yan_1',
      '所选牌逐张 toGrave，各触发 1 次 onGrave（降序取下标），实际 ' + graveHooks.join(','));
    ok(g.me('P1').life === life0 + 10, '选 2 张后仍按 after 续跑（再 +5）');
  }
  {
    const g = fresh({ interactive: true });
    g.me('P1').hand = [];
    const life0 = g.me('P1').life;
    g.handToGraveAny('P1', { after: [{ op: 'healPlayer', value: 5 }] });
    ok(g.me('P1').pending.length === 0 && g.me('P1').life === life0 + 5, '空手不挂起、按 0 张续跑');

    const g2 = fresh({ interactive: true });
    g2.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    const l2 = g2.me('P1').life;
    g2.handToGraveAny('P1', { max: 0, after: [{ op: 'healPlayer', value: 5 }] });
    ok(g2.me('P1').pending.length === 0 && g2.me('P1').hand.length === 2 && g2.me('P1').life === l2 + 5,
      'max=0 不挂起、不动手牌并按 0 张续跑');
  }
  {
    // 旧单张模式（不传 any）语义不变：hand 传单个下标直接进墓
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }];
    g.pushPending('P1', { kind: 'handToGravePick', reason: '测试：选 1 张手牌进墓地', cmd: null });
    const r = g.action('P1', { type: 'handToGravePick', hand: 1 });
    ok(r.ok && g.me('P1').hand.length === 1 && g.me('P1').hand[0].cid === 'u_yan_1' && countIn(g.me('P1').grave, 'u_yan_2') === 1,
      '旧单张模式仍按下标把 1 张手牌放进墓地：' + (r.error || ''));
  }
  {
    // 非交互：张数取 0..limit 再随机取牌，同一 seed 结果一致
    const seed = 20260101;
    const mk = () => {
      const gx = sameSeed(seed);
      gx.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_2', uses: 0 }, { cid: 'u_yan_3', uses: 0 }, { cid: 'u_yan_4', uses: 0 }];
      gx.handToGraveAny('P1', { reason: '测试：非交互', after: [] });
      return gx;
    };
    const g1 = mk(), g2 = mk();
    ok(g1.me('P1').pending.length === 0 && g2.me('P1').pending.length === 0, '非交互不挂起待选');
    ok(g1.me('P1').hand.length + g1.me('P1').grave.length === 4, '非交互按 rng 取张数后把所选牌放进阵亡区');
    ok(JSON.stringify(g1.me('P1').grave.map(cidOf)) === JSON.stringify(g2.me('P1').grave.map(cidOf))
      && JSON.stringify(g1.me('P1').hand.map(cidOf)) === JSON.stringify(g2.me('P1').hand.map(cidOf)),
      '同一 seed 非交互结果一致：' + JSON.stringify(g1.me('P1').grave.map(cidOf)));
  }

  console.log('— noesis-02：场上目标手选待选（fieldPick）—');
  {
    // 注意：失败的动作会整局回滚（单位对象被替换），所以断言里一律按 uid 重取
    const dmgOf = (g, uid) => { const u = g.unitOnField(String(uid)); return u ? u.dmg : -1; };
    const g = fresh({ interactive: true });
    const allyUid = put(g, 'P1', 'u_yan_1', 0, 100).uid;
    const foeUid = put(g, 'P2', 'u_yan_2', 0, 100).uid;
    const foeDev = g.makeUnit('t_noesis_dev', 'P2');
    g.me('P2').devices.push(foeDev);
    const foeDevUid = foeDev.uid;
    const foeStealthUid = put(g, 'P2', 't_noesis_stealth', 1, 100).uid;
    g.recalcAll();
    const life0 = g.me('P1').life;
    const opts = {
      side: 'any', devices: true, skip: true, reason: '测试：选 1 个目标',
      pickEffect: [{ op: 'damage', target: 'chosen', value: 10 }], skipEffect: [{ op: 'healPlayer', value: 3 }]
    };
    g.pushFieldPick('P1', opts);
    const item = g.me('P1').pending[0];
    ok(!!item && item.kind === 'fieldPick' && item.side === 'any' && item.devices === true && item.skip === true,
      '应挂起 fieldPick 待选并带上 side/devices/skip');
    const cands = g.fieldPickTargets('P1', item).map((u) => String(u.uid));
    ok(cands.indexOf(String(allyUid)) >= 0 && cands.indexOf(String(foeUid)) >= 0 && cands.indexOf(String(foeDevUid)) >= 0,
      '候选应含双方场上单位与装置，实际 ' + cands.length + ' 个');
    ok(cands.indexOf(String(foeStealthUid)) < 0, '敌方隐匿单位（对方场上有非隐匿牌）不可选');

    const bad = g.action('P1', { type: 'fieldPick', uid: foeStealthUid });
    ok(!bad.ok && g.me('P1').pending.length === 1, '选隐匿目标应被拒绝且待选保留');

    const pick = g.action('P1', { type: 'fieldPick', uid: foeUid });
    ok(pick.ok, '选合法目标应成功：' + (pick.error || ''));
    ok(dmgOf(g, foeUid) === 10 && dmgOf(g, allyUid) === 0 && dmgOf(g, foeDevUid) === 0, '只对所选目标执行 pickEffect（10 伤害）');
    ok(g.me('P1').pending.length === 0 && g.me('P1').life === life0, '选完清空待选且不执行 skipEffect');

    g.pushFieldPick('P1', opts);
    const sk = g.action('P1', { type: 'fieldPick', skip: true });
    ok(sk.ok && g.me('P1').pending.length === 0 && g.me('P1').life === life0 + 3, '允许跳过时走 skipEffect（生命 +3）');
    ok(dmgOf(g, foeUid) === 10 && dmgOf(g, allyUid) === 0, '跳过后不再对任何单位执行 pickEffect');

    // side=ally + 不含装置：只出己方非装置单位
    const allyDev = g.makeUnit('t_noesis_dev', 'P1');
    g.me('P1').devices.push(allyDev);
    const allyDevUid = allyDev.uid;
    g.recalcAll();
    g.pushFieldPick('P1', { side: 'ally', devices: false, reason: '测试：只能选己方单位', pickEffect: [], skipEffect: [] });
    const it2 = g.me('P1').pending[0];
    const c2 = g.fieldPickTargets('P1', it2).map((u) => String(u.uid));
    ok(c2.indexOf(String(allyUid)) >= 0 && c2.indexOf(String(allyDevUid)) < 0 && c2.indexOf(String(foeUid)) < 0,
      'side=ally 且 devices=false 时只出己方非装置单位，实际 ' + JSON.stringify(c2));
    const noSkip = g.action('P1', { type: 'fieldPick', skip: true });
    ok(!noSkip.ok && g.me('P1').pending.length === 1, '不允许跳过时 skip 应被拒绝');
    const enemy = g.action('P1', { type: 'fieldPick', uid: foeUid });
    ok(!enemy.ok && g.me('P1').pending.length === 1, 'side=ally 时选敌方单位应被拒绝');
    ok(g.action('P1', { type: 'fieldPick', uid: allyUid }).ok && g.me('P1').pending.length === 0, '选己方合法目标应成功');

    // uids 限定候选
    g.pushFieldPick('P1', { side: 'any', devices: true, uids: [String(foeUid)], reason: '测试：只认 uids', pickEffect: [], skipEffect: [] });
    const it3 = g.me('P1').pending[0];
    const c3 = g.fieldPickTargets('P1', it3).map((u) => String(u.uid));
    ok(c3.length === 1 && c3[0] === String(foeUid), '给了 uids 时只认这些单位，实际 ' + JSON.stringify(c3));
    g.action('P1', { type: 'fieldPick', uid: foeUid });
  }
  {
    // 无候选不挂起，直接走 skipEffect
    const g = fresh({ interactive: true });
    const life0 = g.me('P1').life;
    g.pushFieldPick('P1', {
      side: 'any', devices: true, skip: true, reason: '测试：空场',
      pickEffect: [{ op: 'damage', target: 'chosen', value: 10 }], skipEffect: [{ op: 'healPlayer', value: 4 }]
    });
    ok(g.me('P1').pending.length === 0 && g.me('P1').life === life0 + 4, '无候选时不挂起待选，直接执行 skipEffect');
  }
  {
    // 多轮：每次调用都重算候选，可以连续选到同一张
    const g = fresh({ interactive: true });
    const a1 = put(g, 'P1', 'u_yan_1', 0, 100);
    const opts = { side: 'any', devices: true, reason: '测试：多轮', pickEffect: [{ op: 'damage', target: 'chosen', value: 10 }], skipEffect: [] };
    for (let k = 0; k < 2; k++) {
      g.pushFieldPick('P1', opts);
      const it = g.me('P1').pending[0];
      ok(!!it && it.kind === 'fieldPick' && g.fieldPickTargets('P1', it).some((u) => u.uid === a1.uid),
        '第 ' + (k + 1) + ' 轮应重新挂起并重算候选（同一张仍可选）');
      const rp = g.action('P1', { type: 'fieldPick', uid: a1.uid });
      ok(rp.ok, '第 ' + (k + 1) + ' 轮选同一张应成功：' + (rp.error || ''));
    }
    ok(a1.dmg === 20, '两轮都选同一张应各执行一次 pickEffect（累计 20 伤害），实际 ' + a1.dmg);
  }
  {
    // 非交互：有候选按 rng 选 1 张不跳，同一 seed 一致
    const seed = 20260102;
    const mk = () => {
      const gx = sameSeed(seed);
      const ua = put(gx, 'P1', 'u_yan_1', 0, 100);
      const ub = put(gx, 'P2', 'u_yan_2', 0, 100);
      gx.recalcAll();
      const life0 = gx.me('P1').life;
      gx.pushFieldPick('P1', {
        side: 'any', devices: true, skip: true, reason: '测试：非交互',
        pickEffect: [{ op: 'damage', target: 'chosen', value: 10 }], skipEffect: [{ op: 'healPlayer', value: 7 }]
      });
      return { gx, ua, ub, life0 };
    };
    const a = mk(), b = mk();
    ok(a.gx.me('P1').pending.length === 0 && b.gx.me('P1').pending.length === 0, '非交互不挂起 fieldPick 待选');
    ok(a.ua.dmg + a.ub.dmg === 10 && b.ua.dmg + b.ub.dmg === 10, '非交互按 rng 选 1 张执行 pickEffect（不是跳过）');
    ok(a.ua.dmg === b.ua.dmg && a.ub.dmg === b.ub.dmg, '同一 seed 非交互选到的目标一致');
    ok(a.gx.me('P1').life === a.life0 && b.gx.me('P1').life === b.life0, '非交互有候选时不执行 skipEffect');
  }

  console.log('— noesis-03：指令耐久上限（usesBeforeExile）—');
  {
    ok(DB.cards.x_shoujoend_c1.usesBeforeExile === 2, '回忆应带 usesBeforeExile: 2');
    const g = fresh({ interactive: true });
    g.me('P1').ap = 10;
    g.me('P1').hand = [{ cid: 'x_shoujoend_c1', uses: 0 }, { cid: 'x_shoujoend_c1', uses: 0 }, { cid: 'x_shoujoend_c1', uses: 0 }];
    g.me('P1').discard = ['u_yan_1']; // 让「从弃牌区选 1 张单位」有事可做
    const r1 = g.action('P1', { type: 'command', hand: 0 });
    ok(r1.ok, '第 1 次使用回忆应成功：' + (r1.error || ''));
    // 回忆改为「从弃牌区手选 1 张单位回手（可跳过）」：先挂起 graveUnitPick 待选，答完指令才收尾
    const unitPick = g.me('P1').pending.find((x) => x.kind === 'graveUnitPick');
    ok(!!unitPick && unitPick.zone === 'discard' && unitPick.canSkip === true,
      '回忆应挂起弃牌区选单位待选（zone=discard、可跳过）');
    const pickBase = g.action('P1', { type: 'graveUnitPick', index: 0 });
    ok(pickBase.ok && countIn(g.me('P1').hand, 'u_yan_1') === 1 && countIn(g.me('P1').discard, 'u_yan_1') === 0,
      '选中弃牌区单位应回手并从弃牌区移除：' + (pickBase.error || ''));
    ok(g.me('P1').commandUses.x_shoujoend_c1 === 1 && countIn(g.me('P1').discard, 'x_shoujoend_c1') === 1 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 0,
      '回忆第 1 次使用进弃牌区（耐久 2 还没到上限）');
    const snap = g.snapshot();
    const r2 = g.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok && g.me('P1').commandUses.x_shoujoend_c1 === 2 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 1,
      '回忆第 2 次使用效果照常结算后进除外区');
    ok(countIn(g.me('P1').discard, 'x_shoujoend_c1') === 1, '第 2 次不再进弃牌区');
    // 快照恢复后次数与除外结果都在，照同一动作再走一遍结果一致
    g.restore(snap);
    ok(g.me('P1').commandUses.x_shoujoend_c1 === 1 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 0,
      '快照恢复后指令次数与除外区回到恢复点');
    const r2b = g.action('P1', { type: 'command', hand: 0 });
    ok(r2b.ok && g.me('P1').commandUses.x_shoujoend_c1 === 2 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 1,
      '恢复后第 2 次使用仍按耐久 2 除外');
  }
  {
    // 回放一致：只用动作（手牌与次数都由种子推出来），重放后次数与除外结果一致
    DB.cards.t_noesis_dur2 = {
      id: 't_noesis_dur2', name: '测试耐久2', type: 'command', cost: 1, usesBeforeExile: 2,
      effects: [{ op: 'healPlayer', value: 1 }], text: ''
    };
    const durDeck = {
      id: 't_noesis_dur', name: '测试耐久卡组',
      units: [['u_yan_1', 6]], commands: ['t_noesis_dur2', 't_noesis_dur2', 't_noesis_dur2'], desc: ''
    };
    DB.decks.push(durDeck);
    let g = null;
    for (let seed = 1; seed <= 400 && !g; seed++) {
      const gx = new Game({ p1: 'A', p2: 'B', deckP1: durDeck, deckP2: durDeck, seed });
      gx.first = 'P1'; gx.active = 'P1';
      gx.action('P1', { type: 'mulligan', cards: [] });
      gx.action('P2', { type: 'mulligan', cards: [] });
      if (gx.me('P1').hand.filter((c) => c.cid === 't_noesis_dur2').length >= 2) g = gx;
    }
    ok(!!g, '应能找到一个起手 2 张耐久指令的种子');
    if (g) {
      const playIdx = () => g.me('P1').hand.findIndex((c) => c.cid === 't_noesis_dur2');
      const ra = g.action('P1', { type: 'command', hand: playIdx() });
      ok(ra.ok && g.me('P1').commandUses.t_noesis_dur2 === 1 && countIn(g.me('P1').discard, 't_noesis_dur2') === 1,
        '耐久 2 指令第 1 次使用进弃牌区：' + (ra.error || ''));
      const rb = g.action('P1', { type: 'command', hand: playIdx() });
      ok(rb.ok && g.me('P1').commandUses.t_noesis_dur2 === 2 && countIn(g.me('P1').exile, 't_noesis_dur2') === 1,
        '耐久 2 指令第 2 次使用后进除外区：' + (rb.error || ''));
      const rec = g.record();
      const back = replay(JSON.parse(JSON.stringify(rec)));
      ok(back.fingerprint() === rec.fingerprint, '含耐久指令的对局重放后指纹一致：' + back.fingerprint() + ' vs ' + rec.fingerprint);
      ok(back.me('P1').commandUses.t_noesis_dur2 === 2 && countIn(back.me('P1').exile, 't_noesis_dur2') === 1,
        '重放后次数与除外结果与对局一致');
    }
  }
  {
    // 洗回牌库后次数继续累计（记在玩家身上）
    const g = fresh({ interactive: true });
    g.me('P1').ap = 10;
    g.me('P1').hand = [{ cid: 'x_shoujoend_c1', uses: 0 }, { cid: 'x_shoujoend_c1', uses: 0 }];
    g.action('P1', { type: 'command', hand: 0 });
    ok(g.me('P1').commandUses.x_shoujoend_c1 === 1 && countIn(g.me('P1').discard, 'x_shoujoend_c1') === 1, '第 1 次使用后进弃牌区');
    // 洗回牌库：把弃牌区那条回忆塞回牌库
    const idx = g.me('P1').discard.findIndex((x) => cidOf(x) === 'x_shoujoend_c1');
    g.me('P1').deck.push(g.me('P1').discard.splice(idx, 1)[0]);
    const r2 = g.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok && g.me('P1').commandUses.x_shoujoend_c1 === 2 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 1,
      '洗回牌库后次数继续累计，第 2 次使用仍按耐久 2 除外');
  }
  {
    // 普通指令仍第 3 次后除外；一次性指令仍 1 次除外；上限为 1 的指令首次即除外
    const g = fresh({ interactive: true });
    const plain = { cid: 'x_shoujoend_c2', pid: 'P1' };
    g.finishCommandCard('P1', Object.assign({}, plain));
    ok(countIn(g.me('P1').discard, 'x_shoujoend_c2') === 1 && countIn(g.me('P1').exile, 'x_shoujoend_c2') === 0, '普通指令第 1 次使用进弃牌区');
    g.finishCommandCard('P1', Object.assign({}, plain));
    ok(countIn(g.me('P1').discard, 'x_shoujoend_c2') === 2 && countIn(g.me('P1').exile, 'x_shoujoend_c2') === 0, '普通指令第 2 次使用仍进弃牌区');
    g.finishCommandCard('P1', Object.assign({}, plain));
    ok(g.me('P1').commandUses.x_shoujoend_c2 === 3 && countIn(g.me('P1').exile, 'x_shoujoend_c2') === 1,
      '普通指令第 3 次使用后进除外区（默认上限不变）');

    const onceCard = { cid: 'x_chuunibyou_ct1', pid: 'P1' };
    ok(DB.cards.x_chuunibyou_ct1.once === true, '妄想是一次性指令');
    g.finishCommandCard('P1', Object.assign({}, onceCard));
    ok(g.me('P1').commandUses.x_chuunibyou_ct1 === 1 && countIn(g.me('P1').exile, 'x_chuunibyou_ct1') === 1,
      '一次性指令仍 1 次使用后除外');

    const dur1 = { cid: 't_noesis_dur1', pid: 'P1' };
    g.finishCommandCard('P1', Object.assign({}, dur1));
    ok(g.me('P1').commandUses.t_noesis_dur1 === 1 && countIn(g.me('P1').exile, 't_noesis_dur1') === 1 && countIn(g.me('P1').discard, 't_noesis_dur1') === 0,
      'usesBeforeExile: 1 的指令第 1 次使用就进除外区');
  }

  console.log('— noesis-05：NOeSIS 旧断言（自 batch4 迁入：人偶装置、遥进墓地、小夜美弃手牌加伤）—');
  {
    const g = fresh();
    const doll = put(g, 'P1', 'x_noesis_6', 0);
    ok(doll.maxAttacks === 0, '人偶是装置，不能攻击');
    const handBefore = g.me('P1').hand.length;
    g.fireCard('P1', 'x_noesis_1', 'onGrave');
    ok(g.me('P1').hand.length === handBefore + 1, '遥进墓地应拿 1 张人偶');

  }

  console.log('— noesis-15：追杀（3 费，8 张那由多加入弃牌区，不进墓地、不触发入墓）—');
  {
    // 打出：弃牌区新增 8 张那由多（另加指令自身 1 张），墓地不变，没有任何 onGrave 被触发
    const g = fresh({ interactive: true });
    const p = g.me('P1');
    p.ap = 3;
    p.hand = [{ cid: 'x_noesis_c3', uses: 0 }];
    const grave0 = p.grave.length;
    const graveHooks = [];
    const origFireCard = g.fireCard.bind(g);
    g.fireCard = (pid, cid, hook, ctx) => {
      if (hook === 'onGrave') graveHooks.push(cidOf(cid));
      return origFireCard(pid, cid, hook, ctx);
    };
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '追杀应能打出：' + (r.error || ''));
    ok(p.ap === 0, '消耗 3 行动点，实际剩 ' + p.ap);
    ok(countIn(p.discard, 'x_noesis_7') === 8, '弃牌区新增 8 张那由多，实际 ' + countIn(p.discard, 'x_noesis_7'));
    ok(countIn(p.discard, 'x_noesis_c3') === 1 && p.discard.length === 9,
      '指令自身正常收尾进弃牌区（弃牌区共 9 张 = 8 张那由多 + 指令自身），实际 ' + p.discard.length);
    ok(p.hand.length === 0, '手牌只少掉打出的指令');
    ok(p.grave.length === grave0 && countIn(p.grave, 'x_noesis_7') === 0, '那由多进的是弃牌区，墓地不变');
    ok(graveHooks.length === 0, '没有触发任何入墓效果（那由多的 onGrave 未发动）：' + graveHooks.join(','));
    ok(p.commandUses.x_noesis_c3 === 1, '指令使用次数累计为 1');
  }
  {
    // 费用不足：拒绝、不扣费、不动牌、不累计次数
    const g = fresh({ interactive: true });
    const p = g.me('P1');
    p.ap = 2;
    p.hand = [{ cid: 'x_noesis_c3', uses: 0 }];
    const bad = g.action('P1', { type: 'command', hand: 0 });
    ok(!bad.ok, '行动点只有 2 时打不出 3 费的追杀');
    ok(p.ap === 2 && p.hand.length === 1 && p.discard.length === 0 && (p.commandUses.x_noesis_c3 || 0) === 0,
      '被拒绝时不扣费、手牌与弃牌区不变、不计使用次数');
  }
  {
    // 默认第 3 次使用后进除外区：前两次进弃牌区、第三次除外，每次仍生成 8 张那由多
    const g = fresh({ interactive: true });
    const p = g.me('P1');
    p.ap = 9;
    p.hand = [{ cid: 'x_noesis_c3', uses: 0 }, { cid: 'x_noesis_c3', uses: 0 }, { cid: 'x_noesis_c3', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '第 1 次追杀应成功');
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '第 2 次追杀应成功');
    ok(countIn(p.discard, 'x_noesis_c3') === 2 && countIn(p.exile, 'x_noesis_c3') === 0, '前两次使用进弃牌区');
    const r3 = g.action('P1', { type: 'command', hand: 0 });
    ok(r3.ok && p.commandUses.x_noesis_c3 === 3, '第 3 次追杀应成功并累计到 3 次：' + (r3.error || ''));
    ok(countIn(p.exile, 'x_noesis_c3') === 1 && countIn(p.discard, 'x_noesis_c3') === 2,
      '普通指令默认第 3 次使用后进除外区，弃牌区仍留前两次的 2 张');
    ok(countIn(p.discard, 'x_noesis_7') === 24, '三次各生成 8 张，共 24 张那由多在弃牌区，实际 ' + countIn(p.discard, 'x_noesis_7'));
  }
  {
    // 弃牌区洗回牌库：那由多是普通弃牌区条目，洗回后能抽到（手牌条目）并正常部署
    const g = fresh({ interactive: true });
    const p = g.me('P1');
    p.ap = 9;
    p.hand = [{ cid: 'x_noesis_c3', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '先打出追杀把 8 张那由多放进弃牌区');
    p.deck = []; // 牌库抽空，下一步抽牌会走「弃牌区洗回牌库」
    const graves0 = p.grave.length;
    g.draw('P1', 9, '效果');
    ok(p.discard.length === 0 && p.hand.length === 9, '弃牌区 9 张洗回牌库后全部抽到手牌，实际 ' + p.hand.length);
    ok(countIn(p.hand, 'x_noesis_7') === 8 && countIn(p.hand, 'x_noesis_c3') === 1, '抽到 8 张那由多与 1 张追杀');
    ok(p.hand.every((h) => h && typeof h === 'object' && typeof h.cid === 'string' && h.uses === 0),
      '抽到的是正常手牌条目（对象带 cid/uses），不是裸 cid 字符串');
    const idx = p.hand.findIndex((h) => h.cid === 'x_noesis_7');
    const dep = g.action('P1', { type: 'deploy', hand: idx, slot: 0 });
    ok(dep.ok, '抽到的那由多应能正常部署：' + (dep.error || ''));
    ok(!!p.field[0] && p.field[0].cardId === 'x_noesis_7' && p.field[0].name === '那由多', '第 1 槽站的是那由多');
    ok(p.field[0].kw && p.field[0].kw.flash === true, '部署后仍带闪击关键词');
    ok(p.hand.length === 8 && p.grave.length === graves0, '部署消耗 1 张手牌，墓地不变');
  }
};
