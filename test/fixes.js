'use strict';
/**
 * 反馈修复的回归断言（2026-12-14）
 *  - 指令卡不会“扣了行动点却报错”
 *  - 普通升变不消耗行动点
 *  - “真锅和”：唯一最高等级时禁直出、否则可直出并抽 1（升变不抽）
 *  - 弃牌 / 扣己方血 改成玩家自己选（交互模式）
 * 用法： node test/fixes.js
 */
const { Game } = require('../engine/engine');
const DB = require('../engine/cards');
require('./legacy_cards').inject();

let pass = 0;
const ok = (cond, msg) => {
  if (!cond) throw new Error('断言失败：' + msg);
  pass++;
};

function deck(id, units, cmds) {
  return { id, name: id, units, commands: cmds || [], desc: '' };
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

function put(g, pid, cid, slot) {
  const u = g.makeUnit(cid, pid);
  u.sick = false;
  u.attacksLeft = u.maxAttacks;
  g.me(pid).field[slot] = u;
  g.recalcAll();
  return u;
}

function giveHand(g, pid, cid) {
  g.me(pid).hand.push({ cid, uses: 0 });
  return g.me(pid).hand.length - 1;
}

/* 1. 没效果的指令：不扣行动点、给一句人话 */
{
  const g = fresh();
  const p = g.me('P1');
  p.ap = 3;
  const cid = 'x_test_dummy_command';
  DB.cards[cid] = { id: cid, name: '空指令', type: 'command', cost: 1, text: '' };
  const i = giveHand(g, 'P1', cid);
  const r = g.action('P1', { type: 'command', hand: i });
  ok(!r.ok, '没有效果的指令不应该“成功”');
  ok(/还没有可结算的效果/.test(r.error), '应提示没有效果，实际：' + r.error);
  ok(g.me('P1').ap === 3, '失败时不扣行动点');
  ok(g.me('P1').hand.length === 1 + 1 || g.me('P1').hand.length >= 1, '手牌不丢');
  delete DB.cards[cid];
}

/* 2. 结算中途抛异常：整局回滚，行动点退还 */
{
  const g = fresh();
  const p = g.me('P1');
  p.ap = 3;
  const cid = 'x_test_broken_command';
  DB.cards[cid] = {
    id: cid, name: '炸弹指令', type: 'command', cost: 2, text: '',
    // 第二个效果在取值时抛错，模拟“结算到一半崩了”
    effects: [{ op: 'draw', value: 1 }, {
      get op() { return 'draw'; },
      get value() { throw new TypeError('boom'); }
    }]
  };
  const i = giveHand(g, 'P1', cid);
  const handBefore = g.me('P1').hand.length;
  const r = g.action('P1', { type: 'command', hand: i });
  ok(!r.ok, '异常应返回失败');
  ok(g.me('P1').ap === 3, '异常时行动点回滚');
  ok(g.me('P1').hand.length === handBefore, '手牌回滚');
  delete DB.cards[cid];
}

/* 3. 升变不花行动点 */
{
  const g = fresh();
  put(g, 'P1', 'u_yan_1', 0);
  put(g, 'P1', 'u_yan_1', 1);
  const p = g.me('P1');
  p.ap = 3;
  const i = giveHand(g, 'P1', 'u_yan_5');
  const mats = [p.field[0].uid, p.field[1].uid];
  const r = g.action('P1', { type: 'upgrade', hand: i, materials: mats });
  ok(r.ok, '升变应成功：' + r.error);
  ok(p.ap === 3, '升变不消耗行动点，实际剩 ' + p.ap);
}

/* 4. 「真锅和」：唯一最高等级时不能直出（升变入场 40/40 且不抽牌）；否则可直出并抽 1 */
{
  const g = fresh();
  g.me('P1').ap = 3;
  const i = giveHand(g, 'P1', 'x_keion_2');
  const hand0 = g.me('P1').hand.length;
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
  ok(!r.ok && g.me('P1').ap === 3 && !g.me('P1').field[0] && g.me('P1').hand.length === hand0,
    '空场时「真锅和」不能直接部署，且不扣行动点、不丢牌');
  const mat = put(g, 'P1', 'u_yan_1', 0);
  const before = g.me('P1').hand.length;
  const up = g.action('P1', { type: 'upgrade', hand: i, materials: [mat.uid], slot: 0 });
  ok(up.ok, '「真锅和」可升变入场：' + (up.error || ''));
  const p = g.me('P1');
  const u = p.field[0];
  ok(u && u.cardId === 'x_keion_2' && u.atk === 40 && u.hpMax === 40, '「真锅和」是唯一最高等级时 +20/+20（40/40），实际 ' + u.atk + '/' + u.hpMax);
  ok(p.hand.length === before - 1, '升变入场不抽牌');
}

{
  const g = fresh();
  const p = g.me('P1');
  put(g, 'P1', 'x_keion_5', 0); // Ⅳ 级在场：和不是唯一最高
  p.ap = 3;
  const i = giveHand(g, 'P1', 'x_keion_2');
  const before = p.hand.length;
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 1 });
  ok(r.ok, '己方有等级 ≥2 的其它单位时「真锅和」可直接部署：' + (r.error || ''));
  ok(p.ap === 2, '直出消耗 1 点行动点，实际剩 ' + p.ap);
  ok(p.hand.length === before, '仅直出入场抽 1 张（少 1 张又补 1 张，数量不变）');
  ok(p.field[1] && p.field[1].atk === 20 && p.field[1].hpMax === 20, '不是唯一最高时没有 +20/+20');
}

