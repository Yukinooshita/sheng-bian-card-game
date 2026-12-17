'use strict';
/**
 * 实验卡组第一批机制断言（少女乐队的呐喊 / 迷途之子 / Another）
 * 用法： node test/mechanics.js
 */
const { Game } = require('../engine/engine');
const DB = require('../engine/cards');

let pass = 0;
const ok = (cond, msg) => {
  if (!cond) throw new Error('断言失败：' + msg);
  pass++;
};

function deck(id, units, cmds) {
  return { id, name: id, units: units, commands: cmds || [], desc: '' };
}

function fresh(cfg) {
  const g = new Game({
    p1: 'A', p2: 'B',
    deckP1: deck('a', [['u_yan_1', 30]]),
    deckP2: deck('b', [['u_yan_1', 30]]),
    config: cfg || {}
  });
  g.first = 'P1';
  g.active = 'P1';
  g.action('P1', { type: 'mulligan', cards: [] });
  g.action('P2', { type: 'mulligan', cards: [] });
  return g;
}

function put(g, pid, cid, slot, hp) {
  const u = g.makeUnit(cid, pid);
  u.sick = false;
  u.attacksLeft = u.maxAttacks;
  if (hp) { u.baseHp = hp; u.hpMod = hp - (DB.cards[cid].hp || 0); }
  g.me(pid).field[slot] = u;
  g.recalcAll();
  return u;
}

function giveHand(g, pid, cid) {
  g.me(pid).hand.push({ cid, uses: 0 });
  return g.me(pid).hand.length - 1;
}

console.log('— 卡组已转正 —');
{
  const ids = DB.decks.filter((d) => !d.wip).map((d) => d.id);
  ['kessoku', 'mayfly', 'another'].forEach((id) => {
    ok(ids.indexOf(id) >= 0, id + ' 应当已经去掉 wip');
  });
  const k = DB.decks.find((d) => d.id === 'kessoku');
  ok(k.desc.indexOf('【实验】') < 0, '转正卡组的说明不应再带【实验】');
  ok(k.parts && k.parts.length > 0, '转正卡组应带“已接线机制”清单');
}

console.log('— 少女乐队：部署 +10 防御 —');
{
  const g = fresh();
  const rupa = put(g, 'P1', 'x_kessoku_1', 0);
  const mate = put(g, 'P1', 'x_kessoku_2', 1);
  g.fire(rupa, 'onDeploy', {});
  ok(mate.kw.defense === 10, '友军应获得 10 防御，实际 ' + mate.kw.defense);
  ok(rupa.kw.defense === 10, '自己也在“己方全体”里，应同样 +10');
}

console.log('— 少女乐队：己方冲击伤害 +10 —');
{
  const g = fresh();
  put(g, 'P1', 'x_kessoku_2', 0);            // 小智：光环 冲击 +10
  const anwa = put(g, 'P1', 'x_kessoku_3', 1); // 安和卯：冲击额外 30
  const foe = put(g, 'P2', 'u_yan_1', 0, 200);
  g.me('P1').ap = 5;
  const r = g.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } });
  ok(r.ok, '攻击应当成功');
  ok(foe.dmg === 50, '10 攻 + 30 冲击 + 10 光环 = 50，实际 ' + foe.dmg);
}

console.log('— 少女乐队：压制目标受冲击伤害翻倍 —');
{
  const g = fresh();
  put(g, 'P1', 'x_kessoku_4', 0);             // 河源木桃香：压制目标冲击翻倍
  const anwa = put(g, 'P1', 'x_kessoku_3', 1); // 冲击额外 30
  const foe = put(g, 'P2', 'u_yan_1', 0, 300);
  foe.suppress = 1;
  g.me('P1').ap = 5;
  const r = g.action('P1', { type: 'attack', uid: anwa.uid, target: { kind: 'unit', uid: foe.uid } });
  ok(r.ok, '攻击应当成功');
  ok(foe.dmg === 70, '10 攻 + (30 × 2) = 70，实际 ' + foe.dmg);
}

console.log('— 少女乐队：己方反击时抽 1 张 —');
{
  const g = fresh();
  put(g, 'P1', 'x_kessoku_4', 0);              // 提供“反击抽牌”光环
  const guard = put(g, 'P1', 'x_kessoku_2', 1, 200); // 反击 10
  const atk = put(g, 'P2', 'u_yan_1', 0, 100);
  g.me('P2').ap = 5;
  g.active = 'P2';
  const before = g.me('P1').hand.length;
  const r = g.action('P2', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: guard.uid } });
  ok(r.ok, '攻击应当成功');
  ok(g.me('P1').hand.length === before + 1, '己方反击应抽 1 张，实际手牌 ' + g.me('P1').hand.length);
}

console.log('— 少女乐队：不登校把反击+防御变成攻击 —');
{
  const g = fresh();
  const u = put(g, 'P1', 'x_kessoku_2', 0); // 反击 10，无防御
  g.me('P1').ap = 9;
  const i = giveHand(g, 'P1', 'x_kessoku_c1');
  const r = g.action('P1', { type: 'command', hand: i, target: { kind: 'unit', uid: u.uid } });
  ok(r.ok, '不登校应当可用');
  ok(u.atk === 25, '15 攻 + 10 反击 = 25，实际 ' + u.atk);
  ok(u.kw.impact, '应获得冲击');
  ok(u.attacksLeft === u.maxAttacks, '应恢复攻击次数');
}

console.log('— 迷途之子：对压制单位 +10 攻击 —');
{
  const g = fresh();
  const rana = put(g, 'P1', 'x_mayfly_1', 0); // 10 攻，对压制 +10
  const foe = put(g, 'P2', 'u_yan_1', 0, 200);
  foe.suppress = 1;
  g.me('P1').ap = 5;
  const r = g.action('P1', { type: 'attack', uid: rana.uid, target: { kind: 'unit', uid: foe.uid } });
  ok(r.ok, '攻击应当成功');
  ok(foe.dmg === 20, '10 + 10 = 20，实际 ' + foe.dmg);
}

console.log('— 迷途之子：追击才抽牌 —');
{
  const g = fresh();
  const rana = put(g, 'P1', 'x_mayfly_1', 0);
  const foe = put(g, 'P2', 'u_yan_1', 0, 300);
  g.me('P1').ap = 5;
  const before = g.me('P1').hand.length;
  g.action('P1', { type: 'attack', uid: rana.uid, target: { kind: 'unit', uid: foe.uid } });
  ok(g.me('P1').hand.length === before, '目标未受伤时（追击不成立）不应抽牌');
  const rana2 = put(g, 'P1', 'x_mayfly_1', 1);
  const before2 = g.me('P1').hand.length;
  g.me('P1').ap = 5;
  g.action('P1', { type: 'attack', uid: rana2.uid, target: { kind: 'unit', uid: foe.uid } });
  ok(g.me('P1').hand.length === before2 + 1, '目标已受伤时追击应抽 1 张');
}

