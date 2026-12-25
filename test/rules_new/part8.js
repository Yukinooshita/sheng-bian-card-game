'use strict';

/**
 * 规则断言（八）：孤独摇滚——卡面数据、逐卡效果、压制与完全压制（bocchi-02）
 * 对应 spec.md 六·4~12。
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;
  // 把装置直接放进装置区 / 精确设置血量 / 升变为虹夏 / 固定随机序列 / 清空手牌牌库
  function putDevice(g, pid, cid) { const d = g.makeUnit(cid, pid); d.sick = false; g.me(pid).devices.push(d); g.recalcAll(); return d; }
  function putHp(g, pid, cid, slot, hp) { const u = put(g, pid, cid, slot); u.baseHp = hp; u.hpMod = 0; g.recalcAll(); return u; }
  function upgradeHiro(g) {
    const mat = put(g, 'P1', 'u_boc_4', 0);
    return g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_5'), slot: 0, materials: [mat.uid] });
  }
  function forceInts(g, seq) {
    const orig = g.rng.int.bind(g.rng), q = seq.slice();
    g.rng.int = (n) => { const v = q.length ? q.shift() : orig(n); return Math.min(Math.max(0, v), Math.max(0, n - 1)); };
    return () => { g.rng.int = orig; };
  }
  function setDeck(g, pid, n) { g.me(pid).hand = []; g.me(pid).deck = Array(n || 10).fill('u_yan_1'); }

  console.log('— 断言 4：孤独摇滚 9 张卡面数据与卡组 —');
  { const expect = {
      u_boc_1: ['伊地知星歌', 1, 20, 20, 3, '部署时，抽1张牌，若己方场上存在等级不小于Ⅳ的单位，再抽1张。'],
      u_boc_2: ['山田凉', 2, 15, 25, 3, '若是唯一己方单位，+15+15，可直接部署。'],
      u_boc_3: ['广井菊里', 2, 25, 15, 3, '闪击，并眩晕自身。'],
      u_boc_4: ['喜多郁代', 3, 30, 30, 2, '迅速，耐久2。'],
      u_boc_5: ['伊地知虹夏', 4, 45, 45, 3, '部署时，压制1张单位，若其血量更低，再压制1张。'],
      u_boc_6: ['后藤一里', 5, 30, 30, 3, '若是唯一己方单位，+50+50，否则隐匿。']
    };
    Object.keys(expect).forEach((cid) => {
      const [name, level, atk, hp, dur, text] = expect[cid];
      const d = CARDS[cid];
      ok(d && d.name === name && d.level === level && d.atk === atk && d.hp === hp && d.dur === dur && d.text === text,
        cid + ' 卡面应为 ' + name + ' ' + level + '/' + atk + '-' + hp + '/' + dur + '「' + text + '」，实际 ' +
        (d ? d.name + ' ' + d.level + '/' + d.atk + '-' + d.hp + '/' + d.dur + '「' + d.text + '」' : '缺失'));
    });
    const c1 = CARDS.c_boc_1, c2 = CARDS.c_boc_2, c3 = CARDS.c_boc_3;
    ok(c1.name === '阴暗地爬行' && c1.cost === 1 && c1.target === 'unit' && c1.deviceTargets === true &&
      c1.text === '压制一张单位，抽2张牌。' && c1.effects.length === 2 &&
      c1.effects[0].op === 'suppress' && c1.effects[0].target === 'chosen' &&
      c1.effects[1].op === 'draw' && c1.effects[1].value === 2,
      '阴暗地爬行应为 1 费、target unit + deviceTargets、压制 1 层再抽 2 张');
    ok(c2.name === '贝斯笑话' && c2.cost === 0 && c2.text === 'Ⅱ级单位部署和攻击不消耗行动点，直到回合结束。',
      '贝斯笑话应保持 0 费与新卡面文字');
    ok(c3.name === '下北泽的暑假' && c3.cost === 3 &&
      c3.text === '完全压制所有等级最高的单位，下个回合开始时，获得3点行动点。所有单位视为唯一单位，直到下回合结束。',
      '下北泽的暑假应为 3 费与新卡面文字');
    const ops = (c3.effects || []).map((e) => e.op);
    ok(ops.indexOf('suppressAllHighest') >= 0 && ops.indexOf('soleAll') >= 0, '下北泽应保留 suppressAllHighest 与 soleAll');
    const nta = (c3.effects || []).find((e) => e.op === 'nextTurnAp');
    ok(nta && nta.value === 3, '下北泽 nextTurnAp 应为 3，实际 ' + (nta ? nta.value : '无'));
    const gs = CARDS.u_boc_3;
    ok(gs.kw && gs.kw.flash === true && !gs.kw.swift, '广井应为闪击（flash），不是迅速');
    ok(gs.flashSelfStun === true && !(gs.effects && gs.effects.onAttack), '广井应为顶层 flashSelfStun 且删除 onAttack 自晕');
    const bh = CARDS.u_boc_6;
    ok(!(bh.kw && bh.kw.stealth), '后藤不应有静态 kw.stealth');
    const au = bh.aura || [];
    ok(!!au.find((a) => a.scope === 'selfIfSole' && a.atk === 50 && a.hp === 50) &&
      !!au.find((a) => a.scope === 'self' && a.cond && a.cond.notSole === true && a.selfKw && a.selfKw.stealth === true),
      '后藤应有 selfIfSole +50/+50 与 notSole 条件隐匿两条光环');
    const deck = DB.decks.find((d) => d.id === 'bocchi');
    const un = deck ? deck.units.map(([cid, n]) => cid + '×' + n).join(',') : '';
    ok(deck && deck.name === '孤独摇滚 · 下北泽' && deck.desc === '唯一单位加成与压制，靠单核站场。' &&
      un === 'u_boc_1×6,u_boc_2×4,u_boc_3×4,u_boc_4×5,u_boc_5×4,u_boc_6×1' &&
      deck.commands.join(',') === 'c_boc_1,c_boc_2,c_boc_3',
      '孤独摇滚卡组构成/desc 应与原稿一致，实际 ' + un + ' / ' + (deck ? deck.commands.join(',') : '无'));
    ok(!/原型还未出卡/.test(DB.KW_DESC.device) && /装置区/.test(DB.KW_DESC.device), 'KW_DESC.device 应更新为装置一般定义');
    ok(/隐匿单位不计入/.test(DB.KW_DESC.directDeployIfSole), 'KW_DESC.directDeployIfSole 应说明其它隐匿单位不计入');
  }

  console.log('— 断言 5：伊地知星歌（先抽 1，再按己方当前 ≥Ⅳ 抽 1） —');
  function starCase(label, setup, n) {
    const g = fresh();
    if (setup) setup(g);
    g.me('P1').ap = 3; setDeck(g, 'P1');
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_boc_1'), slot: 0 });
    ok(r.ok && g.me('P1').deck.length === n, label + '（牌库应剩 ' + n + ' 张）：' + (r.error || ''));
  }
  starCase('无 Ⅳ 级己方单位时星歌部署只抽 1 张', null, 9);
  starCase('己方场上有 Ⅳ 级单位时星歌部署抽 2 张', (g) => put(g, 'P1', 'u_boc_5', 1), 8);
  starCase('仅敌方 Ⅳ 级单位时星歌只抽 1 张', (g) => put(g, 'P2', 'u_boc_5', 0), 9);
  starCase('己方 Ⅳ 级装置在场时星歌抽 2 张', (g) => putDevice(g, 'P1', 'x_gqux_8'), 8);
  { const g = fresh();
    const u = put(g, 'P1', 'u_boc_1', 0);
    u.level = 4; // 星歌自己当前等级改为 Ⅳ
    setDeck(g, 'P1');
    g.fire(u, 'onDeploy', {});
    ok(g.me('P1').deck.length === 8, '星歌自己当前等级 ≥Ⅳ 时 onDeploy 抽 2 张，实际剩 ' + g.me('P1').deck.length);
  }
  { // 第 1 张抽牌引发的场上状态变化会被第 2 张的检查看到（探针模拟抽牌效果改变场上等级）
    const g = fresh();
    const mat = put(g, 'P1', 'u_boc_4', 1); // Ⅲ 级
    g.me('P1').ap = 3; setDeck(g, 'P1');
    const hi = giveHand(g, 'P1', 'u_boc_1');
    const origDraw = g.draw.bind(g);
    let first = true;
    g.draw = function (pid, n, reason) { origDraw(pid, n, reason); if (first) { first = false; mat.level = 4; } };
    const r = g.action('P1', { type: 'deploy', hand: hi, slot: 0 });
    g.draw = origDraw;
    ok(r.ok && g.me('P1').deck.length === 8,
      '第 1 张抽牌改变了场上等级后，第 2 张应按改变后的状态判定并抽到，实际剩 ' + g.me('P1').deck.length);
  }
  { // 任意入场方式（除外返回）同样触发部署时
    const g = fresh();
    setDeck(g, 'P1');
    g.me('P1').ap = 0; // 避免回合结束按未使用行动点抽牌，干扰牌库计数
    g.returns = [{ owner: 'P1', cid: 'u_boc_1', turn: g.turn + 1 }];
    g.endTurn('P1'); g.endTurn('P2');
    ok(g.me('P1').field.some((u) => u && u.cardId === 'u_boc_1') && g.me('P1').deck.length === 7,
      '除外返回入场同样触发星歌部署时抽 1 张（再加回合开始抽 2 张），实际剩 ' + g.me('P1').deck.length);
  }

  console.log('— 断言 6：山田凉（唯一动态 +15/+15 与直出） —');
  { const g = fresh(); const b = put(g, 'P1', 'u_boc_2', 0);
    ok(b.atk === 30 && b.hpMax === 40, '唯一时山田凉应 30/40，实际 ' + b.atk + '/' + b.hpMax);
    const other = put(g, 'P1', 'u_yan_1', 1);
    ok(b.atk === 15 && b.hpMax === 25, '其它非隐匿己方单位入场后失去 +15/+15，实际 ' + b.atk + '/' + b.hpMax);
    g.killUnit(other, true);
    ok(b.atk === 30 && b.hpMax === 40, '其它单位离场后恢复唯一 30/40，实际 ' + b.atk + '/' + b.hpMax);
    b.stunned = true; g.addSuppress(b, 1, 'P2'); b.tapped = true; b.sick = true; g.recalcAll();
    ok(b.atk === 30 && b.hpMax === 40, '眩晕/压制/已行动/当回合不影响唯一加成，实际 ' + b.atk + '/' + b.hpMax); }
  { const g = fresh(); g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_boc_2'), slot: 0 });
    const u = g.me('P1').field[0];
    ok(r.ok && g.me('P1').ap === 4 && u && u.atk === 30 && u.hpMax === 40, '唯一时空场可以 1 AP 直接部署为 30/40：' + (r.error || '')); }
  { const g = fresh(); put(g, 'P1', 'u_yan_1', 0); g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_boc_2'), slot: 1 });
    ok(!r.ok && g.me('P1').ap === 5, '有其它非隐匿己方单位时禁止直出且不扣 AP'); }
  { const g = fresh(); putDevice(g, 'P1', 'x_gqux_11'); g.me('P1').ap = 5;
    const r = g.action('P1', { type: 'deploy', hand: giveHand(g, 'P1', 'u_boc_2'), slot: 0 });
    ok(!r.ok && g.me('P1').ap === 5, '有己方装置时禁止直出且不扣 AP'); }
  { const g = fresh(); g.me('P1').ap = 5;
    const mat = put(g, 'P1', 'u_yan_1', 0);
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_2'), materials: [mat.uid] });
    const u = g.me('P1').field[0];
    ok(r.ok && g.me('P1').ap === 5 && u && u.cardId === 'u_boc_2' && u.atk === 30 && u.hpMax === 40, '仍可普通 Ⅰ×1 升变到山田凉（升变后唯一 30/40）：' + (r.error || '')); }

  console.log('— 断言 7：广井菊里（闪击，部署当回合普通攻击后眩晕自身） —');
  function deployGuang(g) {
    g.me('P1').ap = 5;
    const mat = put(g, 'P1', 'u_yan_1', 0);
    const r = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_3'), materials: [mat.uid] });
    return { r, u: g.me('P1').field[0] };
  }
  { const g = fresh();
    const { r, u } = deployGuang(g);
    ok(r.ok && u && u.cardId === 'u_boc_3' && u.kw.flash && !u.kw.swift, '广井应为闪击并部署成功：' + (r.error || ''));
    const atkR = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'player' } });
    ok(atkR.ok && g.me('P2').life === 8, '闪击部署当回合可攻击玩家并造成 2 点生命伤害：' + (atkR.error || ''));
    ok(u.stunned === true && u.flashSelfStunUsed === true, '部署当回合普通攻击后应眩晕自身且标记已触发');
  }
  { const g = fresh();
    const def = putHp(g, 'P2', 'u_yan_1', 0, 200);
    def.blockGranted = true;
    g.recalcAll();
    const { u } = deployGuang(g);
    const atkR = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: def.uid } });
    ok(atkR.ok && def.hp === 200 && def.blockUsed === true, '闪击可攻击单位且格挡/0 伤也走完攻击后续：' + (atkR.error || ''));
    ok(u.stunned === true, '格挡/0 伤的攻击也应触发闪击自晕');
    g.endTurn('P1'); g.endTurn('P2');
    ok(u.stunned === false && u.sick === false, '敌方回合结束后眩晕解除且不再 sick');
    g.me('P1').ap = 5;
    const atk2 = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: def.uid } });
    ok(atk2.ok && u.stunned === false, '后续回合攻击不触发闪击自晕：' + (atk2.error || ''));
  }
  { const g = fresh();
    const def = putHp(g, 'P2', 'u_yan_1', 0, 200);
    def.kw.counter = 50;
    g.recalcAll();
    const { u } = deployGuang(g);
    const atkR = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: def.uid } });
    ok(atkR.ok && u.dead === true && u.stunned === false, '被反击致死不结算眩晕（单位已离场）：' + (atkR.error || ''));
  }
  { const g = fresh();
    const { u } = deployGuang(g);
    u.kw.immuneStun = true;
    const atkR = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'player' } });
    ok(atkR.ok && u.stunned === false && u.flashSelfStunUsed === true, '获得免疫眩晕时自晕被免疫，但仍标记本次部署已触发');
  }
  { // 同一回合只触发一次：首击自晕并记下 stunUntil；清掉眩晕后本回合再攻击一次（眩晕单位本不能攻击，
    // 这里模拟“本回合内被解除眩晕”），不得再触发、不得把到期回合改晚。
    const g = fresh(); const def = putHp(g, 'P2', 'u_yan_1', 0, 200); const { u } = deployGuang(g);
    u.maxAttacks = 2; u.attacksLeft = 2;
    g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: def.uid } });
    const until = u.stunUntil; u.stunned = false; // until 由首击写下，第二次攻击不得改动它
    const r2 = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: def.uid } });
    const hits = g.logs.filter((e) => String(e.text).indexOf('攻击后眩晕自身') >= 0).length;
    ok(r2.ok && u.flashSelfStunUsed === true && u.stunned === false && u.stunUntil === until && hits === 1 && until > 0,
      '同一回合第二次攻击不应再次触发闪击自晕（日志应 1 次、stunUntil 不变），实际日志 ' + hits + ' 次：' + (r2.error || ''));
  }
  { const g = fresh();
    const def = putHp(g, 'P2', 'u_yan_1', 0, 200);
    const { u } = deployGuang(g);
    const res = g.resolveImmediateAttack('P1', u, { kind: 'unit', uid: def.uid });
    ok(res.ok && u.stunned === false, '立即攻击（非普通 doAttack）不触发闪击自晕：' + (res.error || ''));
    g.forceAttack(u);
    ok(u.stunned === false, '额外攻击（forceAttack）不触发闪击自晕');
  }
  { const g = fresh();
    const def = putHp(g, 'P2', 'u_yan_1', 0, 200);
    const { u } = deployGuang(g);
    g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: def.uid } });
    ok(u.stunned === true, '第一次部署首次攻击应自晕');
    g.killUnit(u, true);
    g.endTurn('P1'); g.endTurn('P2');
    g.me('P1').ap = 5;
    const mat2 = put(g, 'P1', 'u_yan_1', 1);
    const r2 = g.action('P1', { type: 'upgrade', hand: giveHand(g, 'P1', 'u_boc_3'), slot: 1, materials: [mat2.uid] });
    const u2 = g.me('P1').field[1];
    ok(r2.ok && u2 && u2.cardId === 'u_boc_3' && u2.flashSelfStunUsed !== true, '新部署的实例应重置自晕标记：' + (r2.error || ''));
    const a2 = g.action('P1', { type: 'attack', uid: u2.uid, target: { kind: 'unit', uid: def.uid } });
    ok(a2.ok && u2.stunned === true, '每次部署首次攻击都应触发一次自晕：' + (a2.error || ''));
  }

  console.log('— 断言 8：喜多郁代（Ⅲ 30/30 耐久 2 迅速） —');
  { const d = CARDS.u_boc_4;
    ok(d.atk === 30 && d.hp === 30 && d.level === 3 && d.dur === 2 && d.kw && d.kw.swift && !d.effects, '喜多应为 Ⅲ 30/30 耐久 2 迅速且无额外效果');
    const g = fresh();
    const k = put(g, 'P2', 'u_boc_4', 0);
    g.endTurn('P1');
    ok(k.dur === 1 && !k.dead, '第一次回合开始耐久 2→1');
    g.endTurn('P2'); g.endTurn('P1');
    ok(k.dead === true && g.me('P2').field[0] === null && g.me('P2').discard.indexOf('u_boc_4') >= 0, '耐久掉到 0 应阵亡进入弃牌区');
  }

  console.log('— 断言 9：伊地知虹夏（双方单位与装置、血量追问、隐匿/不可压制） —');
  { const g = fresh({ interactive: true }); const own = put(g, 'P1', 'u_yan_1', 1);
    const r = upgradeHiro(g);
    ok(r.ok && g.me('P1').pending.length === 1 && g.me('P1').pending[0].kind === 'suppress', '虹夏由 Ⅲ 级升变后应挂起选择压制目标：' + (r.error || ''));
    const uid = own.uid, p1 = g.action('P1', { type: 'suppressPick', uid });
    ok(p1.ok && g.me('P1').field[1].suppress === 1 && g.me('P1').pending.length === 1, '可选择己方单位压制 1 层并因 5 血更低挂起第二次：' + (p1.error || ''));
    const p2 = g.action('P1', { type: 'suppressPick', uid });
    ok(p2.ok && g.me('P1').field[1].suppress === 2 && g.me('P1').pending.length === 0, '第二次可重复选同一张叠到 2 层且不再追问：' + (p2.error || '')); }
  { const g = fresh({ interactive: true }); const dev = putDevice(g, 'P1', 'x_gqux_12'); // 己方装置 60 血
    const r = upgradeHiro(g), pick = g.action('P1', { type: 'suppressPick', uid: dev.uid });
    ok(r.ok && pick.ok && g.me('P1').devices[0].suppress === 1 && g.me('P1').pending.length === 0, '可选择己方装置压制 1 层（60 血不低于虹夏，不挂起第二次）：' + ((pick && pick.error) || '')); }
  { const g = fresh({ interactive: true }); const e = putHp(g, 'P2', 'u_yan_1', 0, 45); // 等于虹夏 45 血
    const r = upgradeHiro(g), pick = g.action('P1', { type: 'suppressPick', uid: e.uid });
    ok(r.ok && pick.ok && g.foe('P1').field[0].suppress === 1 && g.me('P1').pending.length === 0,
      '可选择敌方单位压制 1 层（45 血等于虹夏，不挂起第二次）：' + ((pick && pick.error) || ''));
    g.endTurn('P1');
    ok(g.foe('P1').field[0].suppress === 1, 'P2 回合开始时压制仍生效');
    g.endTurn('P2');
    ok(g.foe('P1').field[0].suppress === 0, 'P2 回合结束后压制到期解除'); }
  { const g = fresh({ interactive: true }); const e = putHp(g, 'P2', 'u_yan_1', 0, 60); // 高于虹夏 45 血
    const r = upgradeHiro(g), pick = g.action('P1', { type: 'suppressPick', uid: e.uid });
    ok(r.ok && pick.ok && g.foe('P1').field[0].suppress === 1 && g.me('P1').pending.length === 0, '目标当前血量高于虹夏时不挂起第二次'); }
  { const g = fresh({ interactive: true }); const dev = putDevice(g, 'P2', 'x_gqux_12');
    const r = upgradeHiro(g), pick = g.action('P1', { type: 'suppressPick', uid: dev.uid });
    ok(r.ok && pick.ok && g.me('P2').devices[0].suppress === 1 && g.me('P1').pending.length === 0,
      '可选择敌方装置压制 1 层（60 血不低于虹夏，不追问）：' + ((pick && pick.error) || '')); }
  { // 部署中的虹夏不在场：己方没有其它非隐匿单位时，己方隐匿单位仍然可选
    const g = fresh({ interactive: true }); const st = put(g, 'P1', 'u_ying_1', 1);
    const r = upgradeHiro(g);
    ok(r.ok && g.me('P1').pending.length === 1, '部署中的虹夏不算己方非隐匿在场单位，己方隐匿单位仍是候选');
    const pick = g.action('P1', { type: 'suppressPick', uid: st.uid });
    ok(pick.ok && g.me('P1').field[1].suppress === 1 && g.me('P1').pending.length === 1, '可选己方隐匿单位压制 1 层并因 5 血更低挂起第二次：' + (pick.error || ''));
    ok(g.action('P1', { type: 'suppressPick', skip: true }).ok && g.me('P1').pending.length === 0, '第二次可跳过并清空待选'); }
  { // 敌方隐匿：有非隐匿友军时不可选；改选非隐匿；可跳过
    const g = fresh({ interactive: true }); const st = put(g, 'P2', 'u_ying_1', 0), mate = put(g, 'P2', 'u_yan_1', 1);
    const r = upgradeHiro(g), bad = g.action('P1', { type: 'suppressPick', uid: st.uid });
    ok(r.ok && !bad.ok, '敌方有非隐匿友军时隐匿单位不可选');
    const pick = g.action('P1', { type: 'suppressPick', uid: mate.uid });
    ok(pick.ok && g.me('P1').pending.length === 1, '改选敌方非隐匿单位应成功并因 5 血更低挂起第二次：' + (pick.error || ''));
    const skip = g.action('P1', { type: 'suppressPick', skip: true });
    ok(skip.ok && g.me('P1').pending.length === 0, '第二次可跳过'); }
  { const g = fresh({ interactive: true }); const st = put(g, 'P2', 'u_ying_1', 0);
    const r = upgradeHiro(g), pick = g.action('P1', { type: 'suppressPick', uid: st.uid });
    ok(r.ok && pick.ok && g.foe('P1').field[0].suppress === 1, '敌方仅剩隐匿单位时可选并压制 1 层：' + ((pick && pick.error) || ''));
    const had = g.me('P1').pending.length === 1;
    const skip = g.action('P1', { type: 'suppressPick', skip: true });
    ok(had && skip.ok && g.me('P1').pending.length === 0, '隐匿 5 血低于虹夏应挂起第二次且可跳过'); }
  { const g = fresh({ interactive: true }); const tr = put(g, 'P2', 'u_yuyu_1', 0); tr.level = 2; // 当前 ≥Ⅱ 才有“不可压制”光环
    const r = upgradeHiro(g);
    ok(r.ok && g.me('P1').pending.length === 0, '敌方只有不可压制单位时没有可压制的目标（部署中的虹夏不在候选里），不挂起选择');
    const mine = g.me('P1').field.filter(Boolean);
    ok(mine.some((u) => u.cardId === 'u_boc_5') && mine.every((u) => u.suppress === 0) && g.me('P2').field[0].suppress === 0,
      '虹夏正常入场且双方都没有单位被压制');
    ok(!g.action('P1', { type: 'suppressPick', skip: true }).ok, '没有待选时不能做压制选择'); }
  { // 非交互随机：同一池含双方单位与装置（部署中的虹夏不在池里；池顺序 P1 装置 → P2 在场）
    const g = fresh(); putDevice(g, 'P1', 'x_gqux_12'); put(g, 'P2', 'u_yan_1', 0);
    const restore = forceInts(g, [0]), r = upgradeHiro(g); restore();
    ok(r.ok && g.me('P1').pending.length === 0 && g.me('P1').devices[0].suppress === 1 &&
      g.me('P1').field[0].suppress === 0 && g.me('P2').field[0].suppress === 0,
      '非交互可从同一池随机选到己方装置（1 层）且不挂 pending'); }
  { // 部署时机：部署中的虹夏不在压制候选池里，非交互只会选到在场的敌方单位
    const g = fresh(); put(g, 'P2', 'u_yan_1', 0);
    const restore = forceInts(g, [0]), r = upgradeHiro(g); restore();
    ok(r.ok && g.me('P2').field[0].suppress === 2, '非交互只会选到在场的敌方单位（5 血更低，叠 2 层），实际 ' + g.me('P2').field[0].suppress);
    ok(g.me('P1').field.filter(Boolean).every((u) => u.suppress === 0), '虹夏入场后自身不会被自己的部署时效果选中压制'); }
  // 目标池按通用隐匿判定排除、以及完全压制按装置取全局最高等级的覆盖，属于「装置算在场单位 / 隐匿口径」的通用判定，放在 part7 的断言 12、3 补充里。

  console.log('— 断言 10：后藤一里（唯一 +50/+50 与条件隐匿） —');
  { const g = fresh();
    const b = put(g, 'P1', 'u_boc_6', 0);
    ok(b.atk === 80 && b.hpMax === 80 && !g.view('P1').me.field[0].kw.stealth, '唯一时后藤应 80/80 且视图无隐匿，实际 ' + b.atk + '/' + b.hpMax);
    put(g, 'P1', 'u_ying_1', 1); // 其它隐匿友军不计入唯一
    ok(b.atk === 80 && b.hpMax === 80 && !g.view('P1').me.field[0].kw.stealth, '其它隐匿友军不计入唯一，后藤仍 80/80 且无隐匿，实际 ' + b.atk + '/' + b.hpMax);
    const ally = put(g, 'P1', 'u_yan_1', 2);
    ok(b.atk === 30 && b.hpMax === 30 && b.hp === 30 && g.view('P1').me.field[0].kw.stealth === true, '有非隐匿友军时后藤回到 30/30 且视图显示隐匿，实际 ' + b.atk + '/' + b.hpMax);
    g.damageUnit(b, 10, {});
    ok(b.hp === 20 && b.hpMax === 30, '非唯一 30 上限受伤 10 后应为 20/30，实际 ' + b.hp + '/' + b.hpMax);
    g.killUnit(ally, true);
    ok(b.atk === 80 && b.hpMax === 80 && b.hp === 70, '移除友军恢复唯一后当前/最大血量同步为 70/80，实际 ' + b.hp + '/' + b.hpMax);
    putDevice(g, 'P1', 'x_gqux_12');
    ok(b.atk === 30 && b.hpMax === 30 && g.view('P1').me.field[0].kw.stealth === true, '己方装置计入非隐匿友军，后藤回到 30/30 并获得隐匿');
    g.me('P1').devices = [];
    g.recalcAll();
    ok(b.atk === 80 && b.hpMax === 80 && !g.view('P1').me.field[0].kw.stealth, '移除装置后恢复唯一 80/80 且无隐匿');
  }
  { const g = fresh();
    const ryo = put(g, 'P1', 'u_boc_2', 0);
    const b = put(g, 'P1', 'u_boc_6', 1);
    ok(ryo.atk === 30 && ryo.hpMax === 40 && b.atk === 30 && b.kw.stealth === true, '后藤的条件隐匿不计入山田凉唯一判定：山田凉 30/40、后藤 30/30 隐匿');
    g.soleAll = true;
    g.recalcAll();
    ok(ryo.atk === 30 && ryo.hpMax === 40, 'soleAll 期间山田凉视为唯一 30/40');
    ok(b.atk === 80 && b.hpMax === 80 && !b.kw.stealth && g.view('P1').me.field[1].kw.stealth !== true, 'soleAll 期间后藤视为唯一：80/80、无隐匿且视图不显示隐匿');
    g.soleAll = false;
    g.recalcAll();
    ok(ryo.atk === 30 && ryo.hpMax === 40 && b.atk === 30 && b.hpMax === 30 && b.kw.stealth === true, 'soleAll 解除后回到山田凉 30/40、后藤 30/30 隐匿');
  }
  { const g = fresh(); const b = put(g, 'P2', 'u_boc_6', 0), mate = put(g, 'P2', 'u_yan_1', 1);
    ok(b.kw.stealth === true && g.targetable('P1', b) === false, 'P2 后藤有非隐匿友军时应隐匿且 targetable 为假');
    g.killUnit(mate, true);
    ok(b.kw.stealth !== true && g.targetable('P1', b) === true, '移除非隐匿友军后后藤不再隐匿且 targetable 为真'); }
  { // 槽序无关：山田凉与后藤同场时，后藤的条件隐匿不计入山田凉的唯一判定
    const g = fresh(); const r = put(g, 'P1', 'u_boc_2', 0), b = put(g, 'P1', 'u_boc_6', 1);
    const okA = r.atk === 30 && r.hpMax === 40 && b.atk === 30 && b.hpMax === 30 && b.kw.stealth === true && g.view('P1').me.field[1].kw.stealth === true;
    const g2 = fresh(); const b2 = put(g2, 'P1', 'u_boc_6', 0), r2 = put(g2, 'P1', 'u_boc_2', 1);
    const okB = r2.atk === 30 && r2.hpMax === 40 && b2.atk === 30 && b2.hpMax === 30 && b2.kw.stealth === true && g2.view('P1').me.field[0].kw.stealth === true;
    ok(okA && okB, '山田凉与后藤同场应与槽位无关：山田凉 30/40、后藤 30/30 且视图显示隐匿'); }

  console.log('— 断言 11：阴暗地爬行（双方单位与装置、隐匿/不可压制、跳过、计次） —');
  { const g = fresh();
    const dev = putDevice(g, 'P2', 'x_gqux_12');
    g.me('P1').ap = 3; setDeck(g, 'P1');
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_boc_1'), target: { kind: 'unit', uid: dev.uid } });
    ok(r.ok && g.me('P2').devices[0].suppress === 1, '阴暗地爬行应能选择敌方装置并压制 1 层：' + (r.error || ''));
    ok(g.me('P1').ap === 2 && g.me('P1').discard.indexOf('c_boc_1') >= 0 && g.me('P1').hand.length === 2, '应扣 1 AP、进弃牌区并抽 2 张');
    ok(g.view('P2').me.devices[0].suppress === 1, '视图应同步压制层数');
  }
  { const g = fresh();
    const dev = putDevice(g, 'P1', 'x_gqux_12');
    g.me('P1').ap = 3; setDeck(g, 'P1');
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_boc_1'), target: { kind: 'unit', uid: dev.uid, side: 'ally' } });
    ok(r.ok && g.me('P1').devices[0].suppress === 1, '阴暗地爬行可压制己方装置 1 层：' + (r.error || ''));
  }
  { const g = fresh();
    const own = put(g, 'P1', 'u_yan_1', 0);
    g.me('P1').ap = 3; setDeck(g, 'P1');
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_boc_1'), target: { kind: 'unit', uid: own.uid, side: 'ally' } });
    ok(r.ok && g.me('P1').field[0].suppress === 1, '阴暗地爬行可压制己方单位 1 层：' + (r.error || ''));
  }
  { const g = fresh();
    const un = put(g, 'P2', 'u_yuyu_1', 0); un.level = 2; g.recalcAll(); // 当前 ≥Ⅱ 才有“不可压制”光环
    g.me('P1').ap = 3; g.me('P1').hand = [];
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_boc_1'), target: { kind: 'unit', uid: un.uid } });
    ok(!r.ok && g.me('P1').ap === 3 && g.me('P1').hand.length === 1 && g.me('P2').field[0].suppress === 0,
      '不可压制目标应拒绝且不扣 AP、不消耗手牌');
  }
  { const g = fresh();
    const st = put(g, 'P2', 'u_ying_1', 0);
    put(g, 'P2', 'u_yan_1', 1);
    g.me('P1').ap = 5; setDeck(g, 'P1');
    const i = giveHand(g, 'P1', 'c_boc_1');
    const bad = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: st.uid } });
    ok(!bad.ok && g.me('P1').ap === 5, '敌方有非隐匿友军时隐匿单位不可选且不扣 AP');
    g.killUnit(g.me('P2').field[1], true);
    const okR = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: st.uid } });
    ok(okR.ok && g.me('P2').field[0].suppress === 1, '仅剩隐匿单位时可选并压制 1 层：' + (okR.error || ''));
  }
  { const g = fresh();
    g.me('P1').ap = 3; setDeck(g, 'P1');
    const r = g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_boc_1'), skipTarget: true });
    ok(r.ok && g.me('P1').ap === 2 && g.me('P1').hand.length === 2 && g.me('P1').discard.indexOf('c_boc_1') >= 0,
      '无合法目标/主动跳过时只抽 2 张并正常扣费进弃牌区：' + (r.error || ''));
  }
  { const g = fresh();
    g.me('P1').ap = 10; setDeck(g, 'P1', 20);
    for (let k = 1; k <= 3; k++) {
      g.me('P1').hand = [{ cid: 'c_boc_1', uses: 0 }];
      const r = g.action('P1', { type: 'command', hand: 0, skipTarget: true });
      ok(r.ok, '第 ' + k + ' 次使用阴暗地爬行应可用：' + (r.error || ''));
      if (k < 3) {
        const n = g.me('P1').discard.filter((x) => (x && x.cid ? x.cid : x) === 'c_boc_1').length;
        ok(n === k, '第 ' + k + ' 次应进弃牌区，实际弃牌区 ' + n + ' 张');
      }
    }
    ok(g.me('P1').exile.indexOf('c_boc_1') >= 0 && g.me('P1').ap === 7, '第 3 次使用后应除外且累计扣 3 AP');
  }

  console.log('— 断言 12：下北泽的暑假（完全压制、视为唯一、下回合额外行动点） —');
  function castSummer(g) {
    g.me('P1').hand = [];
    return g.action('P1', { type: 'command', hand: giveHand(g, 'P1', 'c_boc_3') });
  }
  { const g = fresh();
    g.me('P1').ap = 5;
    const r = castSummer(g);
    ok(r.ok && g.me('P1').ap === 2 && g.me('P1').discard.indexOf('c_boc_3') >= 0,
      '空场 3 费无目标也可施放下北泽并扣 3 AP 进弃牌区：' + (r.error || ''));
    ok(g.soleAll === true && g.me('P1').nextAp === 3 && g.me('P1').pending.length === 0, '应登记 soleAll 与下回合额外 3 AP，且不挂 pending');
  }
  { const g = fresh();
    const high = put(g, 'P1', 'u_boc_6', 0); // Ⅴ
    const low = put(g, 'P2', 'u_boc_4', 0);  // Ⅲ
    g.me('P1').ap = 5;
    const r = castSummer(g);
    ok(r.ok && high.suppress === 2 && low.suppress === 0, '双方整体只压制最高等级（Ⅴ 后藤 2 层，Ⅲ 喜多 0 层）：' + (r.error || ''));
  }
  { const g = fresh();
    const uP1 = put(g, 'P1', 'u_yan_1', 0);
    uP1.level = 3; // 当前等级改为 Ⅲ
    const lowP1 = put(g, 'P1', 'u_yan_1', 1); // Ⅰ
    const uP2 = put(g, 'P2', 'u_boc_4', 0);   // Ⅲ
    putDevice(g, 'P2', 'x_gqux_11');          // Ⅲ 装置
    const bh = put(g, 'P2', 'u_boc_6', 2);    // 印刷 Ⅴ，当前改为 Ⅱ
    bh.level = 2;
    g.me('P1').ap = 5;
    const r = castSummer(g);
    ok(r.ok && uP1.suppress === 2 && uP2.suppress === 2 && g.me('P2').devices[0].suppress === 2,
      '并列当前最高 Ⅲ 的双方单位与装置都被完全压制 2 层，实际 ' +
      uP1.suppress + '/' + uP2.suppress + '/' + g.me('P2').devices[0].suppress);
    ok(lowP1.suppress === 0 && g.me('P2').field[2].suppress === 0, '低于当前最高等级的Ⅰ级单位与改到Ⅱ级的后藤不被压制');
  }
  // 装置作为全局当前最高等级的覆盖在 part7「断言 12 补充」。
  { const g = fresh();
    const un = put(g, 'P1', 'u_yuyu_1', 0);
    un.level = 5; // 不可压制且当前最高
    const low = put(g, 'P1', 'u_yan_1', 1); // Ⅰ（不吃树的 ≥Ⅱ 光环，若误按单方最高会被压）
    const boss = put(g, 'P2', 'u_op_5', 0); // Ⅴ 敌方不受指令影响
    g.me('P1').ap = 5;
    const r = castSummer(g);
    ok(r.ok && un.suppress === 0 && boss.suppress === 0, '不可压制与敌方 immuneCmd 的 Ⅴ 级单位都跳过：' + (r.error || ''));
    ok(low.suppress === 0, '全局最高为 Ⅴ（即使都不可压制/免疫），不会转而压制己方较低的 Ⅰ 级单位');
  }
  { const g = fresh();
    const tgt = put(g, 'P2', 'u_mad_4', 0);
    tgt.level = 5;
    g.addSuppress(tgt, 1, 'P1'); // 已有 1 层
    g.me('P1').ap = 5;
    const r = castSummer(g);
    ok(r.ok && tgt.suppress === 2 && tgt.suppressLayers.length === 2, '已有 1 层再完全压制应封顶到 2 层：' + (r.error || ''));
    g.endTurn('P1');
    ok(tgt.suppress === 2, 'P2 回合开始时压制仍生效');
    g.endTurn('P2');
    ok(tgt.suppress === 0, '默认持续到 P2 回合结束后解除');
  }
  { const g = fresh();
    const ryo = put(g, 'P1', 'u_boc_2', 0);
    const bocchi = put(g, 'P1', 'u_boc_6', 1);
    ok(ryo.atk === 30 && ryo.hpMax === 40 && bocchi.atk === 30 && bocchi.kw.stealth === true,
      '施放前：后藤条件隐匿不计入山田凉唯一判定，山田凉 30/40、后藤 30/30 隐匿');
    g.me('P1').ap = 5;
    const r = castSummer(g);
    ok(r.ok && ryo.atk === 30 && ryo.hpMax === 40 && bocchi.atk === 80 && bocchi.hpMax === 80 && !bocchi.kw.stealth,
      'soleAll 立即生效：山田凉 30/40、后藤 80/80 且无隐匿，实际 ' +
      ryo.atk + '/' + ryo.hpMax + ' ' + bocchi.atk + '/' + bocchi.hpMax + ' 隐匿=' + !!bocchi.kw.stealth);
    g.endTurn('P1');
    ok(g.soleAll === true && ryo.atk === 30 && ryo.hpMax === 40 && bocchi.atk === 80 && !bocchi.kw.stealth, '下个回合（P2）开始时 soleAll 仍生效');
    g.endTurn('P2');
    ok(g.soleAll === false && ryo.atk === 30 && ryo.hpMax === 40 && bocchi.atk === 30 && bocchi.hpMax === 30 && bocchi.kw.stealth === true,
      '到达下回合结束后 soleAll 解除，回到山田凉 30/40、后藤 30/30 隐匿');
  }
  { const g = fresh();
    g.me('P1').ap = 5;
    const r = castSummer(g);
    ok(r.ok && g.me('P1').nextAp === 3, '施放后登记 nextAp 3');
    g.endTurn('P1'); g.endTurn('P2');
    ok(g.me('P1').ap === 6, '下回合 AP 应为 3+3=6，实际 ' + g.me('P1').ap);
  }
  { const g = fresh();
    g.me('P1').ap = 10; g.me('P1').nextAp = 1; g.me('P1').apDebt = 2;
    g.me('P1').hand = [];
    giveHand(g, 'P1', 'c_boc_3'); giveHand(g, 'P1', 'c_boc_3');
    const r1 = g.action('P1', { type: 'command', hand: 0 });
    const r2 = g.action('P1', { type: 'command', hand: 0 });
    ok(r1.ok && r2.ok && g.me('P1').nextAp === 7, '两次施放与其它 nextAp 累加应为 1+3+3=7，实际 ' + g.me('P1').nextAp);
    g.endTurn('P1'); g.endTurn('P2');
    ok(g.me('P1').ap === 8, '按 max(0, 3+7-2)=8 计算下回合 AP，实际 ' + g.me('P1').ap);
  }
  { const g = fresh();
    g.me('P1').ap = 15; setDeck(g, 'P1');
    for (let k = 1; k <= 3; k++) {
      g.me('P1').hand = [{ cid: 'c_boc_3', uses: 0 }];
      const r = g.action('P1', { type: 'command', hand: 0 });
      ok(r.ok, '第 ' + k + ' 次施放下北泽应可用：' + (r.error || ''));
      if (k < 3) {
        const n = g.me('P1').discard.filter((x) => (x && x.cid ? x.cid : x) === 'c_boc_3').length;
        ok(n === k, '第 ' + k + ' 次应进弃牌区，实际 ' + n + ' 张');
      }
    }
    ok(g.me('P1').exile.indexOf('c_boc_3') >= 0, '第 3 次使用后应除外');
  }
};
