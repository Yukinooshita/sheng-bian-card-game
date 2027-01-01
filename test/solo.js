'use strict';
/**
 * 单机（自己打自己）端到端测试：
 * 一个连接开单机 → 甲、乙轮流换牌 → 视角自动翻面 → 两边都能操作 → 再来一局。
 * 用法： node test/solo.js
 */
const net = require('net');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');

let PORT = 0;
const ROOT = path.join(__dirname, '..');

// 由系统分配空闲端口，避开本机可能被保留（如 Windows 排除端口段）的固定端口
function pickPort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const p = probe.address().port;
      probe.close(() => resolve(p));
    });
  });
}

class Client {
  constructor(tag) {
    this.tag = tag;
    this.buf = Buffer.alloc(0);
    this.msgs = [];
    this.waiters = [];
  }

  connect() {
    return new Promise((resolve, reject) => {
      const sock = net.connect(PORT, '127.0.0.1', () => {
        const key = crypto.randomBytes(16).toString('base64');
        sock.write(
          'GET / HTTP/1.1\r\n' +
          'Host: 127.0.0.1:' + PORT + '\r\n' +
          'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
          'Sec-WebSocket-Key: ' + key + '\r\n' +
          'Sec-WebSocket-Version: 13\r\n\r\n'
        );
      });
      this.sock = sock;
      let handshook = false;
      sock.on('data', (chunk) => {
        if (!handshook) {
          if (chunk.toString('utf8').indexOf('101') < 0) { reject(new Error('握手失败')); return; }
          handshook = true;
          this.buf = Buffer.concat([this.buf, chunk.slice(chunk.toString('utf8').indexOf('\r\n\r\n') + 4)]);
          resolve();
          this.pump();
          return;
        }
        this.buf = Buffer.concat([this.buf, chunk]);
        this.pump();
      });
      sock.on('error', reject);
    });
  }

  pump() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0], b1 = this.buf[1];
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = this.buf.readUInt32BE(6); off = 10; }
      if (this.buf.length < off + len) return;
      const payload = this.buf.slice(off, off + len);
      this.buf = this.buf.slice(off + len);
      let msg; try { msg = JSON.parse(payload.toString('utf8')); } catch (e) { continue; }
      const i = this.waiters.findIndex((w) => w.pred(msg));
      if (i >= 0) { const w = this.waiters.splice(i, 1)[0]; clearTimeout(w.timer); w.resolve(msg); }
      else this.msgs.push(msg);
    }
  }

  send(obj) {
    const p = Buffer.from(JSON.stringify(obj), 'utf8');
    let head;
    if (p.length < 126) head = Buffer.from([0x81, 0x80 | p.length]);
    else { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 0x80 | 126; head.writeUInt16BE(p.length, 2); }
    const mask = crypto.randomBytes(4);
    const m = Buffer.alloc(p.length);
    for (let i = 0; i < p.length; i++) m[i] = p[i] ^ mask[i % 4];
    this.sock.write(Buffer.concat([head, mask, m]));
  }

  wait(pred, label, timeout = 3500) {
    const hit = this.msgs.findIndex(pred);
    if (hit >= 0) return Promise.resolve(this.msgs.splice(hit, 1)[0]);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      w.timer = setTimeout(() => { this.waiters = this.waiters.filter((x) => x !== w); reject(new Error(this.tag + ' 等待超时：' + label)); }, timeout);
      this.waiters.push(w);
    });
  }

  close() { try { this.sock.destroy(); } catch (e) { /* ignore */ } }
}

function assert(cond, msg) { if (!cond) throw new Error('断言失败：' + msg); }