console.log('— 迷途之子：立希的两种部署 —');
{
  const g = fresh();
  const foe = put(g, 'P2', 'u_yan_1', 0);
  const rikki = put(g, 'P1', 'x_mayfly_2', 0);
  const hand0 = g.me('P1').hand.length;
  g.me('P1').ap = 0;
  g.fire(rikki, 'onDeploy', {});
  ok(foe.suppress === 1, '没有 Ⅳ 级时应压制 1 张敌方单位');
  ok(g.me('P1').hand.length === hand0 + 1, '没有 Ⅳ 级时应抽 1 张');
  ok(g.me('P1').ap === 0, '没有 Ⅳ 级时不应获得行动点');

  const g2 = fresh();
  put(g2, 'P1', 'x_kessoku_4', 0); // Ⅳ 级占位
  const rikki2 = put(g2, 'P1', 'x_mayfly_2', 1);
  g2.me('P1').ap = 0;
  g2.fire(rikki2, 'onDeploy', {});
  ok(g2.me('P1').ap === 1, '有 Ⅳ 级时应 +1 行动点，实际 ' + g2.me('P1').ap);
}

console.log('— 迷途之子：素世削耐久并压制相邻 —');
{
  const g = fresh();
  const a = put(g, 'P2', 'u_yan_1', 0);
  const b = put(g, 'P2', 'u_yan_1', 1);
  const c = put(g, 'P2', 'u_yan_1', 2);
  const soyo = put(g, 'P1', 'x_mayfly_3', 0);
  g.fire(soyo, 'onDeploy', {});
  const hurt = [a, b, c].filter((u) => u.dur < 3);
  ok(hurt.length === 1, '应只有 1 张敌方单位被削耐久');
  const idx = [a, b, c].indexOf(hurt[0]);
  const neighbors = [a, b, c].filter((u, i) => Math.abs(i - idx) === 1);
  ok(neighbors.every((u) => u.suppress === 1), '被削耐久单位的相邻单位应被压制');
}

console.log('— 迷途之子：重组除外手牌换行动点 —');
{
  const g = fresh();
  g.me('P1').hand = [{ cid: 'x_kessoku_5', uses: 0 }, { cid: 'x_mayfly_5', uses: 0 }];
  g.me('P1').ap = 9;
  const i = giveHand(g, 'P1', 'x_mayfly_c2');
  const r = g.action('P1', { type: 'command', hand: i });
  ok(r.ok, '重组应当可用');
  ok(g.me('P1').exile.length === 2, '应除外 2 张手牌');
  ok(g.me('P1').ap >= 9 - 0 + 5 + 5 - 0, '行动点应至少增加 10（两张 Ⅴ 级），实际 ' + g.me('P1').ap);
}

console.log('— Another：进入墓地时双方抽牌 —');
{
  const g = fresh();
  const u = put(g, 'P1', 'x_another_2', 0, 100);
  const h1 = g.me('P1').hand.length;
  const h2 = g.me('P2').hand.length;
  g.killUnit(u, true);
  ok(g.me('P1').hand.length === h1 + 2, '自己应抽 2 张');
  ok(g.me('P2').hand.length === h2 + 2, '对手也应抽 2 张');
}

console.log('— Another：进墓地时敌方弃 1 张 —');
{
  const g = fresh();
  const u = put(g, 'P1', 'x_another_1', 0, 100);
  g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
  const before = g.me('P2').hand.length;
  g.killUnit(u, true);
  ok(g.me('P2').hand.length === before - 1, '敌方应弃 1 张手牌');
  ok(g.me('P2').grave.length === 1, '弃掉的牌应进敌方阵亡区');
}

console.log('— Another：从墓地召回 —');
{
  const g = fresh();
  g.me('P1').grave = ['x_another_2'];
  g.me('P1').hand = [];
  g.applyEffect('P1', null, { op: 'recall', from: 'grave', value: 1 }, {});
  ok(g.me('P1').grave.indexOf('x_another_2') < 0, '召回的牌应离开阵亡区');
  ok(g.me('P1').hand.some((c) => c.cid === 'x_another_2'), '召回的牌应回到手牌');

  // 见崎鸣：部署时会先召回、再弃 3 张手牌，这里只验证流程不报错
  const g2 = fresh();
  g2.me('P1').grave = ['x_another_2', 'x_another_4'];
  const mei = put(g2, 'P1', 'x_another_6', 0);
  g2.fire(mei, 'onDeploy', {});
  ok(true, '见崎鸣的部署流程应正常结束');
}

console.log('— Another：合宿只能使用 2 次且全体获得凋亡 —');
{
  const g = fresh();
  const u = put(g, 'P1', 'x_another_2', 0);
  g.me('P1').ap = 99;
  const i1 = giveHand(g, 'P1', 'x_another_c3');
  ok(g.action('P1', { type: 'command', hand: i1 }).ok, '第 1 次合宿应可用');
  ok(u.kw.wither, '场上单位应获得凋亡');
  g.me('P1').ap = 99;
  const i2 = giveHand(g, 'P1', 'x_another_c3');
  ok(g.action('P1', { type: 'command', hand: i2 }).ok, '第 2 次合宿应可用');
  g.me('P1').ap = 99;
  const i3 = giveHand(g, 'P1', 'x_another_c3');
  const r3 = g.action('P1', { type: 'command', hand: i3 });
  ok(!r3.ok, '第 3 次合宿应被拒绝');
}

console.log('— 第二批：三套卡组已转正 —');
{
  const ids = DB.decks.filter((d) => !d.wip).map((d) => d.id);
  ['blackrock', 'higurashi', 'keion'].forEach((id) => ok(ids.indexOf(id) >= 0, id + ' 应当已经去掉 wip'));
}

console.log('— 黑岩：战轮妖精阵亡，双方各弃 1 —');
{
  const g = fresh();
  const u = put(g, 'P1', 'x_blackrock_1', 0);
  g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g.killUnit(u, true);
  ok(g.me('P1').hand.length === 1, '自己应弃 1 张，实际 ' + g.me('P1').hand.length);
  ok(g.me('P2').hand.length === 1, '对手应弃 1 张，实际 ' + g.me('P2').hand.length);
}

console.log('— 黑岩：黑金锯手遏制 / 没有目标就弃牌 —');
{
  const g = fresh();
  const foe = put(g, 'P2', 'u_yan_1', 0);
  const saw = put(g, 'P1', 'x_blackrock_2', 0);
  g.fire(saw, 'onDeploy', {});
  ok(foe.suppress === 1, '有敌方单位时应被遏制 1 层，实际 ' + foe.suppress);

  const g2 = fresh();
  const saw2 = put(g2, 'P1', 'x_blackrock_2', 0);
  g2.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }];
  g2.fire(saw2, 'onDeploy', {});
  ok(g2.me('P2').hand.length === 0, '没有目标时应改为敌方弃 1 张');
}

console.log('— 黑岩：死亡主宰在手牌里累积 +20/+20 —');
{
  const g = fresh();
  g.me('P2').hand = [{ cid: 'x_blackrock_3', uses: 0 }];
  g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
  g.discardRandom('P1', 1);
  const h = g.me('P2').hand[0];
  ok(h.hAtk === 20 && h.hHp === 20, '敌方弃 1 张后手牌应累计 +20/+20，实际 ' + h.hAtk);
  const unit = g.placeUnit('P2', h, 'x_blackrock_3');
  ok(unit.atkMod === 20, '部署时应把累积加成带上，实际 ' + unit.atkMod);
}

