'use strict';
/**
 * 规则断言（五）：通用规则——阈值按当前等级、995 上限、光环含装置与叠层
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;

  console.log('— 阈值按当前等级：buff 改等级后光环与永久账本命中 —');
  {
    // 断言 1（鹿目圆光环 ownFieldBaseLevelAtLeast）：印刷 Ⅰ 级的丘比被 buff 改成 Ⅲ 级后，
    // 阵亡时应改道进弃牌区（只有命中「己方当前等级 ≥Ⅱ 的单位阵亡进弃牌区」光环才会改道），证明确实按当前等级命中。
    const g = fresh();
    put(g, 'P1', 'u_mad_6', 0); // 鹿目圆 60/60（光环来源）
    const q = put(g, 'P1', 'u_mad_1', 1); // 丘比 印刷 Ⅰ
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 3 }, { chosenUnit: q });
    ok(q.level === 3, '丘比当前等级应被 buff 改成 Ⅲ，实际 ' + q.level);
    g.killUnit(q, true);
    ok(g.me('P1').discard.indexOf('u_mad_1') >= 0 && g.me('P1').grave.indexOf('u_mad_1') < 0,
      '当前等级 Ⅲ 的丘比阵亡应进弃牌区（按当前等级命中鹿目圆光环），实际弃牌区 ' +
      g.me('P1').discard.join(',') + ' / 阵亡区 ' + g.me('P1').grave.join(','));
  }
  {
    // 断言 1 反向：印刷 Ⅱ 级的沙耶香被 buff 降到 Ⅰ 级后不再命中鹿目圆光环，阵亡应进阵亡区，
    // 证明光环看的不是印刷等级而是当前等级。
    const g = fresh();
    put(g, 'P1', 'u_mad_6', 0); // 鹿目圆
    const s = put(g, 'P1', 'u_mad_2', 1); // 沙耶香 印刷 Ⅱ
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 1 }, { chosenUnit: s });
    ok(s.level === 1, '沙耶香当前等级应被改成 Ⅰ，实际 ' + s.level);
    g.killUnit(s, true);
    ok(g.me('P1').grave.indexOf('u_mad_2') >= 0 && g.me('P1').discard.indexOf('u_mad_2') < 0,
      '当前等级 Ⅰ 的沙耶香阵亡应进阵亡区（不命中 ≥Ⅱ 光环），实际阵亡区 ' + g.me('P1').grave.join(','));
  }
  {
    // 断言 1（永久账本 levelAtLeast）：印刷 Ⅱ 级的沙耶香被 buff 改成 Ⅳ 级后应吃到「≥Ⅳ 永久 +5/+5」，
    // 证明 permBonus 的 levelAtLeast 也按当前等级判定。
    const g = fresh();
    const s = put(g, 'P1', 'u_mad_2', 0); // 20/30
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 4 }, { chosenUnit: s });
    ok(s.level === 4, '沙耶香当前等级应被改成 Ⅳ，实际 ' + s.level);
    g.applyEffect('P1', null, { op: 'permBuff', mode: 'levelAtLeast', level: 4, atk: 5, hp: 5 }, {});
    ok(s.atk === 25 && s.hpMax === 30 + 5,
      '当前等级 Ⅳ 的沙耶香应吃到 ≥Ⅳ 永久 +5/+5（20/30 → 25/35），实际 ' + s.atk + '/' + s.hpMax);
  }
  {
    // 断言 1（checkCond.ownFieldBaseLevelAtkAtLeast）：等级条件按当前等级（印刷 Ⅳ 的晓美焰 buff 到 Ⅴ 后可满足），
    // 攻击力仍按当前面板 u.atk（未加攻时 40 不满足 ≥45），证明等级与攻击力各走各的口径。
    const g = fresh();
    const y = put(g, 'P1', 'u_mad_5', 0); // 晓美焰 印刷 Ⅳ 40/40
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 5 }, { chosenUnit: y });
    ok(y.level === 5 && y.atk === 40, '晓美焰当前等级应为 Ⅴ、攻击仍为 40，实际 ' + y.level + '/' + y.atk);
    ok(g.checkCond('P1', null, { cond: { ownFieldBaseLevelAtkAtLeast: { level: 5, atk: 40 } } }, {}),
      '当前等级 Ⅴ 且攻击 40 应满足「等级 ≥Ⅴ 且攻击 ≥40」（按当前等级）');
    ok(!g.checkCond('P1', null, { cond: { ownFieldBaseLevelAtkAtLeast: { level: 5, atk: 45 } } }, {}),
      '攻击 40 < 45 不应满足「攻击 ≥45」（攻击力仍按当前面板 u.atk）');
  }

  console.log('— 995 上限：durPlus 与 buff —');
  {
    // 断言 2：耐久 994 时 +1 得 995、再 +1 仍 995，证明 durPlus 受 995 上限约束而不是 996。
    const g = fresh();
    const u = put(g, 'P1', 'u_op_3', 0); // 王下七武海 Ⅲ
    u.dur = 994;
    g.applyEffect('P1', null, { op: 'durPlus', value: 1, target: 'chosen' }, { chosenUnit: u });
    ok(u.dur === 995, '耐久 994 加 1 应为 995，实际 ' + u.dur);
    g.applyEffect('P1', null, { op: 'durPlus', value: 1, target: 'chosen' }, { chosenUnit: u });
    ok(u.dur === 995, '耐久已 995 再加 1 仍应为 995，实际 ' + u.dur);
  }
  {
    // 断言 3：buff 攻击/血量远超 995 时，recalcAll 后当前攻/最大血/当前血都截到 995，证明 recalc 统一上限生效。
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0); // 焰苗 Ⅰ 5/5
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', atk: 1500, hp: 1500 }, { chosenUnit: u });
    ok(u.atk === 995, 'buff 攻击超 995 后 recalc 应为 995，实际 ' + u.atk);
    ok(u.hpMax === 995 && u.hp === 995,
      'buff 血量超 995 后 recalc 最大/当前血都应为 995，实际 ' + u.hpMax + '/' + u.hp);
  }

  console.log('— 光环含装置与叠层：allAllyWithDevices + perQualifying —');
  {
    // 断言 4：用临时合成卡挂一条 allAllyWithDevices + perQualifying(minLevel:3, excludeSelf:true, includeDevices:true) 光环：
    // 计数 0 时跳过；有 1 张其它 Ⅲ 级单位时 +15/+15；加入 1 台 Ⅲ 级装置后计数变 2 → 叠到 +30/+30，
    // 且装置本身作为光环目标也获得攻血。证明确实按符合条件张数叠乘、装置既计数又被加成。
    // 再给装置挂装备，验证 recalc 中装置装备同样叠加攻血/防御/反击，且装置血量在光环后按 hpMax - dmg 刷新。
    const TEST_CID = '_test_allies_aura';
    CARDS[TEST_CID] = {
      id: TEST_CID, name: '测试光环', type: 'unit', level: 4, atk: 60, hp: 60, dur: 3,
      aura: [{
        scope: 'allAllyWithDevices', atk: 15, hp: 15,
        perQualifying: { minLevel: 3, excludeSelf: true, includeDevices: true }
      }],
      text: '测试用临时光环。'
    };
    try {
      const g = fresh();
      const src = put(g, 'P1', TEST_CID, 0); // 自身 Ⅳ，被 excludeSelf 排除，不计入
      ok(src.atk === 60 && src.hpMax === 60,
        '没有其它符合条件单位时 perQualifying 计数为 0，光环应跳过，实际 ' + src.atk + '/' + src.hpMax);

      const mate = put(g, 'P1', 'u_mad_4', 1); // 巴麻美 Ⅲ 50/30
      ok(src.atk === 75 && src.hpMax === 75,
        '有 1 张其它 Ⅲ 级单位时计数 1，光环 +15/+15 → 75/75，实际 ' + src.atk + '/' + src.hpMax);
      ok(mate.atk === 65 && mate.hpMax === 45,
        '同侧己方单位同样吃到 +15/+15（50/30 → 65/45），实际 ' + mate.atk + '/' + mate.hpMax);

      const dev = g.makeUnit('x_gqux_11', 'P1'); // 冰箱 Ⅲ 40/40 装置
      g.me('P1').devices.push(dev);
      g.recalcAll();
      ok(dev.level === 3, '测试装置应为 Ⅲ 级，便于计入 perQualifying，实际 ' + dev.level);
      ok(src.atk === 90 && src.hpMax === 90,
        '装置也计入 perQualifying（includeDevices）后计数 2，光环 +30/+30 → 90/90，实际 ' + src.atk + '/' + src.hpMax);
      ok(mate.atk === 80 && mate.hpMax === 60,
        '叠层对己方单位按 times=2 叠加（50/30 → 80/60），实际 ' + mate.atk + '/' + mate.hpMax);
      ok(dev.atk === 70 && dev.hpMax === 70 && dev.hp === 70,
        '装置作为 allAllyWithDevices 目标也获得 +30/+30（40/40 → 70/70），实际 ' + dev.atk + '/' + dev.hpMax + '/' + dev.hp);

      // 装置自身装备：攻血 +15/+15、防御 5、反击 2（永久账本归属 owner）
      dev.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, defense: 5, counter: 2, owner: 'P1' }];
      dev.dmg = 10;
      g.recalcAll();
      ok(dev.atk === 85 && dev.hpMax === 85,
        '装置装备应在 recalc 中叠加攻血（40 + 装备 15 + 光环 30 = 85），实际 ' + dev.atk + '/' + dev.hpMax);
      ok(dev.equipDefBonus === 5 && dev.equipCounter === 2,
        '装置装备的防御/反击应记入 equipDefBonus/equipCounter，实际 ' + dev.equipDefBonus + '/' + dev.equipCounter);
      ok(dev.hp === 75,
        '装置血量应在光环与上限之后按 hpMax - dmg 刷新（85 - 10 = 75），实际 ' + dev.hp);
    } finally {
      delete CARDS[TEST_CID];
    }
  }

  console.log('— 格挡：抵消下一次伤害（含 0 伤）并消耗，玩家伤害不消耗 —');
  {
    // 断言 1a：带格挡单位受 damageUnit 伤害返回 0、不扣血、blockUsed 置真、日志含「格挡」，
    // 证明格挡在伤害结算最前被检查、整次伤害被完全抵消且只消耗一次。
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0, 100); // 焰苗 Ⅰ，撑高血量便于观察
    const hp0 = u.hp;
    u.blockGranted = true;
    ok(g.unitHasBlock(u) === true, '获得格挡后 unitHasBlock 应为真');
    const ret = g.damageUnit(u, 50);
    ok(ret === 0 && u.dmg === 0 && u.hp === hp0,
      '格挡应完全抵消这次伤害（返回 0、不掉血），实际 返回' + ret + ' dmg' + u.dmg + ' hp' + u.hp);
    ok(u.blockUsed === true && g.unitHasBlock(u) === false, '消耗后 blockUsed 置真且 unitHasBlock 为假');
    ok(g.logs.some((l) => l.text.indexOf('格挡') >= 0), '日志应写明格挡抵消了这次伤害');
    // 同一回合内再来一次伤害（模拟同一次攻击多段）只挡第一段，第二段照常结算
    ok(g.damageUnit(u, 5) === 5 && u.dmg === 5, '格挡消耗后第二次伤害应照常结算');

    // 断言 1b：伤害为 0 的调用同样消耗格挡（先检查格挡再算伤害）。
    const g2 = fresh();
    const v = put(g2, 'P1', 'u_yan_1', 0, 100);
    v.blockGranted = true;
    ok(g2.damageUnit(v, 0) === 0 && v.dmg === 0 && v.blockUsed === true,
      '伤害为 0 的调用也应消耗格挡且不掉血');

    // 断言 1c：玩家失去生命不经过 damageUnit，不消耗场上单位的格挡。
    const g3 = fresh();
    const w = put(g3, 'P1', 'u_yan_1', 0, 100);
    w.blockGranted = true;
    g3.damagePlayer('P1', 1, null);
    ok(g3.me('P1').life === 9, '玩家应失去 1 点生命，实际 ' + g3.me('P1').life);
    ok(w.blockUsed === false && g3.unitHasBlock(w) === true, '玩家生命损失不应消耗单位格挡');

    // 断言 1d：格挡不可叠加；已消耗后再次获得（blockUsed 复位）可恢复一层。
    const g4 = fresh();
    const x = put(g4, 'P1', 'u_yan_1', 0, 100);
    x.blockGranted = true;
    ok(g4.damageUnit(x, 10) === 0, '第一次伤害被格挡抵消');
    x.blockGranted = true; // 重复获得不会叠第二层，也不能在 blockUsed 为真时自动恢复
    ok(g4.unitHasBlock(x) === false, '已消耗的格挡再次置 blockGranted 不自动恢复');
    ok(g4.damageUnit(x, 10) === 10 && x.dmg === 10, '只有一层格挡，第二次伤害照常结算');
    x.blockUsed = false; // 再次获得（grantBlock 语义）：恢复一层
    ok(g4.unitHasBlock(x) === true && g4.damageUnit(x, 10) === 0 && x.dmg === 10,
      'blockUsed 复位后恢复一层格挡，下一次伤害再次被挡');

    // 断言 1e：真实攻击命中带格挡目标时，伤害走同一消耗路径，目标不掉血。
    const g5 = fresh();
    g5.me('P1').ap = 5;
    const atk = put(g5, 'P1', 'u_mad_4', 0); // 巴麻美 Ⅲ 50/30
    const def = put(g5, 'P2', 'u_yan_1', 0, 100);
    const defHp0 = def.hp;
    def.blockGranted = true;
    const ra = g5.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: def.uid } });
    ok(ra.ok, '攻击带格挡单位应正常发起：' + (ra.error || ''));
    ok(def.dmg === 0 && def.hp === defHp0 && def.blockUsed === true,
      '攻击伤害应被格挡完全抵消（不掉血、格挡消耗），实际 dmg' + def.dmg + ' hp' + def.hp);

    // 断言 1f：攻击玩家造成的生命伤害不消耗攻击者自己的格挡。
    const g6 = fresh();
    const hitter = put(g6, 'P1', 'u_mad_4', 0); // 巴麻美 Ⅲ
    hitter.blockGranted = true;
    g6.me('P1').ap = 3;
    const rp = g6.action('P1', { type: 'attack', uid: hitter.uid, target: { kind: 'player' } });
    ok(rp.ok && g6.me('P2').life === 7, '攻击玩家应扣 3 点生命（等级 Ⅲ），实际 ' + g6.me('P2').life + ' ' + (rp.error || ''));
    ok(hitter.blockUsed === false && g6.unitHasBlock(hitter) === true, '攻击玩家不消耗攻击者自己的格挡');
  }

  console.log('— 格挡视图与跨区域保留：回手/牌库/再上场恢复，specView 不泄露 —');
  {
    // 断言 2a：可用格挡在视图里显示 kw.block，消耗后立即消失；视图 kw 是浅拷贝，不污染内部单位。
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_1', 0, 100);
    u.blockGranted = true;
    let hv = g.view('P1').me.field[0];
    ok(hv.kw.block === true, '持有可用格挡时视图 kw.block 应为 true');
    g.damageUnit(u, 10);
    hv = g.view('P1').me.field[0];
    ok(!hv.kw.block, '格挡消耗后视图不应再显示 kw.block');
    hv.kw.defense = 99;
    ok(!u.kw.defense, '视图 kw 应为浅拷贝，改视图不会污染引擎内部关键词');

    // 断言 2b：带格挡单位回手 → 手牌条目保留 block → 重新部署上场后格挡恢复并可再挡一次。
    const g2 = fresh();
    const v = put(g2, 'P1', 'u_yan_1', 0, 100);
    v.blockGranted = true;
    ok(g2.bounceUnit(v, false), '回手应成功');
    const hEntry = g2.me('P1').hand[g2.me('P1').hand.length - 1];
    ok(hEntry.cid === 'u_yan_1' && hEntry.block === true, '回手后手牌条目应保留 block:true');
    g2.me('P1').ap = 3;
    const rd = g2.action('P1', { type: 'deploy', hand: g2.me('P1').hand.length - 1, slot: 0 });
    ok(rd.ok, '带格挡标记的手牌应能重新部署：' + (rd.error || ''));
    const nw = g2.me('P1').field[0];
    ok(nw && nw.blockGranted === true && nw.blockUsed === false, '重新上场的新单位应恢复可用格挡');
    ok(g2.view('P1').me.field[0].kw.block === true, '重新上场后视图再次显示 kw.block');
    ok(g2.damageUnit(nw, 5) === 0 && g2.unitHasBlock(nw) === false, '重新上场后的格挡可以再挡一次');

    // 断言 2c：带格挡单位回到牌库顶时条目为 {cid, block:true}，抽到后手牌仍保留 block。
    const g3 = fresh();
    const w = put(g3, 'P1', 'u_yan_1', 0, 100);
    w.blockGranted = true;
    g3.bounceUnit(w, true);
    const top = g3.me('P1').deck[g3.me('P1').deck.length - 1];
    ok(top && typeof top === 'object' && top.cid === 'u_yan_1' && top.block === true,
      '返回牌库顶的条目应为 {cid, block:true}，实际 ' + JSON.stringify(top));
    g3.draw('P1', 1);
    const drawn = g3.me('P1').hand[g3.me('P1').hand.length - 1];
    ok(drawn && drawn.cid === 'u_yan_1' && drawn.block === true, '抽到的牌手牌条目应保留 block:true');

    // 断言 2d：观战视角清空 pending 与手牌，查看手牌类待选的 cards 快照不得泄露。
    const g4 = fresh();
    g4.me('P1').pending.push({ kind: 'viewHandBottomPick', cards: [{ cid: 'u_mad_1' }], reason: 'x' });
    const sv = g4.specView();
    ok(sv.me.hand === null && Array.isArray(sv.me.pending) && sv.me.pending.length === 0,
      '观战视角不应包含手牌，且 pending 应为空数组');
    ok(JSON.stringify(sv).indexOf('u_mad_1') < 0, '观战视图整包都不应出现待选手牌的 cid');
  }

  console.log('— 装备归属：equipAnySide 可装备敌方与装置，等级按当前口径，主人弃牌 —');
  {
    // 断言 3：临时给 u_op_1 置 kw.equipAnySide=true（模拟 onepiece-06 的「新人」数据），
    // 验证宿主范围扩到双方场上单位与装置、排除自己、目标等级按当前等级、装备按主人进弃牌区。
    const origAnySide = CARDS.u_op_1.kw.equipAnySide;
    CARDS.u_op_1.kw.equipAnySide = true;
    try {
      // 3a：装备给敌方 Ⅱ 级单位；宿主 +15/+15，装备条目记 owner 与来源 block；敌方宿主离场装备回 P1 弃牌区。
      const g = fresh();
      const foeHost = put(g, 'P2', 'u_op_2', 0); // 敌方超新星 Ⅱ 25/25
      const src = put(g, 'P1', 'u_op_1', 0);
      const r = g.action('P1', { type: 'equip', uid: src.uid, host: foeHost.uid });
      ok(r.ok, 'equipAnySide 的新人应能装备给敌方 Ⅱ 级单位：' + (r.error || ''));
      ok(foeHost.atk === 40 && foeHost.hpMax === 40,
        '敌方宿主应获得 +15/+15（25/25 → 40/40），实际 ' + foeHost.atk + '/' + foeHost.hpMax);
      ok(foeHost.equip.length === 1 && foeHost.equip[0].owner === 'P1' && foeHost.equip[0].block === false,
        '装备条目应记录主人 P1 与来源格挡标记');
      ok(g.me('P1').field[0] === null && src.dead === true, '源新人离开槽位并视为离场');
      g.killUnit(foeHost, true);
      ok(g.me('P1').discard.indexOf('u_op_1') >= 0 && g.me('P2').discard.indexOf('u_op_1') < 0,
        '敌方宿主离场时装备应回主人 P1 的弃牌区，实际 P1 弃牌区 ' + g.me('P1').discard.join(','));

      // 3b：可装备给己方装置与敌方装置；敌方装置销毁后装备回主人 P1 弃牌区。
      const g2 = fresh();
      const ownDev = g2.makeUnit('x_gqux_11', 'P1'); // 冰箱 Ⅲ 40/40 装置
      g2.me('P1').devices.push(ownDev);
      g2.recalcAll();
      const dl = put(g2, 'P1', 'u_op_1', 0);
      const rl = g2.action('P1', { type: 'equip', uid: dl.uid, host: ownDev.uid });
      ok(rl.ok, '新人应能装备给己方装置：' + (rl.error || ''));
      ok(ownDev.atk === 55 && ownDev.hpMax === 55,
        '己方装置宿主应 +15/+15（40/40 → 55/55），实际 ' + ownDev.atk + '/' + ownDev.hpMax);
      const foeDev = g2.makeUnit('x_gqux_11', 'P2');
      g2.me('P2').devices.push(foeDev);
      g2.recalcAll();
      const dr = put(g2, 'P1', 'u_op_1', 1);
      const rr = g2.action('P1', { type: 'equip', uid: dr.uid, host: foeDev.uid });
      ok(rr.ok, '新人应能装备给敌方装置：' + (rr.error || ''));
      ok(foeDev.atk === 55 && foeDev.hpMax === 55,
        '敌方装置宿主应 +15/+15，实际 ' + foeDev.atk + '/' + foeDev.hpMax);
      g2.destroyDevice(foeDev);
      ok(g2.me('P1').discard.indexOf('u_op_1') >= 0, '敌方装置销毁后装备应由主人 P1 收进弃牌区');

      // 3c：目标等级按当前等级——印刷 Ⅰ 被 buff 到 Ⅱ 可被装备，印刷 Ⅱ 被降到 Ⅰ 不可被装备。
      const g3 = fresh();
      const lowUnit = put(g3, 'P1', 'u_yan_1', 1); // 印刷 Ⅰ
      g3.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 2 }, { chosenUnit: lowUnit });
      ok(lowUnit.level === 2, '焰苗当前等级应被改成 Ⅱ，实际 ' + lowUnit.level);
      const s1 = put(g3, 'P1', 'u_op_1', 0);
      const r1 = g3.action('P1', { type: 'equip', uid: s1.uid, host: lowUnit.uid });
      ok(r1.ok, '当前等级 Ⅱ 的印刷 Ⅰ 级单位应可被装备：' + (r1.error || ''));
      ok(lowUnit.atk === 20 && lowUnit.equip.length === 1, '被装备的焰苗应为 5+15=20，实际 ' + lowUnit.atk);
      const g4 = fresh();
      const highUnit = put(g4, 'P1', 'u_op_2', 1); // 印刷 Ⅱ
      g4.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 1 }, { chosenUnit: highUnit });
      ok(highUnit.level === 1, '超新星当前等级应被改成 Ⅰ，实际 ' + highUnit.level);
      const s2 = put(g4, 'P1', 'u_op_1', 0);
      const r2 = g4.action('P1', { type: 'equip', uid: s2.uid, host: highUnit.uid });
      ok(!r2.ok, '当前等级 Ⅰ 的印刷 Ⅱ 级单位不应可被装备');
      const f4 = g4.me('P1').field;
      ok(f4[0] && f4[0].cardId === 'u_op_1' && !f4[0].dead && f4[1] && f4[1].equip.length === 0,
        '失败的装备不改变场上状态');

      // 3d：同一宿主叠 2 张新人 +30/+30。
      const g5 = fresh();
      const host5 = put(g5, 'P1', 'u_op_2', 0); // 统一 25/25
      const a1 = put(g5, 'P1', 'u_op_1', 1);
      const a2 = put(g5, 'P1', 'u_op_1', 2);
      ok(g5.action('P1', { type: 'equip', uid: a1.uid, host: host5.uid }).ok, '第一张新人应能装备');
      ok(g5.action('P1', { type: 'equip', uid: a2.uid, host: host5.uid }).ok, '第二张新人应能装备');
      ok(host5.equip.length === 2 && host5.atk === 55 && host5.hpMax === 55,
        '同一宿主叠 2 张新人应 +30/+30（25/25 → 55/55），实际 ' + host5.atk + '/' + host5.hpMax);

      // 3e：LB 黄毛没有 equipAnySide，仍只能装备给己方单位（即使系统里有人带 equipAnySide）。
      const g6 = fresh();
      const foeHost6 = put(g6, 'P2', 'u_op_3', 0); // 敌方 Ⅲ 50/50
      const lb = put(g6, 'P1', 'x_littlebusters_2', 0); // 黄毛 Ⅱ
      const r6 = g6.action('P1', { type: 'equip', uid: lb.uid, host: foeHost6.uid });
      ok(!r6.ok, 'LB 黄毛仍只能装备给己方单位');
      const f6 = g6.me('P1').field;
      const foeF6 = g6.foe('P1').field.filter(Boolean)[0];
      ok(f6[0] && f6[0].cardId === 'x_littlebusters_2' && !f6[0].dead && foeF6 && foeF6.equip.length === 0,
        '黄毛装备敌方失败的调用不改变场上状态');

      // 3f：无合法宿主 / 不存在的宿主 / 装备给自己都失败且状态不变。
      const g7 = fresh();
      const only = put(g7, 'P1', 'u_op_1', 0);
      const weak = put(g7, 'P1', 'u_yan_1', 1, 100); // Ⅰ 级，不满足 ≥Ⅱ
      ok(!g7.action('P1', { type: 'equip', uid: only.uid, host: weak.uid }).ok, '等级不足的宿主应失败');
      ok(!g7.action('P1', { type: 'equip', uid: only.uid, host: 'u_not_exist' }).ok, '不存在的宿主应失败');
      ok(!g7.action('P1', { type: 'equip', uid: only.uid, host: only.uid }).ok, '不能把单位装备给自己');
      const f7 = g7.me('P1').field;
      ok(f7[0] && f7[0].cardId === 'u_op_1' && !f7[0].dead && f7[1] && f7[1].equip.length === 0,
        '失败装备后场上状态不变（新人仍在场、无装备）');

      // 3g：带 blockGranted 的新人作装备源，装备条目 block:true；宿主离场后该装备进主人弃牌区并保留 block 条目。
      const g8 = fresh();
      const blkSrc = put(g8, 'P1', 'u_op_1', 0);
      blkSrc.blockGranted = true;
      const host8 = put(g8, 'P1', 'u_op_2', 1); // Ⅱ 25/25
      const r8 = g8.action('P1', { type: 'equip', uid: blkSrc.uid, host: host8.uid });
      ok(r8.ok, '带格挡新人应能装备给己方 Ⅱ 级单位：' + (r8.error || ''));
      ok(host8.equip.length === 1 && host8.equip[0].block === true && host8.equip[0].owner === 'P1',
        '装备条目应记录来源格挡 block:true 与主人 P1');
      ok(host8.atk === 40 && host8.hpMax === 40, '宿主应 25/25 → 40/40，实际 ' + host8.atk + '/' + host8.hpMax);
      g8.killUnit(host8, true);
      const d8 = g8.me('P1').discard[g8.me('P1').discard.length - 1];
      ok(d8 && typeof d8 === 'object' && d8.cid === 'u_op_1' && d8.block === true,
        '宿主离场后该装备进主人弃牌区且保留 {cid:"u_op_1", block:true}，实际 ' + JSON.stringify(d8));

      // 3h：装置身上挂着的带格挡新人，在装置作为装备离场（doAttach）时回主人弃牌区并保留 block；
      // 装置本体成为宿主装备，宿主获得装置攻血。
      const g9 = fresh();
      const dev9 = g9.makeUnit('x_gqux_12', 'P1'); // GQuX Ⅴ 60/60 可 attach 的装置
      g9.me('P1').devices.push(dev9);
      g9.recalcAll();
      const nb9 = put(g9, 'P1', 'u_op_1', 0);
      nb9.blockGranted = true;
      const rEq9 = g9.action('P1', { type: 'equip', uid: nb9.uid, host: dev9.uid });
      ok(rEq9.ok, '带格挡新人应能装备给装置：' + (rEq9.error || ''));
      ok(dev9.atk === 75 && dev9.hpMax === 75, '装置装备新人后应为 60+15=75，实际 ' + dev9.atk + '/' + dev9.hpMax);
      const host9 = put(g9, 'P1', 'u_yan_1', 1, 100);
      const atk9 = host9.atk;
      const hp9 = host9.hpMax;
      g9.me('P1').ap = 3;
      const rAtt9 = g9.action('P1', { type: 'attach', uid: dev9.uid, host: host9.uid });
      ok(rAtt9.ok, '挂有装备的装置应能作为装备 attach 到单位：' + (rAtt9.error || ''));
      const d9 = g9.me('P1').discard[g9.me('P1').discard.length - 1];
      ok(d9 && typeof d9 === 'object' && d9.cid === 'u_op_1' && d9.block === true,
        '装置身上的新人应回主人弃牌区并保留 {cid:"u_op_1", block:true}，实际 ' + JSON.stringify(d9));
      ok(host9.equip.length === 1 && host9.equip[0].cid === 'x_gqux_12', '装置本体应成为宿主装备');
      ok(host9.atk === atk9 + 75 && host9.hpMax === hp9 + 75,
        '宿主应获得装置攻血 +75/+75，实际 ' + host9.atk + '/' + host9.hpMax);
    } finally {
      if (origAnySide === undefined) delete CARDS.u_op_1.kw.equipAnySide;
      else CARDS.u_op_1.kw.equipAnySide = origAnySide;
    }
  }

  console.log('— 升变继承：只有带 inheritEquipOnUpgrade 描述的材料才继承装备 —');
  {
    // 断言 4a：普通材料（沙耶香 Ⅱ，无继承描述）升变为王下七武海 Ⅲ 时，材料装备进主人弃牌区、新单位不继承。
    const g = fresh();
    const mat = put(g, 'P1', 'u_mad_2', 0); // 沙耶香 Ⅱ 20/30
    mat.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P1' }];
    g.recalcAll();
    const i1 = giveHand(g, 'P1', 'u_op_3'); // 王下七武海 Ⅲ 50/50（配方 Ⅱ×1）
    const r = g.action('P1', { type: 'upgrade', hand: i1, materials: [mat.uid] });
    ok(r.ok, '普通材料应能升变：' + (r.error || ''));
    const nw = g.me('P1').field.find((u) => u && u.cardId === 'u_op_3');
    ok(nw && nw.equip.length === 0 && nw.atk === 50 && nw.hpMax === 50,
      '无继承描述的材料升变后新单位不继承装备（50/50、装备 0 件），实际 ' +
      (nw ? nw.atk + '/' + nw.hpMax + ' 装备' + nw.equip.length : '无'));
    ok(g.me('P1').discard.indexOf('u_op_1') >= 0, '材料原有装备应进弃牌区');

    // 断言 4b：临时给超新星 u_op_2 置 inheritEquipOnUpgrade=true，它作材料升变时装备并入新单位。
    const hadFlag = CARDS.u_op_2.inheritEquipOnUpgrade;
    CARDS.u_op_2.inheritEquipOnUpgrade = true;
    try {
      const g2 = fresh();
      const mat2 = put(g2, 'P1', 'u_op_2', 0); // 超新星 Ⅱ 25/25
      mat2.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P1' }];
      g2.recalcAll();
      const i2 = giveHand(g2, 'P1', 'u_op_3'); // Ⅲ 50/50
      const r2 = g2.action('P1', { type: 'upgrade', hand: i2, materials: [mat2.uid] });
      ok(r2.ok, '带继承标记的超新星应能升变：' + (r2.error || ''));
      const nw2 = g2.me('P1').field.find((u) => u && u.cardId === 'u_op_3');
      ok(nw2 && nw2.equip.length === 1 && nw2.atk === 65 && nw2.hpMax === 65,
        '带 inheritEquipOnUpgrade 的材料装备应并入新单位（50/50 → 65/65），实际 ' +
        (nw2 ? nw2.atk + '/' + nw2.hpMax + ' 装备' + nw2.equip.length : '无'));
      ok(g2.me('P1').discard.indexOf('u_op_1') < 0, '被继承的装备不应进弃牌区');
    } finally {
      if (hadFlag === undefined) delete CARDS.u_op_2.inheritEquipOnUpgrade;
      else CARDS.u_op_2.inheritEquipOnUpgrade = hadFlag;
    }

    // 断言 4c：新上场的单位是超新星（材料焰苗 Ⅰ 带装备 → 升变超新星 Ⅱ）时不继承材料装备。
    const g3 = fresh();
    const m3 = put(g3, 'P1', 'u_yan_1', 0); // 焰苗 Ⅰ 5/5
    m3.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P1' }];
    g3.recalcAll();
    const i3 = giveHand(g3, 'P1', 'u_op_2'); // 超新星 Ⅱ 25/25（配方 Ⅰ×1）
    const r3 = g3.action('P1', { type: 'upgrade', hand: i3, materials: [m3.uid] });
    ok(r3.ok, 'Ⅰ 级材料应能升变超新星：' + (r3.error || ''));
    const nw3 = g3.me('P1').field.find((u) => u && u.cardId === 'u_op_2');
    ok(nw3 && nw3.equip.length === 0 && nw3.atk === 25 && nw3.hpMax === 25,
      '新上场的是超新星时不继承材料装备（25/25），实际 ' +
      (nw3 ? nw3.atk + '/' + nw3.hpMax + ' 装备' + nw3.equip.length : '无'));
    ok(g3.me('P1').discard.indexOf('u_op_1') >= 0, '材料装备应进弃牌区');

    // 断言 4d：doAttach（装置装备到单位）的装备条目带主人 pid 与来源装置的 block 标记。
    const g4 = fresh();
    const host4 = put(g4, 'P1', 'u_yan_1', 0, 100);
    const dev4 = g4.makeUnit('x_gqux_12', 'P1'); // GQuX Ⅴ 60/60，可 attach 的装置
    dev4.blockGranted = true;
    g4.me('P1').devices.push(dev4);
    g4.recalcAll();
    g4.me('P1').ap = 3;
    const r4 = g4.action('P1', { type: 'attach', uid: dev4.uid, host: host4.uid });
    ok(r4.ok, '装置应能装备到己方单位：' + (r4.error || ''));
    const eq4 = host4.equip[0];
    ok(eq4 && eq4.owner === 'P1' && eq4.block === true, '装置装备条目应带 owner 与来源装置的 block 标记');
  }

  console.log('— 升变目标牌不参与材料弃牌：唯一合法牌是目标牌时也不被弃 —');
  {
    // 断言 5：杏子（u_mad_3）作材料、手牌唯一合法的Ⅱ级牌就是升变目标（u_mad_4）。
    // 旧实现会走「合法牌只有 1 张」分支自动弃掉目标牌，随后目标又上场，同一张牌既在场又在弃牌区；
    // 现在目标牌在构造合法候选时就被排除：升变成功、目标只在场上、不在弃牌区、手牌 0 张（交互与非交互都验证）。
    [false, true].forEach((interactive) => {
      const g = fresh({ interactive });
      const mat = put(g, 'P1', 'u_mad_3', 0); // 杏子 Ⅱ 作材料（升变时弃 1 张Ⅱ级以上单位）
      g.me('P1').hand = [{ cid: 'u_mad_4', uses: 0 }]; // 唯一手牌就是升变目标（Ⅲ 巴麻美）
      g.me('P1').ap = 3;
      const r = g.action('P1', { type: 'upgrade', hand: 0, slot: 0, materials: [mat.uid] });
      ok(r.ok, '交互=' + interactive + '：唯一合法牌是目标牌时升变应成功：' + (r.error || ''));
      const f = g.me('P1').field;
      ok(f[0] && f[0].cardId === 'u_mad_4', '交互=' + interactive + '：升变目标应落在原材料槽');
      const disc = g.me('P1').discard;
      ok(disc.every((e) => (e && typeof e === 'object' ? e.cid : e) !== 'u_mad_4'),
        '交互=' + interactive + '：升变目标不应出现在弃牌区，实际 ' + JSON.stringify(disc));
      ok(g.me('P1').hand.length === 0, '交互=' + interactive + '：目标牌已用掉，手牌应为 0 张，实际 ' + g.me('P1').hand.length);
    });
  }

  console.log('— ops 区域条目保标记与装备归属 —');
  {
    const isBlk = (arr, cid) => arr.some((x) => x && typeof x === 'object' && x.cid === cid && x.block === true);
    const g = fresh(); g.me('P1').hand = [];
    g.me('P1').discard = [{ cid: 'x_gqux_11', block: true }]; g.me('P1').grave = [{ cid: 'u_yan_1', block: true }];
    g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0, block: true }];
    g.applyEffect('P1', null, { op: 'recallDevice', cid: 'x_gqux_11', value: 1 }, {});
    g.applyEffect('P1', null, { op: 'recallNamed', cids: ['u_yan_1'], value: 1 }, {});
    g.applyEffect('P1', null, { op: 'bounceEnemyHand' }, {});
    ok(g.me('P1').hand[0] && g.me('P1').hand[0].block === true && g.me('P1').hand[1] && g.me('P1').hand[1].block === true, 'recallDevice / recallNamed 召回对象条目应保留 block');
    const top5 = g.me('P2').deck[g.me('P2').deck.length - 1];
    ok(!!top5 && typeof top5 === 'object' && top5.cid === 'u_yan_1' && top5.block === true,
      'bounceEnemyHand 放牌库顶应保留 block，实际 ' + JSON.stringify(top5));
    const g2 = fresh(); const host = put(g2, 'P1', 'u_mad_6', 0);
    g2.me('P1').grave = [{ cid: 'u_yan_1', block: true }];
    g2.applyEffect('P1', null, { op: 'equipFromGrave', value: 1, target: 'chosen' }, { chosenUnit: host });
    ok(host.equip[0] && host.equip[0].cid === 'u_yan_1' && host.equip[0].owner === 'P1' && host.equip[0].block === true, 'equipFromGrave 装备条目应带 owner 与 block，实际 ' + JSON.stringify(host.equip[0]));
    const g3 = fresh(); const src = put(g3, 'P1', 'x_gqux_4', 0); const foePick = put(g3, 'P2', 'u_op_2', 0);
    foePick.blockGranted = true;
    g3.applyEffect('P1', src, { op: 'equipStats', any: true }, {});
    ok(src.equip[0] && src.equip[0].owner === 'P2' && src.equip[0].block === true, 'equipStats 装备条目应记录来源主人与 block，实际 ' + JSON.stringify(src.equip[0]));
    g3.killUnit(src, true);
    ok(isBlk(g3.me('P2').discard, 'u_op_2'), '装备离场应按 owner 进 P2 弃牌区并保留 block');
  }
};
