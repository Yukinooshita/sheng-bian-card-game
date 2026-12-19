'use strict';

/**
 * 规则断言（七）：通用判定统一——装置算在场单位、唯一判定含装置且忽略其它隐匿单位、隐匿与装置
 *
 * 对应 spec.md 六·1~3（bocchi-01）。
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand } = t;

  // 把一台装置直接放进指定玩家的装置区（不走部署流程，只验证判定口径）
  function putDevice(g, pid, cid) {
    const d = g.makeUnit(cid, pid);
    d.sick = false;
    g.me(pid).devices.push(d);
    g.recalcAll();
    return d;
  }

  console.log('— 断言 1：条件含装置（星歌 / 长颈鹿） —');
  {
    // 己方场上有当前等级 ≥Ⅳ 的装置时，星歌部署应抽 2 张（先抽 1，再按 hasLevelAtLeast:4 抽 1）。
    // 抽牌数用牌库长度差直接衡量，能证明条件 hasLevelAtLeast 把装置算进了己方在场单位。
    const g = fresh();
    const dev = putDevice(g, 'P1', 'x_gqux_8'); // 红彗星 Ⅳ 装置
    ok(dev.level === 4, '测试装置应为 Ⅳ 级，实际 ' + dev.level);
    g.me('P1').ap = 3;
    const hi = giveHand(g, 'P1', 'u_boc_1');
    const deckBefore = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'deploy', hand: hi, slot: 0 });
    ok(r.ok, '星歌应能部署：' + (r.error || ''));
    ok(deckBefore - g.me('P1').deck.length === 2,
      '己方有 Ⅳ 级装置时星歌部署应抽 2 张，实际抽 ' + (deckBefore - g.me('P1').deck.length) + ' 张');
  }
  {
    // 对照：己方没有装置、也没有其它 ≥Ⅳ 单位时，星歌只抽 1 张。
    const g = fresh();
    g.me('P1').ap = 3;
    const hi = giveHand(g, 'P1', 'u_boc_1');
    const deckBefore = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'deploy', hand: hi, slot: 0 });
    ok(r.ok, '星歌应能部署：' + (r.error || ''));
    ok(deckBefore - g.me('P1').deck.length === 1,
      '己方无 Ⅳ 级单位时星歌部署只抽 1 张，实际抽 ' + (deckBefore - g.me('P1').deck.length) + ' 张');
  }
  {
    // 只有敌方 Ⅳ 级装置时不应满足己方 hasLevelAtLeast:4，星歌仍只抽 1 张。
    const g = fresh();
    putDevice(g, 'P2', 'x_gqux_8'); // 敌方 Ⅳ 装置
    g.me('P1').ap = 3;
    const hi = giveHand(g, 'P1', 'u_boc_1');
    const deckBefore = g.me('P1').deck.length;
    const r = g.action('P1', { type: 'deploy', hand: hi, slot: 0 });
    ok(r.ok, '星歌应能部署：' + (r.error || ''));
    ok(deckBefore - g.me('P1').deck.length === 1,
      '只有敌方 Ⅳ 级装置时星歌仍只抽 1 张，实际抽 ' + (deckBefore - g.me('P1').deck.length) + ' 张');
  }
  {
    // 旧卡长颈鹿（x_revuestar_1）：己方 Ⅳ 级装置满足 hasLevelAtLeast:4，部署 +1 行动点。
    // 部署花 1 点、获得 1 点，所以行动点不变；对照没有装置时会少 1 点，证明装置计入条件。
    const g = fresh();
    putDevice(g, 'P1', 'x_gqux_8');
    g.me('P1').ap = 3;
    const hi = giveHand(g, 'P1', 'x_revuestar_1');
    const r = g.action('P1', { type: 'deploy', hand: hi, slot: 0 });
    ok(r.ok, '长颈鹿应能部署：' + (r.error || ''));
    ok(g.me('P1').ap === 3,
      '己方 Ⅳ 级装置在场时长颈鹿部署应 +1 行动点（3 → 2 → 3），实际剩 ' + g.me('P1').ap);

    const g2 = fresh();
    g2.me('P1').ap = 3;
    const hi2 = giveHand(g2, 'P1', 'x_revuestar_1');
    giveHand(g2, 'P1', 'u_yan_1'); // 保证弃牌路径有牌可弃
    const r2 = g2.action('P1', { type: 'deploy', hand: hi2, slot: 0 });
    ok(r2.ok, '长颈鹿应能部署：' + (r2.error || ''));
    ok(g2.me('P1').ap === 2,
      '没有 Ⅳ 级单位时长颈鹿不获得行动点（只扣部署 1 点），实际剩 ' + g2.me('P1').ap);
  }

  console.log('— 断言 2：唯一判定含装置且忽略其它隐匿单位（山田凉 / 高松灯） —');
  {
    // 山田凉 + 己方装置：装置算其它在场单位，山田凉失去 selfIfSole 的 +15/+15。
    const g = fresh();
    const b = put(g, 'P1', 'u_boc_2', 0);
    ok(b.atk === 30 && b.hpMax === 40, '单独在场时山田凉应为 30/40，实际 ' + b.atk + '/' + b.hpMax);
    putDevice(g, 'P1', 'x_gqux_11'); // 冰箱 Ⅲ 装置（非隐匿）
    ok(b.atk === 15 && b.hpMax === 25,
      '己方有装置时山田凉不再是唯一单位，应回到 15/25，实际 ' + b.atk + '/' + b.hpMax);

    // 己方有装置时不能走 directDeployIfSole 直接部署（且被拒绝不扣行动点）。
    const g2 = fresh();
    putDevice(g2, 'P1', 'x_gqux_11');
    g2.me('P1').ap = 5;
    const hi2 = giveHand(g2, 'P1', 'u_boc_2');
    const r2 = g2.action('P1', { type: 'deploy', hand: hi2, slot: 0 });
    ok(!r2.ok, '己方有装置时山田凉不能直接部署');
    ok(g2.me('P1').ap === 5, '被拒绝的直接部署不扣行动点，实际剩 ' + g2.me('P1').ap);

    // 山田凉 + 带隐匿的己方单位：其它隐匿单位不计入唯一判定，山田凉仍是 30/40 且可从手牌直接部署。
    const g3 = fresh();
    put(g3, 'P1', 'u_ying_1', 0); // 影刺 Ⅰ 隐匿
    g3.me('P1').ap = 5;
    const hi3 = giveHand(g3, 'P1', 'u_boc_2');
    const r3 = g3.action('P1', { type: 'deploy', hand: hi3, slot: 1 });
    ok(r3.ok, '己方只有隐匿单位时山田凉仍视为唯一，应能直接部署：' + (r3.error || ''));
    ok(g3.me('P1').ap === 4, '直接部署应消耗 1 点行动点，实际剩 ' + g3.me('P1').ap);
    const b3 = g3.me('P1').field[1];
    ok(b3 && b3.cardId === 'u_boc_2' && b3.atk === 30 && b3.hpMax === 40,
      '与隐匿单位同场时山田凉仍为唯一，应 30/40，实际 ' +
      (b3 ? b3.atk + '/' + b3.hpMax : '无'));
  }
  {
    // 高松灯（x_mayfly_5）：部署时若是唯一己方单位获得 2 点行动点，否则走「否则」分支 +20/+20。
    // 己方有装置时（装置算在场单位）不走唯一分支，不获得 2 点行动点。
    const g = fresh();
    putDevice(g, 'P1', 'x_gqux_11'); // 己方非隐匿装置
    const mat = put(g, 'P1', 'u_boc_5', 0); // 虹夏 Ⅳ 作为 Ⅴ 级升变材料
    g.me('P1').ap = 5;
    const hi = giveHand(g, 'P1', 'x_mayfly_5');
    const r = g.action('P1', { type: 'upgrade', hand: hi, materials: [mat.uid] });
    ok(r.ok, '高松灯应能由 Ⅳ 级升变：' + (r.error || ''));
    ok(g.me('P1').ap === 5,
      '己方有装置时高松灯不视为唯一，不应获得 2 点行动点，实际剩 ' + g.me('P1').ap);
    const tog = g.me('P1').field[0];
    ok(tog && tog.cardId === 'x_mayfly_5' && tog.atk === 70 && tog.hpMax === 70,
      '高松灯应走 otherwise 分支（己方全体 +20/+20 → 70/70），实际 ' +
      (tog ? tog.cardId + ' ' + tog.atk + '/' + tog.hpMax : '无'));

    // 无装置且无其它非隐匿单位时走唯一分支：获得 2 点行动点、不加攻血。
    const g2 = fresh();
    const mat2 = put(g2, 'P1', 'u_boc_5', 0);
    g2.me('P1').ap = 5;
    const hi2 = giveHand(g2, 'P1', 'x_mayfly_5');
    const r2 = g2.action('P1', { type: 'upgrade', hand: hi2, materials: [mat2.uid] });
    ok(r2.ok, '高松灯应能由 Ⅳ 级升变：' + (r2.error || ''));
    ok(g2.me('P1').ap === 7,
      '无装置且无其它非隐匿单位时高松灯视为唯一，应获得 2 点行动点（5 → 7），实际剩 ' + g2.me('P1').ap);
    const tog2 = g2.me('P1').field[0];
    ok(tog2 && tog2.cardId === 'x_mayfly_5' && tog2.atk === 50 && tog2.hpMax === 50,
      '唯一分支不应触发 +20/+20，高松灯应为 50/50，实际 ' +
      (tog2 ? tog2.atk + '/' + tog2.hpMax : '无'));

    // 己方只有隐匿单位时，隐匿单位不计入唯一判定，高松灯仍走唯一分支。
    const g3 = fresh();
    put(g3, 'P1', 'u_ying_1', 0); // 影刺 Ⅰ 隐匿
    const mat3 = put(g3, 'P1', 'u_boc_5', 1);
    g3.me('P1').ap = 5;
    const hi3 = giveHand(g3, 'P1', 'x_mayfly_5');
    const r3 = g3.action('P1', { type: 'upgrade', hand: hi3, materials: [mat3.uid] });
    ok(r3.ok, '高松灯应能由 Ⅳ 级升变：' + (r3.error || ''));
    ok(g3.me('P1').ap === 7,
      '己方只有隐匿单位时高松灯仍视为唯一，应获得 2 点行动点，实际剩 ' + g3.me('P1').ap);
  }

  console.log('— 断言 3：隐匿与装置（targetable） —');
  {
    // P2 有带隐匿的单位 + P2 非隐匿装置时：装置算己方场上单位，隐匿单位 targetable 为假。
    // 移除装置后没有其它非隐匿同伴，targetable 变为真。证明 targetable 检查的是 field + devices。
    const g = fresh();
    const stealth = put(g, 'P2', 'u_ying_1', 0); // 影刺 Ⅰ 隐匿
    putDevice(g, 'P2', 'x_gqux_11'); // P2 非隐匿装置
    ok(g.targetable('P1', stealth) === false,
      'P2 隐匿单位 + P2 非隐匿装置时 targetable 应为假');
    g.me('P2').devices = [];
    g.recalcAll();
    ok(g.targetable('P1', stealth) === true,
      '移除 P2 装置后隐匿单位没有其它非隐匿同伴，targetable 应为真');
  }

  console.log('— 断言 3 补充：光环给装置的关键词在条件失效后被撤销（平泽唯） —');
  {
    // 平泽唯（x_keion_7）光环：己方场上当前等级 ≥Ⅲ 的单位不少于 3 张时，己方全体（allAlly，含装置）
    // 不受敌方指令影响（commandImmune）。装置是光环目标，光环条件失效后 recalcAll 必须先撤销它身上的
    // immuneCmd，否则装置会永久免疫敌方指令。用Ⅰ级装置（不计入 ≥Ⅲ 张数）保证条件只由两张其它单位决定。
    const g = fresh();
    put(g, 'P1', 'x_keion_7', 0); // 平泽唯 Ⅴ
    const u1 = put(g, 'P1', 'x_keion_4', 1); // 紬 Ⅲ
    const u2 = put(g, 'P1', 'x_keion_5', 2); // 律 Ⅳ
    const dev = putDevice(g, 'P1', 'x_blacksouls2_7'); // 怀表 Ⅰ 装置（不满足 ≥Ⅲ）
    ok(dev.kw.immuneCmd === true && dev._auraImmuneCmd === true,
      '满足 ≥Ⅲ 张数 3 时，己方装置作为 allAlly 目标应获得光环 immuneCmd');
    ok(g.isCommandImmune('P2', dev, { command: true }) === true,
      '光环生效期间装置应免疫敌方指令');
    g.killUnit(u1, true);
    g.killUnit(u2, true);
    g.recalcAll();
    ok(!dev.kw.immuneCmd && !dev._auraImmuneCmd,
      '光环条件失效并 recalcAll 后，装置的光环 immuneCmd 应被撤销，实际 kw.immuneCmd=' + dev.kw.immuneCmd);
    ok(g.isCommandImmune('P2', dev, { command: true }) === false,
      '撤销后装置不再免疫敌方指令');
  }
  console.log('— 断言 12 补充：完全压制的全局最高等级判定含装置（下北泽的暑假） —');
  {
    // 双方合并后的当前最高等级由装置给出（己方 Ⅳ 装置 vs 双方 Ⅲ/Ⅰ 单位），只完全压制该装置 2 层。
    // 若装置没被算进在场单位，全局最高会变成 Ⅲ，喜多会被压制、装置反而没事。
    const g = fresh();
    const dev = putDevice(g, 'P1', 'x_gqux_8'); // 红彗星 Ⅳ 装置
    const ownLow = put(g, 'P1', 'u_yan_1', 0);  // Ⅰ
    const foeMid = put(g, 'P2', 'u_boc_4', 0);  // 喜多郁代 Ⅲ
    g.me('P1').ap = 5;
    g.me('P1').hand = [];
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_boc_3') });
    ok(r.ok && dev.level === 4 && g.me('P1').devices[0].suppress === 2,
      '装置作为全局当前最高等级时应被完全压制 2 层，实际 ' +
      (g.me('P1').devices[0] || {}).suppress + '：' + (r.error || ''));
    ok(ownLow.suppress === 0 && foeMid.suppress === 0,
      '低于最高等级的双方单位不被压制，实际 ' + ownLow.suppress + '/' + foeMid.suppress);
  }

  console.log('— 断言 3 补充：压制目标池按通用隐匿判定排除（非交互随机同一池） —');
  {
    // P2 有非隐匿友军时隐匿单位不可选，随机池里也不该出现它。
    // 池顺序为 P1 在场 → P1 装置 → P2 在场；若隐匿没被排除，下标 1 会落在隐匿单位上。
    const g = fresh();
    put(g, 'P2', 'u_ying_1', 0); // 影刺 Ⅰ 隐匿
    put(g, 'P2', 'u_yan_1', 1);  // 焰苗 Ⅰ 非隐匿
    const mat = put(g, 'P1', 'u_boc_4', 0); // 喜多 Ⅲ 作为虹夏的升变材料
    const seq = [1, 1];
    const orig = g.rng.int.bind(g.rng);
    g.rng.int = (n) => {
      const v = seq.length ? seq.shift() : orig(n);
      return Math.min(Math.max(0, v), Math.max(0, n - 1));
    };
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_5'), materials: [mat.uid] });
    g.rng.int = orig;
    ok(r.ok && g.me('P2').field[0].suppress === 0,
      '非交互随机不应选到不可选的隐匿单位，实际隐匿单位压制 ' + g.me('P2').field[0].suppress + ' 层');
    ok(g.me('P2').field[1].suppress === 2 && g.me('P1').field[0].suppress === 0,
      '下标 1 应落在 P2 的非隐匿单位（两次都选它叠 2 层），实际 ' +
      g.me('P2').field[1].suppress + ' / 虹夏 ' + g.me('P1').field[0].suppress);
  }
};