console.log('— 黑岩：黑岩射手击杀，敌方弃 2 —');
{
  const g = fresh();
  const atk = put(g, 'P1', 'x_blackrock_4', 0);
  const foe = put(g, 'P2', 'u_yan_1', 0, 5);
  g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g.me('P1').ap = 9;
  const r = g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: foe.uid } });
  ok(r.ok, '攻击应当成功');
  ok(g.me('P2').hand.length === 1, '击杀后敌方应弃 2 张，实际 ' + g.me('P2').hand.length);
}

console.log('— 黑岩：力量不能由 Ⅳ 升变 —');
{
  const g = fresh();
  const mat = put(g, 'P1', 'x_blackrock_4', 0);
  const i = giveHand(g, 'P1', 'x_blackrock_5');
  g.me('P1').ap = 9;
  const r = g.action('P1', { type: 'upgrade', hand: i, slot: 0, materials: [mat.uid] });
  ok(!r.ok && /无法由/.test(r.error), '应当拒绝由 Ⅳ 升变，实际 ' + JSON.stringify(r));
}

console.log('— 黑岩：抽牌封锁（由宇 / 力量）—');
{
  const g = fresh();
  put(g, 'P2', 'x_blackrock_7', 0); // 由宇
  const before = g.me('P1').hand.length;
  g.draw('P1', 1, '回合开始');
  ok(g.me('P1').hand.length === before, '由宇在场时双方回合开始都不能抽牌');

  const g2 = fresh();
  put(g2, 'P1', 'x_blackrock_5', 0); // 力量
  const b2 = g2.me('P2').hand.length;
  g2.draw('P2', 1, '未使用行动点');
  ok(g2.me('P2').hand.length === b2, '力量在场时敌方回合结束不能抽牌');
}

console.log('— 黑岩：狂岩射手击杀，双方各弃 3 —');
{
  const g = fresh();
  const atk = put(g, 'P1', 'x_blackrock_6', 0);
  const foe = put(g, 'P2', 'u_yan_1', 0, 5);
  g.me('P1').hand = new Array(5).fill({ cid: 'u_yan_1', uses: 0 });
  g.me('P2').hand = new Array(5).fill({ cid: 'u_yan_1', uses: 0 });
  g.me('P1').ap = 9;
  g.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: foe.uid } });
  ok(g.me('P1').hand.length === 2 && g.me('P2').hand.length === 2, '双方都应弃 3 张');
}

console.log('— 黑岩：暴走完全遏制最低单位并检索额外卡 —');
{
  const g = fresh();
  const low = put(g, 'P1', 'x_blackrock_1', 0);
  const foeLow = put(g, 'P2', 'u_yan_1', 0);
  const big = put(g, 'P2', 'x_blackrock_4', 1);
  const i = giveHand(g, 'P1', 'x_blackrock_c3');
  g.me('P1').ap = 9;
  const r = g.action('P1', { type: 'command', hand: i });
  ok(r.ok, '暴走应当可用');
  ok(low.suppress === 2, '最低等级单位应被完全遏制（2 层），实际 ' + low.suppress);
  ok(foeLow.suppress === 2, '敌方最低等级单位也应被完全遏制');
  ok(big.suppress === 0, '更高等级的单位不应被遏制');
  ok(g.me('P1').hand.some((c) => c.cid === 'x_blackrock_6' || c.cid === 'x_blackrock_7'), '应检索到狂岩射手或由宇');
}

console.log('— 黑岩：小小鸟把阵亡区单位变成装备并修复 —');
{
  const g = fresh();
  const big = put(g, 'P1', 'x_blackrock_4', 0, 75);
  big.dmg = 40;
  g.me('P1').grave = ['u_yan_2', 'u_yan_3'];
  g.me('P1').ap = 9;
  const i = giveHand(g, 'P1', 'x_blackrock_c2');
  const r = g.action('P1', { type: 'command', hand: i, target: { side: 'ally', uid: big.uid } });
  ok(r.ok, '小小鸟应当可用');
  ok(big.equip.length === 2, '应继承 2 张装备，实际 ' + big.equip.length);
  ok(big.dmg === 0, '应被修复，实际 dmg ' + big.dmg);
}

console.log('— 寒蝉：梨花回合结束抽 1 弃 1 并对己方 10 伤害 —');
{
  const g = fresh();
  const rika = put(g, 'P1', 'x_higurashi_1', 0, 100);
  put(g, 'P1', 'u_yan_1', 1, 100);
  g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g.fire(rika, 'onTurnEnd', {});
  ok(g.me('P1').hand.length === 2, '抽 1 弃 1 后手牌数不变，实际 ' + g.me('P1').hand.length);
  const hurt = g.me('P1').field.filter(Boolean).reduce((n, u) => n + u.dmg, 0);
  ok(hurt === 10, '应对随机己方单位造成 10 伤害，实际 ' + hurt);
}

console.log('— 寒蝉：沙都子受伤，双方各弃 1 并抽回 —');
{
  const g = fresh();
  const sato = put(g, 'P1', 'x_higurashi_2', 0, 100);
  g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g.me('P2').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g.damageUnit(sato, 10, {});
  ok(g.me('P1').hand.length === 1, '自己应弃 1 张（沙都子本身没被弃），实际 ' + g.me('P1').hand.length);
  ok(g.me('P2').hand.length === 1, '对手应弃 1 张');
  // 沙都子自己被弃掉时才抽 1
  g.me('P1').hand = [{ cid: 'x_higurashi_2', uses: 0 }];
  const h0 = g.me('P1').hand.length;
  g.toDiscard('P1', 'x_higurashi_2');
  ok(g.me('P1').hand.length === h0 + 1, '沙都子被弃掉时应抽 1 张');
}

console.log('— 寒蝉：魅音/诗音与御灶神流转 —');
{
  const g = fresh();
  const mion = put(g, 'P1', 'x_higurashi_3', 0);
  g.fire(mion, 'onDeploy', {});
  ok(g.me('P2').discard.indexOf('x_higurashi_ct1') >= 0, '部署应把御灶神放进敌方弃牌区');
  g.killUnit(mion, true);
  ok(g.me('P1').discard.indexOf('x_higurashi_6') >= 0, '阵亡应把诗音放进自己弃牌区');

  const g2 = fresh();
  const shion = put(g2, 'P1', 'x_higurashi_6', 0);
  g2.me('P2').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g2.fire(shion, 'onDeploy', {});
  ok(g2.me('P2').hand.length === 1, '诗音部署应让敌方弃掉所有御灶神');
  g2.killUnit(shion, true);
  ok(g2.me('P1').deck.indexOf('x_higurashi_3') >= 0, '诗音阵亡应把魅音洗进牌库');
}

console.log('— 寒蝉：圭一洗牌库/掉血成长 —');
{
  const g = fresh();
  const kei = put(g, 'P1', 'x_higurashi_4', 0);
  g.me('P1').deck = [];
  g.me('P1').discard = ['u_yan_1'];
  g.draw('P1', 1, '效果');
  ok(kei.atkMod === 5 && kei.hpMod === 5, '洗牌库后应永久 +5/+5，实际 ' + kei.atkMod);
  g.damagePlayer('P1', 1, null);
  ok(kei.atkMod === 10, '失去生命后应再 +5/+5，实际 ' + kei.atkMod);
}