async function main() {
  PORT = await pickPort();
  const server = spawn(process.execPath, ['server.js', String(PORT)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', (d) => console.error('SERVER ERR', d.toString()));
  await new Promise((r) => setTimeout(r, 900));

  try {
    const a = new Client('A');
    await a.connect();
    a.send({ t: 'hello', token: '' });
    const hello = await a.wait((m) => m.t === 'hello', 'hello');
    assert(hello.decks.length === 24, '应下发 24 套卡组，实际 ' + hello.decks.length);
    assert(!hello.decks.some((d) => d.wip), '19 套扩展卡组应全部转正');
    const token = hello.token;

    // 单机开局：甲用小圆，乙用海贼王
    a.send({ t: 'createSolo', name: '试卡人', deckA: 'madoka', deckB: 'onepiece' });
    const joined = await a.wait((m) => m.t === 'joined', 'joined');
    assert(joined.solo === true, '单机应标记 solo');
    assert(joined.you === 'P1', '单机由 P1 的掌控，实际 ' + joined.you);
    assert(joined.code && joined.code.length === 4, '单机也应有房间码');

    const s1 = await a.wait((m) => m.t === 'state', '开局状态');
    assert(s1.solo === true && s1.you === 'P1', '第一视角应是甲');
    assert(s1.view.phase === 'mulligan', '开局是换牌阶段');
    assert(s1.view.me.name.indexOf('甲') >= 0, '甲名字应带“甲”，实际 ' + s1.view.me.name);
    assert(s1.view.foe.name.indexOf('乙') >= 0, '乙名字应带“乙”，实际 ' + s1.view.foe.name);
    assert(s1.view.foe.hand === null, '永远看不到对面手牌内容');

    // 甲换牌后，视角自动切到乙
    a.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
    const s2 = await a.wait((m) => m.t === 'state' && m.you === 'P2', '视角翻到乙');
    assert(s2.view.phase === 'mulligan', '乙也还在换牌阶段');
    assert(s2.view.me.hand.length >= 4, '乙的手牌应该出现');
    assert(s2.view.me.name.indexOf('乙') >= 0, '第二视角是乙');

    a.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
    const s3 = await a.wait((m) => m.t === 'state' && m.view.phase === 'play', '进入对局');
    assert(s3.view.yourTurn === true, '行动方永远以“你”的视角出现');
    assert(s3.view.active === s3.you, 'you 与 active 应一致，实际 ' + s3.you + '/' + s3.view.active);

    // 当前行动方部署一张 Ⅰ 级。手牌是随机的，可能前几回合没有 Ⅰ 级，
    // 所以最多翻 5 个回合，直到某一方能部署为止（这也顺便测了回合翻面）。
    let cur = s3;
    let deployedView = null;
    let apBefore = 0;
    for (let k = 0; k < 5 && !deployedView; k++) {
      const idx = cur.view.me.hand.findIndex((c) => {
        const d = hello.cards[c.cid];
        return d.type === 'unit' && d.level === 1;
      });
      if (idx >= 0) {
        apBefore = cur.view.me.ap;
        a.send({ t: 'action', action: { type: 'deploy', hand: idx, slot: 0 } });
        deployedView = await a.wait((m) => m.t === 'state' && m.view.me.field[0], '当前方部署');
        assert(deployedView.view.me.field[0].cardId, '场上有单位');
        assert(deployedView.view.me.ap === apBefore - 1, '部署应扣 1 点行动点，实际 ' + deployedView.view.me.ap + '/' + apBefore);
        break;
      }
      const before = cur.you;
      a.send({ t: 'action', action: { type: 'endTurn' } });
      cur = await a.wait((m) => m.t === 'state' && m.view.phase === 'play' && m.you !== before, '空过到另一方');
    }
    assert(deployedView, '5 个回合内总该有一方手里有 Ⅰ 级单位');

    // 非法操作：手牌下标不存在
    a.send({ t: 'action', action: { type: 'deploy', hand: 99, slot: 0 } });
    const err = await a.wait((m) => m.t === 'err', '非法部署被拒');
    assert(err.msg.indexOf('手牌') >= 0, '应提示手牌不存在，实际：' + err.msg);

    // 结束回合 → 视角切到另一方，且另一方也能操作
    const activeBefore = deployedView.you;
    a.send({ t: 'action', action: { type: 'endTurn' } });
    const s5 = await a.wait((m) => m.t === 'state' && m.view.phase === 'play' && m.you !== activeBefore, '回合切换视角');
    assert(s5.view.me.field.length === s5.view.slots, '新视角的场地完整');
    assert(s5.view.foe.field[0], '上一方部署的单位出现在对面');

    const idx2 = s5.view.me.hand.findIndex((c) => {
      const d = hello.cards[c.cid];
      return d.type === 'unit' && d.level === 1;
    });
    if (idx2 >= 0) {
      a.send({ t: 'action', action: { type: 'deploy', hand: idx2, slot: 0 } });
      const s6 = await a.wait((m) => m.t === 'state' && m.view.me.field[0], '另一方也能部署');
      assert(s6.view.me.field[0], '乙侧部署成功');
    }

    // 再来一局：同一连接直接重开，两边卡组不变
    a.send({ t: 'rematch' });
    const r1 = await a.wait((m) => m.t === 'state' && m.view.phase === 'mulligan', '单机重开');
    assert(r1.view.me.deckId === 'madoka' || r1.view.me.deckId === 'onepiece', '重开后卡组仍在');
    assert(r1.view.me.life === 10, '重开后生命重置为 10');

    // 断线重连：回到单机，视角仍是当前行动方
    a.close();
    await new Promise((r) => setTimeout(r, 300));
    const a2 = new Client('A2');
    await a2.connect();
    a2.send({ t: 'hello', token });
    const back = await a2.wait((m) => m.t === 'joined', '重连');
    assert(back.resumed === true && back.solo === true, '单机应能凭 token 重连');
    const s7 = await a2.wait((m) => m.t === 'state', '重连状态');
    assert(s7.solo === true, '重连后仍是单机');
    assert(s7.view.phase === 'mulligan' && s7.you === 'P1', '重连后从甲开始换牌');

    // 实验卡组也能开单机（卡面版）
    const b = new Client('B');
    await b.connect();
    b.send({ t: 'hello', token: '' });
    await b.wait((m) => m.t === 'hello', 'hello B');
    b.send({ t: 'createSolo', name: '实验员', deckA: 'mayfly', deckB: 'kessoku' });
    const jb = await b.wait((m) => m.t === 'joined', '实验卡组单机');
    assert(jb.solo === true, '实验卡组也应能开单机');
    const sb = await b.wait((m) => m.t === 'state', '实验卡组状态');
    assert(sb.view.me.hand.length >= 4, '实验卡组应有手牌');
    assert(sb.view.me.deckId === 'mayfly' || sb.view.me.deckId === 'kessoku', '卡组 id 正确');
    b.close();

    a2.close();
    console.log('✅ 单机测试通过：单开房间 / 甲乙轮流换牌 / 视角自动翻面 / 两边可操作 / 非法操作被拒 / 重开 / 重连 / 实验卡组');
  } finally {
    server.kill();
  }
}

main().catch((e) => { console.error('❌ ' + e.message); process.exit(1); });
