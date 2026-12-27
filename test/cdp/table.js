'use strict';
const { Player, sleep } = require('../cdp_lib');

/** 大厅 → 建房 → 双人准备 → 横屏牌桌渲染、手牌交互、布局与视口回归。返回 ctx.code 供观战复用。 */
async function run(ctx) {
  const { ws, evalJs, shot } = ctx;

  const waitFor = async (expr, label, ms = 6000) => {
    for (let i = 0; i < ms / 200; i++) {
      try { if (await evalJs(expr)) return true; } catch (e) { /* 页面重载中 */ }
      await sleep(200);
    }
    throw new Error('等待页面元素超时：' + label);
  };
  // 页面侧通用小工具：q/g 取元素，R 取取整矩形，txt 取文本
  const P = `const q=(s)=>document.querySelector(s), g=(i)=>document.getElementById(i);
const R=(e)=>{const r=e.getBoundingClientRect();return {l:Math.round(r.left),r:Math.round(r.right),t:Math.round(r.top),b:Math.round(r.bottom),w:Math.round(r.width),h:Math.round(r.height)};};
const txt=(e)=>e?e.textContent.trim():'';`;
  const probe = async (body) => evalJs('(function(){' + P + body + '})()');

  // 0.5 大厅“卡组一览”：不进房间也能翻 24 套
  await evalJs(`document.getElementById('catalogBtn').click()`);
  await sleep(350);
  const catRows = await evalJs(`document.querySelectorAll('.cat-row').length`);
  if (catRows !== 24) throw new Error('卡组一览应有 24 套，实际 ' + catRows);
  await shot('shot_catalog.png');
  await evalJs(`document.querySelector('#overlayCard .row .btn').click()`);
  await sleep(200);

  // 1. 浏览器创建房间
  await evalJs(`document.getElementById('nameInput').value='浏览器玩家';document.getElementById('createBtn').click();`);
  await sleep(800);
  const code = await evalJs(`document.getElementById('roomCode').textContent`);
  if (!code || code.length !== 4) throw new Error('房间码没出来：' + code);
  console.log('房间码', code);

  // 1.5 卡组列表：24 套、无“实验”标签；搜“轻音”只剩 1 套
  await sleep(500);
  const deckListInfo = await probe(`
    const sep=q('.deck-sep');
    return { decks: document.querySelectorAll('#deckList .deck-item').length, tags: document.querySelectorAll('#deckList .d-tag').length, sep: sep?sep.textContent:'' };`);
  if (deckListInfo.decks !== 24) throw new Error('卡组数量应为 24，实际 ' + deckListInfo.decks);
  if (deckListInfo.tags !== 0) throw new Error('全部转正后不应再有实验标签，实际 ' + deckListInfo.tags);
  const searchHit = await probe(`const s=g('deckSearch'); s.value='轻音'; s.dispatchEvent(new Event('input',{bubbles:true}));
    return { n: document.querySelectorAll('.deck-item').length };`);
  if (searchHit.n !== 1) throw new Error('搜索“轻音”应只剩 1 套，实际 ' + searchHit.n);
  await evalJs(`(function(){const s=document.getElementById('deckSearch'); s.value=''; s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await sleep(200);
  await evalJs(`window.scrollTo(0,0)`);

  // 2. Node 玩家加入
  const p = new Player();
  await p.connect();
  p.send({ t: 'hello', token: '' });
  const hello = await p.wait((m) => m.t === 'hello', 'hello');
  p.send({ t: 'join', code, name: 'Node玩家' });
  await p.wait((m) => m.t === 'joined', 'joined');
  p.send({ t: 'setDeck', deckId: 'madoka' });
  await sleep(400);

  // 3. 浏览器选卡组（点单选条左侧圆环选中）并准备
  await evalJs(`document.querySelector('.deck-item[data-deck="gakkou"] .deck-radio').click();`);
  await waitFor(`(function(){const S=window.__sbDebug.S;const me=S.lobby&&S.lobby.players.find((p)=>p.slot===S.lobby.you);return !!(me&&me.deckId==='gakkou')&&!document.getElementById('readyBtn').disabled;})()`, '选好卡组');
  await evalJs(`document.getElementById('readyBtn').click();`);
  await sleep(300);
  p.send({ t: 'ready', ready: true });

  // 4. 双方换牌
  const sv = await p.wait((m) => m.t === 'state', '开局');
  await waitFor(`!!document.querySelector('#midActions .btn.primary')`, '换牌确认按钮');
  await evalJs(`document.querySelector('#midActions .btn.primary').click();`);
  p.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  const play = await p.wait((m) => m.t === 'state' && m.view.phase === 'play', '进入对局');
  console.log('开局阶段', sv.view.phase, '先手', sv.view.first);
  await sleep(500);
  await shot('shot_table_play.png');

  // 4.5 手牌堆叠：默认每张压住左边那张，只露约 37px 等级条；手牌 92×131；最右一张完整可见
  const stackInfo = await probe(`
    const wrap=g('myHand'), cards=[...wrap.querySelectorAll('.card')];
    const rects=cards.map(c=>c.getBoundingClientRect());
    const vis=(c)=>{const n=c.querySelector('.c-name');return n?getComputedStyle(n).visibility:'missing';};
    return { stacked: wrap.classList.contains('stacked'), n: cards.length,
      step: rects.length>1?Math.round(rects[1].left-rects[0].left):0,
      width: rects.length?Math.round(rects[0].width):0, height: rects.length?Math.round(rects[0].height):0,
      coveredHidden: cards.slice(0,-1).every(c=>vis(c)==='hidden'),
      lastVisible: cards.length?vis(cards[cards.length-1])==='visible':false };`);
  if (!stackInfo.stacked) throw new Error('对局中手牌应默认堆叠');
  if (stackInfo.n > 1 && !(stackInfo.step > 0 && stackInfo.step < stackInfo.width)) throw new Error('手牌没有互相叠住：step=' + stackInfo.step);
  if (stackInfo.n > 1 && Math.abs(stackInfo.step - 37) > 1) throw new Error('标准横屏堆叠应露出约 37px，实际 step=' + stackInfo.step);
  if (stackInfo.width !== 92 || stackInfo.height !== 131) throw new Error('标准横屏手牌应约 92×131，实际 ' + stackInfo.width + '×' + stackInfo.height);
  if (!stackInfo.coveredHidden) throw new Error('被压住的手牌应只露出等级');
  if (!stackInfo.lastVisible) throw new Error('最右一张手牌没有被压住，应完整可见');

  // 4.6 桌面悬停：把右侧整块推开 4px、牌本身不动、不选中；移开鼠标恢复堆叠
  const hoverProbe = await probe(`
    const cards=[...document.querySelectorAll('#myHand .card')];
    if(cards.length<2) return { skip:true };
    const r=cards[0].getBoundingClientRect();
    return { skip:false, x:Math.round(r.left+15), y:Math.round(r.top+r.height/2), left:Math.round(r.left) };`);
  if (!hoverProbe.skip) {
    await ws.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hoverProbe.x, y: hoverProbe.y, button: 'none' });
    await sleep(350);
    const hoverInfo = await probe(`
      const wrap=g('myHand'), cards=[...wrap.querySelectorAll('.card')];
      const a=cards[0].getBoundingClientRect(), b=cards[1].getBoundingClientRect();
      return { fine: matchMedia('(hover: hover) and (pointer: fine)').matches, left: Math.round(a.left),
        gap: Math.round(b.left-a.right), sel: wrap.querySelectorAll('.card.selected').length,
        face: getComputedStyle(cards[0].querySelector('.c-name')).visibility };`);
    if (hoverInfo.fine) {
      if (hoverInfo.left !== hoverProbe.left) throw new Error('悬停不该移动牌本身：' + hoverInfo.left + ' / ' + hoverProbe.left);
      if (hoverInfo.gap !== 4) throw new Error('悬停时右侧手牌应让位 4px，gap=' + hoverInfo.gap);
      if (hoverInfo.sel !== 0) throw new Error('悬停不该选中牌');
      if (hoverInfo.face !== 'visible') throw new Error('悬停应露出完整牌面');
    }
    await ws.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none' });
    await sleep(350);
    const backInfo = await probe(`
      const cards=[...document.querySelectorAll('#myHand .card')];
      const a=cards[0].getBoundingClientRect(), b=cards[1].getBoundingClientRect();
      return { gap: Math.round(b.left-a.right) };`);
    if (hoverInfo.fine && backInfo.gap >= 0) throw new Error('移开鼠标后应恢复堆叠，gap=' + backInfo.gap);
  }

  // 5. 如果先手是 Node，先出一张牌；再让浏览器部署
  if (play.view.active === 'P2') {
    const idx = play.view.me.hand.findIndex((c) => hello.cards[c.cid].type === 'unit' && hello.cards[c.cid].level === 1);
    if (idx >= 0) p.send({ t: 'action', action: { type: 'deploy', hand: idx, slot: 0 } });
    await sleep(400);
    p.send({ t: 'action', action: { type: 'endTurn' } });
    await sleep(600);
  }
  await waitFor(`document.querySelectorAll('#myHand .card').length>0`, '手牌出现');
  await evalJs(`
    const c=[...document.querySelectorAll('#myHand .card')].find(el=>{
      const lv=el.querySelector('.c-lv'); return lv && lv.textContent.trim()==='Ⅰ';
    });
    if(c) c.click();
  `);
  await sleep(250);
  await evalJs(`const s=document.querySelector('#myField .slot.drop'); if(s) s.click();`);
  await sleep(700);
  await shot('shot_table_deploy.png');

  // 5.5 选中一张手牌 → 信息栏 #infoRail 展示完整说明（不能被 line-clamp 截断）
  const selInfo = await probe(`
    const S=window.__sbDebug.S, hand=S.view.me.hand;
    const pick=()=>[...document.querySelectorAll('#myHand .card')].find(el=>{
      const lv=el.querySelector('.c-lv'); return lv && lv.textContent.trim() && !el.classList.contains('cmd');
    });
    let c=pick();
    if(!c && hand && hand.length){
      // 起手全是指令时兜底塞一张 Ⅰ 级单位，保证“选牌 → 详情 / 推开”这条路能测
      const cid=Object.keys(S.cards).find((id)=>{const cd=S.cards[id]; return cd.type==='unit' && cd.level===1 && !(cd.kw && cd.kw.device);});
      if(cid){ hand[0]={cid:cid, uses:0}; S.view.me.ap=3; window.__sbDebug.renderTable(); c=pick(); }
    }
    const info=[...document.querySelectorAll('#myHand .card')].map((el)=>({cls:el.className, name:txt(el.querySelector('.c-name')), lv:txt(el.querySelector('.c-lv'))}));
    if(c) c.click();
    return { name: c ? txt(c.querySelector('.c-name')) : '', hand: info,
      deployed: document.querySelectorAll('#myField .card').length,
      phase: S.view.phase, yourTurn: S.view.yourTurn, ap: S.view.me.ap, sel: S.sel };`);
  const selName = selInfo.name;
  if (!selName) throw new Error('手牌里没有可选单位：' + JSON.stringify(selInfo));
  await sleep(300);
  const det = await probe(`
    const box=g('infoRail'), tx=box.querySelector('.cd-text');
    return { name: txt(box.querySelector('.cd-name')), act: txt(box.querySelector('.cd-act')),
      kwRows: box.querySelectorAll('.cd-kw-row').length,
      clamp: tx ? getComputedStyle(tx).webkitLineClamp : 'missing', textLen: tx ? tx.textContent.length : 0 };`);
  if (!det.name) throw new Error('选中手牌后信息栏没有出现卡牌详情');
  if (det.name !== selName) throw new Error('信息栏详情名称不对：' + det.name + ' / 期望 ' + selName);
  if (det.textLen < 8) throw new Error('信息栏没显示说明文字');
  if (det.clamp !== 'none') throw new Error('详情文字仍被截断（line-clamp=' + det.clamp + '）');
  if (!det.act) throw new Error('信息栏没有“当前能否打出”的提示');
  // 选中的牌：手牌继续堆叠，只有这张整张露出、向牌桌方向错位 22px，并让下一张右移 4px
  const openInfo = await probe(`
    const wrap=g('myHand'), cards=[...wrap.querySelectorAll('.card')];
    const sel=wrap.querySelector('.card.selected');
    if(!sel) return { selected:false };
    const i=cards.indexOf(sel), rect=sel.getBoundingClientRect();
    const next=cards[i+1]?cards[i+1].getBoundingClientRect():null;
    return { selected:true, stacked: wrap.classList.contains('stacked'), open: sel.classList.contains('open'),
      face: getComputedStyle(sel.querySelector('.c-name')).visibility,
      transform: getComputedStyle(sel).transform,
      hasNext: !!next, gap: next?Math.round(next.left-rect.right):0,
      infoName: txt(q('#infoRail .cd-name')) };`);
  if (!openInfo.selected) throw new Error('点手牌没有选中');
  if (!openInfo.stacked) throw new Error('选中后手牌应继续保持堆叠');
  if (!openInfo.open) throw new Error('选中的手牌应标记为点开（右侧整块推开）');
  if (openInfo.face !== 'visible') throw new Error('选中的手牌应完整显示牌面');
  if (openInfo.transform.indexOf('-22') < 0) throw new Error('选中应向牌桌方向错位 22px，实际 transform=' + openInfo.transform);
  if (openInfo.hasNext && openInfo.gap !== 4) throw new Error('点开的牌应让下一张右移 4px，实际 gap=' + openInfo.gap);
  if (openInfo.infoName !== selName) throw new Error('信息栏应显示选中的那张牌：' + openInfo.infoName + ' / ' + selName);
  await shot('shot_card_detail.png');

  // 5.5b 信息栏 × = 取消选中并恢复堆叠，信息栏清空
  await evalJs(`document.querySelector('.cd-close').click()`);
  await sleep(300);
  const collapsed = await probe(`
    const wrap=g('myHand');
    return { stacked: wrap.classList.contains('stacked'), railEmpty: g('infoRail').innerHTML.trim()==='',
      sel: wrap.querySelectorAll('.card.selected').length, open: wrap.querySelectorAll('.card.open').length };`);
  if (!collapsed.stacked) throw new Error('取消选中后手牌应保持堆叠');
  if (!collapsed.railEmpty) throw new Error('收起说明后信息栏应清空');
  if (collapsed.sel !== 0 || collapsed.open !== 0) throw new Error('详情条 × 应取消选中并恢复堆叠');

  // 5.5c 基础操作一次只能选一张：已选中时点另一张，只推开看清 + 提示选择已满
  const capIdx = await probe(`
    const ok=[...document.querySelectorAll('#myHand .card')].filter((c)=>{
      const lv=c.querySelector('.c-lv'); return lv && lv.textContent.trim() && !c.classList.contains('cmd');
    });
    return { a: ok[0]?ok[0].dataset.hand:null, b: ok[1]?ok[1].dataset.hand:null };`);
  if (capIdx.a != null && capIdx.b != null) {
    await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.a}') c.click(); })`);
    await sleep(250);
    await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.b}') c.click(); })`);
    await sleep(250);
    const capInfo = await probe(`
      const wrap=g('myHand'), sel=wrap.querySelectorAll('.card.selected');
      let b=null; wrap.querySelectorAll('.card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.b}') b=c; });
      return { selCount: sel.length, selHand: sel.length?sel[0].dataset.hand:null,
        bOpen: !!(b && b.classList.contains('open')), bSel: !!(b && b.classList.contains('selected')),
        toast: txt(g('toast')) };`);
    if (capInfo.selCount !== 1) throw new Error('基础操作只允许选中一张，实际 ' + capInfo.selCount);
    if (capInfo.selHand !== String(capIdx.a)) throw new Error('已选中的那张被换掉了：' + capInfo.selHand);
    if (capInfo.bSel) throw new Error('选择已满时不该再选中另一张');
    if (!capInfo.bOpen) throw new Error('选择已满时点另一张应把它推开看清');
    if (capInfo.toast.indexOf('选择已满') < 0) throw new Error('选择已满时应提示，实际：' + capInfo.toast);
    // 5.5d 再点同一张 = 取消选中，信息栏详情收起
    await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.a}') c.click(); })`);
    await sleep(250);
    const tog = await probe(`
      const wrap=g('myHand');
      return { sel: wrap.querySelectorAll('.card.selected').length, open: wrap.querySelectorAll('.card.open').length,
        railEmpty: g('infoRail').innerHTML.trim()==='' };`);
    if (tog.sel !== 0 || tog.open !== 0) throw new Error('再点同一张应取消选中并恢复堆叠');
    if (!tog.railEmpty) throw new Error('取消选中后信息栏详情应收起');
  }

  // 5.5e 指令牌：选中后出现「打出」按钮，Esc 取消整个选择
  const cmdInfo = await probe(`
    const d=window.__sbDebug; d.S.view.me.ap=3;
    // 固定塞一张无目标的指令牌（贝斯笑话），专门验「打出」按钮这条路径
    if(d.S.view.me.hand && d.S.view.me.hand.length) d.S.view.me.hand[0]={cid:'c_boc_2', uses:0};
    d.renderTable();
    const c=q('#myHand .card.cmd'); if(!c) return { skip:true };
    c.click();
    const again=q('#myHand .card.cmd');
    return { skip:false, selType: d.S.sel && d.S.sel.type, open: !!(again && again.classList.contains('open')),
      btns: [...document.querySelectorAll('#midActions .btn')].map((b)=>b.textContent) };`);
  if (!cmdInfo.skip) {
    if (cmdInfo.selType !== 'cmd') throw new Error('点指令牌应选中，实际 ' + cmdInfo.selType);
    if (!cmdInfo.open) throw new Error('选中的指令牌应把右侧推开');
    if (!cmdInfo.btns.some((t) => t.indexOf('打出') >= 0)) throw new Error('选中指令后应出现「打出」按钮：' + JSON.stringify(cmdInfo.btns));
    await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await sleep(200);
    if (await evalJs(`window.__sbDebug.S.sel`)) throw new Error('Esc 应取消选中');
  }

  // 5.6 卡组说明弹层：能列出本卡组全部卡牌 + 关键词释义
  await evalJs(`document.getElementById('deckInfoBtn').click();`);
  await sleep(400);
  const deckInfo = await probe(`
    const ov=g('overlay'), box=g('overlayCard');
    return { hidden: ov.classList.contains('hidden'), wide: ov.classList.contains('wide'), title: txt(box.querySelector('h2')),
      heads: [...box.querySelectorAll('.deck-h')].map(h=>h.textContent),
      rows: box.querySelectorAll('.deck-row').length, kwRows: box.querySelectorAll('.cd-kw-row').length };`);
  if (deckInfo.hidden) throw new Error('点“卡组说明”没有打开弹层');
  if (!deckInfo.title) throw new Error('卡组说明没有标题');
  if (deckInfo.rows < 5) throw new Error('卡组说明的卡牌条目太少：' + deckInfo.rows);
  if (deckInfo.kwRows < 1) throw new Error('卡组说明缺少关键词释义');
  await shot('shot_deck_info.png');
  await evalJs(`document.querySelector('#overlayCard .btn.small').click();`);
  await sleep(300);

  // 5.7 战报：默认完全收起；中栏按钮是唯一开关，展开后全屏覆盖、屏蔽数字键
  const logClosed = await probe(`
    const p=g('logPanel'), btn=g('logToggleBtn');
    return { hidden:p.classList.contains('hidden'), display:getComputedStyle(p).display, btn: btn ? btn.textContent : '',
      badge: !!(btn && btn.querySelector('.log-badge')), btnCount: document.querySelectorAll('.log-toggle-btn').length,
      fullBtn: !!g('logFullBtn'), toggleHint: !!q('#logPanel .log-toggle') };`);
  if (!logClosed.hidden || logClosed.display !== 'none') throw new Error('战报默认应完全收起：' + JSON.stringify(logClosed));
  if (logClosed.btn.indexOf('战报') !== 0) throw new Error('中栏战报按钮默认应显示“战报”，实际 ' + logClosed.btn);
  if (logClosed.btnCount !== 1) throw new Error('战报开关应只有中栏一个，实际 ' + logClosed.btnCount);
  if (logClosed.fullBtn || logClosed.toggleHint) throw new Error('战报头部不应再有展开/收起入口');
  await evalJs(`document.getElementById('logToggleBtn').click()`);
  await sleep(250);
  const logFull = await probe(`
    const p=g('logPanel'), r=p.getBoundingClientRect(), cs=getComputedStyle(p);
    const hit=document.elementFromPoint(Math.floor(innerWidth/2), Math.floor(innerHeight/2));
    const btn=g('logToggleBtn'), br=btn.getBoundingClientRect();
    const hitBtn=document.elementFromPoint(Math.round(br.left+br.width/2), Math.round(br.top+br.height/2));
    return { hidden:p.classList.contains('hidden'),
      rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)], vw:innerWidth, vh:innerHeight,
      pos:cs.position, hitInside: !!(hit && p.contains(hit)), btn:btn.textContent,
      btnFixed:getComputedStyle(btn).position==='fixed', btnOnTop: !!(hitBtn && (hitBtn===btn || btn.contains(hitBtn))),
      bg:cs.backgroundColor, yourTurn: !!(window.__sbDebug.S.view && window.__sbDebug.S.view.yourTurn) };`);
  if (logFull.hidden) throw new Error('点中栏“战报”按钮应展开战报');
  if (logFull.rect[0] !== 0 || logFull.rect[1] !== 0 || logFull.rect[2] !== logFull.vw || logFull.rect[3] !== logFull.vh) throw new Error('展开后的战报应铺满视口：' + JSON.stringify(logFull.rect) + ' / ' + logFull.vw + 'x' + logFull.vh);
  if (logFull.pos !== 'fixed') throw new Error('展开后的战报应为 fixed 定位，实际 ' + logFull.pos);
  if (!logFull.hitInside) throw new Error('展开后的战报应挡住牌桌（视口中心应落在战报内）');
  if (logFull.btn !== '收起战报') throw new Error('展开后中栏按钮应显示“收起战报”，实际 ' + logFull.btn);
  if (!logFull.btnFixed || !logFull.btnOnTop) throw new Error('展开后收起按钮应固定在战报上方可点：' + JSON.stringify(logFull));
  if (logFull.bg === 'rgba(0, 0, 0, 0)' || logFull.bg === 'transparent') throw new Error('展开后的战报背景应不透明，实际 ' + logFull.bg);
  if (!logFull.yourTurn) throw new Error('测试前应轮到自己，才能验证快捷键被屏蔽');
  const keyBlocked = await probe(`
    const d=window.__sbDebug;
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'1',bubbles:true}));
    return { sel: d.S.sel, handView: d.S.handView, handPeek: d.S.handPeek };`);
  await sleep(150);
  if (keyBlocked.sel || keyBlocked.handView != null || keyBlocked.handPeek != null) throw new Error('战报展开时数字键不应选中手牌：' + JSON.stringify(keyBlocked));

  // 5.8 点头部不收起；用中栏同一个按钮收起；再次展开后按 Esc 收起
  await evalJs(`document.querySelector('#logPanel .log-head').click()`);
  await sleep(150);
  if (!(await evalJs(`!document.getElementById('logPanel').classList.contains('hidden')`))) throw new Error('点战报头部不应收起战报（唯一切换入口是中栏按钮）');
  await evalJs(`document.getElementById('logToggleBtn').click()`);
  await sleep(200);
  const logBack = await probe(`
    const p=g('logPanel'), btn=g('logToggleBtn');
    const mr=btn.getBoundingClientRect(), mid=g('midActions').getBoundingClientRect();
    return { hidden:p.classList.contains('hidden'), btn:btn.textContent,
      btnFixed:getComputedStyle(btn).position==='fixed',
      inMid: mr.left>=mid.left-1 && mr.right<=mid.right+1 && mr.top>=mid.top-1 && mr.bottom<=mid.bottom+1 };`);
  if (!logBack.hidden) throw new Error('再点同一中栏按钮应收起战报');
  if (logBack.btn !== '战报') throw new Error('收起后中栏按钮应显示“战报”，实际 ' + logBack.btn);
  if (logBack.btnFixed || !logBack.inMid) throw new Error('收起后战报按钮应回到中栏：' + JSON.stringify(logBack));
  await evalJs(`document.getElementById('logToggleBtn').click()`);
  await sleep(200);
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(200);
  const escBack = await probe(`const p=g('logPanel'); return { hidden:p.classList.contains('hidden'), btn:txt(g('logToggleBtn')) };`);
  if (!escBack.hidden) throw new Error('战报展开时按 Esc 应收起');
  if (escBack.btn !== '战报') throw new Error('Esc 收起后按钮应显示“战报”，实际 ' + escBack.btn);
  // 对照组：收起后数字键恢复选中手牌（证明前面是被战报屏蔽）
  const keyBack = await probe(`
    const d=window.__sbDebug;
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'1',bubbles:true}));
    return { sel: !!d.S.sel };`);
  if (!keyBack.sel) throw new Error('收起后数字键应恢复选中手牌');
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(200);

  // 5.9 横屏布局：状态块分居左下 / 右上，中线带止于信息栏左侧，3 列槽排居中不压信息栏，
  //     无旧 #foeHand chip，顶部牌背数 = foe.handCount，foeExile 框在左列
  const layout = await probe(`
    const S=window.__sbDebug.S, vw=innerWidth, vh=innerHeight;
    const ex=q('#table .zone-box[data-zone="foeExile"]');
    return { vw:vw, vh:vh, foeS:R(g('foeStatus')), myS:R(g('myStatus')), mid:R(q('.mid-bar')),
      rail:R(g('infoRail')), field:R(g('myField')), slots:[...document.querySelectorAll('#myField .slot')].map(R),
      backs: document.querySelectorAll('#foeHandBacks .card.back').length, foeCount: S.view.foe.handCount,
      foeHandChip: !!g('foeHand'), foeName: S.view.foe.name,
      exileBox: !!ex, exileInLeft: !!(ex && ex.closest('.col-left')),
      exileNum: g('foeExile').textContent, exileLen: (S.view.foe.exile || []).length };`);
  console.log('横屏布局', JSON.stringify(layout));
  if (layout.foeHandChip) throw new Error('不应再存在 #foeHand 数字 chip');
  if (layout.backs !== layout.foeCount) throw new Error('顶部牌背数应等于 foe.handCount：' + layout.backs + ' / ' + layout.foeCount);
  if (layout.exileBox !== true || !layout.exileInLeft) throw new Error('左列应有 foeExile 区域框');
  if (layout.exileNum !== String(layout.exileLen)) throw new Error('foeExile 数字应等于对手除外区张数：' + layout.exileNum + ' / ' + layout.exileLen);
  if (!(layout.foeS.l < layout.myS.l && layout.foeS.t > layout.myS.t)) throw new Error('状态块应分居左下 / 右上：' + JSON.stringify(layout));
  if (layout.foeS.l > layout.vw * 0.25 || layout.foeS.b < layout.vh - 40 || layout.foeS.t < layout.vh / 2) throw new Error('对手状态块应在左下：' + JSON.stringify(layout.foeS));
  if (layout.myS.r < layout.vw * 0.75 || layout.myS.t > 100 || layout.myS.l < layout.vw / 2) throw new Error('己方状态块应在右上：' + JSON.stringify(layout.myS));
  if (!(layout.mid.r <= layout.rail.l - 8)) throw new Error('中线操作带不应进入信息栏：' + JSON.stringify({ mid: layout.mid, rail: layout.rail }));
  if (layout.rail.r > layout.vw || layout.rail.l < layout.vw * 0.6) throw new Error('信息栏应在右栏：' + JSON.stringify(layout.rail));
  if (layout.slots.length !== 3) throw new Error('槽排应为 3 列，实际 ' + layout.slots.length);
  if (!layout.slots.every((s) => Math.abs(s.t - layout.slots[0].t) <= 1)) throw new Error('3 个槽应排在同一行：' + JSON.stringify(layout.slots));
  const sc = (layout.slots[0].l + layout.slots[2].r) / 2;
  const fc = (layout.field.l + layout.field.r) / 2;
  if (Math.abs(sc - fc) > 2) throw new Error('槽排应在中列居中：' + sc + ' / ' + fc);
  if (layout.slots[2].r >= layout.rail.l) throw new Error('槽排不应压到信息栏：' + JSON.stringify(layout));

  // 5.9b foeExile 框能开弹层（标题含对手名 + “除外区”）
  await evalJs(`document.querySelector('#table .zone-box[data-zone="foeExile"]').click()`);
  await sleep(250);
  const exileOv = await probe(`
    const ov=g('overlay'), box=g('overlayCard');
    return { hidden:ov.classList.contains('hidden'), mode:ov.dataset.mode, title:txt(box.querySelector('h2')) };`);
  if (exileOv.hidden || exileOv.mode !== 'zone') throw new Error('点 foeExile 应打开区域弹层：' + JSON.stringify(exileOv));
  if (exileOv.title.indexOf(layout.foeName) < 0 || exileOv.title.indexOf('除外区') < 0) throw new Error('除外区弹层标题应含对手名与“除外区”：' + exileOv.title);
  await evalJs(`document.querySelector('#overlayCard .row .btn').click()`);
  await sleep(200);

  // 5.10 结算互斥（§5.8）：弹层开着时中栏不出现“再来一局”，点“查看牌桌”收起弹层后才出现
  const settle = await probe(`
    const d=window.__sbDebug, S=d.S, v=S.view, bp=v.phase, bw=v.winner;
    const btns=()=>[...document.querySelectorAll('#midActions .btn')].map((b)=>b.textContent);
    const ov=g('overlay');
    v.phase='over'; v.winner=S.you; d.renderTable();
    const open={ hidden:ov.classList.contains('hidden'), mode:S.overlayMode, btns:btns(), title:txt(q('#overlayCard h2')) };
    const vb=[...document.querySelectorAll('#overlayCard .btn')].find((b)=>b.textContent.indexOf('查看牌桌')>=0);
    if(vb) vb.click();
    const after={ hidden:ov.classList.contains('hidden'), btns:btns() };
    v.phase=bp; v.winner=bw; d.renderTable();
    return { open:open, after:after, back:{ phase:S.view.phase, hidden:ov.classList.contains('hidden'), mode:S.overlayMode } };`);
  if (settle.open.hidden || settle.open.mode !== 'over') throw new Error('对局结束应自动弹结算层：' + JSON.stringify(settle.open));
  if (settle.open.btns.indexOf('再来一局') >= 0) throw new Error('结算弹层开着时中栏不应再显示“再来一局”');
  if (!settle.after.hidden) throw new Error('点“查看牌桌”应收起结算弹层');
  if (settle.after.btns.indexOf('再来一局') < 0) throw new Error('点“查看牌桌”后中栏应出现“再来一局”：' + JSON.stringify(settle.after.btns));
  if (settle.back.phase !== 'play' || !settle.back.hidden || settle.back.mode !== '') throw new Error('还原对局后应关闭结算层：' + JSON.stringify(settle.back));

  // 6. 紧凑横屏 844×390：无横向溢出、中线带与信息栏不重叠、手牌与牌背约 39×56
  await ws.call('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  await evalJs(`(function(){const c=document.querySelector('#myHand .card'); if(c) c.click();})()`);
  await sleep(350);
  const compact = await probe(`
    const hc=q('#myHand .card'), fb=q('#foeHandBacks .card.back');
    return { vw:innerWidth, vh:innerHeight,
      noHOverflow: document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1,
      tableW: R(g('table')).w, mid: R(q('.mid-bar')), rail: R(g('infoRail')),
      hand: hc ? R(hc) : null, back: fb ? R(fb) : null, gate: getComputedStyle(g('rotateGate')).display };`);
  if (compact.vw !== 844 || compact.vh !== 390) throw new Error('紧凑视口没生效：' + compact.vw + '×' + compact.vh);
  if (!compact.noHOverflow || compact.tableW > 844) throw new Error('844×390 不应横向溢出：' + compact.tableW);
  if (!(compact.mid.r < compact.rail.l)) throw new Error('紧凑态中线带与信息栏重叠：' + JSON.stringify(compact));
  if (compact.gate !== 'none') throw new Error('横屏不应显示旋转遮罩，实际 display=' + compact.gate);
  if (!compact.hand || compact.hand.w !== 39 || compact.hand.h !== 56) throw new Error('紧凑手牌应约 39×56：' + JSON.stringify(compact.hand));
  if (!compact.back || compact.back.w !== 39 || compact.back.h !== 56) throw new Error('紧凑牌背应约 39×56：' + JSON.stringify(compact.back));
  await shot('shot_table_mobile.png');

  // 6.1 竖屏 390×844：#rotateGate 可见并覆盖整个视口
  await ws.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(450);
  const portrait = await probe(`
    const rg=g('rotateGate'), r=rg.getBoundingClientRect();
    return { vw:innerWidth, vh:innerHeight, display:getComputedStyle(rg).display, l:Math.round(r.left),
      t:Math.round(r.top), w:Math.round(r.width), h:Math.round(r.height), title:txt(rg.querySelector('.rg-title')) };`);
  if (portrait.display === 'none') throw new Error('竖屏 390×844 应显示旋转遮罩');
  if (portrait.l !== 0 || portrait.t !== 0 || portrait.w !== portrait.vw || portrait.h !== portrait.vh) throw new Error('旋转遮罩应覆盖整个视口：' + JSON.stringify(portrait));
  if (portrait.title.indexOf('横屏') < 0) throw new Error('旋转遮罩文案不对：' + portrait.title);

  // 6.2 恢复标准横屏 1280×900：遮罩消失、牌桌与信息栏布局正常，后续场景继续可用
  await ws.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(450);
  const restored = await probe(`
    return { vw:innerWidth, vh:innerHeight, gate:getComputedStyle(g('rotateGate')).display,
      mid:R(q('.mid-bar')), rail:R(g('infoRail')), handCount:document.querySelectorAll('#myHand .card').length };`);
  if (restored.vw !== 1280 || restored.vh !== 900) throw new Error('视口没有恢复 1280×900：' + restored.vw + '×' + restored.vh);
  if (restored.gate !== 'none') throw new Error('恢复横屏后旋转遮罩应隐藏');
  if (!(restored.mid.r <= restored.rail.l - 8)) throw new Error('恢复后中线带与信息栏重叠：' + JSON.stringify(restored));
  if (!(restored.handCount > 0)) throw new Error('恢复视口后手牌应正常渲染');

  ctx.code = code;
}

module.exports = { run };
