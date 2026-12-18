'use strict';
const { sleep } = require('../cdp_lib');

/**
 * 联机大厅视图、顶栏房间区、卡组单选条与返回大厅（在 table 流程之前跑，结束时回到大厅）。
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

  // 1. 建房后直接进入房间视图：入口区隐藏、房间面板可见，房间码与准备按钮并入顶栏
  await evalJs(`document.getElementById('nameInput').value='大厅玩家';document.getElementById('createBtn').click();`);
  await waitFor(`!!(window.__sbDebug && window.__sbDebug.S.lobby)`, '房间大厅信息');
  await sleep(300);
  const code = await evalJs(`document.getElementById('roomCode').textContent`);
  if (!code || code.length !== 4) throw new Error('房间码没出来：' + code);
  const view = JSON.parse(await evalJs(`(function(){
    const shown=(id)=>{const e=document.getElementById(id); if(!e) return null;
      const r=e.getBoundingClientRect(); return getComputedStyle(e).display!=='none' && r.height>0;};
    const tb=document.querySelector('.topbar').getBoundingClientRect();
    const rc=document.getElementById('roomCode').getBoundingClientRect();
    const rb=document.getElementById('readyBtn').getBoundingClientRect();
    const tr=document.getElementById('topRoom');
    return JSON.stringify({
      hero:shown('lobbyHero'), entry:shown('lobbyEntry'), teaser:shown('rulesTeaser'),
      panel:shown('roomPanel'), codeTop:Math.round(rc.top), vh:innerHeight,
      topbar:[Math.round(tb.top),Math.round(tb.bottom)],
      codeInTopbar: !!document.getElementById('roomCode').closest('.topbar'),
      readyInTopbar: !!document.getElementById('readyBtn').closest('.topbar'),
      topRoomShown: !!(tr && !tr.classList.contains('hidden')),
      codeInsideTop: rc.top>=tb.top-1 && rc.bottom<=tb.bottom+1,
      readyInsideTop: rb.top>=tb.top-1 && rb.bottom<=tb.bottom+1,
      roomTop: !!document.getElementById('roomTop'),
      roomLabel: !!document.getElementById('roomLabel'),
      connDot: !!document.getElementById('connDot')
    });
  })()`));
  console.log('房间视图', view);
  if (view.hero || view.entry || view.teaser) throw new Error('进入房间后入口区应隐藏：' + JSON.stringify(view));
  if (!view.panel) throw new Error('进入房间后房间面板应可见');
  if (!view.codeInTopbar || !view.readyInTopbar || !view.topRoomShown) throw new Error('房间码与准备按钮应并入顶栏：' + JSON.stringify(view));
  if (!view.codeInsideTop || !view.readyInsideTop) throw new Error('房间码与准备按钮应落在顶栏范围内：' + JSON.stringify(view));
  if (view.roomTop) throw new Error('房间面板内不应再有旧悬浮栏 #roomTop');
  if (view.roomLabel || view.connDot) throw new Error('顶栏右侧不应再有房间标签或小绿点：' + JSON.stringify(view));
  await shot('shot_lobby_room.png');

  // 2. 准备按钮在座位区上方；滚动卡组时顶栏（含房间码与准备）保持可见
  const readyTop = JSON.parse(await evalJs(`(function(){
    const b=document.getElementById('readyBtn').getBoundingClientRect();
    const s=document.querySelector('#roomPanel .seats').getBoundingClientRect();
    return JSON.stringify({top:Math.round(b.top), bottom:Math.round(b.bottom), seatsTop:Math.round(s.top), vh:innerHeight});
  })()`));
  console.log('准备按钮位置', readyTop);
  if (!(readyTop.bottom <= readyTop.seatsTop)) throw new Error('准备按钮应在座位区上方：' + JSON.stringify(readyTop));
  if (!(readyTop.top >= 0 && readyTop.bottom <= readyTop.vh)) throw new Error('准备按钮应在视口内：' + JSON.stringify(readyTop));
  await evalJs(`(function(){const l=document.getElementById('lobby'); l.scrollTop=l.scrollHeight;})()`);
  await sleep(300);
  const stuck = JSON.parse(await evalJs(`(function(){
    const l=document.getElementById('lobby');
    const b=document.getElementById('readyBtn').getBoundingClientRect();
    const c=document.getElementById('roomCode').getBoundingClientRect();
    return JSON.stringify({top:Math.round(b.top), bottom:Math.round(b.bottom), codeTop:Math.round(c.top), vh:innerHeight,
      scrollTop:Math.round(l.scrollTop), maxScroll:Math.round(l.scrollHeight-l.clientHeight)});
  })()`));
  console.log('滚到底顶栏常驻', stuck);
  if (!(stuck.scrollTop > 0)) throw new Error('房间视图应可滚动，才能验证顶栏常驻：' + JSON.stringify(stuck));
  if (!(stuck.top >= 0 && stuck.bottom <= stuck.vh && stuck.codeTop >= 0)) {
    throw new Error('滚到底后顶栏里的准备按钮与房间码应仍可见：' + JSON.stringify(stuck));
  }
  await evalJs(`document.getElementById('lobby').scrollTop = 0`);
  await sleep(200);

  // 3. 卡组单选条：27 个 .deck-item，初始无展开卡片；每行只有卡组名；单列排布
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
  if (decks.n !== 27) throw new Error('卡组单选条应有 27 个 .deck-item，实际 ' + decks.n);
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

  // 7. 点「返回大厅」：房间面板与顶栏房间区隐藏、入口区恢复
  await evalJs(`document.getElementById('leaveBtn').click()`);
  await sleep(500);
  const left = JSON.parse(await evalJs(`(function(){
    const shown=(id)=>{const e=document.getElementById(id); if(!e) return null;
      const r=e.getBoundingClientRect(); return getComputedStyle(e).display!=='none' && r.height>0;};
    const S=window.__sbDebug.S;
    return JSON.stringify({
      hero:shown('lobbyHero'), entry:shown('lobbyEntry'), teaser:shown('rulesTeaser'),
      panel:shown('roomPanel'), topRoom:shown('topRoom'), lobby:!!S.lobby,
      deckOpen:S.deckOpen, logOpen:S.logOpen
    });
  })()`));
  console.log('返回大厅', left);
  if (left.panel) throw new Error('返回大厅后房间面板应隐藏');
  if (left.topRoom) throw new Error('返回大厅后顶栏房间区应隐藏');
  if (!left.hero || !left.entry || !left.teaser) throw new Error('返回大厅后入口区应恢复显示：' + JSON.stringify(left));
  if (left.lobby) throw new Error('返回大厅后 S.lobby 应为空');
  if (left.deckOpen !== null || left.logOpen) throw new Error('离开房间应重置 deckOpen / logOpen：' + JSON.stringify(left));
}

module.exports = { run };
