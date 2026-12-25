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
console.log(`\n✅ 新机制测试全部通过（${t.pass} 条断言）`);