console.log('— 寒蝉：礼奈受伤加御灶神，己方伤害才 +20/+20 —');
{
  const g = fresh();
  const rena = put(g, 'P1', 'x_higurashi_5', 0, 200);
  const foe = put(g, 'P2', 'u_yan_1', 0, 200);
  g.damageUnit(rena, 10, { source: foe });
  ok(g.me('P1').discard.filter((c) => c === 'x_higurashi_ct1').length >= 2, '受伤应加 2 张御灶神进弃牌区');
  ok(rena.atkMod === 0, '敌方伤害不应给自己 +20');
  const before = rena.atkMod;
  g.damageUnit(rena, 10, { source: rena });
  ok(rena.atkMod === before + 20, '己方伤害应 +20/+20，实际 ' + rena.atkMod);
}

console.log('— 寒蝉：一切都会结束 / 惩罚 / 雏见泽 —');
{
  const g = fresh();
  const u = put(g, 'P1', 'u_yan_1', 0, 100);
  const b = put(g, 'P2', 'u_yan_1', 0, 100);
  g.me('P1').hand = [];
  g.me('P1').ap = 9;
  const life = g.me('P1').life;
  let i = giveHand(g, 'P1', 'x_higurashi_c1');
  ok(g.action('P1', { type: 'command', hand: i }).ok, '一切都会结束应当可用');
  ok(g.me('P1').life === life + 2, '生命应 +2，实际 ' + (g.me('P1').life - life));
  ok(g.me('P1').hand.filter((c) => c.cid === 'x_higurashi_ct1').length === 0, '拿 2 张后应再弃掉');

  const g2 = fresh();
  const mid = put(g2, 'P2', 'u_yan_1', 1, 100);
  const left = put(g2, 'P2', 'u_yan_1', 0, 100);
  const right = put(g2, 'P2', 'u_yan_1', 2, 100);
  g2.me('P1').ap = 9;
  const j = giveHand(g2, 'P1', 'x_higurashi_c2');
  ok(g2.action('P1', { type: 'command', hand: j, target: { side: 'foe', uid: mid.uid } }).ok, '惩罚应当可用');
  ok(mid.dmg === 50, '目标应受 50 伤害，实际 ' + mid.dmg);
  ok(left.suppress === 1 && right.suppress === 1, '相邻单位应被压制');

  const g3 = fresh();
  put(g3, 'P1', 'u_yan_1', 0, 100);
  put(g3, 'P2', 'u_yan_1', 0, 100);
  g3.me('P1').hand = [{ cid: 'x_higurashi_ct1', uses: 0 }, { cid: 'x_higurashi_ct1', uses: 0 }];
  g3.me('P1').ap = 9;
  const k = giveHand(g3, 'P1', 'x_higurashi_c3');
  ok(g3.action('P1', { type: 'command', hand: k }).ok, '雏见泽症候群应当可用');
  ok(g3.me('P1').hand.filter((c) => c.cid === 'x_higurashi_ct1').length === 0, '应弃掉所有御灶神');
  ok(g3.active === 'P2', '结算后应结束回合，实际 active ' + g3.active);
}

console.log('— 轻音：小佐和给新部署单位 +10/+10 —');
{
  const g = fresh();
  put(g, 'P1', 'x_keion_1', 0);
  const i = giveHand(g, 'P1', 'u_yan_1');
  g.me('P1').ap = 9;
  g.action('P1', { type: 'deploy', hand: i, slot: 1 });
  const fresh1 = g.me('P1').field[1];
  ok(fresh1.atkMod === 10 && fresh1.hpMod === 10, '新部署单位应 +10/+10，实际 ' + fresh1.atkMod);
}

console.log('— 轻音：和 / 梓 的条件加成与直接部署 —');
{
  const g = fresh();
  const wa = put(g, 'P1', 'x_keion_2', 0);
  ok(wa.atk === 35, '唯一最高等级时和应 +10/+10，实际 ' + wa.atk);

  const g2 = fresh();
  put(g2, 'P1', 'x_keion_5', 0); // Ⅳ 级，比和更高
  const before = g2.me('P1').hand.length;
  const i = giveHand(g2, 'P1', 'x_keion_2');
  g2.me('P1').ap = 9;
  const r = g2.action('P1', { type: 'deploy', hand: i, slot: 1 });
  ok(r.ok, '和不是唯一最高等级时应可直接部署');
  ok(g2.me('P1').hand.length === before + 1, '直接部署应当抽 1 张');

  const g3 = fresh();
  const az = g3.placeUnit('P1', { cid: 'x_keion_3' }, 'x_keion_3');
  g3.me('P1').field[0] = az;
  ok(az.sick === false, '唯一最高等级时梓应迅速');
  const g4 = fresh();
  put(g4, 'P1', 'x_keion_5', 0);
  const az4 = g4.placeUnit('P1', { cid: 'x_keion_3' }, 'x_keion_3');
  ok(az4.sick === true, '不是唯一最高等级时梓不应迅速');
  const az2 = put(g4, 'P1', 'x_keion_3', 1);
  ok(az2.atk === 45, '不是唯一最高等级时梓应 +20/+20，实际 ' + az2.atk);
}

console.log('— 轻音：律抽牌 / 澪的条件分支 —');
{
  const g = fresh();
  put(g, 'P1', 'x_keion_4', 0); // Ⅲ
  put(g, 'P1', 'x_keion_5', 1); // Ⅳ
  const ritsu = put(g, 'P1', 'x_keion_5', 2);
  const before = g.me('P1').hand.length;
  g.fire(ritsu, 'onDeploy', {});
  ok(g.me('P1').hand.length === before + 4, '2 张 ≥Ⅲ 应抽 4 张，实际 ' + (g.me('P1').hand.length - before));

  const g2 = fresh();
  put(g2, 'P1', 'x_keion_4', 0);
  put(g2, 'P1', 'x_keion_5', 1);
  const mio = put(g2, 'P1', 'x_keion_6', 2);
  g2.fire(mio, 'onDeploy', {});
  ok(mio.atkMod === 40, '2 张其它 ≥Ⅲ 应 +40/+40，实际 ' + mio.atkMod);

  const g3 = fresh();
  const foe = put(g3, 'P2', 'u_yan_1', 0);
  const mio2 = put(g3, 'P1', 'x_keion_6', 0);
  g3.fire(mio2, 'onDeploy', {});
  ok(foe.suppress === 1, '没有其它 ≥Ⅲ 时应压制攻击更低的单位');
}

console.log('— 轻音：唯的全体加成 / 指令免疫 / 结束回合 —');
{
  const g = fresh();
  put(g, 'P1', 'x_keion_4', 0); // Ⅲ
  put(g, 'P1', 'x_keion_5', 1); // Ⅳ
  const wei = g.placeUnit('P1', { cid: 'x_keion_7' }, 'x_keion_7');
  g.me('P1').field.push(null);
  g.me('P1').field[2] = wei;
  g.recalcAll();
  g.fire(wei, 'onDeploy', {});
  g.afterDeploy('P1', wei, DB.cards.x_keion_7);
  ok(wei.atkMod === 30, '己方 3 张 ≥Ⅲ（含自己）应 +30/+30，实际 ' + wei.atkMod);
  ok(g.active === 'P2', '唯部署后应结束回合');
  const g2 = fresh();
  put(g2, 'P1', 'x_keion_4', 0);
  put(g2, 'P1', 'x_keion_5', 1);
  put(g2, 'P1', 'x_keion_3', 2);
  const wei2 = put(g2, 'P1', 'x_keion_7', 3);
  ok(g2.me('P1').field.filter(Boolean).every((u) => u.kw.immuneCmd), '≥3 张时己方全体应不受敌方指令影响');
  wei2.dmg = 30;
  g2.fire(wei2, 'onTurnEnd', {});
  ok(wei2.hp === wei2.hpMax, '≥3 张时回合结束应修复己方全体');
}

