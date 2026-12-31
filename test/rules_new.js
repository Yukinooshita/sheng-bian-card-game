'use strict';
/**
 * 新卡组（小圆 / 海贼王 / 孤独摇滚 / 友奈 / 学院孤岛）的规则断言
 * 用法： node test/rules_new.js
 */
const { createHarness } = require('./harness');
const parts = [
  require('./rules_new/part1'),
  require('./rules_new/part2'),
  require('./rules_new/part3'),
  require('./rules_new/part4'),
  require('./rules_new/part5'),
  require('./rules_new/part5b'),
  require('./rules_new/part6'),
  require('./rules_new/part6b'),
  require('./rules_new/part7'),
  require('./rules_new/part8'),
  require('./rules_new/part9'),
  require('./rules_new/part10'),
  require('./rules_new/part11'),
  require('./rules_new/part12'),
  require('./rules_new/part13'),
  require('./rules_new/part14'),
  require('./rules_new/part15'),
  require('./rules_new/part16')
];
const t = createHarness({ deckSize: 20 });
parts.forEach((run) => run(t));

console.log('— Another 全局：返回进卡组顶与装置返回保留关键词 —');
{
  const { ok, fresh } = t;
  {
    const g = fresh();
    g.me('P1').deck = ['u_yan_2', 'u_yan_3'];
    g.me('P1').hand = [{ cid: 'u_yan_1', uses: 0 }, { cid: 'x_another_1', uses: 0 }];
    g.applyEffect('P1', null, { op: 'returnHandToDeckTop', value: 1 }, {});
    ok(g.me('P1').hand.length === 1, '手牌「返回」后应离开手牌');
    ok(g.me('P1').deck[g.me('P1').deck.length - 1] === 'x_another_1', '手牌被「返回」应进卡组顶，非沉底');
    g.draw('P1', 1, '效果');
    ok(g.me('P1').hand.some((h) => h.cid === 'x_another_1'), '下次抽牌应优先抽到被返回的手牌');
  }
  {
    const g = fresh();
    const dev = g.makeUnit('x_blacksouls2_9', 'P1');
    dev.kw.swift = true; dev.kw.dur = 2;
    g.me('P1').devices.push(dev);
    g.recalcAll();
    g.bounceUnit(dev, false);
    const entry = g.me('P1').hand.find((h) => h.cid === 'x_blacksouls2_9');
    ok(!!entry && entry.kw && entry.kw.device && entry.kw.swift && entry.kw.dur === 2,
      '装置返回手牌后仍保留装置与迅速、耐久2等固有关键词');
    g.me('P1').ap = 9;
    const r = g.action('P1', { type: 'deploy', hand: g.me('P1').hand.indexOf(entry) });
    ok(r.ok, '返回的装置应能从手牌再次部署：' + (r.error || ''));
    ok(g.me('P1').devices.length === 1 && g.me('P1').field.filter(Boolean).length === 0,
      '装置再部署应回装置区且不占部署槽');
    const again = g.me('P1').devices[0];
    ok(again.kw.device && again.kw.swift && again.kw.dur === 2, '再部署后装置与固有关键词仍保留');
  }
}
console.log(`\n✅ 新机制测试全部通过（${t.pass} 条断言）`);
