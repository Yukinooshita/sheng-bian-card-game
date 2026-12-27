'use strict';
/** 区域查看弹层、单机设置、规则速查 */
(function (SB) {
  const { $, ROMAN, S } = SB;

  // core 已先加载，可直接解构基础函数
  const { E, toast, def } = SB;

  // 其它模块统一经 SB 转发，调用时再取，避免循环依赖与加载顺序问题
  const closeUnitInfo = function () { return SB.closeUnitInfo.apply(this, arguments); };
  const send = function () { return SB.send.apply(this, arguments); };
  const renderMid = function () { return SB.renderMid.apply(this, arguments); };
  const renderTable = function () { return SB.renderTable.apply(this, arguments); };

  /* ---------------- 区域查看 / 弹层 ---------------- */

  function zoneData(key) {
    const v = S.view;
    if (!v) return null;
    switch (key) {
      case 'myDeck': return { title: '你的牌库', cids: null, count: v.me.deckCount };
      case 'myDiscard': return { title: '你的弃牌区', cids: v.me.discard };
      case 'myGrave': return { title: '你的阵亡区', cids: v.me.grave, grave: true };
      case 'myExile': return { title: '你的除外区', cids: v.me.exile };
      case 'foeDiscard': return { title: v.foe.name + ' 的弃牌区', cids: v.foe.discard };
      case 'foeGrave': return { title: v.foe.name + ' 的阵亡区', cids: v.foe.grave };
      case 'foeExile': return { title: v.foe.name + ' 的除外区', cids: v.foe.exile || [] };
      case 'foeDeck': return { title: v.foe.name + ' 的牌库', cids: null, count: v.foe.deckCount };
      default: return null;
    }
  }

  function openZone(key) {
    const z = zoneData(key);
    if (!z) return;
    closeUnitInfo();
    const box = $('overlayCard');
    box.innerHTML = '';
    box.appendChild(E('h2', null, z.title));
    if (!z.cids) {
      box.appendChild(E('p', null, '还有 ' + (z.count || 0) + ' 张牌（不可查看具体内容）。'));
    } else if (!z.cids.length) {
      box.appendChild(E('p', null, '这里是空的。'));
    } else {
      const list = E('div', 'zone-list');
      z.cids.forEach((cid, idx) => {
        const name = def(cid).name + ' ' + (ROMAN[def(cid).level] || '');
        const item = E('span', 'zone-item', name);
        if (z.grave && def(cid).effects && def(cid).effects.onDeath) {
          item.style.cursor = 'pointer';
          item.style.borderColor = 'rgba(232,180,90,.5)';
          item.title = '点击发动亡计';
          item.onclick = () => {
            closeOverlay();
            send({ t: 'action', action: { type: 'deathrattle', grave: idx } });
          };
        } else {
          item.title = '点击查看卡面说明';
          item.onclick = () => {
            const old = box.querySelector('.zone-text');
            if (old) old.remove();
            const p = E('div', 'zone-text', def(cid).name + '：' + (def(cid).text || '（没有卡面说明）'));
            box.insertBefore(p, row);
          };
        }
        list.appendChild(item);
      });
      box.appendChild(list);
      if (z.grave) box.appendChild(E('p', null, '带金色边框的牌可以用“亡计”：点击发动，效果结算后除外。'));
    }
    const row = E('div', 'row');
    const close = E('button', 'btn small', '关闭');
    close.onclick = closeOverlay;
    row.appendChild(close);
    box.appendChild(row);
    S.overlayMode = 'zone';
    $('overlay').dataset.mode = 'zone';
    $('overlay').classList.remove('wide');
    $('overlay').classList.remove('hidden');
  }

  function closeOverlay() {
    $('overlay').classList.add('hidden');
    $('overlay').classList.remove('wide');
    $('overlay').dataset.mode = '';
    S.overlayMode = '';
  }

  function renderOverlay() {
    const v = S.view;
    if (!v) return;
    if (v.spectator) return;
    if (v.phase !== 'over') {
      if (S.overlayMode === 'over' || S.overlayMode === 'overDismissed') closeOverlay();
      return;
    }
    if (S.overlayMode) return;
    closeUnitInfo();
    const box = $('overlayCard');
    box.innerHTML = '';
    const title = v.winner === 'draw' ? '平局'
      : (S.solo ? ((v.winner === 'P1' ? '甲' : '乙') + ' 胜') : (v.winner === S.you ? '你赢了' : '你输了'));
    box.appendChild(E('h2', null, title));
    box.appendChild(E('p', null, v.winner === 'draw' ? '双方生命同时归零。'
      : (S.solo ? ((v.winner === 'P1' ? '甲' : '乙') + ' 把对面打到 0 生命。')
        : (v.winner === S.you ? '对手生命归零。' : '你的生命归零了。'))));
    const row = E('div', 'row');
    const btn = E('button', 'btn primary', '再来一局');
    btn.onclick = () => { send({ t: 'rematch' }); toast('已准备，等待对手'); };
    row.appendChild(btn);
    const close = E('button', 'btn ghost', '查看牌桌');
    close.onclick = () => {
      S.overlayMode = 'overDismissed';
      $('overlay').classList.add('hidden');
      $('overlay').dataset.mode = '';
      renderMid();
      renderTable();
    };
    row.appendChild(close);
    box.appendChild(row);
    S.overlayMode = 'over';
    $('overlay').dataset.mode = 'over';
    $('overlay').classList.remove('hidden');
  }


  /* ---------------- 单机：自己打自己 ---------------- */

  function openSoloSetup() {
    if (S.watch) { toast('观战中，不能开单机', true); return; }
    if (!S.decks.length) { toast('卡池还没加载完，等一下再开', true); return; }
    closeUnitInfo();
    const box = $('overlayCard');
    box.innerHTML = '';
    box.appendChild(E('h2', null, '单机 · 自己打自己'));
    box.appendChild(E('p', null, '两边都由你操作。轮到哪一方，画面就自动切到那一方的视角：手牌在下方，对面是另一方。适合试新卡组、验证规则。'));

    const me = S.lobby && S.lobby.players ? S.lobby.players.find((x) => x.slot === S.lobby.you) : null;
    const preset = (me && me.deckId) || localStorage.getItem('sb_deck') || (S.decks[0] && S.decks[0].id);

    const mkSelect = (label, def) => {
      const row = E('div', 'solo-row');
      row.appendChild(E('label', 'solo-label', label));
      const sel = document.createElement('select');
      sel.className = 'solo-select';
      S.decks.forEach((d) => {
        const o = document.createElement('option');
        o.value = d.id;
        o.textContent = d.name + (d.wip ? '（实验）' : '');
        if (d.id === def) o.selected = true;
        sel.appendChild(o);
      });
      row.appendChild(sel);
      box.appendChild(row);
      return sel;
    };
    const selA = mkSelect('先手 · 甲', preset);
    const selB = mkSelect('后手 · 乙', preset);

    const row = E('div', 'row');
    const start = E('button', 'btn primary', '开始');
    start.onclick = () => {
      const name = $('nameInput').value.trim() || '无名玩家';
      S.name = name;
      localStorage.setItem('sb_name', name);
      localStorage.setItem('sb_deck', selA.value);
      closeOverlay();
      send({ t: 'createSolo', name, deckA: selA.value, deckB: selB.value });
    };
    row.appendChild(start);
    const close = E('button', 'btn ghost', '取消');
    close.onclick = closeOverlay;
    row.appendChild(close);
    box.appendChild(row);

    S.overlayMode = 'solo';
    $('overlay').dataset.mode = 'solo';
    $('overlay').classList.remove('wide');
    $('overlay').classList.remove('hidden');
  }

  /* ---------------- 规则速查 ---------------- */

  function openRules() {
    closeUnitInfo();
    const box = $('overlayCard');
    box.innerHTML = '';
    box.appendChild(E('h2', null, '规则速查'));
    const lines = [
      '每回合 3 行动点：部署 1、攻击 1、升变 1、指令按卡面消耗。',
      '玩家 10 点生命，单位攻击玩家时造成“单位等级”点伤害；敌方场上还有单位时不能打玩家。',
      '只有 Ⅰ 级能直接部署；Ⅱ 级以上用升变：把场上单位当材料，新单位落在你选的空部署槽（材料腾出的槽也可选）。',
      '升变配方：Ⅱ=Ⅰ×1；Ⅲ=Ⅰ×2 或 Ⅱ×1；Ⅳ=Ⅰ×3 或 Ⅲ×1；Ⅴ=Ⅱ×2 或 Ⅳ×1。',
      '单位每回合开始时耐久 -1，耐久归零进弃牌区；血量归零进阵亡区。',
      '部署当回合不能攻击（“迅速”可攻击敌方单位，“闪击”还能攻击玩家）；单位攻击一次后转为“已行动”。',
      '玩家被攻击时抽 1 张；回合结束时每剩 1 点行动点抽 1 张；第 2 回合起每回合开始抽 2 张。',
      '指令用后进弃牌区；同一张指令第 3 次使用后改为除外。',
      '攻击/伤害/血量不是 5 的倍数时向上取 5。'
    ];
    const ul = E('div', 'zone-list');
    ul.style.display = 'block';
    lines.forEach((l) => {
      const p = E('p', null, '· ' + l);
      p.style.margin = '6px 0';
      p.style.color = '#c3cdd9';
      ul.appendChild(p);
    });
    box.appendChild(ul);
    const row = E('div', 'row');
    const close = E('button', 'btn small', '关闭');
    close.onclick = closeOverlay;
    row.appendChild(close);
    box.appendChild(row);
    S.overlayMode = 'rules';
    $('overlay').dataset.mode = 'rules';
    $('overlay').classList.remove('hidden');
  }

  /* 结算弹层不被 Esc 关闭：本模块先于 app.js 加载，用捕获监听先吃掉这次按键，
   * 避免 app.js 的全局 Esc 兜底关掉弹层；战报展开时不拦，仍按“战报 → 弹层”的优先级 */
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || S.overlayMode !== 'over' || S.logOpen) return;
    const box = $('overlay');
    if (!box || box.classList.contains('hidden')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  Object.assign(SB, { zoneData, openZone, closeOverlay, renderOverlay, openSoloSetup, openRules });
})(window.SB = window.SB || {});