console.log('— 轻音：忧不占槽 / 攻击回行动点 / 滑滑蛋 —');
{
  const g = fresh();
  put(g, 'P1', 'u_yan_1', 0);
  put(g, 'P1', 'u_yan_1', 1);
  put(g, 'P1', 'u_yan_1', 2);
  const i = giveHand(g, 'P1', 'x_keion_8');
  g.me('P1').ap = 9;
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
  ok(r.ok, '忧应当可以不占槽部署');
  const yu = g.me('P1').field[3];
  ok(yu && yu.cardId === 'x_keion_8', '忧应追加到第 4 个位置');

  const g2 = fresh();
  put(g2, 'P2', 'u_yan_1', 0, 100);
  const yu2 = put(g2, 'P1', 'x_keion_8', 1);
  const atk = put(g2, 'P1', 'u_yan_1', 0);
  g2.me('P1').ap = 5;
  const ap0 = g2.me('P1').ap;
  g2.action('P1', { type: 'attack', uid: atk.uid, target: { kind: 'unit', uid: g2.me('P2').field[0].uid } });
  ok(g2.me('P1').ap === ap0, '忧的 +1 行动点应抵消攻击消耗，实际 ' + g2.me('P1').ap);

  const g3 = fresh();
  const foe = put(g3, 'P2', 'u_yan_1', 0, 100);
  g3.me('P1').ap = 9;
  const j = giveHand(g3, 'P1', 'x_keion_c3');
  ok(g3.action('P1', { type: 'command', hand: j, target: { side: 'foe', uid: foe.uid } }).ok, '滑滑蛋应当可用');
  ok(foe.stunned, '目标应被眩晕');
  const k = giveHand(g3, 'P1', 'u_yan_1');
  g3.me('P1').ap = 9;
  g3.action('P1', { type: 'deploy', hand: k, slot: 0 });
  ok(g3.me('P1').field[0].atkMod === 20, '之后部署的单位应 +20/+20，实际 ' + g3.me('P1').field[0].atkMod);
  g3.endTurn('P1');
  g3.endTurn('P1');
  ok(g3.me('P1').field[0].atkMod === 0, '两个己方回合结束后加成应失效，实际 ' + g3.me('P1').field[0].atkMod);
}

console.log('— 轻音：茶与放学后茶会 —');
{
  const g = fresh();
  const u = put(g, 'P1', 'u_yan_1', 0);
  g.me('P1').ap = 9;
  const i = giveHand(g, 'P1', 'x_keion_ct1');
  ok(g.action('P1', { type: 'command', hand: i }).ok, '茶应当可用');
  ok(u.atkMod === 10, '己方全体应 +10/+10');
  ok(g.me('P1').exile.indexOf('x_keion_ct1') >= 0, '茶是一次性，用后应除外');

  const g2 = fresh();
  g2.me('P1').ap = 9;
  const j = giveHand(g2, 'P1', 'x_keion_c1');
  ok(g2.action('P1', { type: 'command', hand: j }).ok, '放学后茶会应当可用');
  ok(g2.me('P1').hand.filter((c) => c.cid === 'x_keion_ct1').length === 1, '应拿 1 张茶，且手牌里最多 1 张');
}

/* ================= 第三批：装置系统 · GQuX / BLACK SOULS 2 ================= */

console.log('— 第三批：两套装置卡组已转正 —');
{
  const ids = DB.decks.filter((d) => !d.wip).map((d) => d.id);
  ['gqux', 'blacksouls2'].forEach((id) => ok(ids.indexOf(id) >= 0, id + ' 应当已经去掉 wip'));
  const gq = DB.decks.find((d) => d.id === 'gqux');
  ok(gq.parts && gq.parts.some((p) => p.indexOf('装置') >= 0), '卡组说明应写出装置机制');
}

console.log('— 装置：不占部署槽、军警加成、可装备 —');
{
  const g = fresh();
  g.me('P1').ap = 10;
  const mat = put(g, 'P1', 'x_gqux_1', 0);
  put(g, 'P1', 'x_gqux_1', 1);                 // 留一个军警在场上给装置加成
  const i = giveHand(g, 'P1', 'x_gqux_7');     // 浮游炮 Ⅱ
  const r = g.action('P1', { type: 'upgrade', hand: i, materials: [mat.uid] });
  ok(r.ok, '军警升变装置应当成功：' + (r.error || ''));
  const dev = g.me('P1').devices[0];
  ok(!!dev && dev.level === 2, '装置应进入 devices 区');
  ok(g.me('P1').field.filter(Boolean).length === 1, '装置不占部署槽，场上只应剩另一个军警');
  ok(dev.atk === 20 && dev.hp === 30, '军警应给装置 +10/+10，实际 ' + dev.atk + '/' + dev.hp);

  const host = g.me('P1').field[1];
  ok(g.action('P1', { type: 'attach', uid: dev.uid, host: host.uid }).ok, '装置应当可以装备');
  ok(host.atk === 20 && host.hpMax === 45, '宿主应 +20/+30，实际 ' + host.atk + '/' + host.hpMax);
  ok(g.me('P1').devices.length === 0, '装备后装置离场');
}

console.log('— 装置：GQuX 装备额外 +20 防御 / +20 反击 —');
{
  const g = fresh();
  g.me('P1').ap = 10;
  const host = put(g, 'P1', 'u_yan_1', 0);
  const dev = g.makeUnit('x_gqux_12', 'P1');
  g.me('P1').devices.push(dev);
  ok(g.action('P1', { type: 'attach', uid: dev.uid, host: host.uid }).ok, 'GQuX 应当可以装备');
  ok(host.equipDefBonus === 20, '应 +20 防御');
  ok(host.equipCounter === 20, '应 +20 反击');
}

console.log('— 装置：魔女有装备才迅速、隐匿 —');
{
  const g = fresh();
  const witch = put(g, 'P1', 'x_gqux_9', 0);
  g.recalcAll();
  ok(!witch.kw.swift && !witch.kw.stealth, '没有装备时不应有迅速/隐匿');
  witch.equip.push({ cid: 'x_gqux_7', atk: 10, hp: 20 });
  g.recalcAll();
  ok(witch.kw.swift && witch.kw.stealth, '有装备时应获得迅速/隐匿');
}

console.log('— 装置：损失耐久触发（怀表 / 星空 / 红之惨剧）—');
{
  const g = fresh();
  const foe = put(g, 'P2', 'u_yan_1', 0, 100);
  const watch = g.makeUnit('x_blacksouls2_7', 'P1');
  g.me('P1').devices.push(watch);
  g.endTurn('P2');                             // 轮到 P1，装置掉 1 耐久
  ok(watch.dur === 2, '怀表耐久应剩 2，实际 ' + watch.dur);
  ok(foe.dmg === 10, '怀表掉耐久应对敌方全体造成 10，实际 ' + foe.dmg);

  const g2 = fresh();
  const foe2 = put(g2, 'P2', 'u_yan_1', 0, 100);
  const star = g2.makeUnit('x_blacksouls2_8', 'P1');
  g2.me('P1').devices.push(star);
  g2.endTurn('P2');
  ok(foe2.dmg === 20, '星空掉耐久应对 1 张敌方单位造成 20，实际 ' + foe2.dmg);
}

