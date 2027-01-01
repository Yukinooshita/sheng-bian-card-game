'use strict';
/**
 * engine/game/recalc.js — 永久账本与光环重算：permBonus / addPermRule / recalcAll / auraTargets
 *
 * 从 core.js 拆出来，避免 core.js 超过 400 行。
 * 这些方法会被 engine.js 装配到 Game.prototype 上，文件里不需要 import Game。
 * 约定：只通过 this.xxx() 调用其它模块，不直接改别人的内部结构。
 */
const DB = require('../cards');
const CARDS = DB.cards;
const { capNum } = require('../shared');

module.exports = {

  /* ---------------- 永久账本 ---------------- */

  // 永久账本：按 levelEq 命中印刷基础等级，按 levelAtLeast 命中当前等级（liveLevel 未传时用卡面等级）
  permBonus(pid, cid, liveLevel) {
    const p = this.me(pid);
    const d = CARDS[cid];
    const printed = d ? d.level : 0;
    const live = liveLevel == null ? printed : Number(liveLevel);
    let atk = 0;
    let hp = 0;
    (p.permRules || []).forEach((r) => {
      const hit = r.mode === 'levelEq' ? printed === r.level : live >= r.level;
      if (hit) { atk += r.atk || 0; hp += r.hp || 0; }
    });
    return { atk, hp };
  },


  addPermRule(pid, rule) {
    const p = this.me(pid);
    p.permRules = p.permRules || [];
    p.permRules.push({
      mode: rule.mode === 'levelEq' ? 'levelEq' : 'levelAtLeast',
      level: Number(rule.level) || 0,
      atk: Number(rule.atk) || 0,
      hp: Number(rule.hp) || 0
    });
    this.recalcAll();
  },


  /* ---------------- 光环 / 重新计算数值 ---------------- */

  // 按“基础值 + 永久加成 + 装备”重新算一遍，再叠加所有光环，最后统一 995 上限并刷新血量。
  // 每次场上发生变化（部署、升变、阵亡、装备、返回）都要调一次。
  recalcAll() {
    const max = this.cfg && this.cfg.maxNumber != null ? this.cfg.maxNumber : 995;
    // 1. 场上单位：基础值 + 永久账本（按当前等级）+ 自身装备（装备按卡面等级、永久账本归属装备主人）
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((u) => {
        if (!u) return;
        // 装备提供的等级（levelBonus）按差值累加到当前等级，不重算直接赋值的旧等级
        // _equipLv 记录“实际已计入当前等级”的装备等级，封顶时不虚记，移除时才能准确回退
        const eqLv = (u.equip || []).reduce((n, e) => n + (Number(e.levelBonus) || 0), 0);
        const prevEq = u._equipLv || 0;
        if (eqLv !== prevEq) {
          const before = u.level;
          u.level = capNum(u.level + (eqLv - prevEq), max);
          u._equipLv = prevEq + (u.level - before);
        }
        const perm = this.permBonus(pid, u.cardId, u.level);
        u.atk = u.baseAtk + u.atkMod + perm.atk + (u.permAtk || 0);
        u.hpMax = u.baseHp + u.hpMod + perm.hp + (u.permHp || 0);
        u.defBonus = 0;
        u.dieToDiscard = false;
        u.cmdDiscount = 0;
        u.impactBonus = 0;
        u.impactDraw = 0;
        u.impactVsSuppressed = false;
        u.counterDraw = false;
        u.equipDefBonus = 0;
        u.equipCounter = 0;
        // 光环给的关键词每次重算都要先撤掉（卡本身自带的除外）
        if (u._auraImmuneCmd) { delete u.kw.immuneCmd; u._auraImmuneCmd = false; }
        if (u._auraBlockEndDraw) { delete u.kw.blockEndDraw; u._auraBlockEndDraw = false; }
        // 光环条件提供的格挡先撤销并记录旧值：后面 selfKw.block 命中时用来判断 false→true 状态转移
        u._auraBlockPrev = !!u._auraBlock;
        u._auraBlock = false;
        if (u._auraKw) {
          const baseKw = CARDS[u.cardId] && CARDS[u.cardId].kw ? CARDS[u.cardId].kw : {};
          u._auraKw.forEach((k) => {
            if (baseKw[k] != null) u.kw[k] = baseKw[k];
            else delete u.kw[k];
          });
          u._auraKw = null;
        }
        // 光环授予的关键词（grantKw）每次重算先撤销，光环结算时再按条件重新授予
        if (u._auraGrant) {
          const baseGrant = CARDS[u.cardId] && CARDS[u.cardId].kw ? CARDS[u.cardId].kw : {};
          u._auraGrant.forEach((k) => {
            if (baseGrant[k] != null) u.kw[k] = baseGrant[k];
            else delete u.kw[k];
          });
          u._auraGrant = null;
        }
        (u.equip || []).forEach((e) => {
          const ep = e.perm ? this.permBonus(e.owner || pid, e.cid) : { atk: 0, hp: 0 };
          u.atk += (e.atk || 0) + ep.atk;
          u.hpMax += (e.hp || 0) + ep.hp;
          if (e.defense) u.equipDefBonus += e.defense;
          if (e.counter) u.equipCounter += e.counter;
        });
      });
    });
    // 2. 装置：自身永久账本（按当前等级）与自身装备同样计入；装备永久账本归属装备主人 e.owner || pid
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).devices.forEach((d) => {
        if (!d || d.dead) return;
        const dEqLv = (d.equip || []).reduce((n, e) => n + (Number(e.levelBonus) || 0), 0);
        const dPrevEq = d._equipLv || 0;
        if (dEqLv !== dPrevEq) {
          const dBefore = d.level;
          d.level = capNum(d.level + (dEqLv - dPrevEq), max);
          d._equipLv = dPrevEq + (d.level - dBefore);
        }
        const dp = this.permBonus(pid, d.cardId, d.level);
        d.atk = d.baseAtk + (d.atkMod || 0) + dp.atk + (d.permAtk || 0);
        d.hpMax = d.baseHp + (d.hpMod || 0) + dp.hp + (d.permHp || 0);
        d.defBonus = 0;
        d.dieToDiscard = false;
        d.cmdDiscount = 0;
        d.impactBonus = 0;
        d.impactDraw = 0;
        d.impactVsSuppressed = false;
        d.counterDraw = false;
        d.equipDefBonus = 0;
        d.equipCounter = 0;
        // 光环给的关键词每次重算都要先撤掉（卡本身自带的除外）；与单位段同口径，装置也可成为光环目标
        if (d._auraImmuneCmd) { delete d.kw.immuneCmd; d._auraImmuneCmd = false; }
        if (d._auraBlockEndDraw) { delete d.kw.blockEndDraw; d._auraBlockEndDraw = false; }
        // 条件格挡与 _auraKw 同样先撤销（装置可用格挡，记录旧值供 false→true 判断）
        d._auraBlockPrev = !!d._auraBlock;
        d._auraBlock = false;
        if (d._auraKw) {
          const baseKw = CARDS[d.cardId] && CARDS[d.cardId].kw ? CARDS[d.cardId].kw : {};
          d._auraKw.forEach((k) => {
            if (baseKw[k] != null) d.kw[k] = baseKw[k];
            else delete d.kw[k];
          });
          d._auraKw = null;
        }
        // 光环授予的关键词（grantKw）与单位同口径：先撤销，再按条件重新授予
        if (d._auraGrant) {
          const baseGrant = CARDS[d.cardId] && CARDS[d.cardId].kw ? CARDS[d.cardId].kw : {};
          d._auraGrant.forEach((k) => {
            if (baseGrant[k] != null) d.kw[k] = baseGrant[k];
            else delete d.kw[k];
          });
          d._auraGrant = null;
        }
        (d.equip || []).forEach((e) => {
          const ep = e.perm ? this.permBonus(e.owner || pid, e.cid) : { atk: 0, hp: 0 };
          d.atk += (e.atk || 0) + ep.atk;
          d.hpMax += (e.hp || 0) + ep.hp;
          if (e.defense) d.equipDefBonus += e.defense;
          if (e.counter) d.equipCounter += e.counter;
        });
      });
    });
    // 3. 限制解除！：持续期间己方 ≥Ⅳ 单位 +10/+10（装置不吃这一条）
    ['P1', 'P2'].forEach((pid) => {
      const p = this.me(pid);
      if (!p.limitBreak) return;
      p.field.forEach((u) => {
        if (u && u.level >= 4) { u.atk += 10; u.hpMax += 10; }
      });
    });
    // 3.5 条件关键词（非 block 的 selfKw）在数值光环之前迭代求稳定（不动点，最多 4 轮）：
    //     后处理单位给先处理单位提供的隐匿等关键词必须能参与条件判定，结果不依赖槽位顺序。
    for (let round = 0; round < 4; round++) {
      let changed = false;
      const desired = new Map();
      ['P1', 'P2'].forEach((pid) => {
        this.me(pid).field.forEach((src) => {
          if (!src || src.dead) return;
          const def = CARDS[src.cardId];
          if (!def || !def.aura) return;
          const want = {};
          def.aura.forEach((a) => {
            if (!a.selfKw) return;
            if (a.cond && !this.checkCond(pid, src, { cond: a.cond }, {})) return;
            Object.keys(a.selfKw).forEach((k) => { if (k !== 'block') want[k] = a.selfKw[k]; });
          });
          desired.set(src, want);
        });
      });
      desired.forEach((want, src) => {
        const baseKw = CARDS[src.cardId] && CARDS[src.cardId].kw ? CARDS[src.cardId].kw : {};
        const old = src._auraKw || [];
        old.forEach((k) => {
          if (Object.prototype.hasOwnProperty.call(want, k)) return;
          if (baseKw[k] != null) src.kw[k] = baseKw[k];
          else delete src.kw[k];
          changed = true;
        });
        const next = [];
        Object.keys(want).forEach((k) => {
          if (src.kw[k] !== want[k]) changed = true;
          src.kw[k] = want[k];
          next.push(k);
        });
        if (old.length !== next.length || next.some((k, i) => old[i] !== k)) changed = true;
        src._auraKw = next.length ? next : null;
      });
      if (!changed) break;
    }
    // 4. 光环：逐张扫场上的单位，把增益发给它影响的对象（目标可含装置）
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((src) => {
        if (!src || src.dead) return;
        const def = CARDS[src.cardId];
        if (!def || !def.aura) return;
        def.aura.forEach((a) => {
          if (a.cond && !this.checkCond(pid, src, { cond: a.cond }, {})) return;
          // 叠层光环：先数符合条件的张数 times，为 0 整条光环跳过
          let times = 1;
          if (a.perQualifying) {
            times = this.auraQualifyCount(pid, src, a.perQualifying);
            if (!times) return;
          }
          this.auraTargets(pid, src, a).forEach((t) => {
            t.atk += (a.atk || 0) * times;
            t.hpMax += (a.hp || 0) * times;
            if (a.defense) t.defBonus += a.defense;
            if (a.dieToDiscard) t.dieToDiscard = true;
            if (a.cmdDiscount) t.cmdDiscount = (Number(t.cmdDiscount) || 0) + 1;
            if (a.impactBonus) t.impactBonus += a.impactBonus;
            // 海老冢智光环：每次冲击事件每张光环抽 1 张（兼容旧接线里只有 impactBonus 的小智）
            if (a.impactDraw) t.impactDraw += Number(a.impactDraw) || 1;
            else if (a.impactBonus && src.cardId === 'x_kessoku_2') t.impactDraw += 1;
            if (a.impactVsSuppressed) t.impactVsSuppressed = true;
            if (a.counterDraw) t.counterDraw = true;
            if (a.commandImmune) { t.kw.immuneCmd = true; t._auraImmuneCmd = true; }
            if (a.blockEndDraw) { t.kw.blockEndDraw = true; t._auraBlockEndDraw = true; }
            if (a.info) t.info = a.info;
            // 光环授予关键词（犬吠埼树：己方 ≥Ⅱ 单位“不可压制”）；记下以便下次重算撤销
            if (a.grantKw) {
              t._auraGrant = t._auraGrant || [];
              Object.keys(a.grantKw).forEach((k) => {
                t.kw[k] = a.grantKw[k];
                if (t._auraGrant.indexOf(k) < 0) t._auraGrant.push(k);
              });
            }
          });
          // 非 block 的 selfKw 已在 3.5 迭代结算；这里只处理条件格挡
          if (a.selfKw && a.selfKw.block) {
            // 条件格挡不写进 kw/_auraKw；只在旧值 false→新值 true 时重置本次在场已消耗标记
            if (!src._auraBlock) {
              if (!src._auraBlockPrev) src.blockUsed = false;
              src._auraBlock = true;
            }
          }
        });
      });
    });
    // 4.5 三神怜子的动态隐匿：己方除自身外无其它隐匿单位或装置时拥有隐匿，否则失去
    this.stealthIfNoOtherStealth();
    // 5. 995 上限：光环结算完、刷新血量之前，对双方场上单位与装置的攻/血上限截断
    ['P1', 'P2'].forEach((pid) => {
      const p = this.me(pid);
      p.field.forEach((u) => {
        if (!u) return;
        u.atk = capNum(u.atk, max);
        u.hpMax = capNum(u.hpMax, max);
        delete u._auraBlockPrev;
      });
      p.devices.forEach((d) => {
        if (!d || d.dead) return;
        d.atk = capNum(d.atk, max);
        d.hpMax = capNum(d.hpMax, max);
        delete d._auraBlockPrev;
      });
    });
    // 6. 刷新血量：场上单位与装置都在光环与上限之后按 hpMax - dmg 算
    ['P1', 'P2'].forEach((pid) => {
      const p = this.me(pid);
      p.field.forEach((u) => {
        if (!u) return;
        u.hp = u.hpMax - u.dmg;
      });
      p.devices.forEach((d) => {
        if (!d || d.dead) return;
        d.hp = d.hpMax - (d.dmg || 0);
      });
    });
    // 光环消失可能让某些单位血量掉到 0 以下，这里补一次收尸
    if (!this._inRecalc) {
      const dying = [];
      ['P1', 'P2'].forEach((pid) => {
        this.me(pid).field.forEach((u) => {
          if (u && !u.dead && u.hp <= 0) dying.push(u);
        });
      });
      if (dying.length) {
        this._inRecalc = true;
        try {
          dying.forEach((u) => this.killUnit(u, true));
        } finally {
          this._inRecalc = false;
        }
      }
    }
  },


  // 三神怜子：动态隐匿（排除自身，装置计入）：己方除自身外无其它隐匿单位或装置时拥有隐匿，否则失去。
  // 印刷隐匿是默认状态，条件不满足时移除、恢复后放回；同名卡互不计入对方，避免两张怜子互相判定来回摆动。
  // 决策先收集后统一应用：同一次重算里不互相影响，结果与槽位顺序无关。
  stealthIfNoOtherStealth() {
    const decisions = [];
    ['P1', 'P2'].forEach((pid) => {
      this.me(pid).field.forEach((u) => {
        if (!u || u.dead || u.cardId !== 'x_another_7') return;
        const other = this.fieldUnits(pid).some((x) => x && !x.dead && x !== u
          && x.cardId !== 'x_another_7' && x.kw && x.kw.stealth);
        decisions.push({ u, lose: other });
      });
    });
    decisions.forEach((d) => {
      if (d.lose) delete d.u.kw.stealth;
      else d.u.kw.stealth = true;
    });
  },


  // 叠层光环的计数：己方在场单位（含装置）当前等级 ≥ minLevel、且按 excludeSelf 排除来源的张数
  // （includeDevices 参数保留兼容；按新口径装置默认计入计数）
  auraQualifyCount(pid, src, pq) {
    const minLv = pq.minLevel || 1;
    return this.fieldUnits(pid).filter((u) => u.level >= minLv && !(pq.excludeSelf && u === src)).length;
  },


  // 某张卡的光环作用对象
  auraTargets(pid, src, a) {
    const p = this.me(pid);
    const all = this.fieldUnits(pid);
    switch (a.scope) {
      case 'self':
        return [src];
      // 唯一单位：含己方装置、忽略其它隐匿单位（下北泽的暑假会让全场都算唯一）
      case 'selfIfSole':
        return this.isSoleOnField(src) ? [src] : [];
      // 自己是己方唯一最高等级（没有任何同级或更高的自己人，含装置）
      case 'selfIfSoleHighest':
        return all.every((u) => u === src || u.level < src.level) ? [src] : [];
      // 相邻：同一条线上的左右槽位
      case 'adjacent': {
        const idx = p.field.findIndex((u) => u === src);
        return [p.field[idx - 1], p.field[idx + 1]].filter((u) => u && u !== src);
      }
      // 己方其它等级 ≥ N 的单位
      case 'allyAtLeast':
        return all.filter((u) => u !== src && u.level >= (a.level || 1));
      // 己方场上当前等级 ≥ N 的单位（可选是否含自己；鹿目圆）
      case 'ownFieldBaseLevelAtLeast':
        return all.filter((u) => u.level >= (a.level || 1) && (a.includeSelf || u !== src));
      // 己方其它等级不同的单位：有几张就给几次
      case 'allyLevelDiff': {
        const n = all.filter((u) => u !== src && u.level !== src.level).length;
        const out = [];
        for (let i = 0; i < n; i++) out.push(src);
        return out;
      }
      // 自己：有几个相邻的己方单位，就叠加几次
      case 'selfPerAdjacent': {
        const idx = p.field.findIndex((u) => u === src);
        const n = [p.field[idx - 1], p.field[idx + 1]].filter((u) => u && u !== src).length;
        const out = [];
        for (let i = 0; i < n; i++) out.push(src);
        return out;
      }
      // 己方全体（含自己与装置）
      case 'allAlly':
        return all;
      // 己方场上全体 + 己方装置（保留兼容；口径与 allAlly 一致）
      case 'allAllyWithDevices':
        return p.field.filter(Boolean).concat(p.devices.filter((d) => d && !d.dead));
      // 敌方全体（力量：敌方回合结束无法抽牌）
      case 'allEnemy':
        return this.foe(p.id).field.filter(Boolean);
      default:
        return [];
    }
  },


  // 己方场上/装置 cmdDiscount 光环计数的最大值（若狭悠里：恰好第 2 张指令按张数叠加减费）
  cmdDiscountCount(pid) {
    const p = this.me(pid);
    return p.field.concat(p.devices || []).reduce((n, u) => Math.max(n, u && !u.dead ? (Number(u.cmdDiscount) || 0) : 0), 0);
  }
};
