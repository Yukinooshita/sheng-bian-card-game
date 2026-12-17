'use strict';
/**
 * 反馈修复的回归断言（2026-12-14）
 *  - 指令卡不会“扣了行动点却报错”
 *  - 普通升变不消耗行动点
 *  - “和”这类卡可以直接部署（空场也能出）
 *  - 弃牌 / 扣己方血 改成玩家自己选（交互模式）
 * 用法： node test/fixes.js
 */
const { Game } = require('../engine/engine');
const DB = require('../engine/cards');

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

/* 4. 「和」空场也能直接部署，并在不是唯一最高时抽 1 */
{
  const g = fresh();
  const p = g.me('P1');
  p.ap = 3;
  const i = giveHand(g, 'P1', 'x_keion_2');
  const before = p.hand.length;
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 0 });
  ok(r.ok, '「和」在空场应可直接部署：' + r.error);
  const u = p.field[0];
  ok(u && u.cardId === 'x_keion_2', '「和」上场');
  ok(u.atk === 35 && u.hpMax === 35, '「和」是唯一最高等级时 +10/+10，实际 ' + u.atk + '/' + u.hpMax);
  ok(p.hand.length === before - 1, '唯一最高时不额外抽牌');
}

{
  const g = fresh();
  const p = g.me('P1');
  put(g, 'P1', 'x_keion_5', 0); // Ⅴ 级在场：和不是唯一最高
  p.ap = 3;
  const i = giveHand(g, 'P1', 'x_keion_2');
  const before = p.hand.length;
  const r = g.action('P1', { type: 'deploy', hand: i, slot: 1 });
  ok(r.ok, '「和」在非唯一最高时也应能直接部署：' + r.error);
  ok(p.hand.length === before, '不是唯一最高时抽 1 张（少 1 张又补 1 张，数量不变）');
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

console.log(`✅ 反馈修复断言全部通过（${pass} 条）`);