'use strict';
const { sleep } = require('../cdp_lib');

/**
 * 联机大厅视图、卡组单选条与返回大厅（在 table 流程之前跑，结束时回到大厅）。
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

  // 1. 建房后直接进入房间视图：入口区隐藏、房间面板可见、房间码在视口顶部附近
  await evalJs(`document.getElementById('nameInput').value='大厅玩家';document.getElementById('createBtn').click();`);
  await waitFor(`!!(window.__sbDebug && window.__sbDebug.S.lobby)`, '房间大厅信息');
  await sleep(300);
  const code = await evalJs(`document.getElementById('roomCode').textContent`);
  if (!code || code.length !== 4) throw new Error('房间码没出来：' + code);
  const view = JSON.parse(await evalJs(`(function(){
    const shown=(id)=>{const e=document.getElementById(id); if(!e) return null;
      const r=e.getBoundingClientRect(); return getComputedStyle(e).display!=='none' && r.height>0;};
    const rc=document.getElementById('roomCode').getBoundingClientRect();
    return JSON.stringify({
      hero:shown('lobbyHero'), entry:shown('lobbyEntry'), teaser:shown('rulesTeaser'),
      panel:shown('roomPanel'), codeTop:Math.round(rc.top), vh:innerHeight
    });
  })()`));
  console.log('房间视图', view);
  if (view.hero || view.entry || view.teaser) throw new Error('进入房间后入口区应隐藏：' + JSON.stringify(view));
  if (!view.panel) throw new Error('进入房间后房间面板应可见');
  if (!(view.codeTop >= 0 && view.codeTop < 160)) throw new Error('房间码应在视口顶部附近，实际 top=' + view.codeTop);
  await shot('shot_lobby_room.png');

  // 2. 准备按钮在座位区上方且可见；把 #lobby 滚到底后仍吸顶可见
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
    return JSON.stringify({top:Math.round(b.top), bottom:Math.round(b.bottom), vh:innerHeight,
      scrollTop:Math.round(l.scrollTop), maxScroll:Math.round(l.scrollHeight-l.clientHeight)});
  })()`));
  console.log('滚到底吸顶', stuck);
  if (!(stuck.scrollTop > 0)) throw new Error('房间视图应可滚动，才能验证吸顶：' + JSON.stringify(stuck));
  if (!(stuck.top >= 0 && stuck.bottom <= stuck.vh)) throw new Error('滚到底后准备按钮应仍吸顶可见：' + JSON.stringify(stuck));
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
      col: items.length>1 ? {
        dLeft:Math.round(rects[0].left-rects[1].left),
        dTop:Math.round(rects[1].top-rects[0].top)
      } : null
    });
  })()`));
  console.log('卡组单选条', decks);
  if (decks.n !== 27) throw new Error('卡组单选条应有 27 个 .deck-item，实际 ' + decks.n);
  if (decks.cards !== 0 || decks.open !== 0) throw new Error('初始不应展开任何卡组卡片：' + JSON.stringify(decks));
  if (!decks.barTextOnlyName) throw new Error('每行可见文字应只有卡组名');
  if (!decks.col || decks.col.dLeft !== 0 || !(decks.col.dTop > 0)) throw new Error('卡组应单列排布：' + JSON.stringify(decks.col));

  // 4. 点行只展开/收起，不改选中的卡组；同一时刻最多展开一张
  const ids = JSON.parse(await evalJs(`(function(){
    const S=window.__sbDebug.S;
    const me=S.lobby.players.find((p)=>p.slot===S.lobby.you);
    const all=[...document.querySelectorAll('#deckList .deck-item')].map((it)=>it.dataset.deck);
    return JSON.stringify({a:all[0], b:all[1], deckId: me ? me.deckId : null});
  })()`));
  const myDeck = `(function(){const S=window.__sbDebug.S;const me=S.lobby&&S.lobby.players.find((p)=>p.slot===S.lobby.you);return me?me.deckId:null;})()`;
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.a}"] .deck-bar').click()`);
  await sleep(200);
  const expanded = JSON.parse(await evalJs(`(function(){
    const items=[...document.querySelectorAll('#deckList .deck-item.open')];
    const card=document.querySelector('#deckList .deck-card');
    return JSON.stringify({
      openCount: items.length,
      openId: items.length ? items[0].dataset.deck : null,
      cards: document.querySelectorAll('#deckList .deck-card').length,
      deckId: ${myDeck},
      fields: card ? {
        desc: !!card.querySelector('.d-desc'),
        meta: !!card.querySelector('.d-meta'),
        cmds: !!card.querySelector('.d-cmds'),
        actions: !!card.querySelector('.d-actions')
      } : null,
      btns: card ? [...card.querySelectorAll('.d-actions .btn')].map((b)=>b.textContent) : []
    });
  })()`));
  console.log('展开卡片', expanded);
  if (expanded.openCount !== 1 || expanded.openId !== ids.a || expanded.cards !== 1) throw new Error('点行应只展开当前卡：' + JSON.stringify(expanded));
  if (expanded.deckId !== ids.deckId) throw new Error('点行不应改变己方卡组：' + expanded.deckId + ' / ' + ids.deckId);
  if (!expanded.fields || !expanded.fields.desc || !expanded.fields.meta || !expanded.fields.cmds || !expanded.fields.actions) {
    throw new Error('展开卡片缺少原有字段：' + JSON.stringify(expanded.fields));
  }
  ['收起', '看卡表', '选择此卡组'].forEach((t) => {
    if (expanded.btns.indexOf(t) < 0) throw new Error('展开卡片缺少按钮「' + t + '」：' + JSON.stringify(expanded.btns));
  });
  // 点另一行：上一张自动收起，只剩新的那行展开
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.b}"] .deck-bar').click()`);
  await sleep(200);
  const other = JSON.parse(await evalJs(`(function(){
    const op=[...document.querySelectorAll('#deckList .deck-item.open')];
    return JSON.stringify({openCount: op.length, openId: op.length ? op[0].dataset.deck : null,
      cards: document.querySelectorAll('#deckList .deck-card').length});
  })()`));
  if (other.openCount !== 1 || other.openId !== ids.b || other.cards !== 1) throw new Error('点另一行应只展开新的那张：' + JSON.stringify(other));
  // 再点当前行：收起为 0 个展开
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.b}"] .deck-bar').click()`);
  await sleep(200);
  const collapsed = JSON.parse(await evalJs(`JSON.stringify({
    open: document.querySelectorAll('#deckList .deck-item.open').length,
    cards: document.querySelectorAll('#deckList .deck-card').length
  })`));
  if (collapsed.open !== 0 || collapsed.cards !== 0) throw new Error('再点当前行应收起为 0 个展开：' + JSON.stringify(collapsed));

  // 5. 卡内「选择此卡组」才发送 setDeck；已选后置灰显示「已选」；搜索筛出 1 套
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.a}"] .deck-bar').click()`);
  await sleep(200);
  await evalJs(`document.querySelector('#deckList .deck-item[data-deck="${ids.a}"] .deck-pick').click()`);
  await waitFor(`(${myDeck})==='${ids.a}'`, '选卡组回执');
  await sleep(300);
  const picked = JSON.parse(await evalJs(`(function(){
    const it=document.querySelector('#deckList .deck-item[data-deck="${ids.a}"]');
    const btn=it ? it.querySelector('.deck-pick') : null;
    return JSON.stringify({
      deckId: ${myDeck},
      sel: !!(it && it.classList.contains('sel')),
      open: !!(it && it.classList.contains('open')),
      btnText: btn ? btn.textContent : '',
      btnDisabled: !!(btn && btn.disabled)
    });
  })()`));
  console.log('选择卡组', picked);
  if (picked.deckId !== ids.a) throw new Error('点「选择此卡组」后己方 deckId 应为所选卡组：' + JSON.stringify(picked));
  if (!picked.sel) throw new Error('已选卡组行应带 .sel');
  if (picked.btnText !== '已选' || !picked.btnDisabled) throw new Error('已选时按钮应显示「已选」并 disabled：' + JSON.stringify(picked));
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

  // 6. 点「返回大厅」：房间面板隐藏、入口区恢复
  await evalJs(`document.getElementById('leaveBtn').click()`);
  await sleep(500);
  const left = JSON.parse(await evalJs(`(function(){
    const shown=(id)=>{const e=document.getElementById(id); if(!e) return null;
      const r=e.getBoundingClientRect(); return getComputedStyle(e).display!=='none' && r.height>0;};
    const S=window.__sbDebug.S;
    return JSON.stringify({
      hero:shown('lobbyHero'), entry:shown('lobbyEntry'), teaser:shown('rulesTeaser'),
      panel:shown('roomPanel'), lobby:!!S.lobby, deckOpen:S.deckOpen, logFull:S.logFull
    });
  })()`));
  console.log('返回大厅', left);
  if (left.panel) throw new Error('返回大厅后房间面板应隐藏');
  if (!left.hero || !left.entry || !left.teaser) throw new Error('返回大厅后入口区应恢复显示：' + JSON.stringify(left));
  if (left.lobby) throw new Error('返回大厅后 S.lobby 应为空');
  if (left.deckOpen !== null || left.logFull) throw new Error('离开房间应重置 deckOpen / logFull：' + JSON.stringify(left));
}

module.exports = { run };
