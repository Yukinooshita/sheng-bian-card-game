'use strict';
/**
 * 离线单机（单文件版）协议测试：
 * 不连服务器、不开端口——直接拿 engine/offline_host.js 的本地通道跑一局，
 * 验证它回的话和 server.js 单机模式一样（hello / joined / lobby / state / err）。
 * 用法： node test/offline.js
 */
const { createOfflineSocket } = require('../engine/offline_host');
const CARD_DATA = require('../engine/cards');

function assert(cond, msg) { if (!cond) throw new Error('断言失败：' + msg); }

class Client {
  constructor() {
    this.msgs = [];
    this.waiters = [];
    this.sock = createOfflineSocket();
    this.sock.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      const i = this.waiters.findIndex((w) => w.pred(msg));
      if (i >= 0) {
        const w = this.waiters.splice(i, 1)[0];
        clearTimeout(w.timer);
        w.resolve(msg);
      } else {
        this.msgs.push(msg);
      }
    };
  }

  open() {
    return new Promise((resolve) => { this.sock.onopen = () => resolve(this); });
  }

  send(obj) { this.sock.send(JSON.stringify(obj)); }

  wait(pred, label, timeout = 3000) {
    const hit = this.msgs.findIndex(pred);
    if (hit >= 0) return Promise.resolve(this.msgs.splice(hit, 1)[0]);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      w.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error('等待超时：' + label));
      }, timeout);
      this.waiters.push(w);
    });
  }
}