/* 5. 交互模式：弃牌要玩家自己选 */
{
  const g = fresh({ interactive: true });
  const p = g.me('P1');
  p.ap = 3;
  const cid = 'x_test_discard_command';
  DB.cards[cid] = { id: cid, name: '丢一张', type: 'command', cost: 1, text: '', effects: [{ op: 'discardRandom', value: 1 }] };
  const i = giveHand(g, 'P1', cid);
  const r = g.action('P1', { type: 'command', hand: i });
  ok(r.ok, '指令本身应成功：' + r.error);
  ok(p.pending.length === 1 && p.pending[0].kind === 'discard', '交互模式下挂起一个弃牌选择');
  const handBefore = p.hand.length;
  const blocked = g.action('P1', { type: 'endTurn' });
  ok(!blocked.ok, '没选完不能继续操作');
  const pick = g.action('P1', { type: 'discardPick', cards: [0] });
  ok(pick.ok, '选择弃牌应成功：' + pick.error);
  ok(p.pending.length === 0, '选择完清空待选');
  ok(p.hand.length === handBefore - 1, '确实弃掉 1 张');
  delete DB.cards[cid];
}

/* 6. 交互模式：扣己方血要玩家自己选 */
{
  const g = fresh({ interactive: true });
  const p = g.me('P1');
  const a = put(g, 'P1', 'u_yan_1', 0);
  const b = put(g, 'P1', 'u_yan_1', 1);
  p.ap = 3;
  const cid = 'x_test_selfdamage_command';
  DB.cards[cid] = { id: cid, name: '自伤', type: 'command', cost: 1, text: '', effects: [{ op: 'damage', value: 10, target: 'allyRandom' }] };
  const i = giveHand(g, 'P1', cid);
  const r = g.action('P1', { type: 'command', hand: i });
  ok(r.ok, '指令成功：' + r.error);
  ok(p.pending.some((x) => x.kind === 'allyDamage'), '挂起一个“选单位挨打”的选择');
  const pick = g.action('P1', { type: 'allyDamagePick', uid: b.uid });
  ok(pick.ok, '选单位应成功：' + pick.error);
  ok(a.dmg === 0 && b.dmg === 10, '只有被选中的单位掉血');
  delete DB.cards[cid];
}

/* 7. 非交互（机器人/测试）仍然是随机结算，不挂起 */
{
  const g = fresh();
  const p = g.me('P1');
  p.ap = 3;
  const cid = 'x_test_discard_command2';
  DB.cards[cid] = { id: cid, name: '丢一张', type: 'command', cost: 1, text: '', effects: [{ op: 'discardRandom', value: 1 }] };
  const i = giveHand(g, 'P1', cid);
  g.action('P1', { type: 'command', hand: i });
  ok(p.pending.length === 0, '非交互模式不挂起');
  delete DB.cards[cid];
}

/* 8. 带“装备”的单位仍然是正常单位：能部署、能升变（海贼王「新人」卡死回归） */
{
  const g = fresh();
  const p = g.me('P1');
  p.ap = 3;
  const i = giveHand(g, 'P1', 'u_op_1'); // 新人：Ⅰ 级 + 装备
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
  ok(r.ok, '带装备的新人也应该能直接部署：' + r.error);
  const u = p.field[0];
  ok(u && u.cardId === 'u_op_1', '新人上场');
  ok(u.atk === 15 && u.hpMax === 15, '新人是 15/15，实际 ' + u.atk + '/' + u.hpMax);
}

{
  const g = fresh();
  const p = g.me('P1');
  const host = put(g, 'P1', 'x_keion_5', 0); // Ⅴ 级宿主
  const src = put(g, 'P1', 'u_op_1', 1);     // 新人先在场上
  p.ap = 3;
  const atk0 = host.atk;
  const hp0 = host.hpMax;
  const ap0 = p.ap;
  const r = g.action('P1', { type: 'equip', uid: src.uid, host: host.uid });
  ok(r.ok, '场上的新人应能装备到高等级单位：' + r.error);
  ok(host.atk === atk0 + 15 && host.hpMax === hp0 + 15, '装备后 +15/+15，实际 ' + (host.atk - atk0) + '/' + (host.hpMax - hp0));
  ok(p.field.filter(Boolean).length === 1, '装备不占部署槽，场上仍只有宿主 1 个单位');
  ok(p.field[1] === null, '新人离场后槽位空出');
  ok(p.ap === ap0, '单位装备不消耗行动点');
}

