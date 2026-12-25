'use strict';
/**
 * 规则断言（六）：海贼王逐卡——卡面数据 / 新人 / 超新星 / 王下七武海 / 皇副 / 四皇
 */
module.exports = function run(t) {
  const { ok, fresh, put, giveHand, DB } = t;
  const CARDS = DB.cards;

  console.log('— 海贼王：卡面数据、卡组构成与关键词 —');
  {
    const expect = {
      u_op_1: { name: '新人', level: 1, atk: 15, hp: 15, dur: 3, text: '在场时，可装备攻击和血量于等级不小于Ⅱ的单位' },
      u_op_2: { name: '超新星', level: 2, atk: 25, hp: 25, dur: 3, text: '可消耗1点行动点升变为Ⅳ。升变时，继承装备' },
      u_op_3: { name: '王下七武海', level: 3, atk: 50, hp: 50, dur: 3, text: '固有：消耗1点行动点恢复1点耐久，抽1张牌' },
      u_op_4: { name: '皇副', level: 4, atk: 60, hp: 60, dur: 3, text: '己方场上每有1张其它等级不小于Ⅲ的单位，己方全体+15+15' },
      u_op_5: { name: '四皇', level: 5, atk: 80, hp: 80, dur: 3, text: '部署时，眩晕所有等级不大于Ⅱ的单位2回合。不受敌方指令影响' },
      c_op_1: { name: '见闻色', cost: 1, text: '使场上一张己方单位获得格挡。查看敌方手牌，将其中1张加入其牌库底。' },
      c_op_2: { name: '武装色', cost: 2, text: '使一个单位+50%+50%，耐久+1，抽1张牌' },
      c_op_3: { name: '霸王色', cost: 3, text: '眩晕所有敌方单位2回合。若Ⅴ在场，-1消耗。' }
    };
    Object.keys(expect).forEach((cid) => {
      const d = CARDS[cid];
      const e = expect[cid];
      ok(!!d && d.name === e.name && d.text === e.text, cid + ' 卡名与卡面文字应与确认稿一致，实际 ' + (d ? d.text : '无'));
      if (d && d.type === 'unit') {
        ok(d.level === e.level && d.atk === e.atk && d.hp === e.hp && d.dur === e.dur,
          cid + ' 等级/攻/血/耐久应为 ' + e.level + '/' + e.atk + '/' + e.hp + '/' + e.dur);
      } else if (d) {
        ok(d.type === 'command' && d.cost === e.cost, cid + ' 应为 ' + e.cost + ' 费指令');
      }
    });
    ok(CARDS.u_op_1.kw.equipAnySide === true && CARDS.u_op_1.kw.equipMinLevel === 2, '新人应带 equipAnySide 与 2 级门槛');
    ok(CARDS.u_op_2.specialUpgrade && CARDS.u_op_2.specialUpgrade.level === 4 && CARDS.u_op_2.specialUpgrade.cost === 1 && CARDS.u_op_2.inheritEquipOnUpgrade === true,
      '超新星应带 specialUpgrade{4,1} 与 inheritEquipOnUpgrade');
    ok(!CARDS.c_op_3.require && !CARDS.c_op_3.costIf && CARDS.c_op_3.costMinusIf && CARDS.c_op_3.costMinusIf.level === 5 && CARDS.c_op_3.costMinusIf.minus === 1,
      '霸王色应删除 require/costIf 并改为 costMinusIf{level:5,minus:1}');
    ok(!CARDS.c_op_2.effects.some((e) => e.op === 'healFull'), '武装色应删除 healFull');
    ok(DB.KW_TEXT.block === '格挡' && typeof DB.KW_DESC.block === 'string' && DB.KW_DESC.block.length > 0, 'KW_TEXT/KW_DESC 应包含格挡');
    ok(DB.KW_DESC.immuneCmd.indexOf('不会') !== 0 && DB.KW_DESC.immuneCmd.indexOf('指令') >= 0, 'immuneCmd 释义应按新口径更新');
    const deck = DB.decks.find((d) => d.id === 'onepiece');
    ok(deck && deck.desc === '装备叠攻血、超新星直跃Ⅳ，四皇入场群晕。', '海贼王卡组 desc 应为新文案');
    ok(deck && deck.units.map((x) => x[0] + 'x' + x[1]).join(',') === 'u_op_1x12,u_op_2x6,u_op_3x3,u_op_4x2,u_op_5x1', '海贼王卡组单位构成应为 12/6/3/2/1');
    ok(deck && deck.commands.join(',') === 'c_op_1,c_op_2,c_op_3', '海贼王指令应为见闻色/武装色/霸王色各 1 张');
  }

  console.log('— 新人：装备限制与数值来源 —');
  {
    // 被眩晕不可装备；被压制/已攻击/部署当回合/碎裂标记可装备
    const g = fresh();
    const src = put(g, 'P1', 'u_op_1', 0);
    const host = put(g, 'P1', 'u_op_2', 1);
    src.stunned = true;
    const rBad = g.action('P1', { type: 'equip', uid: src.uid, host: host.uid });
    ok(!rBad.ok && g.me('P1').field[0] && g.me('P1').field[0].uid === src.uid && host.equip.length === 0, '被眩晕的新人不可装备且状态不变');
    const g2 = fresh();
    const src2 = put(g2, 'P1', 'u_op_1', 0);
    const host2 = put(g2, 'P1', 'u_op_2', 1);
    src2.suppress = 1; src2.tapped = true; src2.sick = true; src2.noUpgradeTurn = g2.turn;
    const rOk = g2.action('P1', { type: 'equip', uid: src2.uid, host: host2.uid });
    ok(rOk.ok && host2.equip.length === 1, '被压制/已攻击/部署当回合/碎裂标记的新人仍可装备：' + (rOk.error || ''));

    // 新人作为装备只给卡面 15/15 + 永久账本，不含非永久加成
    const g3 = fresh();
    const src3 = put(g3, 'P1', 'u_op_1', 0);
    src3.atkMod += 10; src3.hpMod += 10;
    g3.recalcAll();
    const host3 = put(g3, 'P1', 'u_op_2', 1);
    ok(g3.action('P1', { type: 'equip', uid: src3.uid, host: host3.uid }).ok, '带非永久加成的新人可装备');
    ok(host3.atk === 40 && host3.hpMax === 40, '新人作为装备只给卡面 15/15（不含非永久加成），实际 ' + host3.atk + '/' + host3.hpMax);

    const g4 = fresh();
    g4.applyEffect('P1', null, { op: 'permBuff', mode: 'levelEq', level: 1, atk: 5, hp: 5 }, {});
    const src4 = put(g4, 'P1', 'u_op_1', 0);
    const host4 = put(g4, 'P1', 'u_op_2', 1);
    ok(g4.action('P1', { type: 'equip', uid: src4.uid, host: host4.uid }).ok, '带永久账本的新人可装备');
    ok(host4.atk === 45 && host4.hpMax === 45, '新人作为装备给宿主 = 卡面 15/15 + 永久账本 +5/+5（25/25 → 45/45），实际 ' + host4.atk + '/' + host4.hpMax);
  }

  console.log('— 超新星：特殊升变为Ⅳ、继承装备与边界 —');
  {
    // 普通升变入口不能 Ⅱ×1→Ⅳ
    const g = fresh();
    const mat = put(g, 'P1', 'u_op_2', 0);
    const hi = giveHand(g, 'P1', 'u_op_4');
    g.me('P1').ap = 3;
    const r0 = g.action('P1', { type: 'upgrade', hand: hi, materials: [mat.uid] });
    ok(!r0.ok && g.me('P1').ap === 3 && g.me('P1').field[0] && g.me('P1').field[0].uid === mat.uid,
      '普通升变入口不能用 Ⅱ×1 升变为 Ⅳ（超新星必须走特殊升变）');

    // 成功：扣 1 AP、落原槽、超新星进弃牌区、继承装备、目标手牌格挡标记保留
    const g2 = fresh();
    const mat2 = put(g2, 'P1', 'u_op_2', 1);
    const eqSrc = put(g2, 'P1', 'u_op_1', 0);
    ok(g2.action('P1', { type: 'equip', uid: eqSrc.uid, host: mat2.uid }).ok, '新人应能装备到超新星');
    g2.me('P1').hand = [{ cid: 'u_op_4', uses: 0, block: true }];
    g2.me('P1').ap = 3;
    const r2 = g2.action('P1', { type: 'specialUpgrade', uid: mat2.uid, hand: 0, slot: 1 });
    ok(r2.ok, '超新星应能特殊升变为手牌 Ⅳ 级单位：' + (r2.error || ''));
    ok(g2.me('P1').ap === 2, '特殊升变应消耗 1 点行动点，实际剩 ' + g2.me('P1').ap);
    const nw = g2.me('P1').field[1];
    ok(nw && nw.cardId === 'u_op_4' && nw.equip.length === 1 && nw.atk === 75 && nw.hpMax === 75,
      '皇副应落在超新星原槽并继承装备（60/60 → 75/75），实际 ' + (nw ? nw.atk + '/' + nw.hpMax : '无'));
    ok(nw && nw.blockGranted === true && nw.blockUsed === false, '特殊升变应保留目标手牌的格挡标记');
    ok(mat2.dead && g2.me('P1').discard.indexOf('u_op_2') >= 0 && g2.me('P1').discard.indexOf('u_op_1') < 0,
      '超新星进弃牌区、被继承的装备不进弃牌区');

    // 当回合部署也可用
    const g3 = fresh();
    const mat3 = put(g3, 'P1', 'u_op_2', 0);
    mat3.sick = true;
    const hi3 = giveHand(g3, 'P1', 'u_op_4');
    g3.me('P1').ap = 3;
    ok(g3.action('P1', { type: 'specialUpgrade', uid: mat3.uid, hand: hi3 }).ok, '部署当回合的超新星也能特殊升变');

    // 1 层遏制 +1 费
    const g4 = fresh();
    const mat4 = put(g4, 'P1', 'u_op_2', 0);
    mat4.pressure = 1;
    const hi4 = giveHand(g4, 'P1', 'u_op_4');
    g4.me('P1').ap = 3;
    const r4 = g4.action('P1', { type: 'specialUpgrade', uid: mat4.uid, hand: hi4 });
    ok(r4.ok && g4.me('P1').ap === 1, '1 层遏制时特殊升变应花 2 点（1+1），实际剩 ' + g4.me('P1').ap);

    // 失败边界：2 层遏制 / 眩晕 / 碎裂 / AP 不足 / 手牌无 Ⅳ / 非单位牌
    const failCases = [
      ['2 层遏制', (gg, u) => { u.pressure = 2; }],
      ['眩晕', (gg, u) => { u.stunned = true; }],
      ['碎裂本回合无法升变', (gg, u) => { u.noUpgradeTurn = gg.turn; }],
      ['AP 不足', (gg) => { gg.me('P1').ap = 0; }],
      ['手牌无 Ⅳ 级单位', (gg, u, h) => { gg.me('P1').hand[h].cid = 'u_op_3'; }],
      ['目标不是单位牌', (gg, u, h) => { gg.me('P1').hand[h].cid = 'c_op_1'; }]
    ];
    failCases.forEach(([name, setup]) => {
      const gf = fresh();
      const uf = put(gf, 'P1', 'u_op_2', 0);
      const hf = giveHand(gf, 'P1', 'u_op_4');
      gf.me('P1').ap = 3;
      setup(gf, uf, hf);
      const handN = gf.me('P1').hand.length;
      const rf = gf.action('P1', { type: 'specialUpgrade', uid: uf.uid, hand: hf });
      const uAfter = gf.me('P1').field[0];
      ok(!rf.ok && uAfter && uAfter.cardId === 'u_op_2' && !uAfter.dead && gf.me('P1').hand.length === handN && gf.me('P1').ap === (name === 'AP 不足' ? 0 : 3),
        name + '时特殊升变应失败且不改变状态：' + (rf.error || 'ok'));
    });

    // 目标为装置卡时进装置区
    const g5 = fresh();
    const mat5 = put(g5, 'P1', 'u_op_2', 0);
    g5.me('P1').hand = [{ cid: 'x_gqux_8', uses: 0 }]; // 红彗星 Ⅳ 装置
    g5.me('P1').ap = 3;
    const r5 = g5.action('P1', { type: 'specialUpgrade', uid: mat5.uid, hand: 0 });
    ok(r5.ok && g5.me('P1').field[0] === null && g5.me('P1').devices.length === 1 && g5.me('P1').devices[0].cardId === 'x_gqux_8',
      '特殊升变目标为装置卡时应进入装置区（不占部署槽）：' + (r5.error || ''));

    // 触发 onUpgradeMaterial / onAscend / onDeploy
    const g6 = fresh();
    const old2 = CARDS.u_op_2.effects;
    const old4 = CARDS.u_op_4.effects;
    CARDS.u_op_2.effects = { onUpgradeMaterial: [{ op: 'draw', value: 1 }] };
    CARDS.u_op_4.effects = { onAscend: [{ op: 'gainAp', value: 1 }], onDeploy: [{ op: 'gainAp', value: 2 }] };
    try {
      const m6 = put(g6, 'P1', 'u_op_2', 0);
      g6.me('P1').hand = [{ cid: 'u_op_4', uses: 0 }];
      g6.me('P1').deck = ['u_yan_1'];
      g6.me('P1').ap = 10;
      const r6 = g6.action('P1', { type: 'specialUpgrade', uid: m6.uid, hand: 0 });
      ok(r6.ok, '带触发效果的特殊升变应成功：' + (r6.error || ''));
      ok(g6.me('P1').ap === 10 - 1 + 1 + 2, '应依次触发 onAscend(+1 AP) 与 onDeploy(+2 AP)，实际 AP ' + g6.me('P1').ap);
      ok(g6.me('P1').hand.length === 1 && g6.me('P1').hand[0].cid === 'u_yan_1', '应触发 onUpgradeMaterial 抽 1 张');
    } finally {
      if (old2 === undefined) delete CARDS.u_op_2.effects; else CARDS.u_op_2.effects = old2;
      if (old4 === undefined) delete CARDS.u_op_4.effects; else CARDS.u_op_4.effects = old4;
    }

    // 真实数据：超新星作普通升变材料（Ⅱ×1→Ⅲ）也继承装备
    const g7 = fresh();
    const m7 = put(g7, 'P1', 'u_op_2', 0);
    m7.equip = [{ cid: 'u_op_1', atk: 15, hp: 15, perm: true, owner: 'P1' }];
    g7.recalcAll();
    const hi7 = giveHand(g7, 'P1', 'u_op_3');
    const r7 = g7.action('P1', { type: 'upgrade', hand: hi7, materials: [m7.uid] });
    const nw7 = g7.me('P1').field.find((u) => u && u.cardId === 'u_op_3');
    ok(r7.ok && nw7 && nw7.equip.length === 1 && nw7.atk === 65 && nw7.hpMax === 65,
      '真实数据下超新星作材料升变应继承装备（50/50 → 65/65），实际 ' + (nw7 ? nw7.atk + '/' + nw7.hpMax : '无'));
  }

  console.log('— 王下七武海：固有边界 —');
  {
    const g = fresh();
    const u = put(g, 'P1', 'u_op_3', 0);
    u.dur = 994;
    g.me('P1').hand = [];
    g.me('P1').deck = [];
    g.me('P1').discard = [];
    g.me('P1').ap = 3;
    const r = g.action('P1', { type: 'inherent', uid: u.uid });
    ok(r.ok && u.dur === 995 && g.me('P1').ap === 2 && g.me('P1').hand.length === 0,
      '七武海牌库/弃牌区皆空仍可发动固有：耐久 994→995（上限）、扣 1 AP、跳过抽牌');
    const r2 = g.action('P1', { type: 'inherent', uid: u.uid });
    ok(!r2.ok, '同一张七武海每回合只能发动一次固有');
    const g2 = fresh();
    const s = put(g2, 'P1', 'u_op_3', 0);
    s.stunned = true;
    g2.me('P1').ap = 3;
    const rs = g2.action('P1', { type: 'inherent', uid: s.uid });
    ok(!rs.ok && g2.me('P1').ap === 3 && s.inherentUsed === false, '眩晕的七武海不能发动固有且不扣 AP');
  }

  console.log('— 皇副：60/60、按当前等级计数、含装置与叠层 —');
  {
    const g = fresh();
    const c = put(g, 'P1', 'u_op_4', 0);
    ok(c.atk === 60 && c.hpMax === 60, '皇副基础应为 60/60，实际 ' + c.atk + '/' + c.hpMax);
    const seven = put(g, 'P1', 'u_op_3', 1);
    ok(c.atk === 75 && c.hpMax === 75 && seven.atk === 65 && seven.hpMax === 65,
      '1 张其它 ≥Ⅲ 单位时己方全体 +15/+15（皇副 75/75、七武海 65/65），实际 ' + c.atk + '/' + c.hpMax + '、' + seven.atk + '/' + seven.hpMax);
    const dev = g.makeUnit('x_gqux_11', 'P1'); // 冰箱 Ⅲ 装置 40/40
    g.me('P1').devices.push(dev);
    g.recalcAll();
    ok(c.atk === 90 && c.hpMax === 90 && seven.atk === 80 && dev.atk === 70 && dev.hpMax === 70 && dev.hp === 70,
      '装置计入计数且吃到光环（计数 2 → 己方全体 +30/+30），实际 皇副 ' + c.atk + ' 七武海 ' + seven.atk + ' 装置 ' + dev.atk + '/' + dev.hp);

    const g2 = fresh();
    const c2 = put(g2, 'P1', 'u_op_4', 0);
    const low = put(g2, 'P1', 'u_yan_1', 1);
    ok(c2.atk === 60, '没有其它 ≥Ⅲ 单位时皇副保持 60/60');
    g2.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 3 }, { chosenUnit: low });
    ok(c2.atk === 75 && low.atk === 20, '当前等级被改成 Ⅲ 的 Ⅰ 级单位应计入皇副光环（皇副 75/75），实际 ' + c2.atk + ' / ' + low.atk);

    const g3 = fresh();
    const a = put(g3, 'P1', 'u_op_4', 0);
    const b = put(g3, 'P1', 'u_op_4', 1);
    const s3 = put(g3, 'P1', 'u_op_3', 2);
    ok(a.atk === 120 && b.atk === 120 && s3.atk === 110,
      '两张皇副互相计入（各 2 张其它≥Ⅲ → 每张 +30/+30，合计 +60/+60），实际 ' + a.atk + '/' + b.atk + '/' + s3.atk);

    const g4 = fresh();
    const c4 = put(g4, 'P1', 'u_op_4', 0);
    const s4 = put(g4, 'P1', 'u_op_3', 1);
    ok(c4.hpMax === 75, '皇副光环下最大血 75');
    c4.dmg = 70;
    g4.recalcAll();
    ok(c4.hp === 5 && !c4.dead, '皇副受 70 伤后剩 5 血');
    g4.killUnit(s4, true);
    ok(c4.dead && g4.me('P1').field[0] === null, '唯一符合条件单位离场后光环消失，皇副血量 60-70≤0 应阵亡');
  }

  console.log('— 四皇：部署时双向眩晕、2 回合与任意入场触发 —');
  {
    const g = fresh();
    const ownLow = put(g, 'P1', 'u_op_1', 0); // Ⅰ
    const ownDev = g.makeUnit('x_gqux_7', 'P1'); // 浮游炮 Ⅱ 装置
    g.me('P1').devices.push(ownDev);
    const foeLow = put(g, 'P2', 'u_op_2', 0); // Ⅱ
    const foeHigh = put(g, 'P2', 'u_op_3', 1); // Ⅲ
    const foeDev = g.makeUnit('x_gqux_7', 'P2');
    g.me('P2').devices.push(foeDev);
    g.recalcAll();
    const four = put(g, 'P1', 'u_op_5', 2); // Ⅴ 80/80
    ok(four.atk === 80 && four.hpMax === 80, '四皇基础应为 80/80');
    g.fire(four, 'onDeploy', {});
    ok(ownLow.stunned && foeLow.stunned && ownDev.stunned && foeDev.stunned,
      '部署时眩晕双方场上所有 ≤Ⅱ 级单位与装置（含己方）');
    ok(!foeHigh.stunned, 'Ⅲ 级单位不应被四皇部署眩晕');
    ok(ownLow.stunUntil === g.turn + 3 && foeLow.stunUntil === g.turn + 3,
      '2 回合眩晕到期回合应为 turn+3，实际 ' + ownLow.stunUntil);
    g.action('P1', { type: 'endTurn' });
    ok(foeLow.stunned, 'P2 第 1 回合仍眩晕');
    g.action('P2', { type: 'endTurn' });
    ok(foeLow.stunned, '中间 P1 回合仍眩晕');
    g.action('P1', { type: 'endTurn' });
    ok(foeLow.stunned, 'P2 第 2 回合仍眩晕');
    g.action('P2', { type: 'endTurn' });
    ok(!foeLow.stunned, '第 2 个 P2 回合结束后眩晕解除');

    const g2 = fresh();
    const mat = put(g2, 'P1', 'u_op_4', 0); // 皇副 Ⅳ 作材料
    const low2 = put(g2, 'P2', 'u_yan_1', 0);
    const hi2 = giveHand(g2, 'P1', 'u_op_5');
    g2.me('P1').ap = 3;
    const r2 = g2.action('P1', { type: 'upgrade', hand: hi2, materials: [mat.uid] });
    ok(r2.ok && low2.stunned, '四皇经升变入场也触发部署时眩晕：' + (r2.error || ''));

    const g3 = fresh();
    const y = put(g3, 'P1', 'u_yuyu_5', 0); // 友奈 Ⅴ
    const boss3 = put(g3, 'P2', 'u_op_5', 0);
    g3.fire(y, 'onDeploy', {});
    ok(boss3.dead && (g3.me('P2').pendingRecall || []).length === 1 && g3.me('P2').pendingRecall[0].cid === 'u_op_5',
      '友奈应把敌方四皇放逐并登记下回合召回');
    const low3 = put(g3, 'P1', 'u_yan_1', 1);
    const foeLow3 = put(g3, 'P2', 'u_yan_1', 1);
    g3.action('P1', { type: 'endTurn' });
    const back = g3.me('P2').field.find((u) => u && u.cardId === 'u_op_5');
    ok(back && !back.stunned && low3.stunned && foeLow3.stunned, '四皇放逐召回入场也触发部署时眩晕双方 ≤Ⅱ 单位，且自身不再眩晕');
  }

  console.log('— 通用补充：碎裂回血按印刷等级 —');
  {
    const g = fresh();
    const b = put(g, 'P1', 'u_mad_4', 0); // 巴麻美 印刷 Ⅲ
    g.applyEffect('P1', null, { op: 'buff', target: 'chosen', level: 2 }, { chosenUnit: b });
    ok(b.level === 2, '巴麻美当前等级应被改成 Ⅱ');
    g.me('P1').hand = [{ cid: 'c_mad_3', uses: 0 }];
    g.me('P1').ap = 3;
    const life0 = g.me('P1').life;
    const r = g.action('P1', { type: 'command', hand: 0, target: { kind: 'unit', uid: b.uid } });
    ok(r.ok && g.me('P1').life === life0 + 3, '碎裂按其印刷等级 Ⅲ 回复 3 点生命（不是当前等级 Ⅱ），实际回复 ' + (g.me('P1').life - life0));
  }
};
