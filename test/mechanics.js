'use strict';
/**
 * 实验卡组机制断言（四批，覆盖 24 套卡组）
 * 用法： node test/mechanics.js
 */
const { createHarness } = require('./harness');
const batches = [
  require('./mechanics/batch1'),
  require('./mechanics/batch2'),
  require('./mechanics/batch3'),
  require('./mechanics/batch4'),
  require('./mechanics/blackrock'),
  require('./mechanics/gakkou'),
  require('./mechanics/gakkou_cmds'),
  require('./mechanics/higurashi'),
  require('./mechanics/higurashi_b2'),
  require('./mechanics/higurashi_b3'),
  require('./mechanics/higurashi_b5'),
  require('./mechanics/kessoku'),
  require('./mechanics/keion')
];
const t = createHarness({ deckSize: 30 });
batches.forEach((run) => run(t));
console.log(`\n✅ 实验卡组机制测试全部通过（${t.pass} 条断言）`);
