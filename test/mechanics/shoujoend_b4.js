'use strict';
/**
 * 少女终末旅行收尾批 shoujoend-11 断言（按行数上限自 test/mechanics/shoujoend.js 拆出，那边已 498/500 行）：
 *   1. 收尾数据：cards_extra.js 的 shoujoend 去掉 wip 与「【实验】」、卡表.md 已同步
 *   2. 自 test/mechanics/batch4.js 迁入并加严：废墟亡计（双方债务 + 下回合实际少拿点数）、大雪（双方回合开始各扣 1 点）
 *   3. 自 test/mechanics/noesis.js 旧回忆耐久段迁入并加严：回忆耐久 2（快照恢复、洗回牌库后次数不清零、回忆自身是指令牌不可被选到）
 */
const fs = require('fs');
const path = require('path');

module.exports = function run(t) {
  const { ok, fresh, put, DB } = t;
  const cidOf = (x) => (x && typeof x === 'object' ? x.cid : x);
  const countIn = (list, cid) => list.filter((x) => cidOf(x) === cid).length;

  console.log('— shoujoend-11：收尾数据（无 wip / 无「【实验】」/ 卡表已同步）—');
  {
    // 直接读源文件：运行时 cards.js 会按 readyDecks 抹掉 wip，只有源文件能证明真的删了标记
    const raw = fs.readFileSync(path.join(__dirname, '../../engine/cards_extra.js'), 'utf8');
    const deckSrc = raw.slice(raw.indexOf('id: "shoujoend"'), raw.indexOf('id: "yuruyuri"'));
    ok(deckSrc.length > 0 && !/wip\s*:\s*true/.test(deckSrc) && deckSrc.indexOf('【实验】') < 0,
      'cards_extra.js 的 shoujoend 卡组已去掉 wip 与「【实验】」');
    const deck = DB.decks.find((d) => d.id === 'shoujoend');
    ok(!!deck && deck.wip === false && (deck.desc || '').indexOf('【实验】') < 0,
      '运行时 shoujoend 卡组 wip 为假、说明里没有「【实验】」，实际 ' + JSON.stringify(deck && [deck.wip, deck.desc]));
    // 卡表.md 由 test/export_cards.js 从 cards.js 生成：说明与卡名都应与 cards_extra.js 一致
    const table = fs.readFileSync(path.join(__dirname, '../../卡表.md'), 'utf8');
    const sec = table.slice(table.indexOf('（`shoujoend`）'), table.indexOf('（`yuruyuri`）'));
    ok(sec.indexOf(deck.desc) >= 0, '卡表.md 的卡组说明与 cards_extra.js 一致');
    ['废墟', '自动机械', '神明', '千都', '尤莉', '大雪', '回忆', '都市', '终末'].forEach((name) => {
      ok(sec.indexOf(name) >= 0, '卡表.md 的 shoujoend 段应有卡名「' + name + '」');
    });
    ok(sec.indexOf('【实验】') < 0, '卡表.md 的 shoujoend 段没有「【实验】」');
  }

  console.log('— shoujoend-11：迁自 batch4 的旧断言（加严：债务与下回合实际点数）—');
  {
    // 废墟亡计（不走主动发动）：双方各 +1 债务，且各自下个回合开始都实际少拿 1 点并记 1 点失去
    const g = fresh();
    g.fireCard('P1', 'x_shoujoend_1', 'onDeath');
    ok(g.me('P1').apDebt === 1 && g.me('P2').apDebt === 1,
      '废墟亡计让双方 apDebt 各 +1，实际 ' + g.me('P1').apDebt + '/' + g.me('P2').apDebt);
    g.me('P1').ap = 0;
    g.endTurn('P1');
    ok(g.me('P2').ap === 2 && g.me('P2').apEffectLossThisTurn === 1,
      '对方下回合 AP 3→2 并记 1 点失去，实际 AP ' + g.me('P2').ap + ' 记 ' + g.me('P2').apEffectLossThisTurn);

    // 大雪：对方回合开始与自己的回合开始都各扣 1 点（扣到 0 为止），并计入失去的行动点
    const g2 = fresh();
    put(g2, 'P1', 'x_shoujoend_6', 0);
    g2.endTurn('P1');
    ok(g2.me('P2').ap === 2 && g2.me('P2').apEffectLossThisTurn === 1,
      '大雪让对方回合开始 AP 3→2 并记 1，实际 AP ' + g2.me('P2').ap + ' 记 ' + g2.me('P2').apEffectLossThisTurn);
    g2.me('P2').ap = 0;
    g2.endTurn('P2');
    ok(g2.me('P1').ap === 2 && g2.me('P1').apEffectLossThisTurn === 1,
      '大雪同样让拥有者自己的回合开始 AP 3→2 并记 1，实际 AP ' + g2.me('P1').ap + ' 记 ' + g2.me('P1').apEffectLossThisTurn);
  }

  console.log('— shoujoend-11：迁自 noesis 的回忆耐久断言（加严：快照 / 洗回牌库 / 自身不可选）—');
  {
    ok(DB.cards.x_shoujoend_c1.usesBeforeExile === 2, '回忆应带 usesBeforeExile: 2');
    const g = fresh({ interactive: true });
    g.me('P1').ap = 10;
    g.me('P1').hand = [0, 1, 2].map(() => ({ cid: 'x_shoujoend_c1', uses: 0 }));
    g.me('P1').discard = ['u_yan_1']; // 让「从弃牌区选 1 张单位」有事可做
    const r1 = g.action('P1', { type: 'command', hand: 0 });
    ok(r1.ok, '第 1 次使用回忆应成功：' + (r1.error || ''));
    const pickBase = g.action('P1', { type: 'graveUnitPick', index: 0 });
    ok(pickBase.ok && countIn(g.me('P1').hand, 'u_yan_1') === 1 && countIn(g.me('P1').discard, 'u_yan_1') === 0,
      '选中弃牌区单位应回手并从弃牌区移除：' + (pickBase.error || ''));
    ok(g.me('P1').commandUses.x_shoujoend_c1 === 1 && countIn(g.me('P1').discard, 'x_shoujoend_c1') === 1
      && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 0,
      '回忆第 1 次使用进弃牌区（耐久 2 还没到上限）');
    const snap = g.snapshot();
    const r2 = g.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok && g.me('P1').commandUses.x_shoujoend_c1 === 2 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 1,
      '回忆第 2 次使用效果照常结算后进除外区');
    ok(countIn(g.me('P1').discard, 'x_shoujoend_c1') === 1, '第 2 次不再进弃牌区');
    // 快照恢复后次数与除外结果都在，照同一动作再走一遍结果一致
    g.restore(snap);
    ok(g.me('P1').commandUses.x_shoujoend_c1 === 1 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 0,
      '快照恢复后指令次数与除外区回到恢复点');
    const r2b = g.action('P1', { type: 'command', hand: 0 });
    ok(r2b.ok && g.me('P1').commandUses.x_shoujoend_c1 === 2 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 1,
      '恢复后第 2 次使用仍按耐久 2 除外');
  }
  {
    // 洗回牌库后次数继续累计（记在施放者身上），第 2 次使用仍按耐久 2 除外
    const g = fresh({ interactive: true });
    g.me('P1').ap = 10;
    g.me('P1').hand = [0, 1].map(() => ({ cid: 'x_shoujoend_c1', uses: 0 }));
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '第 1 次使用回忆应成功');
    ok(g.me('P1').commandUses.x_shoujoend_c1 === 1 && countIn(g.me('P1').discard, 'x_shoujoend_c1') === 1, '第 1 次使用后进弃牌区');
    // 洗回牌库：把弃牌区那条回忆塞回牌库
    const idx = g.me('P1').discard.findIndex((x) => cidOf(x) === 'x_shoujoend_c1');
    g.me('P1').deck.push(g.me('P1').discard.splice(idx, 1)[0]);
    const r2 = g.action('P1', { type: 'command', hand: 0 });
    ok(r2.ok && g.me('P1').commandUses.x_shoujoend_c1 === 2 && countIn(g.me('P1').exile, 'x_shoujoend_c1') === 1,
      '洗回牌库后次数继续累计，第 2 次使用仍按耐久 2 除外');
  }
  {
    // 加严：回忆自身是指令牌（指令牌），弃牌区里有它也不能被「选 1 张单位」选到
    const g = fresh({ interactive: true });
    const p = g.me('P1');
    p.ap = 5;
    p.discard = ['u_yan_1', 'x_shoujoend_c1'];
    p.hand = [{ cid: 'x_shoujoend_c1', uses: 0 }];
    ok(g.action('P1', { type: 'command', hand: 0 }).ok, '施放回忆应成功');
    const bad = g.action('P1', { type: 'graveUnitPick', index: 1 });
    ok(!bad.ok && /只能选择单位牌/.test(bad.error || ''),
      '选弃牌区里的回忆自身（指令牌）应被拒绝：' + (bad.error || '通过'));
    // 被拒绝的动作整局回滚（玩家对象被换成恢复后的副本），之后一律用 g.me() 重新取
    ok(g.me('P1').pending.length === 1 && countIn(g.me('P1').discard, 'x_shoujoend_c1') === 1,
      '被拒绝后待选与弃牌区都不变');
    ok(g.action('P1', { type: 'graveUnitPick', index: 0 }).ok, '改选弃牌区里的单位牌应成功');
    ok(countIn(g.me('P1').hand, 'u_yan_1') === 1 && countIn(g.me('P1').discard, 'u_yan_1') === 0
      && countIn(g.me('P1').discard, 'x_shoujoend_c1') === 2,
      '只取回单位牌，弃牌区里原有的那张回忆没被动（连同收尾进弃牌区的这张共 2 张），实际 '
      + countIn(g.me('P1').discard, 'x_shoujoend_c1'));
    // 弃牌区只有回忆自己：没有单位牌可选的自动跳过（不挂起），指令照常收尾
    const gn = fresh({ interactive: true });
    gn.me('P1').ap = 5;
    gn.me('P1').discard = ['x_shoujoend_c1'];
    gn.me('P1').hand = [{ cid: 'x_shoujoend_c1', uses: 0 }];
    ok(gn.action('P1', { type: 'command', hand: 0 }).ok, '施放回忆应成功');
    ok(gn.me('P1').pending.length === 0 && gn.me('P1').commandUses.x_shoujoend_c1 === 1
      && countIn(gn.me('P1').discard, 'x_shoujoend_c1') === 2,
      '弃牌区只有回忆自己时不挂起、不取回，指令收尾进弃牌区（弃牌区共 2 张），实际 '
      + countIn(gn.me('P1').discard, 'x_shoujoend_c1') + ' / 待选 ' + gn.me('P1').pending.length);
  }
};