async function main() {
  const a = await new Client().open();

  /* 1. 握手：卡池、卡组、关键值都要在文件里（不依赖任何请求） */
  a.send({ t: 'hello', token: '' });
  const hello = await a.wait((m) => m.t === 'hello', 'hello');
  const cardCount = Object.keys(hello.cards).length;
  assert(cardCount === Object.keys(CARD_DATA.cards).length, '卡池应与 engine/cards.js 完全一致');
  assert(hello.decks.length >= 27, '应下发 27 套卡组，实际 ' + hello.decks.length);
  // v0.7.0 起 27 套全部转正，wip 标记已取消，这里改认具体卡组 id
  assert(hello.decks.some((d) => d.id === 'mayfly'), '应包含“蜉蝣”（原实验卡组）');
  assert(hello.config && hello.config.actionPointsPerTurn >= 1, '应下发规则数值');
  assert(Object.keys(hello.kwDesc).length > 0, '应下发关键词释义（界面“卡牌详情”要用）');

  /* 2. 开局：单机也走 createSolo，视角永远是当前行动方 */
  a.send({ t: 'createSolo', name: '离线试卡', deckA: 'yan', deckB: 'sen' });
  const joined = await a.wait((m) => m.t === 'joined', 'joined');
  assert(joined.solo === true, '应标记 solo');
  assert(joined.you === 'P1', '单机由 P1 掌控，实际 ' + joined.you);
  const lobby = await a.wait((m) => m.t === 'lobby', 'lobby');
  assert(lobby.players.length === 2 && lobby.players[0].name.indexOf('甲') >= 0, '大厅应有两边座位');

  const s1 = await a.wait((m) => m.t === 'state', '开局状态');
  assert(s1.solo === true && s1.you === 'P1', '第一视角应是甲');
  assert(s1.view.phase === 'mulligan', '开局是换牌阶段');
  assert(s1.view.me.name.indexOf('甲') >= 0, '甲名字应带“甲”，实际 ' + s1.view.me.name);
  assert(s1.view.foe.name.indexOf('乙') >= 0, '乙名字应带“乙”，实际 ' + s1.view.foe.name);
  assert(s1.view.foe.hand === null, '永远看不到对面手牌内容');
  assert(s1.view.slots >= 1, '应下发场地槽位数');

  /* 3. 换牌：甲换完，视角自动翻到乙；乙换完进入对局 */
  a.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  const s2 = await a.wait((m) => m.t === 'state' && m.you === 'P2', '视角翻到乙');
  assert(s2.view.phase === 'mulligan', '乙也还在换牌阶段');
  assert(s2.view.me.hand.length >= 4, '乙的手牌应该出现');
  assert(s2.view.me.name.indexOf('乙') >= 0, '第二视角是乙');

  a.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  let cur = await a.wait((m) => m.t === 'state' && m.view.phase === 'play', '进入对局');
  assert(cur.view.yourTurn === true, '行动方永远以“你”的视角出现');
  assert(cur.view.active === cur.you, 'you 与 active 应一致');

  /* 4. 部署：手牌随机，最多空过 5 个回合等一张 Ⅰ 级 */
  let deployed = null;
  for (let k = 0; k < 5 && !deployed; k++) {
    const idx = cur.view.me.hand.findIndex((c) => {
      const d = hello.cards[c.cid];
      return d.type === 'unit' && d.level === 1;
    });
    if (idx >= 0) {
      const apBefore = cur.view.me.ap;
      a.send({ t: 'action', action: { type: 'deploy', hand: idx, slot: 0 } });
      deployed = await a.wait((m) => m.t === 'state' && m.view.me.field[0], '当前方部署');
      assert(deployed.view.me.field[0].cardId, '场上有单位');
      assert(deployed.view.me.ap === apBefore - 1, '部署应扣 1 点行动点，实际 ' + deployed.view.me.ap + '/' + apBefore);
      break;
    }
    const before = cur.you;
    a.send({ t: 'action', action: { type: 'endTurn' } });
    cur = await a.wait((m) => m.t === 'state' && m.view.phase === 'play' && m.you !== before, '空过到另一方');
  }
  assert(deployed, '5 个回合内总该有一方手里有 Ⅰ 级单位');

  /* 5. 非法操作要被本地裁判挡住（不是界面自己判的） */
  a.send({ t: 'action', action: { type: 'deploy', hand: 99, slot: 0 } });
  const err = await a.wait((m) => m.t === 'err', '非法部署被拒');
  assert(err.msg.indexOf('手牌') >= 0, '应提示手牌不存在，实际：' + err.msg);

  /* 6. 结束回合 → 视角翻到另一边，上一方留在场上 */
  const activeBefore = deployed.you;
  a.send({ t: 'action', action: { type: 'endTurn' } });
  const s5 = await a.wait((m) => m.t === 'state' && m.view.phase === 'play' && m.you !== activeBefore, '回合切换视角');
  assert(s5.view.me.field.length === s5.view.slots, '新视角的场地完整');
  assert(s5.view.foe.field[0], '上一方部署的单位出现在对面');

  /* 7. 再来一局：同一通道直接重开，两边卡组不变、生命重置 */
  a.send({ t: 'rematch' });
  const r1 = await a.wait((m) => m.t === 'state' && m.view.phase === 'mulligan', '单机重开');
  assert(r1.view.me.deckId === 'yan' || r1.view.me.deckId === 'sen', '重开后卡组仍在');
  assert(r1.view.me.life === 10, '重开后生命重置为 10');

  /* 8. 联机入口在离线版要明说“不支持”，不能假装成功 */
  a.send({ t: 'join', code: 'ABCD', name: '路人' });
  const noJoin = await a.wait((m) => m.t === 'err', '离线拒绝加入');
  assert(noJoin.msg.indexOf('离线') >= 0, '应明确说离线版不支持，实际：' + noJoin.msg);

  /* 9. 实验卡组也能开（卡面版） */
  const b = await new Client().open();
  b.send({ t: 'hello', token: '' });
  await b.wait((m) => m.t === 'hello', 'hello B');
  b.send({ t: 'createSolo', name: '离线实验', deckA: 'mayfly', deckB: 'kessoku' });
  const jb = await b.wait((m) => m.t === 'joined', '实验卡组开局');
  assert(jb.solo === true, '实验卡组也应能开单机');
  const sb = await b.wait((m) => m.t === 'state', '实验卡组状态');
  assert(sb.view.me.hand.length >= 4, '实验卡组应有手牌');

  console.log('✅ 离线单机协议通过：本地握手 / 开局 / 视角翻面 / 部署 / 非法操作被拒 / 结束回合 / 重开 / 拒绝联机入口 / 实验卡组');
}

main().catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
