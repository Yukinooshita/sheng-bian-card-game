'use strict';
/**
 * 寒蝉鸣泣之时批次 B2 机制断言：
 *   1. 己方伤害待选（S-ALLY）：候选含装置与起源自己、单候选自动、非候选拒绝、来源透传
 *   2. 古手梨花：仅自己时自动自伤 10；与装置/单位同场时挂待选且 uids 正确
 *   3. 御灶神（S-OZE）：抽 1→真人自选弃 1→二选一（失 1 命 / 对己方单位或装置 20 伤害）
 *   4. 机器人/空场/礼奈己方伤害 +20/+20/弃掉时才加牌、用后除外计次
 */
module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const cardOf = (entry) => (entry && typeof entry === 'object' ? entry.cid : entry);
  const countIn = (list, cid) => list.filter((x) => cardOf(x) === cid).length;
  const DEV = 't_higu_b2_dev';
  DB.cards[DEV] = {
    id: DEV, name: '测试装置-高耐久', type: 'unit', level: 2, atk: 0, hp: 100, dur: 3, kw: { device: true }, text: ''
  };
  const putDevice = (g, pid, hp) => {
    const d = g.makeUnit(DEV, pid);
    d.sick = false;
    if (hp && hp !== 100) { d.baseHp = hp; d.hpMod = hp - DB.cards[DEV].hp; }
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  };
  // 梨花回合结束只验证伤害段：手牌/牌库/弃牌清空，抽 1 与弃 1 都不产生 pending
  const endRikaTurn = (g, rika) => {
    g.me('P1').hand = [];
    g.me('P1').deck = [];
    g.me('P1').discard = [];
    g.fire(rika, 'onTurnEnd', {});
  };

  console.log('— 寒蝉 B2：己方伤害待选（装置/单候选自动/非候选拒绝/来源）—');
  {
    // 0 个候选不结算
    const g0 = fresh({ interactive: true });
    g0.needAllyDamage('P1', 10, '测试', null, []);
    ok(g0.me('P1').pending.length === 0, '0 个候选不应挂起待选');
    // 1 个候选自动结算（即使还有别的己方单位不在候选内）
    const g1 = fresh({ interactive: true });
    const other = put(g1, 'P1', 'u_yan_1', 0, 100);
    const dev = putDevice(g1, 'P1', 100);
    g1.needAllyDamage('P1', 10, '测试', null, [dev]);
    ok(dev.dmg === 10 && other.dmg === 0 && g1.me('P1').pending.length === 0,
      '单候选应自动结算且不挂待选，实际 dev.dmg=' + dev.dmg + ' other.dmg=' + other.dmg);
    // 仅梨花在场：onTurnEnd 直接自伤 10、无 pending
    const g2 = fresh({ interactive: true });
    const rika = put(g2, 'P1', 'x_higurashi_1', 0, 100);
    const hp0 = rika.hp;
    endRikaTurn(g2, rika);
    ok(rika.dmg === 10 && rika.hp === hp0 - 10, '仅梨花时 onTurnEnd 应直接对梨花造成 10 伤害，实际 dmg=' + rika.dmg + ' hp=' + hp0 + '→' + rika.hp);
    ok(g2.me('P1').pending.length === 0, '仅梨花时不应留下 pending，实际 ' + g2.me('P1').pending.length);
  }
  {
    // 梨花 + 装置 + 另一单位 + 敌方：挂 allyDamage，uids 含梨花与装置、不含敌方
    const g = fresh({ interactive: true });
    const rika = put(g, 'P1', 'x_higurashi_1', 0, 100);
    const ally = put(g, 'P1', 'u_yan_1', 1, 100);
    const dev = putDevice(g, 'P1', 100);
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    endRikaTurn(g, rika);
    const pend = g.me('P1').pending[0];
    ok(pend && pend.kind === 'allyDamage' && pend.value === 10, '多候选应挂 allyDamage 待选');
    ok(Array.isArray(pend.uids) && pend.uids.indexOf(rika.uid) >= 0 && pend.uids.indexOf(dev.uid) >= 0 && pend.uids.indexOf(ally.uid) >= 0,
      'uids 应含梨花、装置与另一己方单位，实际 ' + JSON.stringify(pend.uids));
    ok(pend.uids.indexOf(foe.uid) < 0, 'uids 不应包含敌方单位');
    ok(pend.source && pend.source.owner === 'P1' && pend.source.name === rika.name,
      '待选来源应为梨花 {owner,name}，实际 ' + JSON.stringify(pend.source));
    // 非候选 uid：敌方与待选挂起后才入场的己方单位都被拒绝（失败会整局回滚，之后按 uid 重新取对象）
    const late = put(g, 'P1', 'u_yan_1', 2, 100);
    ok(!g.action('P1', { type: 'allyDamagePick', uid: foe.uid }).ok && g.me('P1').pending.length === 1, '敌方 uid 应被拒绝');
    ok(!g.action('P1', { type: 'allyDamagePick', uid: late.uid }).ok && g.me('P1').pending.length === 1, '不在 uids 内的己方 uid 应被拒绝');
    // 选装置承受 10
    const r = g.action('P1', { type: 'allyDamagePick', uid: dev.uid });
    ok(r.ok && g.unitOnField(dev.uid).dmg === 10 && g.me('P1').pending.length === 0, '选装置后装置应受 10 伤害并清空待选：' + (r.error || ''));
    ok(rika.dmg === 0 && ally.dmg === 0 && late.dmg === 0 && foe.dmg === 0, '未选中的单位不应受伤');
    ok([rika, ally, late, foe].every((u) => g.unitOnField(u.uid).dmg === 0), '回滚后未选中的单位也不应受伤');
  }
  {
    // 来源=己方：梨花打己方礼奈，礼奈 +20/+20
    const g = fresh({ interactive: true });
    const rika = put(g, 'P1', 'x_higurashi_1', 0, 100);
    const rena = put(g, 'P1', 'x_higurashi_5', 1, 200);
    const hpMod0 = rena.hpMod;
    endRikaTurn(g, rika);
    const pend = g.me('P1').pending[0];
    ok(pend && pend.kind === 'allyDamage' && pend.uids.indexOf(rena.uid) >= 0, '梨花+礼奈应挂 allyDamage 且候选含礼奈');
    const r = g.action('P1', { type: 'allyDamagePick', uid: rena.uid });
    ok(r.ok && rena.dmg === 10, '选礼奈后应受 10 伤害：' + (r.error || ''));
    ok(rena.atkMod === 20 && rena.hpMod === hpMod0 + 20,
      '己方梨花伤害应让礼奈 +20/+20，实际 ' + rena.atkMod + '/' + (rena.hpMod - hpMod0));
  }
  {
    // 机器人：只在候选内随机
    const g = fresh();
    const rika = put(g, 'P1', 'x_higurashi_1', 0, 100);
    const ally = put(g, 'P1', 'u_yan_1', 1, 100);
    const dev = putDevice(g, 'P1', 100);
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    g.fire(rika, 'onTurnEnd', {});
    const hurt = [rika, ally, dev].filter((u) => u.dmg === 10).length;
    ok(hurt === 1 && rika.dmg + ally.dmg + dev.dmg === 10, '机器人应在梨花的候选内随机 1 个受 10 伤害，实际 ' + [rika.dmg, ally.dmg, dev.dmg].join('/'));
    ok(foe.dmg === 0 && g.me('P1').pending.length === 0, '机器人不应打敌方也不应挂待选');
  }

  console.log('— 寒蝉 B2：御灶神二选一（交互施放、自选弃、失命/装置伤害、不可跳过）—');
  {
    // 交互施放：先挂 discard n=1；弃后挂 harmOrLifePick
    const g = fresh({ interactive: true });
    const own = put(g, 'P1', 'u_yan_1', 0, 100);
    const dev = putDevice(g, 'P1', 100);
    const foe = put(g, 'P2', 'u_yan_1', 0, 100);
    const p = g.me('P1');
    p.hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    p.ap = 9;
    const life0 = p.life;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok, '御灶神应可施放：' + (r.error || ''));
    ok(p.ap === 8, '应扣 1 点行动点，实际 ' + p.ap);
    const pd = p.pending[0];
    ok(pd && pd.kind === 'discard' && pd.n === 1, '抽 1 后应先挂 discard n=1，实际 ' + JSON.stringify(pd && { kind: pd.kind, n: pd.n }));
    ok(own.dmg === 0 && dev.dmg === 0 && p.life === life0, '弃牌待选完成前不应结算二选一');
    // 不可跳过弃牌：不选牌 / 选错数量都失败（失败后状态回滚，按 g.me 重新取玩家对象）
    ok(!g.action('P1', { type: 'discardPick', cards: [] }).ok && g.me('P1').pending.length === 1, '弃牌阶段不能不选');
    const dp = g.action('P1', { type: 'discardPick', cards: [0] });
    let pz = g.me('P1');
    ok(dp.ok && pz.pending.length === 1 && pz.pending[0].kind === 'harmOrLifePick', '弃 1 后应挂 harmOrLifePick，实际 ' + JSON.stringify(pz.pending[0] && pz.pending[0].kind));
    const pend = pz.pending[0];
    ok(pend.value === 20, '二选一伤害值应为 20');
    ok(Array.isArray(pend.uids) && pend.uids.indexOf(own.uid) >= 0 && pend.uids.indexOf(dev.uid) >= 0 && pend.uids.indexOf(foe.uid) < 0,
      'uids 应含己方单位与装置、不含敌方，实际 ' + JSON.stringify(pend.uids));
    ok(pend.source && pend.source.owner === 'P1' && pend.source.name === '御灶神', '二选一来源应为御灶神，实际 ' + JSON.stringify(pend.source));
    ok(!pz.commandUses['x_higurashi_ct1'] && countIn(pz.exile, 'x_higurashi_ct1') === 0, '未选完前指令不应计次/除外');
    // 不可跳过；非法选择被拒
    ok(!g.action('P1', { type: 'harmOrLifePick', skip: true }).ok && g.me('P1').pending.length === 1, '御灶神二选一不能跳过');
    ok(!g.action('P1', { type: 'harmOrLifePick' }).ok && g.me('P1').pending.length === 1, '不传 life/uid 应被拒绝');
    ok(!g.action('P1', { type: 'harmOrLifePick', uid: foe.uid }).ok && g.me('P1').pending.length === 1, '选敌方 uid 应被拒绝');
    // 选 {life:true}：失 1 命，指令计次并除外
    const lr = g.action('P1', { type: 'harmOrLifePick', life: true });
    pz = g.me('P1');
    ok(lr.ok && pz.life === life0 - 1, '选失命应失去 1 点生命并成功：' + (lr.error || '') + ' life ' + pz.life);
    ok(pz.pending.length === 0 && pz.commandUses['x_higurashi_ct1'] === 1 && countIn(pz.exile, 'x_higurashi_ct1') === 1,
      '选完后应清空待选、计次 1 并除外，实际 ' + JSON.stringify([pz.pending.length, pz.commandUses['x_higurashi_ct1'], countIn(pz.exile, 'x_higurashi_ct1')]));
    ok(g.me('P1').field.filter(Boolean).every((u) => u.dmg === 0) && g.me('P1').devices.every((d) => d.dmg === 0), '选失命不应再对己方造成伤害');
  }
  {
    // 交互选择装置承受 20：装置 dmg+20、失命不触发、计次并除外
    const g = fresh({ interactive: true });
    const own = put(g, 'P1', 'u_yan_1', 0, 100);
    const dev = putDevice(g, 'P1', 100);
    put(g, 'P2', 'u_yan_1', 0, 100);
    const p = g.me('P1');
    p.hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    p.ap = 9;
    const life0 = p.life;
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '御灶神应可施放');
    ok(g.action('P1', { type: 'discardPick', cards: [0] }).ok, '应可完成弃牌');
    const pend = p.pending[0];
    ok(pend && pend.kind === 'harmOrLifePick', '弃后应挂 harmOrLifePick');
    const r = g.action('P1', { type: 'harmOrLifePick', uid: dev.uid });
    ok(r.ok, '选装置应成功：' + (r.error || ''));
    ok(dev.dmg === 20 && own.dmg === 0 && p.life === life0, '选装置应只让装置受 20 伤害且不失命，实际 dev.dmg=' + dev.dmg + ' life=' + p.life);
    ok(p.pending.length === 0 && p.commandUses['x_higurashi_ct1'] === 1 && countIn(p.exile, 'x_higurashi_ct1') === 1, '选完后应计次 1 并除外');
  }
  {
    // 无己方候选：交互（弃完后）与非交互都直接失 1 命，不挂二选一
    const g = fresh({ interactive: true });
    put(g, 'P2', 'u_yan_1', 0, 100);
    const p = g.me('P1');
    p.hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    p.ap = 9;
    const life0 = p.life;
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '御灶神应可施放');
    ok(p.pending.length === 1 && p.pending[0].kind === 'discard', '先挂弃牌待选');
    ok(g.action('P1', { type: 'discardPick', cards: [0] }).ok, '应可完成弃牌');
    ok(p.life === life0 - 1 && p.pending.length === 0, '无己方候选时应直接失去 1 命且不挂二选一，实际 life=' + p.life + ' pending=' + p.pending.length);
    ok(p.commandUses['x_higurashi_ct1'] === 1 && countIn(p.exile, 'x_higurashi_ct1') === 1, '无候选路径也应计次并除外');

    const g2 = fresh();
    put(g2, 'P2', 'u_yan_1', 0, 100);
    const p2 = g2.me('P1');
    p2.hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    p2.ap = 9;
    const life2 = p2.life;
    const r2 = g2.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok && p2.life === life2 - 1 && p2.pending.length === 0, '非交互无候选直接失 1 命：' + (r2.error || ''));
  }
  {
    // 机器人：有候选随机 1 个；礼奈受己方御灶神 20 伤害 +20/+20
    const g = fresh();
    const rena = put(g, 'P1', 'x_higurashi_5', 0, 200);
    put(g, 'P2', 'u_yan_1', 0, 100);
    const p = g.me('P1');
    p.hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    p.ap = 9;
    const life0 = p.life;
    const hpMod0 = rena.hpMod;
    const r = g.action('P1', { type: 'command', hand: 0 });
    ok(r.ok && p.pending.length === 0, '机器人御灶神应一次结算完不挂待选：' + (r.error || ''));
    ok(rena.dmg === 20 && p.life === life0, '唯一候选礼奈应受 20 伤害且不失命，实际 dmg=' + rena.dmg + ' life=' + p.life);
    ok(rena.atkMod === 20 && rena.hpMod === hpMod0 + 20,
      '己方御灶神打己方礼奈应 +20/+20，实际 ' + rena.atkMod + '/' + (rena.hpMod - hpMod0));
    ok(p.commandUses['x_higurashi_ct1'] === 1 && countIn(p.exile, 'x_higurashi_ct1') === 1, '御灶神用后应计次并除外');
    ok(countIn(p.discard, 'x_higurashi_ct1') === 2, '御灶神用后不应触发自身弃掉时加牌（弃牌区只有礼奈受伤加入的 2 张），实际 ' + countIn(p.discard, 'x_higurashi_ct1'));

    // 多个候选：机器人只随机己方单位/装置，不动敌方
    const g2 = fresh();
    const own = put(g2, 'P1', 'u_yan_1', 0, 100);
    const dev = putDevice(g2, 'P1', 100);
    const foe = put(g2, 'P2', 'u_yan_1', 0, 100);
    const p2 = g2.me('P1');
    p2.hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
    p2.ap = 9;
    ok(g2.action('P1', { type: 'command', hand: 0 }).ok, '机器人御灶神应可施放');
    const hit = [own, dev].filter((u) => u.dmg === 20).length;
    ok(hit === 1 && own.dmg + dev.dmg === 20 && foe.dmg === 0 && g2.me('P1').pending.length === 0,
      '机器人应随机己方单位或装置 1 个受 20 伤害，实际 ' + [own.dmg, dev.dmg, foe.dmg].join('/'));
  }
  {
    // 弃掉时：仅手牌被弃才加牌；非手牌进弃牌区不触发
    const g = fresh();
    g.me('P1').discard = [];
    g.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }];
    g.discardNow('P1', 1, [0]);
    ok(countIn(g.me('P1').discard, 'x_higurashi_ct1') === 2, '御灶神从手牌被弃应再触发加 1 张进弃牌区');

    const g2 = fresh();
    g2.me('P1').discard = [];
    g2.toDiscard('P1', 'x_higurashi_ct1');
    ok(countIn(g2.me('P1').discard, 'x_higurashi_ct1') === 1, '御灶神从非手牌进弃牌区不应触发弃掉时加牌');
  }

  delete DB.cards[DEV];
};