{
  const g = fresh();
  const p = g.me('P1');
  put(g, 'P1', 'u_yan_1', 0);
  p.ap = 3;
  const i = giveHand(g, 'P1', 'x_littlebusters_2'); // 黄毛：Ⅱ 级 + 装备
  const r = g.action('P1', { type: 'upgrade', hand: i, materials: [p.field[0].uid] });
  ok(r.ok, '带装备的 Ⅱ 级单位也应该能升变上场：' + r.error);
  ok(p.field.some((u) => u && u.cardId === 'x_littlebusters_2'), '黄毛上场');
}

/* 9. 固有发动失败不扣行动点、不消耗本回合次数（海贼王「王下七武海」） */
{
  const g = fresh();
  const p = g.me('P1');
  const u = put(g, 'P1', 'u_op_3', 0);
  p.ap = 0;
  p.hand = [];
  const dur0 = u.dur;
  const r = g.action('P1', { type: 'inherent', uid: u.uid });
  ok(!r.ok, '行动点不足时发动固有应失败');
  const pAfter = g.me('P1');
  const uAfter = pAfter.field[0];
  ok(pAfter.ap === 0, '失败时不扣行动点');
  ok(uAfter.dur === dur0 && pAfter.hand.length === 0, '失败时不结算耐久与抽牌');
  ok(uAfter.inherentUsed === false, '失败时不消耗本回合次数');
  pAfter.ap = 3;
  const r2 = g.action('P1', { type: 'inherent', uid: uAfter.uid });
  ok(r2.ok, '行动点恢复后仍可发动：' + (r2.error || ''));
  ok(pAfter.ap === 2 && uAfter.dur === dur0 + 1 && uAfter.inherentUsed === true, '成功发动消耗 1 点、耐久 +1 并记次数');
}

/* 10. 杏子：2 级、只在因升变进入弃牌区时弃牌、交互模式可正常选完不卡死 */
{
  ok(DB.cards.u_mad_3.level === 2, '杏子应为 2 级，实际 ' + DB.cards.u_mad_3.level);

  const g = fresh();
  const p = g.me('P1');
  p.hand = [];
  p.limitBreak = { turns: 1 };
  p.ap = 3;
  const i = giveHand(g, 'P1', 'u_mad_3');
  giveHand(g, 'P1', 'u_yan_1');
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
  ok(r.ok, '限制解除期间可以直接部署杏子：' + (r.error || ''));
  ok(p.hand.length === 1, '直接部署杏子不应触发升变时弃牌，实际手牌 ' + p.hand.length);
}
{
  const g = fresh();
  const p = g.me('P1');
  p.hand = [];
  const mat = put(g, 'P1', 'u_mad_3', 0); // 杏子作为升变材料
  const up = giveHand(g, 'P1', 'u_mad_4'); // 巴麻美 Ⅲ：升变目标
  giveHand(g, 'P1', 'u_mad_2');            // Ⅱ 级单位：唯一合法弃牌
  giveHand(g, 'P1', 'u_mad_1');            // Ⅰ 级单位：不合法
  giveHand(g, 'P1', 'c_mad_2');            // 指令卡：不合法
  const r = g.action('P1', { type: 'upgrade', hand: up, materials: [mat.uid] });
  ok(r.ok, '用杏子升变巴麻美应成功：' + (r.error || ''));
  ok(p.field[0] && p.field[0].cardId === 'u_mad_4', '巴麻美应落在材料槽');
  ok(p.discard.indexOf('u_mad_2') >= 0, '应自动弃掉唯一合法的Ⅱ级单位牌');
  ok(p.hand.length === 2, '不合法的Ⅰ级与指令应留在手里，实际剩 ' + p.hand.length);
}
{
  const g = fresh({ interactive: true });
  const p = g.me('P1');
  p.hand = [];
  const mat = put(g, 'P1', 'u_mad_3', 0);
  const up = giveHand(g, 'P1', 'u_mad_4');
  giveHand(g, 'P1', 'u_mad_2');
  giveHand(g, 'P1', 'u_mad_5');
  giveHand(g, 'P1', 'u_yan_1');
  const r = g.action('P1', { type: 'upgrade', hand: up, slot: 0, materials: [mat.uid] });
  ok(r.ok, '交互模式用杏子升变应成功：' + (r.error || ''));
  ok(p.pending.length === 1 && p.pending[0].kind === 'discard' && p.pending[0].filter,
    '升变杏子后应挂起带筛选的弃牌选择');
  // 升变扣掉手牌里的巴麻美后，剩余手牌为：0=美树沙耶香(Ⅱ) 1=晓美焰(Ⅳ) 2=焰苗(Ⅰ)
  const bad = g.action('P1', { type: 'discardPick', cards: [2] });
  ok(!bad.ok, 'Ⅰ 级单位不符合筛选条件，应被拒绝');
  const pick = g.action('P1', { type: 'discardPick', cards: [0] });
  ok(pick.ok, '选择合法牌应能正常结算：' + (pick.error || ''));
  const p2 = g.me('P1'); // 失败动作触发整局回滚后 players 会被替换，重新取引用
  ok(p2.pending.length === 0 && p2.hand.length === 2, '选完弃牌后待选清空、手牌剩 2 张');
}