console.log('— 装置：古兰吉涅尔把耐久耗尽的装置召回 —');
{
  const g = fresh();
  put(g, 'P1', 'x_blacksouls2_6', 0);
  const watch = g.makeUnit('x_blacksouls2_7', 'P1');
  watch.dur = 1;
  g.me('P1').devices.push(watch);
  g.endTurn('P2');
  ok(g.me('P1').devices.length === 0, '耐久耗尽的装置应离场');
  ok(g.me('P1').hand.some((h) => h.cid === 'x_blacksouls2_7'), '应被古兰吉涅尔召回手牌');
}

console.log('— 装置：柴郡猫给装置伤害 +5 —');
{
  const g = fresh();
  put(g, 'P2', 'u_yan_1', 0, 100);
  put(g, 'P1', 'x_blacksouls2_2', 0);           // 柴郡猫
  const watch = g.makeUnit('x_blacksouls2_7', 'P1');
  g.me('P1').devices.push(watch);
  g.endTurn('P2');
  ok(g.me('P2').field[0].dmg === 15, '10 + 5 = 15，实际 ' + g.me('P2').field[0].dmg);
}

console.log('— 装置：小红帽按装置数成长、紫毛复制攻血 —');
{
  const g = fresh();
  put(g, 'P1', 'x_blacksouls2_7', 0); // 占位
  const dev1 = g.makeUnit('x_blacksouls2_7', 'P1');
  const dev2 = g.makeUnit('x_blacksouls2_8', 'P1');
  g.me('P1').devices.push(dev1, dev2);
  const hood = put(g, 'P1', 'x_blacksouls2_5', 1);
  g.fire(hood, 'onDeploy', {});
  ok(hood.atk === 50 && hood.hpMod === 30, '2 台装置应 +30/+30，实际 ' + hood.atk + '/' + hood.hpMod);

  const g2 = fresh();
  put(g2, 'P1', 'x_gqux_1', 0);
  const z = put(g2, 'P1', 'x_gqux_4', 1);
  g2.fire(z, 'onDeploy', {});
  ok(z.equip.length === 1, '紫毛应装备 1 张，实际 ' + z.equip.length);
}

/* ================= 第四批：剩下 11 套全部接线 ================= */

console.log('— 全部卡组转正 —');
{
  const wip = DB.decks.filter((d) => d.wip);
  ok(wip.length === 0, '27 套卡组都不应再标“实验”，实际还剩 ' + wip.map((d) => d.id).join(','));
}

console.log('— 初始卡组：限制解除 —');
{
  const g = fresh();
  g.me('P1').ap = 9;
  const i = giveHand(g, 'P1', 'x_starter_c3');
  ok(g.action('P1', { type: 'command', hand: i }).ok, '限制解除应当可用');
  ok(g.me('P1').limitBreak && g.me('P1').limitBreak.turns === 3, '应持续 3 回合');
  const u = put(g, 'P1', 'x_starter_4', 0);
  ok(u.atk === 75, '≥Ⅳ 单位应 +10，实际 ' + u.atk);
}

console.log('— 未闻花名：修复、亡计、受伤加成 —');
{
  const g = fresh();
  const a = put(g, 'P1', 'x_anohana_1', 0);
  const hurt = put(g, 'P1', 'x_anohana_2', 1);
  hurt.dmg = 10;
  g.fire(a, 'onDeploy', {});
  ok(hurt.dmg === 0, '本间芽衣子部署应修复 1 张单位');

  const foe = put(g, 'P2', 'u_yan_1', 0, 100);
  foe.dmg = 10;
  put(g, 'P1', 'x_anohana_3', 2);
  g.damageUnit(foe, 10, { source: g.me('P1').field[2] });
  ok(foe.dmg >= 40, '受伤单位应多受 20，实际累计 ' + foe.dmg);

  const g2 = fresh();
  const doll = put(g2, 'P2', 'u_yan_1', 0, 100);
  const mei = put(g2, 'P1', 'x_anohana_7', 0);
  ok(g2.me('P1').devices.length === 0, '本间芽衣应在装置区，不应占槽');
  g2.fire(mei, 'onDeploy', {});
  ok(doll.dmg === 10, '装置部署应对其它单位造成 10');
}

console.log('— 凉宫：亡计补行动点、相邻加成、立即触发部署 —');
{
  const g = fresh();
  g.me('P1').ap = 2;
  g.fireCard('P1', 'x_haruhi_1', 'onGrave');
  ok(g.me('P1').ap === 3, '己方回合进入墓地应 +1 AP');

  const mid = put(g, 'P1', 'x_haruhi_2', 1);
  put(g, 'P1', 'u_yan_1', 0);
  g.fire(mid, 'onDeploy', {});
  ok(g.me('P1').field[0].atk === 20, '相邻单位应 +15（5→20）');

  const g2 = fresh();
  const god = put(g2, 'P1', 'x_haruhi_6', 0);
  put(g2, 'P1', 'x_haruhi_2', 1);
  const witness = put(g2, 'P1', 'u_yan_1', 2);
  g2.fire(god, 'onDeploy', {});
  ok(witness.atk > 5, '凉宫春日应触发其它单位的部署效果（相邻 +15）');
}

console.log('— 漆黑的子弹：失去生命 +1、无视等级 —');
{
  const g = fresh();
  put(g, 'P1', 'x_blackbullet_2', 0);
  const before = g.me('P2').life;
  g.damagePlayer('P2', 2);
  ok(before - g.me('P2').life === 3, '天童木更应让失去生命 +1');

  const g2 = fresh();
  const sp = put(g2, 'P1', 'x_blackbullet_4', 0);
  put(g2, 'P2', 'u_yan_1', 0);
  const r = g2.action('P1', { type: 'attack', uid: sp.uid, target: { kind: 'player' } });
  ok(r.ok, '斯普朗特应无视低等级单位攻击玩家：' + (r.error || ''));
  sp.attacksLeft = 1;
  g2.me('P1').ap = 9;
  g2.fire(sp, 'onGrave', {});
  ok(g2.me('P1').field.filter(Boolean).length === 1, '阵亡触发不应直接移除自己');
}

console.log('— NOeSIS：人偶装置、弃手牌加伤 —');
{
  const g = fresh();
  const doll = put(g, 'P1', 'x_noesis_6', 0);
  ok(doll.maxAttacks === 0, '人偶是装置，不能攻击');
  const handBefore = g.me('P1').hand.length;
  g.fireCard('P1', 'x_noesis_1', 'onGrave');
  ok(g.me('P1').hand.length === handBefore + 1, '遥进墓地应拿 1 张人偶');

  const g2 = fresh();
  const yoru = put(g2, 'P1', 'x_noesis_4', 0);
  const hb = g2.me('P1').hand.length;
  g2.fire(yoru, 'onDeploy', {});
  g2.fire(yoru, 'onAttack', { attackIndex: 1, attackTarget: put(g2, 'P2', 'u_yan_1', 0, 200) });
  ok(g2.me('P1').hand.length <= hb, '攻击前应弃手牌换伤害');
}

