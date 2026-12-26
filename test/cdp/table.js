'use strict';
const { Player, sleep } = require('../cdp_lib');

/** 大厅 → 建房 → 双人准备 → 牌桌渲染与手牌交互。返回 ctx.code 供观战复用。 */
async function run(ctx) {
  const { ws, evalJs, shot } = ctx;

  const waitFor = async (expr, label, ms = 6000) => {
    for (let i = 0; i < ms / 200; i++) {
      try { if (await evalJs(expr)) return true; } catch (e) { /* 页面重载中 */ }
      await sleep(200);
    }
    throw new Error('等待页面元素超时：' + label);
  };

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

  // 1.5 卡组列表：24 套，全部转正后不再有“实验”标签
  await sleep(500);
  const deckListInfo = JSON.parse(await evalJs(`(function(){
    const sep=document.querySelector('.deck-sep');
    const tags=document.querySelectorAll('#deckList .d-tag').length;
    return JSON.stringify({decks:document.querySelectorAll('.deck-item').length, sep: sep?sep.textContent:'', tags:tags});
  })()`));
  console.log('卡组列表', deckListInfo);
  if (deckListInfo.decks !== 24) throw new Error('卡组数量应为 24，实际 ' + deckListInfo.decks);
  if (deckListInfo.tags !== 0) throw new Error('全部转正后不应再有实验标签，实际 ' + deckListInfo.tags);
  // 搜索：搜“轻音”应只剩 1 套
  const searchHit = JSON.parse(await evalJs(`(function(){
    const s=document.getElementById('deckSearch');
    s.value='轻音'; s.dispatchEvent(new Event('input',{bubbles:true}));
    return JSON.stringify({n:document.querySelectorAll('.deck-item').length});
  })()`));
  if (searchHit.n !== 1) throw new Error('搜索“轻音”应只剩 1 套，实际 ' + searchHit.n);
  await evalJs(`(function(){
    const s=document.getElementById('deckSearch');
    s.value=''; s.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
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

  const sv = await p.wait((m) => m.t === 'state', '开局');
  console.log('开局阶段', sv.view.phase, '先手', sv.view.first);



  // 4. 双方换牌
  await waitFor(`!!document.querySelector('#midActions .btn.primary')`, '换牌确认按钮');
  await evalJs(`document.querySelector('#midActions .btn.primary').click();`);
  p.send({ t: 'action', action: { type: 'mulligan', cards: [] } });
  const play = await p.wait((m) => m.t === 'state' && m.view.phase === 'play', '进入对局');
  await sleep(500);
  await shot('shot_table_play.png');

  // 4.5 手牌堆叠：默认每张压住左边那张，只露出等级；最右一张完整可见
  const stackInfo = JSON.parse(await evalJs(`(function(){
    const wrap=document.getElementById('myHand');
    const cards=[...wrap.querySelectorAll('.card')];
    const rects=cards.map(c=>c.getBoundingClientRect());
    const vis=(c)=>{const n=c.querySelector('.c-name');return n?getComputedStyle(n).visibility:'missing';};
    return JSON.stringify({
      stacked: wrap.classList.contains('stacked'),
      n: cards.length,
      step: rects.length>1?Math.round(rects[1].left-rects[0].left):0,
      width: rects.length?Math.round(rects[0].width):0,
      coveredHidden: cards.slice(0,-1).every(c=>vis(c)==='hidden'),
      lastVisible: cards.length?vis(cards[cards.length-1])==='visible':false
    });
  })()`));
  console.log('手牌堆叠', stackInfo);
  if (!stackInfo.stacked) throw new Error('对局中手牌应默认堆叠');
  if (stackInfo.n > 1 && !(stackInfo.step > 0 && stackInfo.step < stackInfo.width)) throw new Error('手牌没有互相叠住：step=' + stackInfo.step);
  if (!stackInfo.coveredHidden) throw new Error('被压住的手牌应只露出等级');
  if (!stackInfo.lastVisible) throw new Error('最右一张手牌没有被压住，应完整可见');

  // 4.6 桌面悬停：把右侧整块推开、牌本身不动、不选中；移开鼠标恢复堆叠
  const hoverProbe = JSON.parse(await evalJs(`(function(){
    const cards=[...document.querySelectorAll('#myHand .card')];
    if(cards.length<2) return JSON.stringify({skip:true});
    const r=cards[0].getBoundingClientRect();
    return JSON.stringify({
      skip:false,
      // 只露出左侧一窄条，鼠标要落在露出的那一块上
      x:Math.round(r.left+15),
      y:Math.round(r.top+r.height/2),
      left:Math.round(r.left)
    });
  })()`));
  if (!hoverProbe.skip) {
    await ws.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hoverProbe.x, y: hoverProbe.y, button: 'none' });
    await sleep(350);
    const hoverInfo = JSON.parse(await evalJs(`(function(){
      const wrap=document.getElementById('myHand');
      const cards=[...wrap.querySelectorAll('.card')];
      const a=cards[0].getBoundingClientRect(), b=cards[1].getBoundingClientRect();
      return JSON.stringify({
        fine: matchMedia('(hover: hover) and (pointer: fine)').matches,
        left: Math.round(a.left),
        gap: Math.round(b.left-a.right),
        sel: wrap.querySelectorAll('.card.selected').length,
        face: getComputedStyle(cards[0].querySelector('.c-name')).visibility
      });
    })()`));
    console.log('悬停推开', hoverInfo);
    if (hoverInfo.fine) {
      if (hoverInfo.left !== hoverProbe.left) throw new Error('悬停不该移动牌本身：' + hoverInfo.left + ' / ' + hoverProbe.left);
      if (hoverInfo.gap !== 0) throw new Error('悬停时右侧手牌应紧贴推开，gap=' + hoverInfo.gap);
      if (hoverInfo.sel !== 0) throw new Error('悬停不该选中牌');
      if (hoverInfo.face !== 'visible') throw new Error('悬停应露出完整牌面');
    }
    await ws.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5, button: 'none' });
    await sleep(350);
    const backInfo = JSON.parse(await evalJs(`(function(){
      const cards=[...document.querySelectorAll('#myHand .card')];
      const a=cards[0].getBoundingClientRect(), b=cards[1].getBoundingClientRect();
      return JSON.stringify({gap: Math.round(b.left-a.right)});
    })()`));
    console.log('移开鼠标', backInfo);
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

  // 5.5 选中一张手牌 → 卡牌详情条必须展示完整说明（不能被 line-clamp 截断）
  const selName = await evalJs(`
    (function(){
      const c=[...document.querySelectorAll('#myHand .card')].find(el=>{
        const lv=el.querySelector('.c-lv');
        return lv && lv.textContent.trim() && !el.classList.contains('cmd');
      });
      if(!c) return '';
      c.click();
      return c.querySelector('.c-name').textContent;
    })()
  `);
  if (!selName) throw new Error('手牌里没有可选单位');
  await sleep(300);
  const det = JSON.parse(await evalJs(`(function(){
    const box=document.getElementById('cardDetail');
    const tx=box.querySelector('.cd-text');
    return JSON.stringify({
      hidden: box.classList.contains('hidden'),
      name: (box.querySelector('.cd-name')||{textContent:''}).textContent,
      act: (box.querySelector('.cd-act')||{textContent:''}).textContent,
      kwRows: box.querySelectorAll('.cd-kw-row').length,
      clamp: tx ? getComputedStyle(tx).webkitLineClamp : 'missing',
      clipped: tx ? (tx.scrollHeight > tx.clientHeight + 2) : true,
      textLen: tx ? tx.textContent.length : 0
    });
  })()`));
  console.log('卡牌详情', det);
  if (det.hidden) throw new Error('选中手牌后没有出现卡牌详情条');
  if (det.name !== selName) throw new Error('详情条名称不对：' + det.name + ' / 期望 ' + selName);
  if (det.textLen < 8) throw new Error('详情条没显示说明文字');
  if (det.clamp !== 'none') throw new Error('详情文字仍被截断（line-clamp=' + det.clamp + '）');
  if (!det.act) throw new Error('详情条没有“当前能否打出”的提示');
  // 5.5 选中的牌：手牌继续堆叠，只有这张把右侧推开、整张露出，上移 8px，详情条弹出
  const openInfo = JSON.parse(await evalJs(`(function(){
    const wrap=document.getElementById('myHand');
    const cards=[...wrap.querySelectorAll('.card')];
    const sel=wrap.querySelector('.card.selected');
    if(!sel) return JSON.stringify({selected:false});
    const i=cards.indexOf(sel);
    const rect=sel.getBoundingClientRect();
    const next=cards[i+1]?cards[i+1].getBoundingClientRect():null;
    return JSON.stringify({
      selected: true,
      stacked: wrap.classList.contains('stacked'),
      open: sel.classList.contains('open'),
      face: getComputedStyle(sel.querySelector('.c-name')).visibility,
      transform: getComputedStyle(sel).transform,
      border: getComputedStyle(sel).borderTopColor,
      gap: next?Math.round(next.left-rect.right):0
    });
  })()`));
  console.log('选中表现', openInfo);
  if (!openInfo.selected) throw new Error('点手牌没有选中');
  if (!openInfo.stacked) throw new Error('选中后手牌应继续保持堆叠');
  if (!openInfo.open) throw new Error('选中的手牌应标记为点开（右侧整块推开）');
  if (openInfo.face !== 'visible') throw new Error('选中的手牌应完整显示牌面');
  if (openInfo.transform.indexOf('-8') < 0) throw new Error('选中应只上移 8px，实际 transform=' + openInfo.transform);
  if (openInfo.gap !== 0) throw new Error('点开的牌与右侧手牌之间不应有间隙，实际 ' + openInfo.gap);
  await shot('shot_card_detail.png');

  // 5.5b 详情条 × = 取消选中并恢复堆叠
  await evalJs(`document.querySelector('.cd-close').click()`);
  await sleep(300);
  const collapsed = JSON.parse(await evalJs(`(function(){
    const wrap=document.getElementById('myHand');
    return JSON.stringify({
      stacked: wrap.classList.contains('stacked'),
      hidden: document.getElementById('cardDetail').classList.contains('hidden'),
      sel: wrap.querySelectorAll('.card.selected').length,
      open: wrap.querySelectorAll('.card.open').length
    });
  })()`));
  console.log('收起说明', collapsed);
  if (!collapsed.stacked) throw new Error('取消选中后手牌应保持堆叠');
  if (!collapsed.hidden) throw new Error('收起说明后详情条应隐藏');
  if (collapsed.sel !== 0 || collapsed.open !== 0) throw new Error('详情条 × 应取消选中并恢复堆叠');

  // 5.5c 基础操作一次只能选一张：已选中时点另一张，只推开看清 + 提示选择已满
  const capIdx = JSON.parse(await evalJs(`(function(){
    const ok=[...document.querySelectorAll('#myHand .card')].filter((c)=>{
      const lv=c.querySelector('.c-lv');
      return lv && lv.textContent.trim() && !c.classList.contains('cmd');
    });
    return JSON.stringify({a: ok[0]?ok[0].dataset.hand:null, b: ok[1]?ok[1].dataset.hand:null});
  })()`));
  if (capIdx.a != null && capIdx.b != null) {
    await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.a}') c.click(); })`);
    await sleep(250);
    await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.b}') c.click(); })`);
    await sleep(250);
    const capInfo = JSON.parse(await evalJs(`(function(){
      const wrap=document.getElementById('myHand');
      const sel=wrap.querySelectorAll('.card.selected');
      let b=null;
      wrap.querySelectorAll('.card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.b}') b=c; });
      return JSON.stringify({
        selCount: sel.length,
        selHand: sel.length?sel[0].dataset.hand:null,
        bOpen: !!(b && b.classList.contains('open')),
        bSel: !!(b && b.classList.contains('selected')),
        toast: document.getElementById('toast').textContent
      });
    })()`));
    console.log('选择上限', capInfo);
    if (capInfo.selCount !== 1) throw new Error('基础操作只允许选中一张，实际 ' + capInfo.selCount);
    if (capInfo.selHand !== String(capIdx.a)) throw new Error('已选中的那张被换掉了：' + capInfo.selHand);
    if (capInfo.bSel) throw new Error('选择已满时不该再选中另一张');
    if (!capInfo.bOpen) throw new Error('选择已满时点另一张应把它推开看清');
    if (capInfo.toast.indexOf('选择已满') < 0) throw new Error('选择已满时应提示，实际：' + capInfo.toast);

    // 5.5d 再点同一张 = 取消选中
    await evalJs(`document.querySelectorAll('#myHand .card').forEach((c)=>{ if(c.dataset.hand==='${capIdx.a}') c.click(); })`);
    await sleep(250);
    const tog = JSON.parse(await evalJs(`(function(){
      const wrap=document.getElementById('myHand');
      return JSON.stringify({
        sel: wrap.querySelectorAll('.card.selected').length,
        open: wrap.querySelectorAll('.card.open').length,
        detailHidden: document.getElementById('cardDetail').classList.contains('hidden')
      });
    })()`));
    console.log('再点取消', tog);
    if (tog.sel !== 0 || tog.open !== 0) throw new Error('再点同一张应取消选中并恢复堆叠');
    if (!tog.detailHidden) throw new Error('取消选中后详情条应收起');
  }

  // 5.5e 指令牌：选中后出现「打出」按钮，Esc 取消整个选择
  const cmdInfo = JSON.parse(await evalJs(`(function(){
    const d=window.__sbDebug;
    d.S.view.me.ap=3;
    // 固定塞一张无目标的指令牌（贝斯笑话），专门验「打出」按钮这条路径（起手随机的指令可能要选目标，会选不中）
    if(d.S.view.me.hand && d.S.view.me.hand.length){
      d.S.view.me.hand[0]={cid:'c_boc_2', uses:0};
    }
    d.renderTable();
    const c=document.querySelector('#myHand .card.cmd');
    if(!c) return JSON.stringify({skip:true});
    c.click();
    const again=document.querySelector('#myHand .card.cmd');
    const btns=[...document.querySelectorAll('#midActions .btn')].map((b)=>b.textContent);
    return JSON.stringify({
      skip:false,
      selType: d.S.sel && d.S.sel.type,
      open: !!(again && again.classList.contains('open')),
      btns: btns
    });
  })()`));
  console.log('指令打出按钮', cmdInfo);
  if (!cmdInfo.skip) {
    if (cmdInfo.selType !== 'cmd') throw new Error('点指令牌应选中，实际 ' + cmdInfo.selType);
    if (!cmdInfo.open) throw new Error('选中的指令牌应把右侧推开');
    if (!cmdInfo.btns.some((t) => t.indexOf('打出') >= 0)) throw new Error('选中指令后应出现「打出」按钮：' + JSON.stringify(cmdInfo.btns));
    await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    await sleep(200);
    const escSel = await evalJs(`window.__sbDebug.S.sel`);
    if (escSel) throw new Error('Esc 应取消选中');
    const escBtns = await evalJs(`document.querySelectorAll('#midActions .btn').length`);
    console.log('Esc 后按钮数', escBtns);
  }

  // 5.6 卡组说明弹层：能列出本卡组全部卡牌 + 关键词释义
  await evalJs(`document.getElementById('deckInfoBtn').click();`);
  await sleep(400);
  const deckInfo = JSON.parse(await evalJs(`(function(){
    const ov=document.getElementById('overlay'), box=document.getElementById('overlayCard');
    return JSON.stringify({
      hidden: ov.classList.contains('hidden'),
      wide: ov.classList.contains('wide'),
      title: (box.querySelector('h2')||{textContent:''}).textContent,
      heads: [...box.querySelectorAll('.deck-h')].map(h=>h.textContent),
      rows: box.querySelectorAll('.deck-row').length,
      kwRows: box.querySelectorAll('.cd-kw-row').length
    });
  })()`));
  console.log('卡组说明', deckInfo);
  if (deckInfo.hidden) throw new Error('点“卡组说明”没有打开弹层');
  if (!deckInfo.title) throw new Error('卡组说明没有标题');
  if (deckInfo.rows < 5) throw new Error('卡组说明的卡牌条目太少：' + deckInfo.rows);
  if (deckInfo.kwRows < 1) throw new Error('卡组说明缺少关键词释义');
  await shot('shot_deck_info.png');
  await evalJs(`document.querySelector('#overlayCard .btn.small').click();`);
  await sleep(300);

  // 5.7 战报：默认完全收起（不再有底部小窗）；中栏按钮是唯一开关，展开后全屏覆盖、屏蔽数字键
  const logClosed = JSON.parse(await evalJs(`(function(){
    const p=document.getElementById('logPanel');
    const btn=document.getElementById('logToggleBtn');
    return JSON.stringify({
      hidden:p.classList.contains('hidden'),
      display:getComputedStyle(p).display,
      btn: btn ? btn.textContent : '',
      badge: !!(btn && btn.querySelector('.log-badge')),
      btnCount: document.querySelectorAll('.log-toggle-btn').length,
      fullBtn: !!document.getElementById('logFullBtn'),
      toggleHint: !!document.querySelector('#logPanel .log-toggle')
    });
  })()`));
  console.log('战报默认', logClosed);
  if (!logClosed.hidden || logClosed.display !== 'none') throw new Error('战报默认应完全收起，不再有底部小窗：' + JSON.stringify(logClosed));
  if (logClosed.btn.indexOf('战报') !== 0) throw new Error('中栏战报按钮默认应显示“战报”，实际 ' + logClosed.btn);
  if (logClosed.btnCount !== 1) throw new Error('战报开关应只有中栏一个，实际 ' + logClosed.btnCount);
  if (logClosed.fullBtn || logClosed.toggleHint) throw new Error('战报头部不应再有展开/收起入口');
  await evalJs(`document.getElementById('logToggleBtn').click()`);
  await sleep(250);
  const logFull = JSON.parse(await evalJs(`(function(){
    const p=document.getElementById('logPanel');
    const r=p.getBoundingClientRect();
    const cs=getComputedStyle(p);
    const hit=document.elementFromPoint(Math.floor(innerWidth/2), Math.floor(innerHeight/2));
    const btn=document.getElementById('logToggleBtn');
    const br=btn.getBoundingClientRect();
    const hitBtn=document.elementFromPoint(Math.round(br.left+br.width/2), Math.round(br.top+br.height/2));
    return JSON.stringify({
      hidden:p.classList.contains('hidden'),
      rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)],
      vw:innerWidth, vh:innerHeight,
      pos:cs.position,
      hitInside: !!(hit && p.contains(hit)),
      btn:btn.textContent,
      btnFixed:getComputedStyle(btn).position==='fixed',
      btnOnTop: !!(hitBtn && (hitBtn===btn || btn.contains(hitBtn))),
      bg:cs.backgroundColor,
      yourTurn: !!(window.__sbDebug.S.view && window.__sbDebug.S.view.yourTurn)
    });
  })()`));
  console.log('战报展开', logFull);
  if (logFull.hidden) throw new Error('点中栏“战报”按钮应展开战报');
  if (logFull.rect[0] !== 0 || logFull.rect[1] !== 0 || logFull.rect[2] !== logFull.vw || logFull.rect[3] !== logFull.vh) {
    throw new Error('展开后的战报应铺满视口：' + JSON.stringify(logFull.rect) + ' / ' + logFull.vw + 'x' + logFull.vh);
  }
  if (logFull.pos !== 'fixed') throw new Error('展开后的战报应为 fixed 定位，实际 ' + logFull.pos);
  if (!logFull.hitInside) throw new Error('展开后的战报应挡住牌桌（视口中心应落在战报内）');
  if (logFull.btn !== '收起战报') throw new Error('展开后中栏按钮应显示“收起战报”，实际 ' + logFull.btn);
  if (!logFull.btnFixed || !logFull.btnOnTop) throw new Error('展开后收起按钮应固定在战报上方可点：' + JSON.stringify(logFull));
  if (logFull.bg === 'rgba(0, 0, 0, 0)' || logFull.bg === 'transparent') throw new Error('展开后的战报背景应不透明，实际 ' + logFull.bg);
  if (!logFull.yourTurn) throw new Error('测试前应轮到自己，才能验证快捷键被屏蔽');
  const keyBlocked = JSON.parse(await evalJs(`(function(){
    const d=window.__sbDebug;
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'1',bubbles:true}));
    return JSON.stringify({sel:d.S.sel, handView:d.S.handView, handPeek:d.S.handPeek});
  })()`));
  await sleep(150);
  console.log('全屏数字键', keyBlocked);
  if (keyBlocked.sel || keyBlocked.handView != null || keyBlocked.handPeek != null) throw new Error('战报展开时数字键不应选中手牌：' + JSON.stringify(keyBlocked));

  // 5.8 点头部不收起；用中栏同一个按钮收起；再次展开后按 Esc 收起
  await evalJs(`document.querySelector('#logPanel .log-head').click()`);
  await sleep(150);
  const headStays = await evalJs(`!document.getElementById('logPanel').classList.contains('hidden')`);
  if (!headStays) throw new Error('点战报头部不应收起战报（唯一切换入口是中栏按钮）');
  await evalJs(`document.getElementById('logToggleBtn').click()`);
  await sleep(200);
  const logBack = JSON.parse(await evalJs(`(function(){
    const p=document.getElementById('logPanel');
    const btn=document.getElementById('logToggleBtn');
    const mr=btn.getBoundingClientRect();
    const mid=document.getElementById('midActions').getBoundingClientRect();
    return JSON.stringify({
      hidden:p.classList.contains('hidden'),
      btn:btn.textContent,
      btnFixed:getComputedStyle(btn).position==='fixed',
      inMid: mr.left>=mid.left-1 && mr.right<=mid.right+1 && mr.top>=mid.top-1 && mr.bottom<=mid.bottom+1
    });
  })()`));
  console.log('再点收起', logBack);
  if (!logBack.hidden) throw new Error('再点同一中栏按钮应收起战报');
  if (logBack.btn !== '战报') throw new Error('收起后中栏按钮应显示“战报”，实际 ' + logBack.btn);
  if (logBack.btnFixed || !logBack.inMid) throw new Error('收起后战报按钮应回到中栏：' + JSON.stringify(logBack));
  await evalJs(`document.getElementById('logToggleBtn').click()`);
  await sleep(200);
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(200);
  const escBack = JSON.parse(await evalJs(`(function(){
    const p=document.getElementById('logPanel');
    const btn=document.getElementById('logToggleBtn');
    return JSON.stringify({hidden:p.classList.contains('hidden'), btn:btn.textContent});
  })()`));
  console.log('Esc 收起', escBack);
  if (!escBack.hidden) throw new Error('战报展开时按 Esc 应收起');
  if (escBack.btn !== '战报') throw new Error('Esc 收起后按钮应显示“战报”，实际 ' + escBack.btn);
  // 对照组：收起后数字键恢复选中手牌，再 Esc 取消
  const keyBack = JSON.parse(await evalJs(`(function(){
    const d=window.__sbDebug;
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'1',bubbles:true}));
    return JSON.stringify({sel:!!d.S.sel});
  })()`));
  console.log('收起后数字键', keyBack);
  if (!keyBack.sel) throw new Error('收起后数字键应恢复选中手牌（证明前面是被战报屏蔽）');
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await sleep(200);

  const rects = await evalJs(`
    (function(){
      const r=(s)=>{const e=document.querySelector(s); if(!e) return null; const b=e.getBoundingClientRect(); return [Math.round(b.top),Math.round(b.bottom),Math.round(b.height)];};
      return JSON.stringify({table:r('#table'), panel:r('.my-panel'), hand:r('#myHand'), field:r('#myField'), log:r('.log-panel'), viewport:[innerWidth,innerHeight]});
    })()
  `);
  console.log('元素位置', rects);

  // 手机尺寸再看一眼
  await ws.call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(600);
  await evalJs(`
    (function(){
      const c=[...document.querySelectorAll('#myHand .card')].find(el=>{
        const lv=el.querySelector('.c-lv');
        return lv && lv.textContent.trim() && !el.classList.contains('cmd');
      });
      if(c) c.click();
    })()
  `);
  await sleep(400);
  await shot('shot_table_mobile.png');
  await ws.call('Emulation.clearDeviceMetricsOverride');

  // 6. 看战报与手牌数
  const handCount = await evalJs(`document.querySelectorAll('#myHand .card').length`);
  const logCount = await evalJs(`document.querySelectorAll('#logList .lg').length`);
  console.log('手牌元素', handCount, '战报条数', logCount);

  ctx.code = code;
}

module.exports = { run };
