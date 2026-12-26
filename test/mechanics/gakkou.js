'use strict';

/** 学院孤岛：三选一加入手牌可跳过（chooseOneOf skip / addOneOfPick canSkip）、三种“佐仓慈”衍生物、丈枪由纪 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const { Game } = require('../../engine/engine');
  const putDevice = (g, pid, cid) => {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };
  const pickCids = ['x_blackrock_6', 'x_blackrock_7', 'u_yan_1'];
  const cid = 'x_test_gakkou_pick';
  DB.cards[cid] = {
    id: cid, name: '三选一测试', type: 'command', cost: 0, text: '从三张里选 1 张加入手牌，或跳过',
    effects: [{ op: 'chooseOneOf', cids: pickCids, skip: true, reason: '三选一' }]
  };

  console.log('— 学院孤岛：三选一加入手牌可跳过 —');
  {
    // 真人：挂起带 canSkip 的 addOneOfPick；skip 不加牌并继续收尾指令
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid, uses: 0 }]; g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: 0 });
    const pend = g.me('P1').pending[0];
    ok(r.ok && pend && pend.kind === 'addOneOfPick' && pend.canSkip === true, '真人三选一应挂起带 canSkip 的 addOneOfPick，实际 ' + JSON.stringify(pend));
    ok(pend.cids.join(',') === pickCids.join(',') && pend.reason === '三选一', '待选应保留全部候选与原因');
    // 待选可 JSON 快照 / 回放：回滚后 canSkip 与候选不变
    const snap = g.snapshot();
    g.restore(snap);
    const back = g.me('P1').pending[0];
    ok(back && back.canSkip === true && back.cids.join(',') === pickCids.join(','), '快照回滚后待选应保留 canSkip 与候选');
    const handBefore = g.me('P1').hand.length;
    const sk = g.action('P1', { type: 'addOneOfPick', skip: true });
    ok(sk.ok && g.me('P1').hand.length === handBefore && !g.me('P1').hand.some((h) => pickCids.indexOf(h.cid) >= 0), '跳过时不应加入任何候选牌');
    ok(g.me('P1').pending.length === 0 && g.me('P1').discard.indexOf(cid) >= 0, '跳过后应清空待选并把指令收尾进弃牌区');
    ok((g.me('P1').commandUses[cid] || 0) === 1, '跳过后指令应计 1 次使用');
    // 选一张则照常加入手牌并收尾指令
    const g2 = fresh({ interactive: true });
    g2.me('P1').hand = [{ cid, uses: 0 }]; g2.me('P1').ap = 9;
    ok(g2.action('P1', { type: 'command', hand: 0 }).ok, '真人三选一应能正常使用指令');
    const pick = g2.action('P1', { type: 'addOneOfPick', cid: 'x_blackrock_6' });
    ok(pick.ok && g2.me('P1').hand.some((h) => h.cid === 'x_blackrock_6') && g2.me('P1').discard.indexOf(cid) >= 0 && g2.me('P1').pending.length === 0, '选定候选应加入手牌并收尾指令');
  }
  {
    // 非 skip 条目（暴走）拒绝 skip；原二选一行为不变
    const g = fresh({ interactive: true });
    g.me('P1').hand = [{ cid: 'x_blackrock_c3', uses: 0 }]; g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: 0 });
    const pend = g.me('P1').pending[0];
    ok(r.ok && pend && pend.kind === 'addOneOfPick' && pend.canSkip === false, '暴走二选一挂起时不带 canSkip');
    const sk = g.action('P1', { type: 'addOneOfPick', skip: true });
    ok(!sk.ok && /不能跳过/.test(sk.error) && g.me('P1').pending.length === 1 && g.me('P1').hand.length === 0, '不可跳过的条目应拒绝 skip 且保留待选');
    const pick = g.action('P1', { type: 'addOneOfPick', cid: 'x_blackrock_7' });
    ok(pick.ok && g.me('P1').hand.some((h) => h.cid === 'x_blackrock_7') && g.me('P1').pending.length === 0, '暴走原二选一仍应加入所选牌并清空待选');
  }
  {
    // 非交互：skip: true 也只随机拿 1 张，不产生 pending；同种子一致
    const mk = (seed) => {
      const d = (id) => ({ id, name: id, units: [['u_yan_1', 30]], commands: [], desc: '' });
      const x = new Game({ p1: 'A', p2: 'B', deckP1: d('a'), deckP2: d('b'), seed, config: {} });
      x.first = 'P1'; x.active = 'P1';
      x.action('P1', { type: 'mulligan', cards: [] }); x.action('P2', { type: 'mulligan', cards: [] });
      x.me('P1').hand = [{ cid, uses: 0 }]; x.me('P1').ap = 9;
      const rr = x.action('P1', { type: 'command', hand: 0 });
      return { ok: rr.ok, got: x.me('P1').hand.map((h) => h.cid), pend: x.me('P1').pending.length };
    };
    const a1 = mk(2468); const a2 = mk(2468);
    ok(a1.ok && a1.got.length === 1 && pickCids.indexOf(a1.got[0]) >= 0 && a1.pend === 0, '非交互应随机加入 1 张候选且不产生 pending，实际 ' + JSON.stringify(a1));
    ok(a1.got.join(',') === a2.got.join(','), '同种子下随机加入的牌应一致');
  }
  delete DB.cards[cid];

  console.log('— 学院孤岛：佐仓慈·伤害型 —');
  {
    // 敌方单位可选：非唯一只受 25，防御 10 后掉 15；一次性用后除外、不进弃牌区、不抽牌
    const g = fresh();
    const foe = put(g, 'P2', 'u_sen_3', 0); // 5/20，牌面防御 5
    foe.kw.defense = 10;
    put(g, 'P2', 'u_yan_1', 1); // 敌方另有一个单位，避免唯一单位加成抬到 50
    g.recalcAll();
    g.me('P1').ap = 9;
    const hand0 = g.me('P1').hand.length;
    const deck0 = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci1'), target: { kind: 'unit', uid: foe.uid } });
    ok(r.ok, '伤害型应能对敌方单位使用：' + (r.error || ''));
    ok(foe.dmg === 15 && foe.hp === 5, '非唯一目标只受 25 点伤害，防御 10 后掉 15（20→5），实际 dmg=' + foe.dmg + ' hp=' + foe.hp);
    ok(g.me('P1').exile.indexOf('t_gak_ci1') >= 0 && g.me('P1').discard.indexOf('t_gak_ci1') < 0, '伤害型一次性用后除外，不进弃牌区');
    ok(g.me('P1').hand.length === hand0 && g.me('P1').deck.length === deck0,
      '伤害型不抽牌，实际手牌 ' + g.me('P1').hand.length + ' 牌库 ' + g.me('P1').deck.length);
  }
  {
    // 己方单位可选：己方不止一个单位 → 25
    const g = fresh();
    const ally = put(g, 'P1', 'x_starter_5', 0); // 90/90
    put(g, 'P1', 'u_yan_1', 2);
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci1'), target: { kind: 'unit', side: 'ally', uid: ally.uid } });
    ok(r.ok && ally.dmg === 25, '伤害型可选己方单位并造成 25 点伤害，实际 ' + (r.ok ? ally.dmg : r.error));
  }
  {
    // 装置可选：敌方一侧只有这台装置 → 唯一单位加成抬到 50
    const g = fresh();
    const dev = putDevice(g, 'P2', 'x_gqux_11'); // 40/40 装置
    dev.hpMod = 100;
    g.recalcAll();
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci1'), target: { kind: 'unit', uid: dev.uid } });
    ok(r.ok, '伤害型应能选敌方装置：' + (r.error || ''));
    ok(dev.dmg === 50, '敌方一侧只有这台装置 → 唯一单位加成 50，实际 dmg=' + dev.dmg);
  }
  {
    // 唯一判定：只有它 50；另有非隐匿单位 25；其它隐匿不计入仍 50；装置计入则 25
    const one = (foes) => {
      const g = fresh();
      const tgt = put(g, 'P2', 'u_yuyu_5', 0); // Ⅴ 50/60
      foes(g, tgt);
      g.me('P1').ap = 9;
      const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci1'), target: { kind: 'unit', uid: tgt.uid } });
      ok(r.ok, '伤害型应能对 Ⅴ 单位使用：' + (r.error || ''));
      return tgt;
    };
    const a = one(() => {});
    ok(a.dmg === 50, '其所有者一侧只有它 → 50 伤害，实际 ' + a.dmg);
    const b = one((g) => { put(g, 'P2', 'u_yan_1', 1); });
    ok(b.dmg === 25, '其所有者一侧另有非隐匿单位 → 25 伤害，实际 ' + b.dmg);
    const c = one((g) => {
      const st = put(g, 'P2', 'u_yan_1', 1);
      st.kw.stealth = true;
      g.recalcAll();
    });
    ok(c.dmg === 50, '其它隐匿单位不计入唯一判定 → 50 伤害，实际 ' + c.dmg);
    const d = one((g) => { putDevice(g, 'P2', 'x_gqux_11'); });
    ok(d.dmg === 25, '装置计入其所有者一侧单位 → 25 伤害，实际 ' + d.dmg);
  }

  console.log('— 学院孤岛：佐仓慈·增益型 —');
  {
    // 双方场上共 3 个单位（含目标自己）→ +15/+15；一次性用后除外
    const g = fresh();
    const tgt = put(g, 'P2', 'u_yan_1', 0); // 5/5
    put(g, 'P2', 'u_yan_1', 1);
    put(g, 'P1', 'u_yan_1', 0);
    g.recalcAll();
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci2'), target: { kind: 'unit', uid: tgt.uid } });
    ok(r.ok, '增益型应能对敌方单位使用：' + (r.error || ''));
    ok(tgt.atk === 20 && tgt.hpMax === 20, '场上共 3 个单位 → +15/+15（5→20），实际 ' + tgt.atk + '/' + tgt.hpMax);
    ok(g.me('P1').exile.indexOf('t_gak_ci2') >= 0 && g.me('P1').discard.indexOf('t_gak_ci2') < 0, '增益型一次性用后除外，不进弃牌区');
  }
  {
    // 双方场上共 4 个单位 → +30/+30；可选己方单位
    const g = fresh();
    const ally = put(g, 'P1', 'u_yan_1', 0);
    put(g, 'P1', 'u_yan_1', 2);
    put(g, 'P2', 'u_yan_1', 0);
    put(g, 'P2', 'u_yan_1', 1);
    g.recalcAll();
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci2'), target: { kind: 'unit', side: 'ally', uid: ally.uid } });
    ok(r.ok && ally.atk === 35 && ally.hpMax === 35, '场上共 4 个单位 → +30/+30（5→35），实际 ' + (r.ok ? ally.atk + '/' + ally.hpMax : r.error));
  }
  {
    // 装置可选：装置同样吃增益
    const g = fresh();
    const dev = putDevice(g, 'P2', 'x_gqux_11'); // 40/40
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci2'), target: { kind: 'unit', uid: dev.uid } });
    ok(r.ok && dev.atk === 55 && dev.hpMax === 55, '增益型可选敌方装置并 +15/+15（40→55），实际 ' + (r.ok ? dev.atk + '/' + dev.hpMax : r.error));
  }
  {
    // 增益持续到离场：离场后再入场的同名牌恢复基础值
    const g = fresh();
    const tgt = put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').ap = 9;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci2'), target: { kind: 'unit', side: 'ally', uid: tgt.uid } }).ok, '增益型应能对己方单位使用');
    ok(tgt.atk === 20 && tgt.hpMax === 20, '单个目标（场上仅 1 个单位）→ +15/+15，实际 ' + tgt.atk + '/' + tgt.hpMax);
    g.killUnit(tgt, true);
    const again = put(g, 'P1', 'u_yan_1', 0);
    ok(again.atk === 5 && again.hpMax === 5, '离场后再入场的同名牌恢复基础值 5/5，实际 ' + again.atk + '/' + again.hpMax);
  }

  console.log('— 学院孤岛：佐仓慈·回复型 —');
  {
    // 无 Ⅴ（己方最高仅 Ⅳ）：生命 +1、抽 1；一次性用后除外
    const g = fresh();
    put(g, 'P1', 'u_gak_4', 0); // Ⅳ
    g.me('P1').ap = 9;
    const life0 = g.me('P1').life;
    const hand0 = g.me('P1').hand.length;
    const deck0 = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci3') });
    ok(r.ok, '回复型应可使用：' + (r.error || ''));
    ok(g.me('P1').life === life0 + 1 && g.me('P1').hand.length === hand0 + 1 && g.me('P1').deck.length === deck0 - 1,
      '己方最高仅 Ⅳ：生命 +1、抽 1，实际 生命 ' + g.me('P1').life + ' 手牌 ' + g.me('P1').hand.length + ' 牌库 ' + g.me('P1').deck.length);
    ok(g.me('P1').exile.indexOf('t_gak_ci3') >= 0 && g.me('P1').discard.indexOf('t_gak_ci3') < 0, '回复型一次性用后除外，不进弃牌区');
  }
  {
    // 己方有 Ⅴ 单位：整段再执行 1 次（生命 +2、抽 2）
    const g = fresh();
    put(g, 'P1', 'u_yuyu_5', 0); // Ⅴ
    g.me('P1').ap = 9;
    const life0 = g.me('P1').life;
    const hand0 = g.me('P1').hand.length;
    const deck0 = g.me('P1').deck.length;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci3') }).ok, '回复型应可使用');
    ok(g.me('P1').life === life0 + 2 && g.me('P1').hand.length === hand0 + 2 && g.me('P1').deck.length === deck0 - 2,
      '己方 Ⅴ 单位在场：整段再执行 1 次（生命 +2、抽 2），实际 生命 ' + g.me('P1').life + ' 手牌 ' + g.me('P1').hand.length + ' 牌库 ' + g.me('P1').deck.length);
  }
  {
    // 己方有 Ⅴ 装置（当前等级）：同样触发第二次
    const g = fresh();
    const dev = putDevice(g, 'P1', 'x_gqux_11');
    dev.level = 5;
    g.recalcAll();
    g.me('P1').ap = 9;
    const life0 = g.me('P1').life;
    const deck0 = g.me('P1').deck.length;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci3') }).ok, '回复型应可使用');
    ok(g.me('P1').life === life0 + 2 && g.me('P1').deck.length === deck0 - 2,
      '己方 Ⅴ 装置在场：同样再执行 1 次，实际 生命 ' + g.me('P1').life + ' 牌库 ' + g.me('P1').deck.length);
  }
  {
    // 敌方 Ⅴ 不触发第二次
    const g = fresh();
    put(g, 'P2', 'u_yuyu_5', 0); // 敌方 Ⅴ
    g.me('P1').ap = 9;
    const life0 = g.me('P1').life;
    const deck0 = g.me('P1').deck.length;
    ok(g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 't_gak_ci3') }).ok, '回复型应可使用');
    ok(g.me('P1').life === life0 + 1 && g.me('P1').deck.length === deck0 - 1,
      '敌方 Ⅴ 不触发第二次，实际 生命 ' + g.me('P1').life + ' 牌库 ' + g.me('P1').deck.length);
  }

  console.log('— 学院孤岛：丈枪由纪 —');
  {
    // 部署时不拿牌；非交互回合开始加入 1 张“佐仓慈”
    const g = fresh();
    const y = put(g, 'P1', 'u_gak_5', 0); // 0/80 耐久 3
    ok(!DB.cards.u_gak_5.effects.onDeploy, '丈枪由纪不再有部署时拿牌');
    g.fire(y, 'onDeploy', {});
    ok(!g.me('P1').hand.some((h) => /^t_gak_ci/.test(h.cid)), '部署时不应拿任何“佐仓慈”');
    g.action('P1', { type: 'endTurn' });
    g.action('P2', { type: 'endTurn' }); // 回到 P1 回合开始
    const got = g.me('P1').hand.filter((h) => /^t_gak_ci[123]$/.test(h.cid));
    ok(got.length === 1, '己方回合开始应加入 1 张“佐仓慈”，实际 ' + got.length);
  }
  {
    // 交互模式：己方回合开始挂起三选一（可跳过），选 1 张进 P1 手牌；不再残留 _pause 污染后续 P2 指令
    const startTurn = (cfg) => {
      const g = fresh(cfg);
      put(g, 'P1', 'u_gak_5', 0);
      g.action('P1', { type: 'endTurn' });
      g.action('P2', { type: 'endTurn' }); // 回到 P1 回合开始，触发丈枪由纪 onTurnStart
      return g;
    };
    const g = startTurn({ interactive: true });
    const pend = g.me('P1').pending[0];
    ok(pend && pend.kind === 'addOneOfPick' && pend.cids.join(',') === 't_gak_ci1,t_gak_ci2,t_gak_ci3' && pend.canSkip === true,
      '交互模式己方回合开始应挂起三候选可跳过的 addOneOfPick，实际 ' + JSON.stringify(pend));
    ok(!g._pause, '回合开始触发的三选一不应残留 _pause（否则会被下一条指令误消费）');
    const hand0 = g.me('P1').hand.length;
    const pick = g.action('P1', { type: 'addOneOfPick', cid: 't_gak_ci2' });
    ok(pick.ok && g.me('P1').hand.length === hand0 + 1 && g.me('P1').hand.some((h) => h.cid === 't_gak_ci2') && g.me('P1').pending.length === 0,
      '选定 1 张应加入 P1 手牌并清空待选');
    // 跳过：不加牌且待选清空
    const g2 = startTurn({ interactive: true });
    const hand1 = g2.me('P1').hand.length;
    const sk = g2.action('P1', { type: 'addOneOfPick', skip: true });
    ok(sk.ok && g2.me('P1').hand.length === hand1 && g2.me('P1').pending.length === 0
      && !g2.me('P1').hand.some((h) => /^t_gak_ci/.test(h.cid)), '跳过后不应加牌且待选应清空');
    // 不污染后续 P2 指令：P1 回合开始的三选一不进入 P2 的待选，也不把牌加到 P2 手牌
    const g3 = startTurn({ interactive: true });
    g3.action('P1', { type: 'addOneOfPick', skip: true });
    g3.action('P1', { type: 'endTurn' });
    g3.me('P2').ap = 9;
    g3.me('P2').hand = [{ cid: 'c_gak_1', uses: 0 }];
    const p2cmd = g3.action('P2', { type: 'command', hand: 0 });
    ok(p2cmd.ok, 'P2 应能正常使用指令：' + (p2cmd.error || ''));
    ok(g3.me('P2').pending.length === 0 && !g3.me('P2').pending.some((x) => x.kind === 'addOneOfPick'),
      'P2 指令不应被上回合的 chooseOneOf 残留挂起，实际 ' + JSON.stringify(g3.me('P2').pending));
    ok(g3.me('P2').hand.filter((h) => /^t_gak_ci/.test(h.cid)).length === 1,
      'P2 手牌里只应有指令自身拿到的 1 张“佐仓慈”，不应被残留挂起多给一张');
  }
  {
    // 光环只给己方相邻单位 +30/+30，不含自己与装置
    const g = fresh();
    const y = put(g, 'P1', 'u_gak_5', 0);
    const mate = put(g, 'P1', 'u_gak_1', 1); // 太郎丸 15/15，自身无光环
    const dev = putDevice(g, 'P1', 'x_gqux_11'); // 40/40 装置
    ok(mate.atk === 45 && mate.hpMax === 45, '相邻己方单位应 +30/+30（15→45），实际 ' + mate.atk + '/' + mate.hpMax);
    ok(y.atk === 0 && y.hpMax === 80, '光环不含自己（0/80），实际 ' + y.atk + '/' + y.hpMax);
    ok(dev.atk === 40 && dev.hpMax === 40, '光环不含装置（40/40），实际 ' + dev.atk + '/' + dev.hpMax);
  }
};