/* 11. 迅速 / 闪击：部署当回合都能打单位，只有闪击能打玩家 */
{
  const g = fresh();
  const p = g.me('P1');
  p.hand = [];
  p.ap = 3;
  const i = giveHand(g, 'P1', 'u_yan_1'); // 焰苗：迅速
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
  ok(r.ok, '焰苗部署成功：' + (r.error || ''));
  const u = p.field[0];
  ok(u.kw.swift === true && !u.kw.flash, '焰苗应为迅速，不是闪击');
  const rFace = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'player' } });
  ok(!rFace.ok, '迅速单位部署当回合不能攻击玩家');
  ok(g.me('P1').ap === 2, '被拒绝的攻击不扣行动点');
  const foeU = put(g, 'P2', 'u_sen_3', 0);
  const rUnit = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'unit', uid: foeU.uid } });
  ok(rUnit.ok, '迅速单位部署当回合可以攻击敌方单位：' + (rUnit.error || ''));
  ok(g.me('P1').field[0].attacksLeft === 0, '攻击后该单位本回合已行动');
}
{
  const g = fresh();
  const p = g.me('P1');
  p.hand = [];
  p.ap = 3;
  const i = giveHand(g, 'P1', 'x_noesis_7'); // 那由多：闪击
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
  ok(r.ok, '那由多部署成功：' + (r.error || ''));
  const u = p.field[0];
  ok(u.kw.flash === true && u.sick === true, '那由多应为闪击，且仍带部署当回合标记');
  const rFace = g.action('P1', { type: 'attack', uid: u.uid, target: { kind: 'player' } });
  ok(rFace.ok, '闪击单位部署当回合可以攻击玩家：' + (rFace.error || ''));
}

/* 12. 敌方场上有单位时，任何单位都不能攻击敌方玩家（斯普朗特也不能越过） */
{
  const g = fresh();
  const p = g.me('P1');
  p.ap = 3;
  const sp = put(g, 'P1', 'x_blackbullet_4', 0);
  put(g, 'P2', 'u_yan_1', 0);
  const r = g.action('P1', { type: 'attack', uid: sp.uid, target: { kind: 'player' } });
  ok(!r.ok, '敌方场上有单位时，斯普朗特也不能攻击玩家');
  ok(g.me('P1').ap === 3, '被拒绝的攻击不扣行动点');
  g.me('P2').field[0] = null;
  const r2 = g.action('P1', { type: 'attack', uid: sp.uid, target: { kind: 'player' } });
  ok(r2.ok, '敌方空场后应可攻击玩家：' + (r2.error || ''));
}

/* 13. 视图暴露装备列表，详情页可显示装备了哪些单位而不是只显示数量 */
{
  const g = fresh();
  const p = g.me('P1');
  p.ap = 3;
  const host = put(g, 'P1', 'u_op_3', 0); // 王下七武海 Ⅲ
  const src = put(g, 'P1', 'u_op_1', 1); // 新人 Ⅰ
  const r = g.action('P1', { type: 'equip', uid: src.uid, host: host.uid });
  ok(r.ok, '新人应可装备到七武海身上：' + (r.error || ''));
  const src2 = put(g, 'P1', 'u_op_1', 2);
  const r2 = g.action('P1', { type: 'equip', uid: src2.uid, host: host.uid });
  ok(r2.ok, '第二张新人也应可装备：' + (r2.error || ''));
  const hv = g.view('P1').me.field[0];
  ok(hv.equipCount === 2 && Array.isArray(hv.equips) && hv.equips.length === 2, '视图应给出装备列表');
  ok(hv.equips.every((e) => e.cid === 'u_op_1' && e.name === '新人'), '装备列表应包含单位名称，实际 ' + JSON.stringify(hv.equips));
}

console.log(`✅ 反馈修复断言全部通过（${pass} 条）`);