console.log('— 少女终末旅行：行动点压制、亡计 —');
{
  const g = fresh();
  g.fireCard('P1', 'x_shoujoend_1', 'onDeath');
  ok(g.me('P1').apDebt >= 1 && g.me('P2').apDebt >= 1, '废墟亡计应让双方下回合少 1 AP');

  const g2 = fresh();
  put(g2, 'P1', 'x_shoujoend_6', 0);
  g2.endTurn('P1');
  ok(g2.me('P2').ap === 2, '大雪应让回合开始失去 1 点行动点，实际 ' + g2.me('P2').ap);
}

console.log('— 摇曳百合：返回牌库顶、被返回成长 —');
{
  const g = fresh();
  put(g, 'P1', 'x_yuruyuri_1', 0);
  const foe = put(g, 'P2', 'u_yan_1', 0, 50);
  const handBeforeBounce = g.me('P2').hand.length;
  g.bounceUnit(foe, g.ownHasKw('P1', 'bounceToDeck'));
  ok(g.me('P2').deck[g.me('P2').deck.length - 1] === 'u_yan_1', '有池田千岁时返回牌库顶');
  ok(g.me('P2').hand.length === handBeforeBounce, '不应进入手牌');

  const g2 = fresh();
  const h = giveHand(g2, 'P1', 'x_yuruyuri_4');
  g2.me('P1').hand[h].hAtk = 0;
  const foe2 = put(g2, 'P2', 'u_yan_1', 0, 50);
  g2.bounceUnit(foe2, false);
  ok(g2.me('P1').hand[h].hAtk === 10, '双方每返回 1 张，绫乃应 +10/+10');
}

console.log('— 夏洛特：弃牌触发、放逐低等级 —');
{
  const g = fresh();
  const step = put(g, 'P1', 'x_charlotte_1', 0);
  g.me('P1').hand = [];
  g.fireCard('P1', 'x_charlotte_1', 'onDiscard');
  ok(g.me('P1').field[0].atk >= 10, '步未弃掉时应给己方单位 +10/+10');

  const g2 = fresh();
  const nao = put(g2, 'P1', 'x_charlotte_4', 0);
  const low = put(g2, 'P2', 'u_yan_1', 0, 60);
  g2.me('P1').hand = [];
  g2.fire(nao, 'onDeploy', {});
  ok(g2.me('P2').exile.indexOf(low.cardId) >= 0, '友利奈绪应放逐敌方 ≤Ⅱ 单位');
}

console.log('— 中二病：除外伤害、0 费指令双倍 —');
{
  const g = fresh();
  const yuta = put(g, 'P1', 'x_chuunibyou_6', 0);
  put(g, 'P2', 'u_yan_1', 0, 100);
  g.fire(yuta, 'onExile', {});
  ok(g.me('P2').field[0].dmg === 25, '勇太除外时应打敌方全体 25');

  const g2 = fresh();
  put(g2, 'P1', 'x_chuunibyou_7', 0);
  const target = put(g2, 'P1', 'u_yan_1', 1);
  g2.me('P1').ap = 9;
  const i = giveHand(g2, 'P1', 'x_chuunibyou_ct1');
  g2.action('P1', { type: 'command', hand: i, target: { side: 'ally', uid: target.uid } });
  ok(target.atk === 35, '六花在场时 0 费指令应触发 2 次（+30），实际 ' + target.atk);
}

console.log('— Little Busters：装备防御、修复、迅速与幻象 —');
{
  const g = fresh();
  const host = put(g, 'P1', 'u_op_3', 0); // 王下七武海 Ⅲ 50/50，无自身光环
  host.dmg = 20;
  g.me('P1').ap = 9;
  const src = put(g, 'P1', 'x_littlebusters_2', 1); // 黄毛 Ⅱ 0/30
  const ap0 = g.me('P1').ap;
  const r = g.action('P1', { type: 'equip', uid: src.uid, host: host.uid });
  ok(r.ok, '场上黄毛应能装备到更高等级单位：' + (r.error || ''));
  ok(host.equipDefBonus === 10, '应 +10 防御');
  ok(host.dmg === 0, '装备时应修复宿主');
  ok(host.atk === 50 && host.hpMax === 80, '黄毛应给宿主 +0/+30，实际 ' + host.atk + '/' + host.hpMax);
  ok(g.me('P1').ap === ap0, '黄毛装备不消耗行动点');
  ok(g.me('P1').field[1] === null, '黄毛离场后槽位空出');

  const g2 = fresh();
  const host2 = put(g2, 'P1', 'u_op_3', 0); // Ⅲ 50/50 无迅速
  const dur0 = host2.dur;
  const swiftSrc = put(g2, 'P1', 'x_littlebusters_3', 1); // 紫毛 Ⅱ 20/10 迅捷
  const rSwift = g2.action('P1', { type: 'equip', uid: swiftSrc.uid, host: host2.uid });
  ok(rSwift.ok, '场上紫毛应能装备到更高等级单位：' + (rSwift.error || ''));
  ok(host2.kw.swift === true, '紫毛装备后宿主获得迅速');
  ok(host2.dur === dur0 - 1, '紫毛装备后宿主耐久 -1，实际 ' + host2.dur);
  ok(host2.atk === 70 && host2.hpMax === 60, '紫毛应给宿主 +20/+10，实际 ' + host2.atk + '/' + host2.hpMax);
  ok(g2.me('P1').field[1] === null, '紫毛离场后槽位空出');

  const ph = put(g, 'P1', 'x_littlebusters_7', 2);
  ph.kw.phantasm = true;
  g.endTurn('P1');
  ok(ph.dead === true && g.me('P1').exile.indexOf('x_littlebusters_7') >= 0, '幻象应在回合结束时除外');
}

console.log('— 少女歌剧：部署补 AP、冲击 60 —');
{
  const g = fresh();
  put(g, 'P1', 'x_revuestar_5', 0);
  g.me('P1').ap = 2;
  const giraffe = put(g, 'P1', 'x_revuestar_1', 1);
  g.fire(giraffe, 'onDeploy', {});
  ok(g.me('P1').ap === 3, '有 ≥Ⅳ 时长颈鹿应 +1 AP');

  const g2 = fresh();
  const maya = put(g2, 'P1', 'x_revuestar_6', 0);
  const target = put(g2, 'P2', 'u_yan_1', 0, 100);
  g2.fire(maya, 'onAttack', { attackIndex: 1, attackTarget: target });
  ok(target.dmg === 60, '天堂真矢冲击应打 60，实际 ' + target.dmg);
}

