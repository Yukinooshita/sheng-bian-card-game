'use strict';

/** 黑岩射手专属机制断言（第 04 卡起追加） */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;

  console.log('— 黑岩：装备 levelBonus 累加到当前等级 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_4', 0); // Ⅳ
    const lv0 = u.level;
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === lv0 + 1, '装备 levelBonus 1 应使当前等级 +1，实际 ' + u.level);
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === lv0 + 2, '两张 levelBonus 1 应累加到 +2，实际 ' + u.level);
    u.equip = u.equip.slice(0, 1);
    g.recalcAll();
    ok(u.level === lv0 + 1, '移除一张装备后等级应回退 1，实际 ' + u.level);
    u.equip = [];
    g.recalcAll();
    ok(u.level === lv0, '移除全部装备后等级应回到原等级，实际 ' + u.level);
  }
  {
    // 等级提升到 995 封顶
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_4', 0);
    u.level = 994;
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 3, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === 995, '装备提高等级应封顶 995，实际 ' + u.level);
    u.equip = [];
    g.recalcAll();
    ok(u.level === 994, '封顶后移除装备应回到原等级 994，实际 ' + u.level);
  }
  {
    // 装置同样按 levelBonus 调整当前等级
    const g = fresh();
    const devCid = Object.keys(DB.cards).find((cid) => DB.cards[cid].type === 'unit' && DB.cards[cid].kw && DB.cards[cid].kw.device);
    ok(!!devCid, '测试需要一张装置卡');
    const dev = g.makeUnit(devCid, 'P1');
    const lv0 = dev.level;
    g.me('P1').devices.push(dev);
    g.recalcAll();
    dev.equip.push({ cid: 'u_yan_1', atk: 0, hp: 0, levelBonus: 2, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(dev.level === lv0 + 2, '装置也应累加 levelBonus，实际 ' + dev.level);
    dev.equip = [];
    g.recalcAll();
    ok(dev.level === lv0, '装置移除装备后等级应回到原等级，实际 ' + dev.level);
  }
  {
    // 带 level 元数据但无 levelBonus 的装备（GQuX equipStats 类）不改变宿主等级
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_4', 0);
    const lv0 = u.level;
    u.equip.push({ cid: 'u_yan_1', atk: 10, hp: 10, level: 5, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === lv0, '带 level 元数据但无 levelBonus 的装备不应改变宿主等级，实际 ' + u.level);
  }
  {
    // buff 设为指定等级时装备等级仍在其上叠加；移除装备再 recalcAll 不出错
    const g = fresh();
    const u = put(g, 'P1', 'u_yan_2', 0); // Ⅰ 级
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    g.applyEffect('P1', u, { op: 'buff', level: 3, target: 'self' }, {});
    ok(u.level === 4, 'buff 设为 Ⅲ 时装备 +1 应叠成 Ⅳ，实际 ' + u.level);
    u.equip = [];
    g.recalcAll();
    ok(u.level === 3, '移除装备后应从 Ⅳ 回到 buff 设定的 Ⅲ，实际 ' + u.level);

    // buff 设到封顶等级时，移除装备后仍保持 buff 设定的等级
    const g2 = fresh();
    const u2 = put(g2, 'P1', 'u_yan_2', 0);
    u2.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g2.recalcAll();
    g2.applyEffect('P1', u2, { op: 'buff', level: 995, target: 'self' }, {});
    ok(u2.level === 995, 'buff 设为 995 且有装备 +1 时应封顶 995，实际 ' + u2.level);
    u2.equip = [];
    g2.recalcAll();
    ok(u2.level === 995, '移除装备后应保持 buff 设定的 995，实际 ' + u2.level);
  }
  {
    // 带装备等级的单位离场后，新单位重新按卡面等级计算
    const g = fresh();
    const u = put(g, 'P1', 'x_blackrock_4', 0);
    u.equip.push({ cid: 'u_yan_1', atk: 5, hp: 0, levelBonus: 1, perm: true, owner: 'P1' });
    g.recalcAll();
    ok(u.level === 5, '装备后宿主当前等级应为 Ⅴ，实际 ' + u.level);
    g.killUnit(u, true);
    const fresh2 = g.makeUnit('x_blackrock_4', 'P1');
    ok(fresh2.level === 4 && !fresh2._equipLv, '离场后新单位等级应按卡面重新计算（不继承旧装备等级）');
  }
};
