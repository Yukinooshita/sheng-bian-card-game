'use strict';
/**
 * 规则断言（五）：通用规则——阈值按当前等级、995 上限、光环含装置与叠层
 */
module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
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
};