console.log('— 固有：阿虚 / 原肠生物 / 那由多 / 六花 / 首席哥 —');
{
  const g = fresh();
  const aru = put(g, 'P1', 'x_haruhi_4', 0);
  const cost = put(g, 'P1', 'u_yan_1', 1);
  g.me('P1').grave = ['x_haruhi_2'];
  g.me('P1').discard = [];
  g.me('P1').hand = [];
  g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1'];
  g.fire(aru, 'onDeploy', {});
  ok(cost.dead === false && g.me('P1').hand.length === 0, '阿虚的固有不应再由部署自动触发');
  const r = g.action('P1', { type: 'inherent', uid: aru.uid });
  ok(r.ok, '阿虚应能手动发动固有：' + (r.error || ''));
  ok(cost.dead === true, '阿虚固有应消灭 1 张己方单位');
  ok(g.me('P1').hand.some((h) => h.cid === 'x_haruhi_2'), '应从阵亡区召回 1 张实玖瑠/刀锋女王');
  ok(g.me('P1').hand.some((h) => h.cid === 'u_yan_1'), '应抽 1 张牌');
  ok(g.me('P1').ap === 3, '阿虚固有不消耗行动点');
  ok(aru.inherentUsed === true, '阿虚本回合应已发动固有');
  ok(!g.action('P1', { type: 'inherent', uid: aru.uid }).ok, '阿虚同一张每回合只能发动一次');
}
{
  const g = fresh();
  const aru = put(g, 'P1', 'x_haruhi_4', 0);
  g.me('P1').hand = [];
  const deckBefore = g.me('P1').deck.length;
  const r = g.action('P1', { type: 'inherent', uid: aru.uid });
  ok(!r.ok, '阿虚没有其它己方单位可消灭时应拒绝发动');
  ok(aru.inherentUsed === false && g.me('P1').hand.length === 0 && g.me('P1').deck.length === deckBefore, '拒绝时不消耗次数、不抽牌');
}
{
  const g = fresh();
  const worm = put(g, 'P1', 'x_blackbullet_1', 0);
  const cost = put(g, 'P1', 'u_yan_1', 1);
  g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
  g.me('P1').deck = ['u_yan_2', 'u_yan_2'];
  g.fire(worm, 'onDeploy', {});
  ok(cost.dead === false && g.me('P1').field[1] && g.me('P1').field[1].uid === cost.uid, '原肠生物的固有不应再由部署自动触发');
  const r = g.action('P1', { type: 'inherent', uid: worm.uid });
  ok(r.ok, '原肠生物应能手动发动固有：' + (r.error || ''));
  ok(cost.dead === true, '原肠生物固有应消灭 1 张友方单位');
  ok(g.me('P1').field.some((u) => u && u.cardId === 'u_yan_1' && u.uid !== cost.uid), '应免费部署手牌里的 Ⅰ 级单位');
  ok(g.me('P1').hand.length === 1 && g.me('P1').hand[0].cid === 'u_yan_2', '应抽 1 张牌，实际手牌 ' + g.me('P1').hand.length);
  ok(g.me('P1').ap === 3, '原肠生物固有不消耗行动点');
}
{
  const g = fresh();
  const worm = put(g, 'P1', 'x_blackbullet_1', 0);
  g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
  const r = g.action('P1', { type: 'inherent', uid: worm.uid });
  ok(!r.ok, '原肠生物没有其它己方单位可消灭时应拒绝发动');
  ok(worm.inherentUsed === false && g.me('P1').hand.length === 1, '拒绝时不应消耗手牌或次数');
}
{
  const g = fresh();
  const nayu = put(g, 'P1', 'x_noesis_7', 0);
  g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g.me('P1').deck = ['u_yan_1', 'u_yan_1', 'u_yan_1', 'u_yan_1'];
  g.fire(nayu, 'onDeploy', {});
  ok(g.me('P1').hand.length === 3, '那由多的固有不应再由部署自动触发');
  const atk0 = nayu.atk;
  const hp0 = nayu.hpMax;
  const r = g.action('P1', { type: 'inherent', uid: nayu.uid });
  ok(r.ok, '那由多应能手动发动固有：' + (r.error || ''));
  ok(nayu.atk === atk0 + 20 && nayu.hpMax === hp0 + 20, '弃 2 张手牌应 +20/+20，实际 ' + nayu.atk + '/' + nayu.hpMax);
  ok(g.me('P1').hand.length === 3, '弃 2 张再抽 2 张，手牌数量应不变');
  ok(g.me('P1').ap === 3, '那由多固有不消耗行动点');
}
{
  const g = fresh();
  const nayu = put(g, 'P1', 'x_noesis_7', 0);
  g.me('P1').hand = [];
  const r = g.action('P1', { type: 'inherent', uid: nayu.uid });
  ok(!r.ok, '那由多没有手牌时应拒绝发动固有');
  ok(nayu.inherentUsed === false, '拒绝时不应消耗回合次数');
}
{
  const g = fresh();
  const rikka = put(g, 'P1', 'x_chuunibyou_7', 0);
  g.me('P1').hand = [];
  g.me('P1').discard = ['u_yan_1'];
  g.fire(rikka, 'onDeploy', {});
  ok(g.me('P1').discard.length === 1, '六花的固有不应再由部署自动触发');
  const r = g.action('P1', { type: 'inherent', uid: rikka.uid });
  ok(r.ok, '六花应能手动发动固有：' + (r.error || ''));
  ok(g.me('P1').discard.length === 0 && g.me('P1').exile.indexOf('u_yan_1') >= 0, '应除外弃牌区顶的牌');
  ok(g.me('P1').hand.filter((h) => h.cid === 'x_chuunibyou_ct1').length === 1, '应按被除外牌的等级（Ⅰ→1）加入妄想');
  ok(g.me('P1').ap === 3, '六花固有不消耗行动点');
}
{
  const g = fresh();
  const rikka = put(g, 'P1', 'x_chuunibyou_7', 0);
  g.me('P1').discard = [];
  const r = g.action('P1', { type: 'inherent', uid: rikka.uid });
  ok(!r.ok, '六花弃牌区为空时应拒绝发动固有');
  ok(rikka.inherentUsed === false, '拒绝时不应消耗回合次数');
}
{
  const g = fresh();
  const chief = put(g, 'P1', 'x_gqux_2', 0);
  g.me('P1').hand = [{ cid: 'x_gqux_7', uses: 0 }, { cid: 'u_yan_1', uses: 0 }];
  g.me('P1').deck = ['u_yan_2', 'u_yan_2', 'u_yan_2'];
  g.fire(chief, 'onDeploy', {});
  ok(g.me('P1').hand.length === 2 && g.me('P1').exile.length === 0, '首席哥的固有不应再由部署自动触发');
  const r = g.action('P1', { type: 'inherent', uid: chief.uid });
  ok(r.ok, '首席哥应能手动发动固有：' + (r.error || ''));
  ok(g.me('P1').exile.indexOf('x_gqux_7') >= 0, '应除外手牌里的装置');
  ok(g.me('P1').hand.length === 3, '手牌 2 张 - 1 张装置 + 抽 2 张 = 3 张，实际 ' + g.me('P1').hand.length);
  ok(g.me('P1').ap === 3, '首席哥固有不消耗行动点');
}
{
  const g = fresh();
  const chief = put(g, 'P1', 'x_gqux_2', 0);
  g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }];
  const r = g.action('P1', { type: 'inherent', uid: chief.uid });
  ok(!r.ok, '首席哥手牌没有装置时应拒绝发动固有');
  ok(chief.inherentUsed === false && g.me('P1').hand.length === 1, '拒绝时不应消耗手牌或次数');
}

console.log(`\n✅ 实验卡组机制测试全部通过（${pass} 条断言）`);

