'use strict';
/**
 * engine/game/picks.js — 需要玩家逐步选择的效果（pending）处理器
 *
 * 包含：沙耶香修复/跳过、碎裂立即攻击目标、奇迹与魔法两步选牌，
 * 以及被暂停的指令后续效果恢复与指令收尾。
 * 这些方法会被 engine.js 装配到 Game.prototype 上。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { otherOf, fail, cidOf, zoneEntry, handEntry } = require('../shared');
const anotherOps = require('../ops/another'); // Another（樱木/赤泽/风见）待选解析在 engine/ops/another.js

module.exports = {

  /* 玩家选择要压制 / 遏制的场上单位：
   * status === 'pressure'（黑金锯手）：只能选敌方单位与装置，不能跳过；
   * 其它为虹夏压制：双方场上单位与装置均可，skip 为 true 时跳过本次选择 */
  doSuppressPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'suppress');
    if (!item) fail('现在没有要选择的压制目标');
    if (item.mode === 'anotherBounce') return anotherOps.bouncePick(this, pid, item, a); // 榊原恒一：返回手牌，不可跳过
    if (item.status === 'pressure') {
      if (a.skip === true) fail('这个效果不能跳过');
      const one = this.unitOnField(a.uid);
      if (!one || one.owner === pid) fail('需要选择一个敌方单位');
      if (!this.targetable(pid, one)) fail(`【${one.name}】处于隐匿状态，无法选择`);
      p.pending = p.pending.filter((x) => x !== item);
      this.addPressure(one, item.value || 1, pid);
      this.log(`${one.name} 被遏制 ${one.pressure} 层。`);
      return { ok: true };
    }
    if (a.skip === true) {
      p.pending = p.pending.filter((x) => x !== item);
      this.log(`${p.name} 跳过了压制选择。`);
      return { ok: true };
    }
    const u = this.unitOnField(a.uid);
    if (!u) fail('需要选择一个场上单位');
    if (u.kw && u.kw.unsuppressible) fail(`${u.name} 不可被压制`);
    if (!this.targetable(pid, u)) fail(`【${u.name}】处于隐匿状态，无法选择`);
    if (item.maxAtk != null && u.atk >= item.maxAtk) fail(`${u.name} 攻击力不低于来源，无法选择`);
    p.pending = p.pending.filter((x) => x !== item);
    const src = item.sourceUid ? this.unitOnField(item.sourceUid) : null;
    const selfHp = src ? src.hp : item.selfHp;
    const lower = this.applySuppressPick(pid, u, selfHp);
    if (item.followUp && lower) {
      this.pushSuppressPending(pid, item.sourceUid, selfHp, false, '其血量比虹夏低：再选择要压制的单位');
    }
    return { ok: true };
  },

  /* 暴走：从「狂岩射手 / 由宇」二选一加入手牌，然后继续收尾指令；
   * 学院孤岛三选一带 canSkip：skip 时不加牌，同样继续收尾指令 */
  doAddOneOfPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'addOneOfPick');
    if (!item) fail('现在没有要选择加入手牌的卡');
    if (a.skip === true) {
      if (!item.canSkip) fail('这个效果不能跳过');
      p.pending = p.pending.filter((x) => x !== item);
      this.log(`${p.name} 跳过了加入手牌的选择。`);
      return this.resumeCommandFromItem(pid, item);
    }
    const cid = String(a.cid || '');
    if (!Array.isArray(item.cids) || item.cids.indexOf(cid) < 0) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    p.hand.push(handEntry(cid));
    this.log(`${p.name} 将 ${CARDS[cid] ? CARDS[cid].name : cid} 加入手牌。`);
    return this.resumeCommandFromItem(pid, item);
  },


  /* 选择修复任意场上单位（item.devices 为真时含装置），跳过按 item.skipHeal 回生命 */
  doRepairPick(pid, a) {
    const p = this.me(pid), item = (p.pending || []).find((x) => x.kind === 'repairPick');
    if (!item) fail('现在没有要修复的单位');
    const label = item.label || '美树沙耶香', heal = item.skipHeal == null ? 1 : (Number(item.skipHeal) || 0);
    let chosen = null;
    if (a.skip !== true) {
      const uid = String(a.uid || '');
      chosen = this.owUnit(pid, uid) || this.foe(pid).field.find((u) => u && !u.dead && u.uid === uid)
        || (item.devices ? this.unitOnField(uid) : null) || null;
      if (!chosen) fail('需要选择一个场上单位');
    }
    p.pending = p.pending.filter((x) => x !== item);
    if (chosen) {
      this.repairUnit(chosen);
      this.log(`${p.name} 选择修复 ${chosen.name}（${label}）。`);
    } else {
      p.life += heal;
      this.log(heal > 0 ? `${p.name} 跳过修复，生命 +${heal}（${label}），现有 ${p.life}。` : `${p.name} 跳过修复（${label}）。`);
    }
    return { ok: true };
  },


  /* 碎裂 / 巴麻美 / 结城友奈 / 勇者部：选择立即攻击目标（必须完成） */
  doImmediateAttackPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'immediateAttackPick');
    if (!item) fail('现在没有要选择的立即攻击目标');
    const unit = this.immediateUnit(pid, String(item.unitUid));
    if (!unit || unit.dead) {
      p.pending = p.pending.filter((x) => x !== item);
      return this.finishImmediateAttackPending(pid, item);
    }
    const tgt = a.target || {};
    const res = tgt.kind === 'player'
      ? this.resolveImmediateAttack(pid, unit, { kind: 'player' })
      : this.resolveImmediateAttack(pid, unit, { kind: 'unit', uid: tgt.uid });
    if (!res.ok) fail(res.error);
    item.remaining = (item.remaining || 1) - 1;
    if (item.remaining > 0 && this.immediateUnit(pid, String(item.unitUid))) return { ok: true };
    p.pending = p.pending.filter((x) => x !== item);
    return this.finishImmediateAttackPending(pid, item);
  },


  // 立即攻击待选收尾：入场后立即攻击（结城友奈）补部署后；被暂停的指令后续（碎裂/巴麻美/勇者部）继续结算
  finishImmediateAttackPending(pid, item) {
    if (item && item.afterEntry) return this.resumeEntryAfterAttack(item.afterEntry);
    return this.resumeCommandFromItem(pid, item);
  },


  /* 奇迹与魔法第 1 步：选 1 张手牌放入墓地；mode=anotherGrave（樱木/赤泽）只入墓地并按需补抽 */
  doHandToGravePick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'handToGravePick');
    if (!item) fail('现在没有要放进墓地的手牌');
    const i = Number(a.hand);
    if (!(i >= 0 && i < p.hand.length)) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    if (item.mode === 'anotherGrave') return anotherOps.gravePick(this, pid, item, i);
    if (item.mode === 'anotherGraveBottom') return anotherOps.graveBottomPick(this, pid, item, i); // 见崎鸣：墓地底
    const card = p.hand.splice(i, 1)[0];
    this.toGrave(pid, card);
    this.log(`${p.name} 将 ${CARDS[card.cid].name} 放入墓地（奇迹与魔法）。`);
    // 阵亡区条目可能是 cid 字符串或 { cid, block } 对象
    const hasUnit = p.grave.some((raw) => {
      const cid = cidOf(raw);
      return CARDS[cid] && CARDS[cid].type === 'unit';
    });
    if (!hasUnit) {
      this.log('己方墓地没有单位牌，奇迹与魔法后半跳过。');
      return this.finishCommandCard(pid, item.cmd);
    }
    this.pushPending(pid, {
      kind: 'graveUnitPick',
      reason: '奇迹与魔法：从己方阵亡区选择 1 张单位加入手牌',
      cmd: item.cmd
    });
    return { ok: true };
  },


  /* 奇迹与魔法第 2 步：从己方阵亡区选 1 张单位牌加入手牌 */
  doGraveUnitPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'graveUnitPick');
    if (!item) fail('现在没有要选择的墓地单位');
    const idx = Number(a.index);
    // 阵亡区条目可能是 cid 字符串或 { cid, block } 对象：取出时保留格挡标记回手
    const raw = p.grave[idx];
    const cid = cidOf(raw);
    if (!(idx >= 0 && idx < p.grave.length) || !cid) fail('选择不合法');
    const d = CARDS[cid];
    if (!d || d.type !== 'unit') fail('只能选择单位牌');
    p.pending = p.pending.filter((x) => x !== item);
    p.grave.splice(idx, 1);
    p.hand.push(handEntry(raw));
    this.addPermRule(pid, { mode: 'levelEq', level: d.level, atk: 10, hp: 10 });
    this.log(`${p.name} 从墓地选择 ${d.name} 加入手牌；己方等级 ${d.level} 的单位永久 +10/+10（奇迹与魔法）。`);
    return this.finishCommandCard(pid, item.cmd);
  },


  /* 效果入场（衍生物 / 免费部署 / 除外返回）：选择空部署槽，选定后继续入场
   * 待选挂在该单位的主人名下，非当前回合方也可以提交自己的 slotPick */
  doSlotPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'slotPick');
    if (!item) fail('现在没有要选择的部署位置');
    const slot = Number(a.slot);
    const free = this.emptySlotIdx(pid);
    if (!Number.isInteger(slot) || free.indexOf(slot) < 0) fail('请选择一个空的部署槽');
    p.pending = p.pending.filter((x) => x !== item);
    this.applySlotPick(pid, item.info, slot);
    return { ok: true };
  },


  /* 放逐：选择双方场上单位或装置（不含来源自身；敌方按隐匿判定；排除 noExile） */
  doExilePick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'exilePick');
    if (!item) fail('现在没有要选择的放逐目标');
    const u = this.unitOnField(a.uid);
    if (!u) fail('需要选择一个场上单位');
    if (u.kw && u.kw.noExile) fail(`${u.name} 不能被放逐`);
    if (item.sourceUid && String(u.uid) === String(item.sourceUid)) fail('不能放逐来源自身');
    if (u.owner !== pid && !this.targetable(pid, u)) fail(`【${u.name}】处于隐匿状态，无法选择`);
    if (this.banishTargets(pid, item.sourceUid || null).indexOf(u) < 0) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    // 勇者部是指令放逐（敌方四皇可选中但跳过放逐）；结城友奈是单位效果放逐（四皇照常放逐）
    const lv = item.banishCommand ? this.banishByCommand(pid, u, { command: true }) : this.banishUnit(u);
    if (item.banishCommand) item.banishedLevel = lv;
    // 结城友奈：把放逐前的当前等级记到入场单位上，入场后按它决定是否立即攻击
    if (item.attackUnitUid) {
      const src = this.deployOrFieldUnit(item.attackUnitUid);
      if (src) this.markDeployAttack(src, lv, item.attackMinLevel);
    }
    if (item.cmd) return this.resumeCommandFromItem(pid, item);
    return { ok: true };
  },


  /* 见闻色：查看敌方手牌，选择 1 张放回其牌库底（skip 为 true 时放弃此步） */
  doViewHandBottomPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'viewHandBottomPick');
    if (!item) fail('现在没有要查看的敌方手牌');
    const fp = this.foe(pid);
    if (a.skip === true) {
      p.pending = p.pending.filter((x) => x !== item);
      this.log(`${p.name} 放弃将敌方手牌放回牌库底。`);
      return this.resumeCommandFromItem(pid, item);
    }
    const idx = Number(a.index);
    const snap = Array.isArray(item.cards) ? item.cards[idx] : null;
    if (!(idx >= 0 && idx < fp.hand.length) || !snap || snap.cid !== fp.hand[idx].cid) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    const card = fp.hand.splice(idx, 1)[0];
    fp.deck.unshift(zoneEntry(card));
    this.log(`${p.name} 查看 ${fp.name} 的手牌，将【${CARDS[card.cid].name}】放回其牌库底。`);
    return this.resumeCommandFromItem(pid, item);
  },


  /* 犬吠埼风：从刚抽到的牌里选 1 张放入阵亡区；mode=returnRest（樱木）/ recallRest（风见）/ recallGraveTop（见崎鸣）按 Another 口径在 ops/another.js 解析 */
  doDrawGravePick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'drawGravePick');
    if (!item) fail('现在没有要加入墓地的抽牌');
    const idx = Number(a.index);
    const cards = Array.isArray(item.cards) ? item.cards : [];
    if (!(idx >= 0 && idx < cards.length)) fail('选择不合法');
    const handIdx = (Number(item.start) || 0) + idx;
    const card = p.hand[handIdx];
    if (!card || card.cid !== cards[idx].cid) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    if (item.mode === 'returnRest') return anotherOps.returnRest(this, pid, item, idx);
    if (item.mode === 'recallRest') return anotherOps.recallRest(this, pid, item, idx);
    if (item.mode === 'recallGraveTop') return anotherOps.recallGraveTop(this, pid, item, idx);
    p.hand.splice(handIdx, 1);
    this.toGrave(pid, card);
    this.log(`${p.name} 将从抽到的牌中选中的 ${CARDS[card.cid].name} 放入阵亡区。`);
    return { ok: true };
  },


  /* 东乡美森：选择 1 个当前等级不大于Ⅱ的场上单位或装置消灭，随后敌方弃 N 张 */
  doDestroyLowPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'destroyLowPick');
    if (!item) fail('现在没有要选择消灭的单位');
    const u = this.unitOnField(a.uid);
    if (!u) fail('需要选择一个场上单位');
    if (item.sourceUid && String(u.uid) === String(item.sourceUid)) fail('不能选择来源自身');
    if (u.owner !== pid && !this.targetable(pid, u)) fail(`【${u.name}】处于隐匿状态，无法选择`);
    const maxLevel = item.maxLevel == null ? 2 : item.maxLevel;
    if (u.level > maxLevel) fail('只能选择等级不大于Ⅱ的单位');
    if (this.destroyLowTargets(pid, item.sourceUid || null, maxLevel).indexOf(u) < 0) fail('选择不合法');
    p.pending = p.pending.filter((x) => x !== item);
    this.log(`${u.name} 被消灭。`);
    this.destroyToGrave(u);
    this.discardRandom(otherOf(pid), item.discard == null ? 2 : item.discard, '东乡美森');
    return { ok: true };
  },


  /* 勇者部：选择 1 张己方场上非装置单位立即攻击（本回合无法升变、回合结束阵亡，同碎裂口径） */
  doRitualAllyPick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'ritualAllyPick');
    if (!item) fail('现在没有要选择的己方单位');
    const u = this.owUnit(pid, String(a.uid));
    if (!u) fail('需要选择一个己方场上单位');
    p.pending = p.pending.filter((x) => x !== item);
    this.markRitualUnit(u);
    // 立即攻击 1 次：真人继续选目标，结算完再收尾指令后续（下回合少 1 点行动点等）
    this.pushPending(pid, {
      kind: 'immediateAttackPick',
      reason: `${u.name}：选择立即攻击的目标`,
      unitUid: u.uid,
      remaining: this.immediateAttackCount(u),
      cmd: item.cmd,
      rest: item.rest || []
    });
    return { ok: true };
  },


  /* 御灶神：失去 1 点生命，或让己方 1 个单位/装置承受伤害（不可跳过，必选其一） */
  doHarmOrLifePick(pid, a) {
    const p = this.me(pid);
    const item = (p.pending || []).find((x) => x.kind === 'harmOrLifePick');
    if (!item) fail('现在没有要选择的御灶神效果');
    if (a.skip === true) fail('这个效果不能跳过');
    let u = null;
    if (a.life !== true) {
      const uid = String(a.uid);
      u = this.fieldUnits(pid).find((x) => x && !x.dead && String(x.uid) === uid) || null;
      if (!u || !Array.isArray(item.uids) || item.uids.indexOf(uid) < 0) fail('选择不合法');
    }
    p.pending = p.pending.filter((x) => x !== item);
    if (u) {
      const value = item.value == null ? 20 : item.value;
      this.log(`${p.name} 发动御灶神：${u.name} 承受 ${value} 伤害。`);
      this.damageUnit(u, value, { defer: true, source: item.source || null });
      this.sweepDead();
      this.recalcAll();
    } else {
      this.damagePlayer(pid, 1, item.source || null);
    }
    // 选完继续结算被暂停指令的后续效果并收尾（一次性用后除外）
    return this.resumeCommandFromItem(pid, item);
  },


  /* 指令收尾：按施放者累计使用次数、进弃牌区或第 3 次除外，并按需结束回合 */
  finishCommandCard(pid, cmd) {
    if (!cmd) return { ok: true };
    const cmdPid = cmd.pid || pid;
    const p = this.me(cmdPid);
    const def = CARDS[cmd.cid];
    const used = (p.commandUses[cmd.cid] = (p.commandUses[cmd.cid] || 0) + 1);
    if (used >= this.cfg.commandUsesBeforeExile || (def && def.once)) {
      p.exile.push(zoneEntry(cmd.cid, cmd.block));
      this.fireCard(cmdPid, cmd.cid, 'onExile');
      this.log(`${def.name} ${def.once ? '一次性，使用后除外' : '第 ' + used + ' 次使用，除外'}。`);
    } else {
      p.discard.push(zoneEntry(cmd.cid, cmd.block));
    }
    // 指令附带“结束回合”：走强制结束入口（触发 onTurnForcedEnd）；对局已结束不换
    if (cmd.endTurn && this.phase !== 'over') {
      this.log(`${def.name} 的效果让 ${p.name} 结束回合。`);
      this.forcedEndTurn(cmdPid);
    }
    return { ok: true };
  },


  /* 暂停的指令从 pending 恢复：执行剩余效果后收尾 */
  resumeCommandFromItem(pid, item) {
    if (!item || !item.cmd) return { ok: true };
    const cmd = item.cmd; const cmdPid = cmd.pid || pid;
    // 暂停期间目标可能还在场上（含敌方单位与装置）：按 uid 在双方在场单位里重新取一次
    let src = item.chosenUid ? this.unitOnField(item.chosenUid) : null;
    if (!src && item.chosenCardId) {
      const d = CARDS[item.chosenCardId];
      src = {
        uid: '', owner: pid, cardId: item.chosenCardId,
        name: item.chosenName || (d ? d.name : ''),
        level: item.chosenLevel || (d ? d.level : 1),
        dead: false, _pseudo: true
      };
    }
    const ctx = { chosenUnit: src, cmdIndex: cmd.cmdIndex || 1, command: true, skipTarget: !!cmd.skipTarget };
    // 目标在暂停期间离场时 src 为空，但 chosenUid 仍说明“进入时选过目标”（毁坏的条件分支按它判定）
    if (item.chosenUid) ctx.chosenUid = item.chosenUid;
    if (item.banishedLevel != null) ctx.banishedLevel = item.banishedLevel;
    const rest = item.rest || [];
    for (let i = 0; i < rest.length; i++) {
      this.applyEffect(cmdPid, src, rest[i], ctx);
      if (this._pause) {
        const pauser = this._pause;
        this._pause = null;
        const next = Object.assign({
          reason: pauser.reason || '选择',
          cmd,
          rest: rest.slice(i + 1),
          chosenUid: item.chosenUid || null,
          chosenLevel: item.chosenLevel || (src ? src.level : 0),
          chosenCardId: item.chosenCardId || (src ? src.cardId : null),
          chosenName: item.chosenName || ''
        }, pauser);
        this.pushPending(pauser.forPid || cmdPid, next);
        return { ok: true };
      }
    }
    this.sweepDead();
    return this.finishCommandCard(cmdPid, cmd);
  }
};

Object.assign(module.exports, require('./feast'));
