'use strict';
const { Player, sleep } = require('../cdp_lib');

/**
 * 联机大厅视图、房间码与座位卡控件、卡组单选条与返回大厅（在 table 流程之前跑，结束时回到大厅）。
 * 进入时页面已清掉残留登录态，停在初始大厅。
 */
async function run(ctx) {
  const { evalJs, shot } = ctx;

  const waitFor = async (expr, label, ms = 6000) => {
    for (let i = 0; i < ms / 200; i++) {
      try { if (await evalJs(expr)) return true; } catch (e) { /* 页面重载中 */ }
      await sleep(200);
    }
    throw new Error('等待页面元素超时：' + label);
  };

  // 0. 大厅两栏：左（标题 + 入口面板）| 右（规则速览 2×2），两栏并排不重叠、不横向溢出
  const home = JSON.parse(await evalJs(`(function(){
    const R=(e)=>{const r=e.getBoundingClientRect(); return {l:Math.round(r.left),r:Math.round(r.right),t:Math.round(r.top),b:Math.round(r.bottom),w:Math.round(r.width)};};
    const entry=R(document.getElementById('lobbyEntry')), teaser=R(document.getElementById('rulesTeaser'));
    const items=[...document.querySelectorAll('#rulesTeaser .rt-item')].map((e)=>e.getBoundingClientRect());
    const cols=[...new Set(items.map((r)=>Math.round(r.left)))].length;
    const rows=[...new Set(items.map((r)=>Math.round(r.top)))].length;
    return JSON.stringify({entry:entry, teaser:teaser, items:items.length, cols:cols, rows:rows,
      heroInLeft: !!document.getElementById('lobbyHero').closest('.lobby-left') && !!document.getElementById('lobbyEntry').closest('.lobby-left'),
      vw:innerWidth, scrollW:document.documentElement.scrollWidth});
  })()`));
  console.log('大厅两栏', home);
  if (home.items !== 4 || home.cols !== 2 || home.rows !== 2) throw new Error('规则速效应为 2×2：' + JSON.stringify(home));
  if (!home.heroInLeft) throw new Error('标题与入口面板应在同一左栏');
  if (home.entry.r > home.teaser.l + 1) throw new Error('入口面板应与规则速览并排不重叠：' + JSON.stringify(home));
  if (Math.min(home.entry.b, home.teaser.b) - Math.max(home.entry.t, home.teaser.t) < 20) throw new Error('入口面板与规则速览应在同一行：' + JSON.stringify(home));
  if (home.teaser.w < 120) throw new Error('大厅右栏规则速览宽度异常：' + home.teaser.w);
  if (home.scrollW > home.vw + 1) throw new Error('大厅不应横向溢出：' + home.scrollW + ' / ' + home.vw);

  // 1. 建房后直接进入房间视图：入口区隐藏、房间面板可见；房间码在面板左上，准备按钮在自己座位卡内
  await evalJs(`document.getElementById('nameInput').value='大厅玩家';document.getElementById('createBtn').click();`);
  await waitFor(`!!(window.__sbDebug && window.__sbDebug.S.lobby)`, '房间大厅信息');
  await sleep(300);
  const code = await evalJs(`document.getElementById('roomCode').textContent`);
  if (!code || code.length !== 4) throw new Error('房间码没出来：' + code);

  // 让一名 Node 玩家加入对侧座位，才能校验对手座位卡里的状态块
  const foe = new Player();
  await foe.connect();
  foe.send({ t: 'hello', token: '' });
  await foe.wait((m) => m.t === 'hello', 'hello');
  foe.send({ t: 'join', code, name: '对手玩家' });
  await foe.wait((m) => m.t === 'joined', 'joined');
  await waitFor(`(function(){
    const S=window.__sbDebug.S;
    if(!S.lobby) return false;
    const opp=S.lobby.you==='P1'?'P2':'P1';
    const el=document.getElementById('seat'+opp);
    return !!(el && el.querySelector('.s-state'));
  })()`, '对手座位卡状态块');
  await sleep(200);

  const view = JSON.parse(await evalJs(`(function(){
    const shown=(id)=>{const e=document.getElementById(id); if(!e) return null;
      const r=e.getBoundingClientRect(); return getComputedStyle(e).display!=='none' && r.height>0;};
    const S=window.__sbDebug.S;
    const you=S.lobby.you;
    const opp=you==='P1'?'P2':'P1';
    const panel=document.getElementById('roomPanel');
    const panelR=panel.getBoundingClientRect();
    const seatsR=document.querySelector('#roomPanel .seats').getBoundingClientRect();
    const rc=document.getElementById('roomCode');
    const rcR=rc.getBoundingClientRect();
    const label=document.querySelector('#roomPanel .room-code-label');
    const labelR=label?label.getBoundingClientRect():null;
    const ownBox=document.getElementById('seat'+you);
    const oppBox=document.getElementById('seat'+opp);
    const ownR=ownBox.getBoundingClientRect();
    const oppR=oppBox.getBoundingClientRect();
    const rb=document.getElementById('readyBtn');
    const rbR=rb?rb.getBoundingClientRect():null;
    const st=oppBox.querySelector('.s-state');
    const stR=st?st.getBoundingClientRect():null;
    const mid=(r)=>Math.round((r.top+r.bottom)/2*100)/100;
    return JSON.stringify({
      hero:shown('lobbyHero'), entry:shown('lobbyEntry'), teaser:shown('rulesTeaser'),
      panel:shown('roomPanel'), you:you, opp:opp,
      codeInPanel: !!rc.closest('#roomPanel'),
      codeInTopbar: !!rc.closest('.topbar'),
      labelText: label ? label.textContent.trim() : null,
      labelLeftOfCode: !!(labelR && labelR.right <= rcR.left + 1),
      labelCenterDy: labelR ? Math.round(Math.abs(mid(labelR)-mid(rcR))*10)/10 : null,
      codeTopOffset: Math.round(rcR.top - panelR.top),
      labelLeftOffset: labelR ? Math.round(labelR.left - panelR.left) : null,
      codeAboveSeats: rcR.bottom <= seatsR.top + 0.5,
      topRoomExists: !!document.getElementById('topRoom'),
      roomHintExists: !!document.getElementById('roomHint'),
      readyInOwnSeat: !!(rb && rb.closest('.seat')===ownBox),
      readyInTopbar: !!(rb && rb.closest('.topbar')),
      readyDisabled: rb ? rb.disabled : null,
      readyText: rb ? rb.textContent.trim() : null,
      readyClass: rb ? rb.className : null,
      stateInOppSeat: !!(st && st.closest('.seat')===oppBox),
      stateText: st ? st.textContent.trim() : null,
      stateTag: st ? st.tagName : null,
      size: (rbR && stR) ? {
        hReady: Math.round(rbR.height*100)/100, hState: Math.round(stR.height*100)/100,
        wReady: Math.round(rbR.width*100)/100, wState: Math.round(stR.width*100)/100,
        dy: Math.round(Math.abs(mid(rbR)-mid(stR))*100)/100,
        rightReady: Math.round((ownR.right-rbR.right)*100)/100,
        rightState: Math.round((oppR.right-stR.right)*100)/100
      } : null
    });
  })()`));
  console.log('房间视图', view);
  if (view.hero || view.entry || view.teaser) throw new Error('进入房间后入口区应隐藏：' + JSON.stringify(view));
  if (!view.panel) throw new Error('进入房间后房间面板应可见');
  if (view.topRoomExists) throw new Error('顶栏不应再存在 #topRoom');
  if (view.roomHintExists) throw new Error('提示行 #roomHint 应已删除');
  if (!view.codeInPanel || view.codeInTopbar) throw new Error('房间码应在房间面板内且不在顶栏：' + JSON.stringify(view));
  if (view.labelText !== '房间号') throw new Error('房间码左侧应有“房间号”提示，实际 ' + view.labelText);
  if (!view.labelLeftOfCode) throw new Error('“房间号”提示应在房间码左侧：' + JSON.stringify(view));
  if (!(view.labelCenterDy <= 1)) throw new Error('“房间号”与房间码应同一水平线，中心差 ' + view.labelCenterDy);
  if (!(view.labelLeftOffset >= 0 && view.labelLeftOffset <= 60)) throw new Error('房间号应位于面板左侧：' + view.labelLeftOffset);
  if (!(view.codeTopOffset >= 0 && view.codeTopOffset <= 80)) throw new Error('房间号应位于面板上部：' + view.codeTopOffset);
  if (!view.codeAboveSeats) throw new Error('房间码应在座位区上方：' + JSON.stringify(view));
  if (!view.readyInOwnSeat || view.readyInTopbar) throw new Error('准备按钮应只在自己座位卡内：' + JSON.stringify(view));
  if (view.readyDisabled !== true) throw new Error('未选卡组时准备按钮应为 disabled：' + JSON.stringify(view));
  if (view.readyText !== '准备') throw new Error('准备按钮文案应为“准备”，实际 ' + view.readyText);
  if (view.readyClass.indexOf('s-action') < 0) throw new Error('准备按钮应带 .s-action 类：' + view.readyClass);
  if (!view.stateInOppSeat) throw new Error('对手座位卡内应有状态块 .s-state：' + JSON.stringify(view));
  if (view.stateText !== '未准备') throw new Error('对手状态块文案应为“未准备”，实际 ' + view.stateText);
  if (view.stateTag === 'BUTTON') throw new Error('对手状态块不应是按钮：' + view.stateTag);
  if (!view.size) throw new Error('缺少准备按钮 / 对手状态块尺寸');
  const sz = view.size;
  if (Math.abs(sz.hReady - sz.hState) > 1) throw new Error('准备按钮与对手状态块高度差应 ≤1px：' + JSON.stringify(sz));
  if (Math.abs(sz.wReady - sz.wState) > 2) throw new Error('准备按钮与对手状态块宽度差应 ≤2px：' + JSON.stringify(sz));
  // 席位改为上下竖排：自己席位在上、对手席位在下，两枚按钮垂直相隔一行而不是并排
  if (!(sz.dy > 20)) throw new Error('席位竖排后准备按钮应在对手状态块上方：' + JSON.stringify(sz));
  if (Math.abs(sz.rightReady - sz.rightState) > 2) throw new Error('准备按钮与对手状态块距各自座位卡右边缘的距离差应 ≤2px：' + JSON.stringify(sz));
  await shot('shot_lobby_room.png');

  // 2. 房间两栏：左房间面板（房间号 + 竖排席位 + 准备）/ 右卡组面板（#deckCount / #deckSearch / #deckList），
  //    两栏并排不重叠；滚动改在右栏 #deckList 内部；顶栏不再出现房间码 / 准备按钮
  const room = JSON.parse(await evalJs(`(function(){
    const R=(e)=>{const r=e.getBoundingClientRect(); return {l:Math.round(r.left),r:Math.round(r.right),t:Math.round(r.top),b:Math.round(r.bottom),w:Math.round(r.width),h:Math.round(r.height)};};
    const q=(s)=>document.querySelector(s);
    const qa=(s)=>[...document.querySelectorAll(s)];
    const left=q('#roomPanel .room-left'), right=q('#roomPanel .room-right');
    const dl=document.getElementById('deckList');
    const tb=q('.topbar');
    const seats=qa('#roomPanel .room-left .seats .seat').map((e)=>e.getBoundingClientRect());
    // 24 套全收起时刚好排满，展开第一套卡表让右栏溢出，才测得到内部滚动
    const caret=dl.querySelector('.deck-item .deck-caret');
    if(caret) caret.click();
    const expanded=dl.scrollHeight>dl.clientHeight+4;
    dl.scrollTop=120;
    const scrolled=Math.round(dl.scrollTop);
    const lobby=document.getElementById('lobby');
    const out={
      expanded: expanded,
      left:R(left), right:R(right),
      leftHasCode: !!q('#roomPanel .room-left #roomCode'),
      seats: seats.length,
      seatsVertical: seats.length===2 && seats[1].top>=seats[0].bottom-1,
      leftHasReady: !!q('#roomPanel .room-left #readyBtn'),
      rightHasCount: !!q('#roomPanel .room-right #deckCount'),
      rightHasSearch: !!q('#roomPanel .room-right #deckSearch'),
      rightHasList: !!q('#roomPanel .room-right #deckList'),
      scrollable: expanded && scrolled>0,
      overflowY: getComputedStyle(dl).overflowY,
      lobbyScroll: Math.round(lobby.scrollHeight-lobby.clientHeight),
      topRoomCode: !!tb.querySelector('#roomCode'),
      topReady: !!tb.querySelector('#readyBtn'),
      topRoom: !!tb.querySelector('.top-room')
    };
    dl.scrollTop=0;
    // 收起第一套卡表，恢复“初始无展开”的状态
    const caret2=dl.querySelector('.deck-item .deck-caret');
    if(caret2) caret2.click();
    return JSON.stringify(out);
  })()`));
  console.log('房间两栏', room);
  if (!(room.left.r <= room.right.l + 1 && room.left.l < room.right.l)) throw new Error('房间面板应左右两栏且不重叠：' + JSON.stringify(room));
  if (Math.min(room.left.b, room.right.b) - Math.max(room.left.t, room.right.t) < 100) throw new Error('房间左右两栏应在同一行：' + JSON.stringify(room));
  if (!room.leftHasCode || room.seats !== 2 || !room.seatsVertical || !room.leftHasReady) throw new Error('左栏应含房间号 + 竖排两个席位 + 准备按钮：' + JSON.stringify(room));
  if (!room.rightHasCount || !room.rightHasSearch || !room.rightHasList) throw new Error('右栏应含卡组数量 / 搜索框 / 卡组列表：' + JSON.stringify(room));
  if (!room.scrollable || (room.overflowY !== 'auto' && room.overflowY !== 'scroll')) throw new Error('右栏 #deckList 应内部可滚动：' + JSON.stringify(room));
  if (room.lobbyScroll > 1) throw new Error('房间视图不应再出主滚动条：' + room.lobbyScroll);
  if (room.topRoomCode || room.topReady || room.topRoom) throw new Error('顶栏不应再出现房间码 / 准备按钮：' + JSON.stringify(room));

  // 2.1 弹层宽度符合方案 §6：卡组一览≈860 / 卡组说明≈900 / 规则速查≈820，且不超过视口
  const overlayW = JSON.parse(await evalJs(`(function(){
    const ov=document.getElementById('overlay'), card=document.getElementById('overlayCard');
    const w=()=>Math.round(card.getBoundingClientRect().width);
    const hidden=()=>ov.classList.contains('hidden');
    const close=()=>{const b=[...card.querySelectorAll('.btn')].find((x)=>x.textContent.trim()==='关闭'); if(b) b.click();};
    const out={vw:innerWidth};
    document.getElementById('catalogBtn').click();
    out.catalog={mode:ov.dataset.mode, w:w(), hidden:hidden(), rows:card.querySelectorAll('.cat-row').length};
    const row=card.querySelector('.cat-row'); if(row) row.click();
    out.deck={mode:ov.dataset.mode, w:w(), hidden:hidden()};
    close();
    const rb=[...document.querySelectorAll('.top-right .btn')].find((b)=>b.textContent.trim()==='规则');
    if(rb) rb.click();
    out.rules={mode:ov.dataset.mode, w:w(), hidden:hidden()};
    close();
    out.closed=hidden();
    return JSON.stringify(out);
  })()`));
  console.log('弹层宽度', overlayW);
  if (overlayW.catalog.hidden || overlayW.catalog.mode !== 'catalog' || overlayW.catalog.rows !== 24) throw new Error('卡组一览弹层没打开：' + JSON.stringify(overlayW.catalog));
  if (overlayW.deck.hidden || overlayW.deck.mode !== 'deck') throw new Error('点卡组行应进入卡组说明：' + JSON.stringify(overlayW.deck));
  if (overlayW.rules.hidden || overlayW.rules.mode !== 'rules') throw new Error('规则速查弹层没打开：' + JSON.stringify(overlayW.rules));
  if (Math.abs(overlayW.catalog.w - 860) > 8 || overlayW.catalog.w > overlayW.vw) throw new Error('卡组一览弹层宽度应约 860：' + overlayW.catalog.w);
  if (Math.abs(overlayW.deck.w - 900) > 8 || overlayW.deck.w > overlayW.vw) throw new Error('卡组说明弹层宽度应约 900：' + overlayW.deck.w);
  if (Math.abs(overlayW.rules.w - 820) > 8 || overlayW.rules.w > overlayW.vw) throw new Error('规则速查弹层宽度应约 820：' + overlayW.rules.w);
  if (!overlayW.closed) throw new Error('弹层关闭后 #overlay 应隐藏');

  // 3. 卡组单选条：24 个 .deck-item，初始无展开卡片；每行只有卡组名；单列排布
  const decks = JSON.parse(await evalJs(`(function(){
    const S=window.__sbDebug.S;
    const nameOf={}; S.decks.forEach((d)=>{ nameOf[d.id]=d.name; });
    const items=[...document.querySelectorAll('#deckList .deck-item')];
    const rects=items.map((it)=>it.getBoundingClientRect());
    return JSON.stringify({
      n:items.length,
      cards:document.querySelectorAll('#deckList .deck-card').length,
      open:document.querySelectorAll('#deckList .deck-item.open').length,
      barTextOnlyName: items.every((it)=>{
        const bar=it.querySelector('.deck-bar');
        return !!bar && bar.textContent.trim()===nameOf[it.dataset.deck];
      }),
      hasRadioCaret: items.every((it)=>!!it.querySelector('.deck-radio') && !!it.querySelector('.deck-caret')),
      col: items.length>1 ? {
        dLeft:Math.round(rects[0].left-rects[1].left),
        dTop:Math.round(rects[1].top-rects[0].top)
      } : null
    });
  })()`));
  console.log('卡组单选条', decks);
  if (decks.n !== 24) throw new Error('卡组单选条应有 24 个 .deck-item，实际 ' + decks.n);
  if (decks.cards !== 0 || decks.open !== 0) throw new Error('初始不应展开任何卡组卡表：' + JSON.stringify(decks));
  if (!decks.barTextOnlyName) throw new Error('每行可见文字应只有卡组名');
  if (!decks.hasRadioCaret) throw new Error('每行应有左侧圆环与右侧展开箭头');
  if (!decks.col || decks.col.dLeft !== 0 || !(decks.col.dTop > 0)) throw new Error('卡组应单列排布：' + JSON.stringify(decks.col));

  // 4. 点圆环、箭头以外的区域不反应：不展开、不选卡组
  const ids = JSON.parse(await evalJs(`(function(){
    const S=window.__sbDebug.S;
    const me=S.lobby.players.find((p)=>p.slot===S.lobby.you);
    const all=[...document.querySelectorAll('#deckList .deck-item')].map((it)=>it.dataset.deck);
    return JSON.stringify({a:all[0], b:all[1], deckId: me ? me.deckId : null});
  })()`));
  const myDeck = `(function(){const S=window.__sbDebug.S;const me=S.lobby&&S.lobby.players.find((p)=>p.slot===S.lobby.you);return me?me.deckId:null;})()`;
  const deckOpen = `window.__sbDebug.S.deckOpen`;
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.a}"] .deck-name').click()`);
  await sleep(150);
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.a}"] .deck-bar').click()`);
  await sleep(200);
  const idleClick = JSON.parse(await evalJs(`(function(){
    return JSON.stringify({
      openCount: document.querySelectorAll('#deckList .deck-item.open').length,
      cards: document.querySelectorAll('#deckList .deck-card').length,
      deckOpen: ${deckOpen},
      deckId: ${myDeck}
    });
  })()`));
  console.log('点单选栏其它部分', idleClick);
  if (idleClick.openCount !== 0 || idleClick.cards !== 0 || idleClick.deckOpen !== null) {
    throw new Error('点圆环/箭头以外区域不应展开卡表：' + JSON.stringify(idleClick));
  }
  if (idleClick.deckId !== ids.deckId) throw new Error('点圆环/箭头以外区域不应改变己方卡组：' + idleClick.deckId + ' / ' + ids.deckId);

  // 5. 点右侧箭头：向下展开完整卡表（单位/指令/关键词），不改变卡组；同一时刻最多展开一张
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.a}"] .deck-caret').click()`);
  await sleep(250);
  const expanded = JSON.parse(await evalJs(`(function(){
    const items=[...document.querySelectorAll('#deckList .deck-item.open')];
    const card=document.querySelector('#deckList .deck-card');
    const bar=card ? card.previousElementSibling : null;
    const cr=card ? card.getBoundingClientRect() : null;
    const br=bar ? bar.getBoundingClientRect() : null;
    return JSON.stringify({
      openCount: items.length,
      openId: items.length ? items[0].dataset.deck : null,
      cards: document.querySelectorAll('#deckList .deck-card').length,
      deckOpen: ${deckOpen},
      deckId: ${myDeck},
      rows: card ? card.querySelectorAll('.deck-row').length : 0,
      heads: card ? [...card.querySelectorAll('.deck-h')].map((h)=>h.textContent).join('|') : '',
      kwRows: card ? card.querySelectorAll('.cd-kw-row').length : 0,
      buttons: card ? card.querySelectorAll('button, .btn, .deck-pick').length : 0,
      belowBar: !!(cr && br && cr.top >= br.bottom - 1 && cr.top > br.top),
      widths: !!(cr && br && Math.abs(cr.width - br.width) < 2)
    });
  })()`));
  console.log('展开完整卡表', JSON.stringify(expanded));
  if (expanded.openCount !== 1 || expanded.openId !== ids.a || expanded.cards !== 1) throw new Error('点箭头应只展开当前卡组：' + JSON.stringify(expanded));
  if (expanded.deckId !== ids.deckId) throw new Error('点箭头不应改变己方卡组：' + expanded.deckId + ' / ' + ids.deckId);
  if (expanded.rows < 5) throw new Error('展开卡表应有完整单位/指令条目，实际 ' + expanded.rows);
  if (expanded.heads.indexOf('单位') < 0 || expanded.heads.indexOf('指令') < 0 || expanded.kwRows < 1) {
    throw new Error('展开卡表缺少单位/指令/关键词：' + expanded.heads + ' / kw=' + expanded.kwRows);
  }
  if (expanded.buttons !== 0) throw new Error('展开卡表不应再有按钮（看卡表/收起/选择此卡组）：' + expanded.buttons);
  if (!expanded.belowBar || !expanded.widths) throw new Error('卡表应向下展开且与单选栏同宽：' + JSON.stringify(expanded));
  // 点另一行箭头：上一张自动收起，只剩新的那行展开
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.b}"] .deck-caret').click()`);
  await sleep(200);
  const other = JSON.parse(await evalJs(`(function(){
    const op=[...document.querySelectorAll('#deckList .deck-item.open')];
    return JSON.stringify({openCount: op.length, openId: op.length ? op[0].dataset.deck : null,
      cards: document.querySelectorAll('#deckList .deck-card').length});
  })()`));
  if (other.openCount !== 1 || other.openId !== ids.b || other.cards !== 1) throw new Error('点另一行箭头应只展开新的那张：' + JSON.stringify(other));
  // 再点当前行箭头：收起为 0 个展开
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.b}"] .deck-caret').click()`);
  await sleep(200);
  const collapsed = JSON.parse(await evalJs(`JSON.stringify({
    open: document.querySelectorAll('#deckList .deck-item.open').length,
    cards: document.querySelectorAll('#deckList .deck-card').length,
    deckOpen: ${deckOpen}
  })`));
  if (collapsed.open !== 0 || collapsed.cards !== 0 || collapsed.deckOpen !== null) {
    throw new Error('再点当前行箭头应收起为 0 个展开：' + JSON.stringify(collapsed));
  }

  // 6. 点左侧圆环才选中卡组；已选行带 .sel；搜索筛出 1 套
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.a}"] .deck-radio').click()`);
  await waitFor(`(${myDeck})==='${ids.a}'`, '选卡组回执');
  await sleep(300);
  const picked = JSON.parse(await evalJs(`(function(){
    const it=document.querySelector('#deckList .deck-item[data-deck="${ids.a}"]');
    return JSON.stringify({
      deckId: ${myDeck},
      sel: !!(it && it.classList.contains('sel')),
      open: !!(it && it.classList.contains('open')),
      cards: document.querySelectorAll('#deckList .deck-card').length
    });
  })()`));
  console.log('选择卡组', picked);
  if (picked.deckId !== ids.a) throw new Error('点圆环后己方 deckId 应为所选卡组：' + JSON.stringify(picked));
  if (!picked.sel) throw new Error('已选卡组行应带 .sel');
  if (picked.open || picked.cards !== 0) throw new Error('点圆环选中不应展开卡表：' + JSON.stringify(picked));
  const search = JSON.parse(await evalJs(`(function(){
    const s=document.getElementById('deckSearch');
    s.value='轻音'; s.dispatchEvent(new Event('input',{bubbles:true}));
    return JSON.stringify({n:document.querySelectorAll('#deckList .deck-item').length});
  })()`));
  console.log('搜索轻音', search);
  if (search.n !== 1) throw new Error('搜索“轻音”应只剩 1 个 .deck-item，实际 ' + search.n);
  await evalJs(`(function(){
    const s=document.getElementById('deckSearch');
    s.value=''; s.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await sleep(200);

  // 6.1 选好卡组后准备按钮闭环：可用 → 点击变「取消准备」→ 再点恢复「准备」
  await waitFor(`(function(){const b=document.getElementById('readyBtn');return !!b && !b.disabled;})()`, '准备按钮可用');
  const readyBefore = JSON.parse(await evalJs(`(function(){
    const b=document.getElementById('readyBtn');
    return JSON.stringify({text:b.textContent.trim(), disabled:b.disabled});
  })()`));
  console.log('选好卡组后的准备按钮', readyBefore);
  if (readyBefore.disabled || readyBefore.text !== '准备') throw new Error('选好卡组后准备按钮应可用且文案为“准备”：' + JSON.stringify(readyBefore));
  await evalJs(`document.getElementById('readyBtn').click()`);
  await waitFor(`(function(){const b=document.getElementById('readyBtn');return !!b && b.textContent.trim()==='取消准备';})()`, '准备后文案变“取消准备”');
  const readyOn = JSON.parse(await evalJs(`(function(){
    const S=window.__sbDebug.S;
    const b=document.getElementById('readyBtn');
    const me=S.lobby.players.find((p)=>p.slot===S.lobby.you);
    return JSON.stringify({text:b.textContent.trim(), ready:!!(me && me.ready)});
  })()`));
  console.log('点击准备后', readyOn);
  if (readyOn.text !== '取消准备' || !readyOn.ready) throw new Error('点击准备后应显示“取消准备”且己方已准备：' + JSON.stringify(readyOn));
  await evalJs(`document.getElementById('readyBtn').click()`);
  await waitFor(`(function(){const b=document.getElementById('readyBtn');return !!b && b.textContent.trim()==='准备';})()`, '取消准备后文案恢复“准备”');
  const readyOff = JSON.parse(await evalJs(`(function(){
    const S=window.__sbDebug.S;
    const b=document.getElementById('readyBtn');
    const me=S.lobby.players.find((p)=>p.slot===S.lobby.you);
    return JSON.stringify({text:b.textContent.trim(), ready:!!(me && me.ready)});
  })()`));
  console.log('再次点击取消准备后', readyOff);
  if (readyOff.text !== '准备' || readyOff.ready) throw new Error('再次点击后应恢复“准备”且己方未准备：' + JSON.stringify(readyOff));

  // 7. 点「返回大厅」：房间面板隐藏、准备按钮不可见、入口区恢复
  await evalJs(`document.getElementById('leaveBtn').click()`);
  await sleep(500);
  const left = JSON.parse(await evalJs(`(function(){
    const shown=(id)=>{const e=document.getElementById(id); if(!e) return null;
      const r=e.getBoundingClientRect(); return getComputedStyle(e).display!=='none' && r.height>0;};
    const S=window.__sbDebug.S;
    return JSON.stringify({
      hero:shown('lobbyHero'), entry:shown('lobbyEntry'), teaser:shown('rulesTeaser'),
      panel:shown('roomPanel'), ready:shown('readyBtn'),
      topRoomExists:!!document.getElementById('topRoom'),
      lobby:!!S.lobby, deckOpen:S.deckOpen, logOpen:S.logOpen
    });
  })()`));
  console.log('返回大厅', left);
  if (left.panel) throw new Error('返回大厅后房间面板应隐藏');
  if (left.ready !== false) throw new Error('返回大厅后准备按钮应不可见：' + JSON.stringify(left));
  if (left.topRoomExists) throw new Error('返回大厅后 #topRoom 元素应不存在');
  if (!left.hero || !left.entry || !left.teaser) throw new Error('返回大厅后入口区应恢复显示：' + JSON.stringify(left));
  if (left.lobby) throw new Error('返回大厅后 S.lobby 应为空');
  if (left.deckOpen !== null || left.logOpen) throw new Error('离开房间应重置 deckOpen / logOpen：' + JSON.stringify(left));

  // 8. 大厅入口恢复后：单机设置弹层宽度≈620，点「取消」关闭
  await evalJs(`document.getElementById('soloBtn').click()`);
  await sleep(250);
  const soloW = JSON.parse(await evalJs(`(function(){
    const ov=document.getElementById('overlay'), card=document.getElementById('overlayCard');
    const out={mode:ov.dataset.mode, w:Math.round(card.getBoundingClientRect().width), hidden:ov.classList.contains('hidden'),
      vw:innerWidth, selects:card.querySelectorAll('.solo-select').length};
    const cancel=[...card.querySelectorAll('.btn')].find((b)=>b.textContent.trim()==='取消');
    if(cancel) cancel.click();
    out.closed=ov.classList.contains('hidden');
    return JSON.stringify(out);
  })()`));
  console.log('单机设置弹层', soloW);
  if (soloW.hidden || soloW.mode !== 'solo' || soloW.selects !== 2) throw new Error('单机设置弹层没打开：' + JSON.stringify(soloW));
  if (Math.abs(soloW.w - 620) > 8 || soloW.w > soloW.vw) throw new Error('单机设置弹层宽度应约 620：' + soloW.w);
  if (!soloW.closed) throw new Error('点「取消」后单机设置弹层应关闭');
  foe.sock.destroy();
}

module.exports = { run };
