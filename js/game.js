/* ============================================================
 *  星烬猎手 EMBERSTAR — 主循环 / 战斗逻辑 / 界面绑定
 * ============================================================ */
(function () {
  'use strict';

  const W = VIEW_W, H = VIEW_H, TAU = Math.PI * 2;
  const A = ARENA;
  const $ = id => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const stageEl = $('stage');
  const audio = new AudioEngine();

  /* ============================================================
   *  基础工具
   * ============================================================ */
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
  function pickWeighted(keys, weights) {
    let total = 0;
    for (const w of weights) total += w;
    let r = Math.random() * total;
    for (let i = 0; i < keys.length; i++) { r -= weights[i]; if (r <= 0) return keys[i]; }
    return keys[keys.length - 1];
  }
  function hexToRgbStr(hex) {
    const n = parseInt(hex.slice(1), 16);
    return ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
  }

  /* ============================================================
   *  存档系统：3 个存档槽 + 局内自动存档 + 导入导出
   * ============================================================ */
  const SAVE_KEY = 'emberstar_save_v1';      // 旧版单存档键：保留作兼容镜像与迁移来源
  const SLOTS_KEY = 'emberstar_slots_v3';    // 新版多槽位存档
  const SAVE_VERSION = 6;
  const SLOT_COUNT = 3;
  const SLOT_NAMES = ['存档一', '存档二', '存档三'];
  const SLOT_SHORT = ['一', '二', '三'];
  const RUN_STAT_KEYS = [
    'baseAtk', 'atkMul', 'baseRate', 'rateMul', 'baseSpeed', 'speedMul', 'maxHp', 'hp',
    'shieldMax', 'shield', 'dmgReduce', 'dmgTaken', 'crit', 'critMul', 'pierce', 'multishot',
    'pickup', 'xpMul', 'killHeal', 'dashCdMul', 'slowStrength', 'slowDur', 'burn',
    'explodeOnKill', 'orbs', 'bounce', 'giant', 'execute', 'echo', 'thorns',
    'regen', 'shardMul', 'bossDmg', 'dmgAmp', 'revive',
    'level', 'xp', 'xpNext', 'pendingLevels',
  ];
  let saveOpen = false;
  let pendingClearSlot = -1, clearConfirmTimer = 0;
  let restoringRun = false;

  function defaultCounters() {
    const charClears = {};
    for (const ch of CHARACTERS) charClears[ch.id] = 0;
    return { kills: 0, giantKills: 0, bigHit: 0, revives: 0, lowHpBoss: 0, maxLevel: 0, charClears };
  }
  function defaultSave() {
    return {
      v: SAVE_VERSION, stageTotal: STAGES_PER_CHAPTER, shards: 0, runs: 0, wins: 0, fullWins: 0,
      chapterBest: [0, 0, 0, 0], chapterUnlocked: [true, false, false, false],
      unlocked: { frost: false, gear: false, storm: false, blaze: false },
      gacha: {}, gachaPulls: 0,
      talents: { vit: 0, atk: 0, agi: 0, for: 0 },
      ach: {}, counters: defaultCounters(),
      guideMode: '', tutorialDone: false,
      muted: false, lastChar: 'ember', lastChapter: 0,
    };
  }
  function toNum(v, def, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    if (lo !== undefined && n < lo) return lo;
    if (hi !== undefined && n > hi) return hi;
    return n;
  }
  function normalizeMeta(d) {
    const s = defaultSave();
    if (!d || typeof d !== 'object') return s;
    s.shards = Math.max(0, Math.floor(Number(d.shards) || 0));
    s.runs = Math.max(0, Math.floor(Number(d.runs) || 0));
    s.wins = Math.max(0, Math.floor(Number(d.wins) || 0));
    s.fullWins = Math.max(0, Math.floor(Number(d.fullWins) || 0));
    s.gachaPulls = Math.max(0, Math.floor(Number(d.gachaPulls) || 0));
    s.muted = !!d.muted;
    const prevTotal = Math.max(1, Math.floor(Number(d.stageTotal) || 10));
    if (Array.isArray(d.chapterBest)) {
      for (let c = 0; c < 4; c++) {
        let best = clamp(Math.floor(Number(d.chapterBest[c]) || 0), 0, prevTotal);
        // 旧 10 关制存档：10/10 视为已通关该大级（迁移为 20/20），未通关进度保留原关数
        if (prevTotal !== STAGES_PER_CHAPTER && best >= prevTotal) best = STAGES_PER_CHAPTER;
        s.chapterBest[c] = clamp(best, 0, STAGES_PER_CHAPTER);
      }
    }
    s.stageTotal = STAGES_PER_CHAPTER;
    if (Array.isArray(d.chapterUnlocked)) {
      s.chapterUnlocked[0] = true;
      for (let c = 1; c < 4; c++) s.chapterUnlocked[c] = !!d.chapterUnlocked[c];
    } else {
      // 旧版存档迁移：bestStage 为曾经抵达的境地序号（1~4）
      const legacy = Math.max(0, Math.min(4, Math.floor(Number(d.bestStage) || 0)));
      for (let c = 1; c < 4; c++) s.chapterUnlocked[c] = legacy >= c + 1;
    }
    for (let c = 1; c < 4; c++) if (s.chapterBest[c - 1] >= STAGES_PER_CHAPTER) s.chapterUnlocked[c] = true;
    if (d.unlocked) for (const ch of CHARACTERS) if (d.unlocked[ch.id]) s.unlocked[ch.id] = true;
    for (const ch of CHARACTERS) if (ch.unlockChapter !== undefined && s.chapterBest[ch.unlockChapter] >= STAGES_PER_CHAPTER) s.unlocked[ch.id] = true;
    if (d.gacha && typeof d.gacha === 'object') {
      for (const u of UPGRADES) s.gacha[u.id] = clamp(Math.floor(Number(d.gacha[u.id]) || 0), 0, u.max);
    }
    if (d.talents) for (const t of TALENTS) s.talents[t.id] = clamp(Math.floor(Number(d.talents[t.id]) || 0), 0, t.costs.length);
    if (CHARACTERS.some(c => c.id === d.lastChar)) s.lastChar = d.lastChar;
    s.lastChapter = clamp(Math.floor(Number(d.lastChapter) || 0), 0, 3);
    if (!s.chapterUnlocked[s.lastChapter] && !(s.chapterBest[s.lastChapter - 1] >= STAGES_PER_CHAPTER)) s.lastChapter = 0;
    // 成就与累计统计（旧存档自动补默认值，首次载入时会补发已满足条件的历史成就）
    s.ach = {};
    if (d.ach && typeof d.ach === 'object') {
      for (const a of ACHIEVEMENTS) {
        const ts = Number(d.ach[a.id]);
        if (d.ach[a.id] && Number.isFinite(ts)) s.ach[a.id] = Math.max(1, Math.min(4e12, Math.floor(ts)));
      }
    }
    s.counters = defaultCounters();
    const dc = d.counters && typeof d.counters === 'object' ? d.counters : null;
    if (dc) {
      s.counters.kills = Math.floor(toNum(dc.kills, 0, 0, 1e9));
      s.counters.giantKills = Math.floor(toNum(dc.giantKills, 0, 0, 1e9));
      s.counters.bigHit = toNum(dc.bigHit, 0, 0, 1e9);
      s.counters.revives = Math.floor(toNum(dc.revives, 0, 0, 1e6));
      s.counters.lowHpBoss = Math.floor(toNum(dc.lowHpBoss, 0, 0, 1e6));
      s.counters.maxLevel = Math.floor(toNum(dc.maxLevel, 0, 0, 999));
      for (const ch of CHARACTERS) {
        s.counters.charClears[ch.id] = Math.floor(toNum(dc.charClears && dc.charClears[ch.id], 0, 0, 1e6));
      }
    }
    // 新手 / 老手选择与教程完成状态：有冒险记录的老存档自动视为老手，不再弹选择窗
    s.tutorialDone = !!d.tutorialDone;
    if (d.guideMode === 'newbie' || d.guideMode === 'veteran') s.guideMode = d.guideMode;
    else s.guideMode = (s.runs > 0 || s.wins > 0 || s.chapterBest.some(v => v > 0)) ? 'veteran' : '';
    s.v = SAVE_VERSION;
    return s;
  }

  /* —— 局内快照：只保存玩家构筑与进度关键值，不保存整场弹幕 —— */
  function sanitizeRun(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!CHARACTERS.some(c => c.id === raw.char)) return null;
    const cRaw = Number(raw.chapter), nRaw = Number(raw.stageNo);
    if (!Number.isFinite(cRaw) || !Number.isFinite(nRaw)) return null;
    const chapter = clamp(Math.floor(cRaw), 0, BIOMES.length - 1);
    let stageNo = clamp(Math.floor(nRaw), 0, STAGES_PER_CHAPTER - 1);
    const rawSpc = Number(raw.spc);
    if (!Number.isFinite(rawSpc) || rawSpc !== STAGES_PER_CHAPTER) {
      // 旧十关制局内快照：旧第 9 关(索引 8)精英 → 新第 10 关(索引 9)；旧第 10 关(索引 9)首领 → 新第 20 关(索引 19)
      if (stageNo === 8) stageNo = 9;
      else if (stageNo === 9) stageNo = STAGES_PER_CHAPTER - 1;
    }
    const src = raw.player && typeof raw.player === 'object' ? raw.player : {};
    const gsrc = raw.game && typeof raw.game === 'object' ? raw.game : {};
    const player = { upgrades: {}, gachaInit: {} };
    for (const u of UPGRADES) {
      const n = Math.floor(toNum(src.upgrades && src.upgrades[u.id], 0, 0, u.max));
      if (n > 0) player.upgrades[u.id] = n;
    }
    for (const u of UPGRADES) {
      const n = Math.min(Math.floor(toNum(src.gachaInit && src.gachaInit[u.id], 0, 0, u.max)), player.upgrades[u.id] || 0);
      if (n > 0) player.gachaInit[u.id] = n;
    }
    for (const k of RUN_STAT_KEYS) {
      if (src[k] === undefined) continue;
      if (typeof src[k] === 'boolean') player[k] = !!src[k];
      else { const n = Number(src[k]); if (Number.isFinite(n)) player[k] = n; }
    }
    if (player.pendingLevels !== undefined) player.pendingLevels = Math.floor(toNum(player.pendingLevels, 0, 0, 10));
    const spec = getStageSpec(chapter, stageNo);
    const gs = gsrc.stats && typeof gsrc.stats === 'object' ? gsrc.stats : {};
    const g = {
      seed: Math.floor(toNum(gsrc.seed, 0, 0, 2147483647)),
      runTime: toNum(gsrc.runTime, 0, 0, 1e7),
      stageTime: toNum(gsrc.stageTime, 0, 0, 1e5),
      kills: Math.floor(toNum(gsrc.kills, 0, 0, 1e6)),
      shards: Math.floor(toNum(gsrc.shards, 0, 0, 1e7)),
      damageDealt: toNum(gsrc.damageDealt, 0, 0, 1e12),
      shotsFired: Math.floor(toNum(gsrc.shotsFired, 0, 0, 1e9)),
      shotsHit: Math.floor(toNum(gsrc.shotsHit, 0, 0, 1e9)),
      cleared: !!gsrc.cleared,
      portalT: toNum(gsrc.portalT, 0, 0, 99),
      hpLost: !!gsrc.hpLost, stageHpLost: !!gsrc.stageHpLost,
      dashUsed: Math.floor(toNum(gsrc.dashUsed, 0, 0, 1e6)),
      runPicks: Math.floor(toNum(gsrc.runPicks, 0, 0, 1e6)),
      boss: null,
      stats: {
        damageTaken: toNum(gs.damageTaken, 0, 0, 1e12),
        elites: Math.floor(toNum(gs.elites, 0, 0, 1e6)),
        bosses: Math.floor(toNum(gs.bosses, 0, 0, 1e6)),
        chests: Math.floor(toNum(gs.chests, 0, 0, 1e6)),
      },
    };
    if (spec.type !== 'wave' && gsrc.boss && typeof gsrc.boss === 'object') {
      g.boss = {
        hp: toNum(gsrc.boss.hp, 1, 1, 1e9),
        enraged: !!gsrc.boss.enraged,
        spawnT: toNum(gsrc.boss.spawnT, 0, 0, 2),
        atkTimer: toNum(gsrc.boss.atkTimer, 1, 0.2, 8),
        patternIdx: Math.floor(toNum(gsrc.boss.patternIdx, 0, 0, 999)),
      };
    }
    return { v: 1, spc: STAGES_PER_CHAPTER, savedAt: toNum(raw.savedAt, 0, 0, 4e12), char: raw.char, chapter, stageNo, player, game: g };
  }

  function loadStore() {
    const fresh = () => ({
      v: SAVE_VERSION, active: 0,
      slots: Array.from({ length: SLOT_COUNT }, () => ({ meta: defaultSave(), runs: [null, null, null, null] })),
    });
    try {
      const raw = localStorage.getItem(SLOTS_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && Array.isArray(d.slots)) {
          const st = fresh();
          st.active = Math.floor(toNum(d.active, 0, 0, SLOT_COUNT - 1));
          for (let i = 0; i < SLOT_COUNT; i++) {
            const s = d.slots[i];
            if (!s || typeof s !== 'object') continue;
            st.slots[i].meta = normalizeMeta(s.meta);
            const runs = [null, null, null, null];
            if (Array.isArray(s.runs)) {
              for (const rawRun of s.runs) {
                const r = sanitizeRun(rawRun);
                if (r) runs[r.chapter] = r;
              }
            } else if (s.run) {
              const r = sanitizeRun(s.run);
              if (r) runs[r.chapter] = r;
            }
            st.slots[i].runs = runs.map((r, ci) => (r && chapterUnlockedIn(st.slots[i].meta, ci)) ? r : null);
          }
          return st;
        }
      }
    } catch (e) { /* 多槽存档损坏时回退到旧档迁移 */ }
    const st = fresh();
    try {
      const legacy = localStorage.getItem(SAVE_KEY);
      if (legacy) {
        const meta = normalizeMeta(JSON.parse(legacy));
        st.slots[0].meta = meta;
      }
    } catch (e) { /* 忽略损坏的旧存档 */ }
    return st;
  }

  const slotStore = loadStore();
  let save = slotStore.slots[slotStore.active].meta;
  audio.muted = !!save.muted;

  function writeStore() {
    try {
      slotStore.slots[slotStore.active].meta = save;
      localStorage.setItem(SLOTS_KEY, JSON.stringify(slotStore));
      localStorage.setItem(SAVE_KEY, JSON.stringify(save)); // 兼容旧版读取
    } catch (e) { /* ignore */ }
  }
  // 首次加载 / 旧档迁移后立即落盘，保证多槽位存档键一定存在
  writeStore();
  function saveGame() { writeStore(); }
  function latestRun(slotIdx) {
    const sl = slotStore.slots[slotIdx === undefined ? slotStore.active : slotIdx];
    if (!sl || !sl.runs) return null;
    let best = null;
    for (const r of sl.runs) if (r && (!best || (r.savedAt || 0) > (best.savedAt || 0))) best = r;
    return best;
  }
  function runForChapter(ci) {
    const sl = slotStore.slots[slotStore.active];
    return sl && sl.runs ? (sl.runs[ci] || null) : null;
  }
  function clearRunSnapshot(chapterIdx) {
    const sl = slotStore.slots[slotStore.active];
    const ci = chapterIdx === undefined ? stage : chapterIdx;
    if (sl && sl.runs[ci]) { sl.runs[ci] = null; writeStore(); }
  }
  function buildRunSnapshot() {
    const p = player, spec = game.stageSpec || getStageSpec(stage, stageNo);
    const pl = { upgrades: {}, gachaInit: {} };
    for (const u of UPGRADES) {
      if (p.upgrades[u.id]) pl.upgrades[u.id] = p.upgrades[u.id];
      if (p.gachaInit && p.gachaInit[u.id]) pl.gachaInit[u.id] = p.gachaInit[u.id];
    }
    for (const k of RUN_STAT_KEYS) pl[k] = p[k];
    const cleared = !!(game.stageCleared || game.bossDefeated);
    let boss = null;
    if (!cleared && spec.type !== 'wave' && game.boss && !game.boss.dead) {
      const b = game.boss;
      boss = { hp: b.hp, enraged: !!b.enraged, spawnT: b.spawnT, atkTimer: b.atkTimer, patternIdx: b.patternIdx };
    }
    return {
      v: 1, spc: STAGES_PER_CHAPTER, savedAt: Date.now(), char: p.char.id, chapter: stage, stageNo,
      player: pl,
      game: {
        seed: game.seed, runTime: game.runTime, stageTime: game.stageTime,
        kills: game.kills, shards: game.shards, damageDealt: game.damageDealt,
        shotsFired: game.shotsFired, shotsHit: game.shotsHit,
        stats: { damageTaken: game.stats.damageTaken, elites: game.stats.elites, bosses: game.stats.bosses, chests: game.stats.chests },
        cleared, portalT: game.portal ? game.portal.t : 0,
        hpLost: !!game.hpLost, stageHpLost: !!game.stageHpLost,
        dashUsed: game.dashUsed || 0, runPicks: game.runPicks || 0,
        boss,
      },
    };
  }
  function saveRunSnapshot() {
    if (restoringRun || !game || !player || player.dead) return false;
    if (inTutorial()) return false; // 新手教程不写入局内存档
    if (state !== 'intro' && state !== 'fight' && state !== 'paused' && state !== 'choosing') return false;
    const snap = buildRunSnapshot();
    const sl = slotStore.slots[slotStore.active];
    sl.meta = save; // 同步累计统计与成就到槽位元数据
    sl.runs[stage] = snap;
    try {
      localStorage.setItem(SLOTS_KEY, JSON.stringify(slotStore));
    } catch (e) { return false; }
    return true;
  }
  function chapterUnlockedIn(meta, ci) {
    return ci === 0 || !!meta.chapterUnlocked[ci] || ((meta.chapterBest[ci - 1] || 0) >= STAGES_PER_CHAPTER);
  }
  function isChapterUnlocked(ci) {
    return chapterUnlockedIn(save, ci);
  }
  function isCharUnlocked(ch) {
    if (!ch.cost) return true;
    if (save.unlocked[ch.id]) return true;
    if (ch.unlockChapter !== undefined && (save.chapterBest[ch.unlockChapter] || 0) >= STAGES_PER_CHAPTER) return true;
    return false;
  }

  /* ============================================================
   *  运行状态
   * ============================================================ */
  let state = 'menu';            // menu | intro | fight | choosing | paused | dead | ending | end
  let stage = 0;                 // 当前大级（0~3）
  let stageNo = 0;               // 当前大级内的小关（0~9）
  let selectedChar = CHARACTERS.some(c => c.id === save.lastChar) ? save.lastChar : 'ember';
  let selectedChapter = isChapterUnlocked(save.lastChapter) ? save.lastChapter : 0;
  let charPage = Math.max(0, Math.floor(CHARACTERS.findIndex(c => c.id === selectedChar) / 3));
  let player = null;
  let game = null;
  let menu = null;
  let currentCards = null;
  let guideOpen = false;
  let gachaOpen = false;
  let wishOpen = false, wishTimer = 0;
  let gachaResult = null;
  let clock = 0;
  let lastTime = 0;
  let nextId = 1;
  let bannerTimer = 0, toastTimer = 0, hintTimer = 0;
  let pendingStageToast = '';
  let pendingPickToast = '';
  let runSaveT = 4;
  let uiScale = 1;
  let achOpen = false, achFilter = 'all';
  let recentAch = [];
  let achToastQueue = [], achToastTimer = 0, achToastBusy = false;
  let tutorial = null;        // 新手教程状态（null / { active:false } 表示不在教程中）
  let newbieOpen = false;     // 「我是新手 / 我是老手」选择弹窗
  const keys = {};
  const mouse = { x: 240, y: 140, down: false };
  let vignetteDark = null, vignetteRed = null;

  /* ============================================================
   *  舞台缩放 & 输入
   * ============================================================ */
  function resizeStage() {
    const s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    uiScale = Math.max(0.2, s);
    stageEl.style.transform = 'scale(' + uiScale + ')';
  }
  window.addEventListener('resize', resizeStage);

  function clearKeys() { for (const k in keys) delete keys[k]; }

  function ensureAudio() {
    audio.setMuted(!!save.muted);
    audio.resume();
    if (state === 'menu' && !audio.timer && audio.ctx) audio.playMusic('menu');
  }
  document.addEventListener('pointerdown', ensureAudio, { passive: true });

  function toggleMute() {
    save.muted = !save.muted;
    if (!save.muted) audio.resume();
    audio.setMuted(save.muted);
    if (!save.muted && state === 'menu' && audio.ctx && !audio.timer) audio.playMusic('menu');
    saveGame();
    refreshTitle();
    $('btn-mute').textContent = save.muted ? '×' : '♪';
    showToast(save.muted ? '音效已静音' : '音效已开启');
    if (!save.muted) audio.sfx('ui');
  }

  function showToast(text, dur) {
    const t = $('toast');
    t.textContent = text;
    t.classList.remove('hidden');
    t.style.animation = 'none';
    void t.offsetWidth;
    t.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), dur || 1800);
  }

  function showBanner(sub, main, cls, dur) {
    const b = $('stage-banner');
    b.className = cls || '';
    b.querySelector('.banner-sub').textContent = sub || '';
    b.querySelector('.banner-main').textContent = main || '';
    b.classList.remove('hidden');
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => b.classList.add('hidden'), dur || 1750);
  }

  /* ============================================================
   *  背景 / 障碍物生成
   * ============================================================ */
  function buildBackground(stageIdx, seed) {
    const bio = BIOMES[stageIdx];
    const r = mulberry32((seed || 1) * 31 + stageIdx * 977 + 13);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = bio.border; g.fillRect(0, 0, W, H);

    // —— 活动区域地面 ——
    g.save();
    g.beginPath(); g.rect(A.x, A.y, A.w, A.h); g.clip();
    g.fillStyle = bio.bgBase; g.fillRect(A.x, A.y, A.w, A.h);

    // 大块色斑（2px 抖动像素块）
    for (let i = 0; i < 22; i++) {
      const cx = A.x + r() * A.w, cy = A.y + r() * A.h, R = 12 + r() * 32;
      g.fillStyle = r() < 0.55 ? bio.bgPatch : bio.bgDetail;
      g.globalAlpha = 0.42 + r() * 0.3;
      for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
        const d = (dx * dx + dy * dy) / (R * R);
        if (d <= 1 && r() < 0.84 - d * 0.35) g.fillRect(Math.round(cx + dx), Math.round(cy + dy), 2, 2);
      }
    }
    g.globalAlpha = 1;

    // 中心空地（圆形浅色区域，提示星门位置）
    const ccx = A.x + A.w / 2, ccy = A.y + A.h / 2;
    g.globalAlpha = 0.2; g.fillStyle = bio.bgLight;
    for (let dy = -46; dy <= 46; dy += 2) for (let dx = -46; dx <= 46; dx += 2) {
      if (dx * dx + dy * dy < 46 * 46 && r() < 0.72) g.fillRect(Math.round(ccx + dx), Math.round(ccy + dy), 2, 2);
    }
    g.globalAlpha = 1;

    // 细碎地面纹理
    for (let gy = A.y + 2; gy < A.y + A.h - 3; gy += 6) {
      for (let gx = A.x + 2; gx < A.x + A.w - 3; gx += 6) {
        if (r() < 0.46) {
          const px = Math.floor(gx + r() * 5), py = Math.floor(gy + r() * 5);
          g.fillStyle = r() < 0.28 ? bio.bgLight : (r() < 0.55 ? bio.bgDetail : bio.bgPatch);
          g.globalAlpha = 0.5 + r() * 0.35;
          if (bio.ambient === 'leaf') {
            g.fillRect(px, py, 1, 2); if (r() < 0.5) g.fillRect(px + 1, py + 1, 1, 1);
          } else if (bio.ambient === 'snow') {
            g.fillRect(px, py, r() < 0.5 ? 3 : 2, 1); if (r() < 0.3) g.fillRect(px, py + 1, 1, 1);
          } else if (bio.ambient === 'ember') {
            g.fillRect(px, py, r() < 0.4 ? 2 : 1, 1); if (r() < 0.35) g.fillRect(px, py - 1, 1, 1);
          } else {
            g.fillRect(px, py, 2, 2);
          }
        }
      }
    }
    g.globalAlpha = 1;

    // —— 生态装饰 ——
    if (bio.ambient === 'leaf') {
      for (let i = 0; i < 56; i++) {
        const x = Math.round(A.x + 8 + r() * (A.w - 16)), y = Math.round(A.y + 8 + r() * (A.h - 16));
        const t = r();
        if (t < 0.45) { // 小花
          const col = pick(['#ffe27a', '#ff8a9c', '#f4f0ff', '#ffb347']);
          g.fillStyle = '#2f7d4f'; g.fillRect(x, y + 1, 1, 2);
          g.fillStyle = col; g.fillRect(x - 1, y, 1, 1); g.fillRect(x + 1, y, 1, 1); g.fillRect(x, y - 1, 1, 1); g.fillRect(x, y + 1, 1, 1);
          g.fillStyle = '#ffcf4a'; g.fillRect(x, y, 1, 1);
        } else if (t < 0.8) { // 草簇
          g.fillStyle = '#3f8f5a';
          g.fillRect(x, y, 1, 2); g.fillRect(x + 2, y + 1, 1, 2); g.fillRect(x + 4, y - 1, 1, 3);
          g.fillStyle = '#6fc47a'; g.fillRect(x + 2, y, 1, 1); g.fillRect(x + 4, y - 2, 1, 1);
        } else { // 小蘑菇
          g.fillStyle = '#e9d5b0'; g.fillRect(x, y + 1, 1, 2);
          g.fillStyle = '#e2574c'; g.fillRect(x - 1, y, 3, 1); g.fillStyle = '#ffe6c4'; g.fillRect(x, y, 1, 1);
        }
      }
      // 林间浅水洼：深色水面 + 一两点亮斑反光
      for (let i = 0; i < 3; i++) {
        const x = Math.round(A.x + 34 + r() * (A.w - 68)), y = Math.round(A.y + 34 + r() * (A.h - 68));
        if (dist(x, y, ccx, ccy) < 56) continue;
        const rx = 12 + r() * 9, ry = 4 + r() * 2.5;
        for (let dy = -Math.round(ry); dy <= Math.round(ry); dy++) {
          const w = Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))) * rx;
          if (w < 1) continue;
          g.fillStyle = '#14332f'; g.globalAlpha = 0.6;
          g.fillRect(Math.round(x - w), Math.round(y + dy), Math.round(w * 2), 1);
        }
        g.fillStyle = '#5fd0c0'; g.globalAlpha = 0.34;
        g.fillRect(Math.round(x - rx * 0.5), Math.round(y - 1), Math.round(rx * 0.7), 1);
        g.fillStyle = '#d8fbff'; g.globalAlpha = 0.6;
        g.fillRect(Math.round(x + rx * 0.15), Math.round(y + 1), 2, 1);
        g.fillRect(Math.round(x - rx * 0.35), Math.round(y), 1, 1);
        g.globalAlpha = 1;
      }
      // 发光苔菇 & 萤石碎屑：给林地加一点冷色亮点
      for (let i = 0; i < 12; i++) {
        const x = Math.round(A.x + 12 + r() * (A.w - 24)), y = Math.round(A.y + 12 + r() * (A.h - 24));
        if (r() < 0.6) {
          g.fillStyle = '#dfeec4'; g.fillRect(x, y + 1, 1, 2);
          g.fillStyle = '#9fe8ff'; g.fillRect(x - 1, y, 3, 1);
          g.fillStyle = '#ffffff'; g.fillRect(x, y, 1, 1);
        } else {
          g.fillStyle = '#8ff0d0'; g.globalAlpha = 0.55; g.fillRect(x, y, 1, 1);
          g.fillStyle = '#eafff6'; g.fillRect(x, y, 1, 1); g.globalAlpha = 1;
        }
      }
    } else if (bio.ambient === 'snow') {
      for (let i = 0; i < 46; i++) {
        const x = Math.round(A.x + 8 + r() * (A.w - 16)), y = Math.round(A.y + 8 + r() * (A.h - 16));
        if (r() < 0.55) { // 雪堆
          const len = 3 + Math.floor(r() * 4);
          g.fillStyle = '#cfe6fa'; g.globalAlpha = 0.35 + r() * 0.25; g.fillRect(x, y, len, 1); g.fillRect(x + 1, y - 1, len - 2, 1);
        } else if (r() < 0.8) { // 冰晶反光
          g.fillStyle = '#bff4ff'; g.globalAlpha = 0.5 + r() * 0.35; g.fillRect(x, y, 1, 1); g.fillRect(x - 2, y, 1, 1); g.fillRect(x + 2, y, 1, 1); g.fillRect(x, y - 2, 1, 1); g.fillRect(x, y + 2, 1, 1);
        } else { // 小冰芽
          g.fillStyle = '#6fb4e0'; g.globalAlpha = 0.7; g.fillRect(x, y + 1, 1, 2); g.fillStyle = '#bff4ff'; g.fillRect(x, y, 1, 1); g.fillRect(x + 1, y - 1, 1, 2);
        }
        g.globalAlpha = 1;
      }
      // 冻结的冰湖面：浅蓝冰面 + 白色裂纹与高光
      for (let i = 0; i < 3; i++) {
        const x = Math.round(A.x + 36 + r() * (A.w - 72)), y = Math.round(A.y + 36 + r() * (A.h - 72));
        if (dist(x, y, ccx, ccy) < 56) continue;
        const rx = 13 + r() * 10, ry = 5 + r() * 3;
        for (let dy = -Math.round(ry); dy <= Math.round(ry); dy++) {
          const w = Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))) * rx;
          if (w < 1) continue;
          g.fillStyle = '#3b6f9e'; g.globalAlpha = 0.5;
          g.fillRect(Math.round(x - w), Math.round(y + dy), Math.round(w * 2), 1);
        }
        g.fillStyle = '#cfefff'; g.globalAlpha = 0.42;
        g.fillRect(Math.round(x - rx * 0.55), Math.round(y - 1), Math.round(rx * 0.8), 1);
        g.fillStyle = '#ffffff'; g.globalAlpha = 0.55;
        g.fillRect(Math.round(x - rx * 0.2), Math.round(y + 1), 3, 1);
        g.fillRect(Math.round(x + rx * 0.3), Math.round(y - 1), 2, 1);
        g.globalAlpha = 1;
      }
      // 雪丘与冰晶碎粒
      for (let i = 0; i < 14; i++) {
        const x = Math.round(A.x + 12 + r() * (A.w - 24)), y = Math.round(A.y + 12 + r() * (A.h - 24));
        if (r() < 0.55) {
          const w = 4 + Math.floor(r() * 4);
          g.fillStyle = '#9fc4e6'; g.globalAlpha = 0.3; g.fillRect(x, y, w, 1); g.fillRect(x + 1, y - 1, w - 2, 1); g.fillRect(x + 2, y - 2, w - 4, 1);
          g.fillStyle = '#ffffff'; g.globalAlpha = 0.5; g.fillRect(x + 2, y - 3, Math.max(1, w - 4), 1);
        } else {
          g.fillStyle = '#d6f6ff'; g.globalAlpha = 0.5 + r() * 0.3;
          g.fillRect(x, y, 2, 1); g.fillRect(x, y - 1, 1, 1);
        }
        g.globalAlpha = 1;
      }
    } else if (bio.ambient === 'ember') {
      for (let i = 0; i < 40; i++) {
        let x = Math.round(A.x + 10 + r() * (A.w - 20)), y = Math.round(A.y + 10 + r() * (A.h - 20));
        if (r() < 0.6) { // 发光裂纹
          const segs = 2 + Math.floor(r() * 3);
          g.fillStyle = '#ff7a2f'; g.globalAlpha = 0.5 + r() * 0.25;
          let px = x, py = y;
          for (let s = 0; s < segs; s++) { const nx = px + (r() < 0.5 ? 2 : 3), ny = py + (r() < 0.5 ? -1 : 1); g.fillRect(px, py, 2, 1); g.fillRect((px + nx) >> 1, (py + ny) >> 1, 2, 1); px = nx; py = ny; }
          g.fillStyle = '#ffd45a'; g.globalAlpha = 0.75; g.fillRect(x, y, 1, 1); g.fillRect(x + 2, y + 1, 1, 1);
        } else { // 火山灰斑
          g.fillStyle = '#2a1519'; g.globalAlpha = 0.55; g.fillRect(x, y, 2, 2); g.fillRect(x + 2, y + 1, 1, 1); g.fillRect(x - 1, y + 2, 2, 1);
        }
        g.globalAlpha = 1;
      }
      // 熔岩浅坑：焦黑坑沿 + 橙红岩浆芯
      for (let i = 0; i < 3; i++) {
        const x = Math.round(A.x + 36 + r() * (A.w - 72)), y = Math.round(A.y + 36 + r() * (A.h - 72));
        if (dist(x, y, ccx, ccy) < 56) continue;
        const rx = 11 + r() * 8, ry = 4 + r() * 2.5;
        for (let dy = -Math.round(ry) - 1; dy <= Math.round(ry) + 1; dy++) {
          const w = Math.sqrt(Math.max(0, 1 - (dy * dy) / ((ry + 1) * (ry + 1)))) * (rx + 1.5);
          if (w < 1) continue;
          g.fillStyle = '#1c0d10'; g.globalAlpha = 0.75;
          g.fillRect(Math.round(x - w), Math.round(y + dy), Math.round(w * 2), 1);
        }
        for (let dy = -Math.round(ry); dy <= Math.round(ry); dy++) {
          const w = Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))) * rx * 0.72;
          if (w < 1) continue;
          g.fillStyle = dy < 0 ? '#ff7a2f' : '#c9421c'; g.globalAlpha = 0.85;
          g.fillRect(Math.round(x - w), Math.round(y + dy), Math.round(w * 2), 1);
        }
        g.fillStyle = '#ffe27a'; g.globalAlpha = 0.9;
        g.fillRect(Math.round(x - rx * 0.3), Math.round(y - 1), Math.round(rx * 0.5), 1);
        g.globalAlpha = 0.4; g.fillStyle = '#ffb347';
        g.fillRect(Math.round(x - rx * 0.6), Math.round(y - 2), 2, 1); g.fillRect(Math.round(x + rx * 0.3), Math.round(y + 1), 1, 1);
        g.globalAlpha = 1;
      }
      // 飞溅的余烬碎粒
      for (let i = 0; i < 12; i++) {
        const x = Math.round(A.x + 12 + r() * (A.w - 24)), y = Math.round(A.y + 12 + r() * (A.h - 24));
        g.fillStyle = r() < 0.5 ? '#ffb03d' : '#ff5a2a'; g.globalAlpha = 0.35 + r() * 0.35;
        g.fillRect(x, y, r() < 0.4 ? 2 : 1, 1);
        g.globalAlpha = 1;
      }
    } else {
      for (let i = 0; i < 42; i++) {
        const x = Math.round(A.x + 12 + r() * (A.w - 30)), y = Math.round(A.y + 12 + r() * (A.h - 28));
        if (r() < 0.62) { // 虚空符文
          g.fillStyle = r() < 0.5 ? '#d18bff' : '#7fe6ff'; g.globalAlpha = 0.32 + r() * 0.25;
          const glyph = [
            [[0, 0], [2, 0], [1, 1], [1, 2], [0, 3], [2, 3]],
            [[0, 0], [0, 3], [1, 1], [2, 1], [2, 3]],
            [[1, 0], [0, 1], [2, 1], [1, 2], [0, 3], [2, 3]],
            [[0, 0], [2, 0], [2, 2], [0, 2], [1, 3]],
          ][Math.floor(r() * 4)];
          glyph.forEach(([gx, gy]) => g.fillRect(x + gx, y + gy, 1, 1));
        } else { // 暗色涡纹
          g.fillStyle = '#120c27'; g.globalAlpha = 0.55;
          g.fillRect(x, y, 8, 1); g.fillRect(x + 1, y + 1, 5, 1); g.fillRect(x + 2, y + 2, 3, 1); g.fillRect(x + 3, y + 3, 1, 1);
        }
        g.globalAlpha = 1;
      }
      // 虚空晶簇与星尘
      for (let i = 0; i < 9; i++) {
        const x = Math.round(A.x + 16 + r() * (A.w - 32)), y = Math.round(A.y + 16 + r() * (A.h - 32));
        if (r() < 0.5) {
          const h = 3 + Math.floor(r() * 4), col = r() < 0.5 ? '#7fe6ff' : '#d18bff';
          g.fillStyle = '#120c27'; g.globalAlpha = 0.65; g.fillRect(x - 1, y - h + 1, 5, h + 1);
          g.fillStyle = col; g.globalAlpha = 0.6; g.fillRect(x + 1, y - h, 1, h); g.fillRect(x, y - Math.ceil(h / 2), 3, 1);
          g.fillStyle = '#ffffff'; g.globalAlpha = 0.65; g.fillRect(x + 1, y - h, 1, 1);
        } else {
          g.fillStyle = '#fff2ff'; g.globalAlpha = 0.4 + r() * 0.3; g.fillRect(x, y, 1, 1);
          g.fillStyle = '#d18bff'; g.globalAlpha = 0.3; g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3);
        }
        g.globalAlpha = 1;
      }
    }
    g.restore();

    // —— 中心星纹地刻：断续星环 + 四向菱标（暗刻阴影 + 高光两层，刻在花草之上更清晰） ——
    g.save();
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass === 0 ? 'rgba(6,12,10,.6)' : '#ffe9a8';
      const oy = pass === 0 ? 1 : 0;
      for (let k = 0; k < 56; k++) {
        if (k % 7 === 1 || k % 7 === 4) continue; // 留出断口，呈古老刻痕感
        const a = k / 56 * TAU;
        const rx = Math.round(ccx + Math.cos(a) * 46), ry = Math.round(ccy + Math.sin(a) * 46) + oy;
        g.globalAlpha = pass === 0 ? 0.55 : (k % 7 === 0 ? 0.58 : 0.36);
        g.fillRect(rx, ry, 2, 1);
        if (pass === 1 && k % 7 === 0) g.fillRect(rx + 1, ry - 1, 1, 1);
      }
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * TAU + Math.PI / 8;
        const rx = Math.round(ccx + Math.cos(a) * 34), ry = Math.round(ccy + Math.sin(a) * 34) + oy;
        g.globalAlpha = pass === 0 ? 0.45 : 0.4;
        g.fillRect(rx - 1, ry, 3, 1); g.fillRect(rx, ry - 1, 1, 3);
      }
      for (const [ox, oy2] of [[0, -53], [53, 0], [0, 53], [-53, 0]]) {
        const rx = Math.round(ccx + ox), ry = Math.round(ccy + oy2) + oy;
        g.globalAlpha = pass === 0 ? 0.5 : 0.55;
        g.fillRect(rx - 2, ry, 5, 1); g.fillRect(rx - 1, ry - 1, 3, 3); g.fillRect(rx, ry - 2, 1, 5);
      }
    }
    g.restore();

    // —— 地面光斑：像素抖动的柔光池，给平面地面加一点明暗层次 ——
    g.save();
    g.beginPath(); g.rect(A.x, A.y, A.w, A.h); g.clip();
    g.globalCompositeOperation = 'lighter';
    {
      const poolRgb = bio.ambient === 'leaf' ? '214,255,150' : bio.ambient === 'snow' ? '170,226,255' : bio.ambient === 'ember' ? '255,148,70' : '186,128,255';
      const lr = mulberry32((seed || 1) * 7 + stageIdx * 131 + 3);
      for (let i = 0; i < 4; i++) {
        const px = A.x + 46 + lr() * (A.w - 92), py = A.y + 34 + lr() * (A.h - 68);
        const R = 32 + lr() * 28;
        g.fillStyle = 'rgb(' + poolRgb + ')';
        for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
          const dd = (dx * dx + dy * dy) / (R * R);
          if (dd >= 1) continue;
          const fall = Math.pow(1 - dd, 1.5) * 0.11;
          if (lr() < fall * 13) { g.globalAlpha = fall; g.fillRect(Math.round(px + dx), Math.round(py + dy), 2, 2); }
        }
      }
    }
    g.restore();

    // —— 场地内缘暗影：让活动区像一块下凹的林间空地 ——
    g.save();
    g.beginPath(); g.rect(A.x, A.y, A.w, A.h); g.clip();
    let edge = g.createLinearGradient(0, A.y, 0, A.y + 22);
    edge.addColorStop(0, 'rgba(0,0,0,.3)'); edge.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = edge; g.fillRect(A.x, A.y, A.w, 22);
    edge = g.createLinearGradient(0, A.y + A.h - 16, 0, A.y + A.h);
    edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,.28)');
    g.fillStyle = edge; g.fillRect(A.x, A.y + A.h - 16, A.w, 16);
    edge = g.createLinearGradient(A.x, 0, A.x + 16, 0);
    edge.addColorStop(0, 'rgba(0,0,0,.28)'); edge.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = edge; g.fillRect(A.x, A.y, 16, A.h);
    edge = g.createLinearGradient(A.x + A.w - 16, 0, A.x + A.w, 0);
    edge.addColorStop(0, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,.28)');
    g.fillStyle = edge; g.fillRect(A.x + A.w - 16, A.y, 16, A.h);
    g.restore();

    // —— 边框纹理 ——
    for (let y = 0; y < H; y += 4) {
      for (let x = 0; x < W; x += 4) {
        if (x + 4 <= A.x || x >= A.x + A.w || y + 4 <= A.y || y >= A.y + A.h) {
          const v = r();
          if (v < 0.42) { g.fillStyle = bio.borderHi; g.globalAlpha = 0.55 + r() * 0.4; g.fillRect(x, y, 4, 4); }
          else if (v > 0.9) { g.fillStyle = bio.accent; g.globalAlpha = 0.16; g.fillRect(x + 1, y + 1, 2, 2); }
        }
      }
    }
    g.globalAlpha = 1;
    // 边框四角星钻镶饰
    for (const [cx, cy] of [[6, 6], [W - 7, 6], [6, H - 7], [W - 7, H - 7]]) {
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(cx - 3, cy - 3, 7, 7);
      g.fillStyle = bio.accent; g.globalAlpha = 0.5;
      g.fillRect(cx - 2, cy, 5, 1); g.fillRect(cx, cy - 2, 1, 5); g.fillRect(cx - 1, cy - 1, 3, 3);
      g.fillStyle = '#ffffff'; g.globalAlpha = 0.75; g.fillRect(cx, cy, 1, 1);
    }
    g.globalAlpha = 1;
    // 边框内描边
    g.fillStyle = 'rgba(0,0,0,.42)';
    g.fillRect(A.x - 2, A.y - 2, A.w + 4, 2); g.fillRect(A.x - 2, A.y + A.h, A.w + 4, 2);
    g.fillRect(A.x - 2, A.y, 2, A.h); g.fillRect(A.x + A.w, A.y, 2, A.h);
    g.fillStyle = 'rgba(255,255,255,.05)';
    g.fillRect(A.x, A.y, A.w, 1); g.fillRect(A.x, A.y, 1, A.h);
    return c;
  }

  /* ============================================================
   *  前景框景 & 环境光（v9 画面细节）
   * ============================================================ */
  function pixBlob(g, cx, cy, rx, ry, col, alpha) {
    g.fillStyle = col; if (alpha !== undefined) g.globalAlpha = alpha;
    for (let dy = -Math.round(ry); dy <= Math.round(ry); dy++) {
      const w = Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))) * rx;
      if (w < 1) continue;
      g.fillRect(Math.round(cx - w), Math.round(cy + dy), Math.round(w * 2), 1);
    }
  }

  const fgCache = {};
  function buildForeground(stageIdx) {
    if (fgCache[stageIdx]) return fgCache[stageIdx];
    const bio = BIOMES[stageIdx] || BIOMES[0];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const r = mulberry32(9001 + stageIdx * 733);
    const kind = bio.ambient;

    // 四角前景团块（略微探入活动区边角，形成取景框的纵深感）
    const corners = [
      [A.x - 8, A.y - 10, 1, 1], [A.x + A.w + 8, A.y - 10, -1, 1],
      [A.x - 8, A.y + A.h + 6, 1, -1], [A.x + A.w + 8, A.y + A.h + 6, -1, -1],
    ];
    if (kind === 'leaf') {
      for (const [cx, cy, sx, sy] of corners) {
        pixBlob(g, cx, cy, 24 + r() * 5, 16 + r() * 4, '#0a1d17', 0.94);
        pixBlob(g, cx + sx * 10, cy + sy * 5, 15 + r() * 5, 10 + r() * 3, '#10281e', 0.92);
        pixBlob(g, cx + sx * 16, cy + sy * 11, 9 + r() * 3, 6 + r() * 2, '#173627', 0.9);
        // 叶尖高光与浆果
        for (let i = 0; i < 8; i++) {
          const fx = cx + sx * (4 + r() * 22), fy = cy + sy * (4 + r() * 16);
          g.fillStyle = r() < 0.5 ? '#2e6b45' : '#3f8a55'; g.globalAlpha = 0.75;
          g.fillRect(Math.round(fx), Math.round(fy), 2, 1);
          if (r() < 0.4) g.fillRect(Math.round(fx) + 1, Math.round(fy) - 1, 1, 1);
        }
        for (let i = 0; i < 3; i++) {
          const fx = Math.round(cx + sx * (8 + r() * 16)), fy = Math.round(cy + sy * (5 + r() * 10));
          g.fillStyle = r() < 0.5 ? '#ffd166' : '#8ff0d0'; g.globalAlpha = 0.85;
          g.fillRect(fx, fy, 1, 1); g.globalAlpha = 0.35; g.fillRect(fx - 1, fy, 3, 1);
        }
      }
      // 顶部垂下的藤叶与底边草叶
      for (let x = 26; x < W - 26; x += 26 + Math.floor(r() * 22)) {
        if (r() < 0.45) continue;
        const len = 4 + Math.floor(r() * 7);
        g.globalAlpha = 0.9; g.fillStyle = '#0d231b';
        g.fillRect(x, 0, 1, 4 + len); g.fillRect(x + 2, 0, 1, 3 + len * 0.6);
        g.fillStyle = '#1d4a33'; g.globalAlpha = 0.85;
        g.fillRect(x - 1, 3 + len, 3, 1); g.fillRect(x + 2, 2 + len * 0.6, 2, 1);
        if (r() < 0.35) { g.fillStyle = '#ffd166'; g.globalAlpha = 0.7; g.fillRect(x, 4 + len, 1, 1); }
      }
      for (let x = 20; x < W - 20; x += 16 + Math.floor(r() * 20)) {
        if (r() < 0.5) continue;
        const h = 2 + Math.floor(r() * 4);
        g.fillStyle = '#0d231b'; g.globalAlpha = 0.9;
        g.fillRect(x, H - h, 1, h); g.fillRect(x + 2, H - h + 1, 1, h - 1);
        g.fillStyle = '#2e6b45'; g.globalAlpha = 0.6; g.fillRect(x, H - h, 1, 1);
      }
    } else if (kind === 'snow') {
      for (const [cx, cy, sx, sy] of corners) {
        pixBlob(g, cx, cy, 25 + r() * 5, 15 + r() * 4, '#091320', 0.94);
        pixBlob(g, cx + sx * 11, cy + sy * 5, 15 + r() * 4, 9 + r() * 3, '#11213a', 0.92);
        pixBlob(g, cx + sx * 17, cy + sy * 11, 9 + r() * 3, 6, '#1c3252', 0.9);
        for (let i = 0; i < 7; i++) {
          const fx = cx + sx * (4 + r() * 22), fy = cy - sy * 0 + sy * (2 + r() * 5);
          g.fillStyle = '#cfeaff'; g.globalAlpha = 0.6; g.fillRect(Math.round(fx), Math.round(fy), 2, 1);
        }
      }
      // 顶部垂冰
      for (let x = 30; x < W - 30; x += 22 + Math.floor(r() * 26)) {
        if (r() < 0.35) continue;
        const len = 4 + Math.floor(r() * 9);
        g.fillStyle = '#0a1524'; g.globalAlpha = 0.92; g.fillRect(x, 0, 3, 2 + len);
        g.fillStyle = '#9fd4f5'; g.globalAlpha = 0.75; g.fillRect(x + 1, 2, 1, len);
        g.fillStyle = '#e6f8ff'; g.globalAlpha = 0.9; g.fillRect(x + 1, 2 + len, 1, 1);
      }
      // 底边积雪
      for (let i = 0; i < 26; i++) {
        const x = Math.floor(r() * W), w = 4 + Math.floor(r() * 10);
        g.fillStyle = '#dcefff'; g.globalAlpha = 0.5 + r() * 0.3;
        g.fillRect(x, H - 2, w, 1); g.fillRect(x + 1, H - 3, Math.max(1, w - 3), 1);
      }
    } else if (kind === 'ember') {
      for (const [cx, cy, sx, sy] of corners) {
        pixBlob(g, cx, cy, 24 + r() * 5, 15 + r() * 4, '#140a0d', 0.94);
        pixBlob(g, cx + sx * 11, cy + sy * 5, 15 + r() * 4, 9 + r() * 3, '#241114', 0.93);
        pixBlob(g, cx + sx * 17, cy + sy * 11, 9 + r() * 3, 6, '#34181a', 0.9);
        // 岩块边缘的余烬裂纹
        for (let i = 0; i < 5; i++) {
          const fx = Math.round(cx + sx * (5 + r() * 16)), fy = Math.round(cy + sy * (4 + r() * 10));
          g.fillStyle = r() < 0.5 ? '#ff7a2f' : '#ffb347'; g.globalAlpha = 0.7;
          g.fillRect(fx, fy, 2, 1); g.fillRect(fx + 2, fy + 1, 1, 1);
        }
      }
      // 顶边垂下的焦岩钟乳
      for (let x = 24; x < W - 24; x += 30 + Math.floor(r() * 28)) {
        if (r() < 0.4) continue;
        const len = 4 + Math.floor(r() * 7);
        g.fillStyle = '#170c0e'; g.globalAlpha = 0.94;
        g.fillRect(x, 0, 4, len); g.fillRect(x + 1, len, 2, 2);
        g.fillStyle = '#ff7a2f'; g.globalAlpha = 0.55; g.fillRect(x + 2, len + 1, 1, 1);
      }
      // 底边零星火星
      for (let i = 0; i < 22; i++) {
        const x = Math.floor(r() * W), y = H - 1 - Math.floor(r() * 3);
        g.fillStyle = r() < 0.5 ? '#ffb347' : '#ff5a2a'; g.globalAlpha = 0.35 + r() * 0.4;
        g.fillRect(x, y, 1, 1);
      }
    } else {
      for (const [cx, cy, sx, sy] of corners) {
        pixBlob(g, cx, cy, 24 + r() * 5, 15 + r() * 4, '#080615', 0.94);
        pixBlob(g, cx + sx * 11, cy + sy * 5, 14 + r() * 4, 9 + r() * 3, '#110b26', 0.93);
        pixBlob(g, cx + sx * 16, cy + sy * 11, 9 + r() * 3, 6, '#1c1338', 0.9);
        for (let i = 0; i < 6; i++) {
          const fx = Math.round(cx + sx * (4 + r() * 20)), fy = Math.round(cy + sy * (3 + r() * 12));
          g.fillStyle = r() < 0.5 ? '#b98bff' : '#7fe6ff'; g.globalAlpha = 0.65;
          g.fillRect(fx, fy, 1, 1); g.globalAlpha = 0.25; g.fillRect(fx - 1, fy, 3, 1);
        }
      }
      // 顶部与底部悬浮的虚空碎晶
      for (let x = 28; x < W - 28; x += 30 + Math.floor(r() * 26)) {
        if (r() < 0.35) continue;
        const s = 2 + Math.floor(r() * 3);
        g.fillStyle = '#1c1338'; g.globalAlpha = 0.94; g.fillRect(x, 2, s, s + 2);
        g.fillStyle = r() < 0.5 ? '#b98bff' : '#7fe6ff'; g.globalAlpha = 0.75; g.fillRect(x + 1, 3, 1, s);
        g.fillStyle = '#ffffff'; g.globalAlpha = 0.8; g.fillRect(x + 1, 3, 1, 1);
      }
      for (let i = 0; i < 20; i++) {
        const x = Math.floor(r() * W), y = H - 1 - Math.floor(r() * 4);
        g.fillStyle = r() < 0.5 ? '#d18bff' : '#7fe6ff'; g.globalAlpha = 0.3 + r() * 0.35;
        g.fillRect(x, y, 1, 1);
      }
    }
    g.globalAlpha = 1;
    fgCache[stageIdx] = c;
    return c;
  }

  // 屏幕空间的前景框景：轻微随风摆动，不随镜头震动
  function drawForeground(stageIdx) {
    const fg = buildForeground(stageIdx);
    const sway = Math.round(Math.sin(clock * 0.8) * 1.1);
    ctx.save();
    ctx.drawImage(fg, sway, 0);
    ctx.restore();
  }

  // 环境柔光：斜向光柱（各境地配色不同，透明度极低，只负责氛围）
  function drawAtmosphere(stageIdx) {
    const bio = BIOMES[stageIdx] || BIOMES[0];
    const t = clock;
    const col = bio.ambient === 'leaf' ? '214,255,150' : bio.ambient === 'snow' ? '170,226,255' : bio.ambient === 'ember' ? '255,150,70' : '190,130,255';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const bx = 52 + i * 150 + Math.sin(t * 0.24 + i * 1.9) * 14;
      const w = 24 + i * 6;
      const a = 0.032 + 0.014 * Math.sin(t * 0.55 + i * 0.8);
      const grd = ctx.createLinearGradient(bx, 0, bx + 110, A.y + A.h);
      grd.addColorStop(0, 'rgba(' + col + ',' + a + ')');
      grd.addColorStop(0.72, 'rgba(' + col + ',' + (a * 0.5) + ')');
      grd.addColorStop(1, 'rgba(' + col + ',0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.moveTo(bx - w, 0); ctx.lineTo(bx + w, 0);
      ctx.lineTo(bx + w + 128, A.y + A.h); ctx.lineTo(bx - w + 88, A.y + A.h);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function genObstacles(stageIdx, seed) {
    const bio = BIOMES[stageIdx];
    const r = mulberry32((seed || 1) * 17 + stageIdx * 101 + 5);
    const out = [];
    const count = bio.obstacleCount || 8;
    const sx = A.x + A.w / 2, sy = A.y + A.h / 2 + 40;
    const px = A.x + A.w / 2, py = A.y + A.h / 2;
    let tries = 0;
    while (out.length < count && tries < 400) {
      tries++;
      const type = bio.obstacleTypes[Math.floor(r() * bio.obstacleTypes.length)];
      const def = OBSTACLES[type];
      const x = A.x + 28 + r() * (A.w - 56);
      const y = A.y + 30 + r() * (A.h - 60);
      if (dist(x, y, sx, sy) < 58) continue;
      if (dist(x, y, px, py) < 52) continue;
      let ok = true;
      for (const o of out) { if (dist(x, y, o.x, o.y) < 42) { ok = false; break; } }
      if (!ok) continue;
      out.push({ x, y, r: def.r, type, solid: def.solid !== false });
    }
    return out;
  }

  /* ============================================================
   *  环境粒子
   * ============================================================ */
  function makeAmbientParticle(bio) {
    const kind = bio.ambient;
    const a = { kind, color: pick(bio.ambientColors), t: Math.random() * 10, phase: Math.random() * TAU, alpha: 0.45 + Math.random() * 0.45 };
    a.x = Math.random() * W; a.y = Math.random() * H;
    if (kind === 'leaf') { a.vx = 9 + Math.random() * 16; a.vy = 7 + Math.random() * 14; a.len = Math.random() < 0.35 ? 2 : 1; }
    else if (kind === 'snow') { a.vx = -8 + Math.random() * 14; a.vy = 16 + Math.random() * 24; a.len = Math.random() < 0.28 ? 2 : 1; }
    else if (kind === 'ember') { a.vx = -6 + Math.random() * 12; a.vy = -(12 + Math.random() * 22); a.len = Math.random() < 0.35 ? 2 : 1; }
    else { a.vx = 22 + Math.random() * 34; a.vy = -3 + Math.random() * 6; a.len = 2 + Math.floor(Math.random() * 4); }
    return a;
  }
  function initAmbient(bio) {
    const arr = [];
    for (let i = 0; i < 30; i++) arr.push(makeAmbientParticle(bio));
    return arr;
  }
  function updateAmbientArray(arr, dt) {
    for (const a of arr) {
      a.t += dt;
      if (a.kind === 'leaf') {
        a.x += (a.vx + Math.sin(a.t * 1.3 + a.phase) * 11) * dt; a.y += (a.vy + Math.cos(a.t * 1.1 + a.phase) * 5) * dt;
        if (a.x > W + 8) { a.x = -8; a.y = Math.random() * H; }
        if (a.y > H + 8) { a.y = -8; a.x = Math.random() * (W + 20) - 10; }
      } else if (a.kind === 'snow') {
        a.x += (a.vx + Math.sin(a.t * 1.4 + a.phase) * 9) * dt; a.y += a.vy * dt;
        if (a.y > H + 6) { a.y = -6; a.x = Math.random() * W; }
        if (a.x < -8) a.x = W + 8; else if (a.x > W + 8) a.x = -8;
      } else if (a.kind === 'ember') {
        a.x += (a.vx + Math.sin(a.t * 2.2 + a.phase) * 9) * dt; a.y += a.vy * dt;
        if (a.y < -6) { a.y = H + 6; a.x = Math.random() * W; }
        if (a.x < -8) a.x = W + 8; else if (a.x > W + 8) a.x = -8;
      } else {
        a.x += a.vx * dt; a.y += (a.vy + Math.sin(a.t * 1.5 + a.phase) * 3.5) * dt;
        if (a.x > W + 12) { a.x = -12; a.y = Math.random() * H; }
        if (a.y < -10) a.y = H + 10; else if (a.y > H + 10) a.y = -10;
      }
    }
  }
  function drawAmbientArray(arr) {
    for (const a of arr) {
      const x = Math.round(a.x), y = Math.round(a.y);
      if (a.kind === 'leaf') {
        ctx.globalAlpha = a.alpha; ctx.fillStyle = a.color;
        ctx.fillRect(x, y, a.len, 1); if (a.len === 2) ctx.fillRect(x + 1, y + 1, 1, 1);
      } else if (a.kind === 'snow') {
        ctx.globalAlpha = 0.5 + a.alpha * 0.4; ctx.fillStyle = a.color;
        ctx.fillRect(x, y, a.len, a.len);
      } else if (a.kind === 'ember') {
        const fl = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(a.t * 7 + a.phase));
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fl; ctx.fillStyle = a.color;
        ctx.fillRect(x, y, a.len, a.len); ctx.fillRect(x - 1, y, 1, 1); ctx.restore();
      } else {
        ctx.globalAlpha = a.alpha * 0.8; ctx.fillStyle = a.color;
        ctx.fillRect(x, y, a.len, 1);
        ctx.globalAlpha = a.alpha * 0.25; ctx.fillStyle = a.color;
        ctx.fillRect(x - a.len, y, a.len, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ============================================================
   *  菜单场景
   * ============================================================ */
  function initMenuScene() {
    const seed = 4242;
    menu = {
      bg: buildBackground(0, seed),
      obstacles: genObstacles(0, seed),
      ambient: initAmbient(BIOMES[0]),
      hero: ART.hero[selectedChar] || ART.hero.ember,
      slimes: [
        { x: 122, y: 150, spr: ART.enemies.slime, phase: 0.2, r: 6 },
        { x: 356, y: 172, spr: ART.enemies.mushroom, phase: 1.7, r: 6 },
        { x: 92, y: 216, spr: ART.enemies.slime, phase: 3.1, r: 6 },
        { x: 392, y: 118, spr: ART.enemies.wasp, phase: 4.2, r: 5 },
      ],
    };
  }
  function updateMenu(dt) {
    if (!menu) return;
    updateAmbientArray(menu.ambient, dt);
  }
  function renderMenu() {
    if (!menu) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(menu.bg, 0, 0);
    const draws = [];
    for (const o of menu.obstacles) draws.push({ y: o.y + 4, f: () => drawObstacle(o) });
    draws.push({ y: 180, f: () => {
      ellipseShadow(240, 185, 8, 3, 'rgba(0,0,0,.32)');
      drawSprite(menu.hero, 240, 186 + Math.round(Math.sin(clock * 2.2) * 0.8), {});
    } });
    for (const s of menu.slimes) {
      draws.push({ y: s.y + s.r, f: () => {
        const bob = Math.abs(Math.sin(clock * 2.2 + s.phase)) * 2.5;
        ellipseShadow(s.x, s.y + s.r * 0.9, s.r * 1.2, s.r * 0.45, 'rgba(0,0,0,.3)');
        drawSprite(s.spr, s.x, s.y + s.r * 1.25 - bob, {});
      } });
    }
    draws.sort((a, b) => a.y - b.y);
    for (const d of draws) d.f();
    drawAmbientArray(menu.ambient);
    drawAtmosphere(0);
    drawForeground(0);
    ctx.drawImage(vignetteDark, 0, 0);
  }

  /* ============================================================
   *  DOM 图标与界面绘制
   * ============================================================ */
  function initStaticUi() {
    $('hud-shard-ico').src = ART.ui.shard.canvas.toDataURL();
    $('hud-kill-ico').src = ART.ui.kill.canvas.toDataURL();
    $('title-shard-ico').src = ART.ui.shard.canvas.toDataURL();
    if ($('wish-shard-ico')) $('wish-shard-ico').src = ART.ui.shard.canvas.toDataURL();
    if ($('newbie-ico')) $('newbie-ico').src = ART.heroUrl.ember;
    if ($('veteran-ico')) $('veteran-ico').src = ART.heroUrl.gear;
    if ($('tut-done-ico')) $('tut-done-ico').src = ART.iconUrl.trophy;
    $('btn-mute').textContent = save.muted ? '×' : '♪';
  }

  function gachaPool(tier) {
    return UPGRADES.filter(u => tier.weights[u.rarity] > 0 && (save.gacha[u.id] || 0) < u.max);
  }
  function gachaOwnedCount() {
    let n = 0; for (const u of UPGRADES) n += save.gacha[u.id] || 0; return n;
  }

  /* ============================================================
   *  存档槽管理 / 局内继续 / 导入导出
   * ============================================================ */
  function applySessionFromSave() {
    audio.muted = !!save.muted;
    audio.setMuted(!!save.muted);
    selectedChar = CHARACTERS.some(c => c.id === save.lastChar) ? save.lastChar : 'ember';
    selectedChapter = isChapterUnlocked(save.lastChapter) ? save.lastChapter : 0;
    charPage = Math.max(0, Math.floor(CHARACTERS.findIndex(c => c.id === selectedChar) / 3));
    if (menu) menu.hero = ART.hero[selectedChar];
    checkAch(undefined, true); // 切换 / 导入存档后，静默补发已满足的历史成就
  }
  function slotClearedCount(m) {
    let n = 0; for (const v of m.chapterBest) if (v >= STAGES_PER_CHAPTER) n++; return n;
  }
  function isSlotEmpty(sl) {
    if (!sl || !sl.meta) return true;
    const m = sl.meta;
    if ((sl.runs && sl.runs.some(Boolean)) || m.runs || m.wins || m.shards || m.gachaPulls) return false;
    if (m.ach && Object.keys(m.ach).length) return false;
    if (m.guideMode || m.tutorialDone) return false;
    for (const t of TALENTS) if (m.talents[t.id]) return false;
    for (const k in m.unlocked) if (m.unlocked[k]) return false;
    for (const u of UPGRADES) if (m.gacha[u.id]) return false;
    return true;
  }
  function relTime(ts) {
    if (!ts) return '未知时间';
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return s + ' 秒前';
    if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
    if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
    return Math.floor(s / 86400) + ' 天前';
  }
  function renderSaveSlots() {
    const wrap = $('save-slots'); if (!wrap) return;
    wrap.innerHTML = '';
    slotStore.slots.forEach((sl, i) => {
      const m = sl.meta, r = latestRun(i);
      const runCount = (sl.runs || []).filter(Boolean).length;
      const active = i === slotStore.active;
      const empty = isSlotEmpty(sl);
      const owned = UPGRADES.reduce((a, u) => a + (m.gacha[u.id] || 0), 0);
      const chapters = m.chapterBest.map((v, ci) => {
        const val = Math.min(v, STAGES_PER_CHAPTER);
        return '<span class="' + (val >= STAGES_PER_CHAPTER ? 'full' : '') + '">第' + getChapterNum(ci) + '级 <b>' + val + '/' + STAGES_PER_CHAPTER + '</b></span>';
      }).join('');
      let runHtml;
      if (r) {
        const spec = getStageSpec(r.chapter, r.stageNo);
        const typeTxt = spec.type === 'boss' ? '首领战' : spec.type === 'elite' ? '精英试炼' : (r.game.cleared ? '星门已开启' : '清剿敌潮');
        const lvl = Math.max(1, Math.floor(r.player.level || 1));
        const hp = Math.max(1, Math.round(r.player.hp || 1));
        const hpMax = Math.max(1, Math.round(r.player.maxHp || 1));
        runHtml = '<div class="ss-run live"><div class="ss-run-title">▶ 进行中的冒险</div>' +
          '<div class="ss-run-line">第' + getChapterNum(r.chapter) + '级 · 第 ' + (r.stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关 · ' + typeTxt + '</div>' +
          '<div class="ss-run-line">Lv.' + lvl + ' · 生命 ' + hp + '/' + hpMax + ' · 用时 ' + fmtTime(r.game.runTime) + '</div>' +
          '<div class="ss-run-note">自动保存于 ' + relTime(r.savedAt) + (runCount > 1 ? ' · 共 ' + runCount + ' 个关卡进度' : '') + '</div></div>';
      } else {
        runHtml = '<div class="ss-run idle">没有进行中的冒险</div>';
      }
      const div = document.createElement('div');
      div.className = 'save-slot' + (active ? ' active' : '') + (empty ? ' empty' : '');
      div.innerHTML =
        '<div class="ss-head"><span class="ss-name">' + SLOT_NAMES[i] + '</span>' +
          (active ? '<span class="ss-badge">当前使用</span>' : '<span class="ss-badge dim">' + (empty ? '空档' : '可用') + '</span>') + '</div>' +
        '<div class="ss-shards">星屑 <b>' + m.shards + '</b></div>' +
        '<div class="ss-chapters">' + chapters + '</div>' +
        '<div class="ss-stats">已肃清 ' + slotClearedCount(m) + '/4 级 · 初始卡牌 ' + owned + ' 层 · 出发 ' + m.runs + ' 次 · 成就 ' + ACHIEVEMENTS.reduce((a, x) => a + (m.ach && m.ach[x.id] ? 1 : 0), 0) + '/' + ACHIEVEMENTS.length + '</div>' +
        runHtml +
        '<div class="ss-actions">' +
          '<button class="ss-btn use" data-act="use"' + (active ? ' disabled' : '') + '>' + (active ? '使用中' : '使用') + '</button>' +
          '<button class="ss-btn" data-act="export"' + (empty && !r ? ' disabled' : '') + '>导出</button>' +
          '<button class="ss-btn danger" data-act="clear">' + (pendingClearSlot === i ? '确认清空？' : '清空') + '</button>' +
        '</div>';
      div.querySelectorAll('.ss-btn').forEach(b => {
        b.onclick = () => {
          const act = b.dataset.act;
          if (act === 'use') useSlot(i);
          else if (act === 'export') downloadSlot(i);
          else if (act === 'clear') onClearSlotClick(i);
        };
      });
      wrap.appendChild(div);
    });
    const note = $('save-note');
    if (note) note.textContent = '当前槽位「' + SLOT_NAMES[slotStore.active] + '」· 存档保存在本机浏览器 localStorage，清除浏览器数据会一并丢失，建议定期导出备份。';
  }
  function useSlot(i) {
    if (i === slotStore.active || i < 0 || i >= SLOT_COUNT) return false;
    audio.sfx('ui');
    slotStore.slots[slotStore.active].meta = save;
    slotStore.active = i;
    save = slotStore.slots[i].meta;
    applySessionFromSave();
    saveGame();
    refreshTitle();
    renderSaveSlots();
    showToast('已切换到「' + SLOT_NAMES[i] + '」', 1700);
    return true;
  }
  function clearSlot(i) {
    if (i < 0 || i >= SLOT_COUNT) return false;
    slotStore.slots[i] = { meta: defaultSave(), runs: [null, null, null, null] };
    if (i === slotStore.active) {
      save = slotStore.slots[i].meta;
      applySessionFromSave();
    }
    writeStore();
    refreshTitle();
    renderSaveSlots();
    showToast('已清空「' + SLOT_NAMES[i] + '」', 1700);
    return true;
  }
  function onClearSlotClick(i) {
    if (pendingClearSlot !== i) {
      pendingClearSlot = i;
      clearTimeout(clearConfirmTimer);
      clearConfirmTimer = setTimeout(() => { pendingClearSlot = -1; renderSaveSlots(); }, 2600);
      renderSaveSlots();
      audio.sfx('ui');
      return;
    }
    clearTimeout(clearConfirmTimer);
    pendingClearSlot = -1;
    clearSlot(i);
    audio.sfx('chest');
  }
  function exportSlotData(i) {
    const sl = slotStore.slots[i]; if (!sl) return null;
    if (i === slotStore.active) sl.meta = save;
    return {
      app: 'emberstar', version: SAVE_VERSION, slot: i + 1,
      exportedAt: new Date().toISOString(),
      meta: JSON.parse(JSON.stringify(sl.meta)),
      run: latestRun(i) ? JSON.parse(JSON.stringify(latestRun(i))) : null,
      runs: (sl.runs || []).map(r => r ? JSON.parse(JSON.stringify(r)) : null),
    };
  }
  function downloadSlot(i) {
    const data = exportSlotData(i); if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date(); const pad = n => String(n).padStart(2, '0');
    a.href = url;
    a.download = 'emberstar-slot' + (i + 1) + '-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.json';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2500);
    audio.sfx('ui');
    showToast('已导出「' + SLOT_NAMES[i] + '」备份文件', 1800);
  }
  function importSlotData(i, data) {
    if (i < 0 || i >= SLOT_COUNT) return { ok: false, error: '槽位不存在' };
    if (!data || typeof data !== 'object') return { ok: false, error: '文件内容不是有效的 JSON 存档' };
    let srcMeta = null;
    if (data.meta && typeof data.meta === 'object') srcMeta = data.meta;
    else if (data.save && typeof data.save === 'object') srcMeta = data.save;
    else if (data.shards !== undefined || data.chapterBest !== undefined || data.unlocked !== undefined || data.talents !== undefined) srcMeta = data;
    if (!srcMeta) return { ok: false, error: '文件里没有找到存档数据' };
    const known = ['shards', 'runs', 'wins', 'chapterBest', 'chapterUnlocked', 'unlocked', 'gacha', 'talents', 'lastChar'];
    if (!known.some(k => srcMeta[k] !== undefined)) return { ok: false, error: '这不是《星烬猎手》的存档文件' };
    const meta = normalizeMeta(srcMeta);
    const runs = [null, null, null, null];
    if (Array.isArray(data.runs)) {
      for (const rawRun of data.runs) {
        if (!rawRun) continue;
        const r = sanitizeRun(rawRun);
        if (!r) return { ok: false, error: '文件里的局内进度已损坏，未导入' };
        runs[r.chapter] = r;
      }
    } else if (data.run) {
      const r = sanitizeRun(data.run);
      if (!r) return { ok: false, error: '文件里的局内进度已损坏，未导入' };
      runs[r.chapter] = r;
    }
    for (let ci = 0; ci < runs.length; ci++) if (runs[ci] && !chapterUnlockedIn(meta, ci)) runs[ci] = null;
    slotStore.slots[i] = { meta, runs };
    if (i === slotStore.active) { save = meta; applySessionFromSave(); }
    writeStore();
    refreshTitle();
    if (saveOpen) renderSaveSlots();
    return { ok: true, meta, run: latestRun(i) };
  }
  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let data = null;
      try { data = JSON.parse(String(reader.result || '')); } catch (e) { data = null; }
      const res = importSlotData(slotStore.active, data);
      if (res.ok) {
        audio.sfx('chest');
        showToast('已导入「' + SLOT_NAMES[slotStore.active] + '」：星屑 ' + res.meta.shards + (res.run ? ' · 含局内进度' : ''), 2600);
      } else {
        audio.sfx('error');
        showToast('导入失败：' + (res.error || '未知错误'), 2600);
      }
    };
    reader.onerror = () => { audio.sfx('error'); showToast('读取文件失败', 2200); };
    reader.readAsText(file);
  }
  function openSave() {
    if (state !== 'menu' || guideOpen || gachaOpen || wishOpen || achOpen || newbieOpen) return;
    saveOpen = true; pendingClearSlot = -1;
    renderSaveSlots();
    $('screen-save').classList.remove('hidden');
    audio.sfx('ui');
  }
  function closeSave() {
    if (!saveOpen) return;
    saveOpen = false; pendingClearSlot = -1; clearTimeout(clearConfirmTimer);
    $('screen-save').classList.add('hidden');
    audio.sfx('ui');
    refreshTitle();
  }

  /* —— 读取局内快照，回到保存时所在的那一关 —— */
  function restorePlayerFromRun(snap) {
    const p = makePlayer(snap.char);
    const src = snap.player;
    p.upgrades = {}; p.gachaInit = {};
    for (const u of UPGRADES) {
      const n = clamp(Math.floor(src.upgrades[u.id] || 0), 0, u.max);
      if (n > 0) { p.upgrades[u.id] = n; for (let i = 1; i <= n; i++) u.apply(p, i); }
    }
    for (const u of UPGRADES) {
      const n = Math.min(clamp(Math.floor(src.gachaInit[u.id] || 0), 0, u.max), p.upgrades[u.id] || 0);
      if (n > 0) p.gachaInit[u.id] = n;
    }
    for (const k of RUN_STAT_KEYS) {
      if (src[k] === undefined) continue;
      if (typeof p[k] === 'boolean') p[k] = !!src[k];
      else if (typeof p[k] === 'number') p[k] = src[k];
    }
    p.level = Math.max(1, Math.floor(p.level) || 1);
    p.xpNext = Math.max(1, xpNeed(p.level));
    p.xp = clamp(p.xp, 0, Math.max(0, p.xpNext - 0.001));
    p.maxHp = Math.max(1, Math.round(p.maxHp));
    p.hp = clamp(p.hp, 1, p.maxHp);
    p.shieldMax = Math.max(0, p.shieldMax);
    p.shield = clamp(p.shield, 0, p.shieldMax);
    p.pendingLevels = clamp(Math.floor(p.pendingLevels) || 0, 0, 10);
    p.multishot = clamp(Math.floor(p.multishot) || 1, 1, 12);
    p.crit = clamp(p.crit, 0, 1);
    p.critMul = Math.max(1, p.critMul || 1.5);
    p.regen = clamp(Number(p.regen) || 0, 0, 20);
    p.shardMul = clamp(Number(p.shardMul) || 1, 0.1, 10);
    p.bossDmg = clamp(Number(p.bossDmg) || 1, 0.1, 10);
    p.dmgAmp = clamp(Number(p.dmgAmp) || 1, 0.1, 10);
    p.revive = clamp(Math.floor(Number(p.revive) || 0), 0, 5);
    p.dead = false; p.dashT = 0; p.dashCd = 0; p.invuln = 0; p.kx = 0; p.ky = 0; p.fireT = 0;
    p.shotCount = 0; p.hurtFlash = 0; p.x = A.x + A.w / 2; p.y = A.y + A.h / 2 + 40;
    return p;
  }
  function restoreStageProgress(snap) {
    const spec = game.stageSpec || getStageSpec(stage, stageNo);
    const sg = snap.game;
    if (sg.cleared) {
      if (spec.type === 'wave') {
        game.stageTime = spec.duration + 0.01;
        game.stageCleared = true;
      } else {
        if (game.boss) { const b = game.boss; game.enemies = game.enemies.filter(e => e !== b); game.boss = null; }
        game.bossSpawned = true; game.bossDefeated = true;
      }
      game.pendingBossReveal = false;
      game.restoredCleared = true; // 读档回到已通关状态：开场横幅改为“星门已开启”
      spawnPortal();
      game.portal.t = clamp(sg.portalT, 0, 60);
      $('boss-bar').classList.add('hidden');
      return;
    }
    if (spec.type === 'wave') {
      game.stageTime = clamp(sg.stageTime, 0, Math.max(0, spec.duration - 0.35));
      return;
    }
    const b = game.boss;
    if (b && sg.boss) {
      const sb = sg.boss;
      b.hp = clamp(sb.hp, 1, b.maxHp);
      b.enraged = !!sb.enraged;
      b.spawnT = clamp(sb.spawnT, 0, 1.15);
      b.invuln = b.spawnT > 0;
      b.state = 'idle'; b.stateT = 0;
      b.atkTimer = clamp(sb.atkTimer, 0.4, 6);
      b.patternIdx = Math.max(0, Math.floor(sb.patternIdx) || 0);
      game.pendingBossReveal = false;
    }
  }
  function continueRun(chapterIdx) {
    const ci = clamp(chapterIdx === undefined ? selectedChapter : chapterIdx, 0, BIOMES.length - 1);
    const snap = sanitizeRun(runForChapter(ci));
    if (!snap) { showToast('该存档没有可继续的冒险，请开始新的出发', 2000); refreshTitle(); return false; }
    ensureAudio();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    resetWishUi();
    guideOpen = false; gachaOpen = false; saveOpen = false; achOpen = false; pendingClearSlot = -1;
    clearTimeout(clearConfirmTimer);
    tutorial = null; newbieOpen = false; hideTutPanel();
    recentAch = [];
    clearAchToast();
    selectedChar = snap.char; save.lastChar = snap.char;
    selectedChapter = snap.chapter; save.lastChapter = snap.chapter;
    clearKeys(); mouse.down = false;
    clearTimeout(bannerTimer); clearTimeout(toastTimer);
    ['screen-title', 'screen-end', 'screen-pause', 'screen-cards', 'screen-guide', 'screen-gacha', 'screen-save', 'screen-ach', 'screen-newbie', 'screen-tut-done'].forEach(id => $(id).classList.add('hidden'));
    ['stage-banner', 'stage-intro', 'toast'].forEach(id => $(id).classList.add('hidden'));
    $('hud').classList.remove('hidden');
    canvas.classList.add('playing');
    nextId = 1;
    currentCards = null; pendingStageToast = ''; pendingPickToast = '';
    game = blankGame();
    game.seed = snap.game.seed;
    game.runTime = snap.game.runTime; game.kills = snap.game.kills; game.shards = snap.game.shards;
    game.damageDealt = snap.game.damageDealt; game.shotsFired = snap.game.shotsFired; game.shotsHit = snap.game.shotsHit;
    game.stats = { damageTaken: snap.game.stats.damageTaken, elites: snap.game.stats.elites, bosses: snap.game.stats.bosses, chests: snap.game.stats.chests };
    player = restorePlayerFromRun(snap);
    stage = snap.chapter; stageNo = snap.stageNo;
    $('hud-portrait').src = ART.heroUrl[selectedChar];
    $('boss-bar').classList.add('hidden');
    const hintEl = $('hud-hint');
    hintEl.classList.remove('fade');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hintEl.classList.add('fade'), 12000);
    restoringRun = true;
    try {
      loadStage(stage, stageNo);
      restoreStageProgress(snap);
      // 恢复无伤 / 冲刺 / 选卡等成就追踪标记
      game.hpLost = !!snap.game.hpLost;
      game.stageHpLost = !!snap.game.stageHpLost;
      game.dashUsed = snap.game.dashUsed || 0;
      game.runPicks = snap.game.runPicks || 0;
      player.shield = clamp(snap.player.shield || 0, 0, player.shieldMax);
    } finally {
      restoringRun = false;
    }
    updateHud(true);
    buildHudChips();
    saveRunSnapshot();
    saveGame();
    if (state === 'intro' || state === 'fight') {
      showToast('已读取局内存档：第' + getChapterNum(stage) + '级 · 第 ' + (stageNo + 1) + ' 关 · Lv.' + player.level, 2200);
    }
    if (window.__ES && __ES.sync) __ES.sync();
    return true;
  }
  function titlePrimaryAction() {
    if (newbiePromptNeeded()) { openNewbie(); return; } // 首次出发：先选「我是新手 / 我是老手」
    if (runForChapter(selectedChapter)) continueRun();
    else startRun();
  }
  function titleSecondaryAction() {
    if (runForChapter(selectedChapter)) { startRun(); return; }
    const r = latestRun();
    if (r) { selectedChapter = r.chapter; save.lastChapter = r.chapter; continueRun(r.chapter); }
  }
  function saveAndExit() {
    if (!game || !player || player.dead) return false;
    if (state !== 'paused' && state !== 'fight' && state !== 'intro') return false;
    const ch = stage, no = stageNo;
    if (!saveRunSnapshot()) return false;
    goHome();
    showToast('已保存局内进度（第' + getChapterNum(ch) + '级 · 第 ' + (no + 1) + ' 关），可随时继续', 2400);
    return true;
  }

  /* ============================================================
   *  成就系统：统一判定 / 发放 / 提示 / 面板
   * ============================================================ */
  function achCount() {
    let n = 0;
    for (const a of ACHIEVEMENTS) if (save.ach && save.ach[a.id]) n++;
    return n;
  }
  function achById(id) { return ACHIEVEMENTS.find(a => a.id === id) || null; }
  function runAchCtx(won) {
    if (!game || !player || !game.stats) return null;
    let legendCount = 0, maxedCount = 0;
    for (const u of UPGRADES) {
      const n = player.upgrades[u.id] || 0;
      if (u.rarity === 'legendary' && n > 0) legendCount++;
      if (n >= u.max) maxedCount++;
    }
    return {
      won: !!won, chapter: stage, stageNo, game, player,
      hpLost: !!game.hpLost, stageHpLost: !!game.stageHpLost,
      stageCleared: !!(game.stageCleared || game.bossDefeated),
      dashUsed: game.dashUsed || 0, runPicks: game.runPicks || 0,
      legendCount, maxedCount, allMaxed: maxedCount >= UPGRADES.length,
    };
  }
  function grantAch(a, quiet) {
    if (!a || !save.ach || save.ach[a.id]) return false;
    save.ach[a.id] = Date.now();
    save.shards += a.reward;
    recentAch.push(a.id);
    saveGame();
    if (!quiet) { queueAchToast(a); audio.sfx('ach'); }
    updateAchBadge();
    if (achOpen) renderAchPanel();
    return true;
  }
  function checkAch(won, quiet) {
    const got = [];
    if (inTutorial()) return got; // 教学局不计入成就
    if (!save.ach) save.ach = {};
    if (!save.counters) save.counters = defaultCounters();
    const run = runAchCtx(won);
    for (const a of ACHIEVEMENTS) {
      if (save.ach[a.id]) continue;
      let ok = false;
      try { ok = !!a.cond(save, save.counters, run); } catch (e) { ok = false; }
      if (ok && grantAch(a, quiet)) got.push(a);
    }
    return got;
  }
  function updateAchBadge() {
    const b = $('btn-ach'); if (!b) return;
    const n = achCount();
    b.textContent = '成就 ' + n + '/' + ACHIEVEMENTS.length;
    b.classList.toggle('has-any', n > 0);
  }
  function queueAchToast(a) {
    achToastQueue.push(a.id);
    if (!achToastBusy) showNextAchToast();
  }
  function clearAchToast() {
    achToastQueue.length = 0; achToastBusy = false;
    clearTimeout(achToastTimer);
    const el = $('ach-toast');
    if (el) { el.className = 'ach-toast'; el.innerHTML = ''; }
  }
  function showNextAchToast() {
    const el = $('ach-toast'); if (!el) { achToastBusy = false; return; }
    const id = achToastQueue.shift();
    if (!id) { achToastBusy = false; el.className = 'ach-toast'; el.innerHTML = ''; return; }
    const a = achById(id);
    if (!a) { showNextAchToast(); return; }
    achToastBusy = true;
    el.innerHTML = '<img src="' + ART.iconUrl[a.icon] + '" alt=""><div class="at-mid"><div class="at-kicker">成 就 达 成</div><div class="at-name">' + a.name + '</div></div><div class="at-reward">+' + a.reward + '<small>星屑</small></div>';
    el.className = 'ach-toast';
    void el.offsetWidth;
    el.className = 'ach-toast in';
    clearTimeout(achToastTimer);
    achToastTimer = setTimeout(() => {
      el.className = 'ach-toast out';
      achToastTimer = setTimeout(() => { achToastBusy = false; showNextAchToast(); }, 300);
    }, 2350);
  }
  function renderAchPanel() {
    const wrap = $('ach-list'); if (!wrap) return;
    const total = ACHIEVEMENTS.length;
    const got = ACHIEVEMENTS.filter(a => save.ach && save.ach[a.id]);
    const earned = got.reduce((n, a) => n + a.reward, 0);
    const totalReward = ACHIEVEMENTS.reduce((n, a) => n + a.reward, 0);
    $('ach-progress-fill').style.width = (got.length / total * 100) + '%';
    $('ach-progress-text').textContent = '已达成 ' + got.length + ' / ' + total;
    $('ach-reward-total').textContent = '已领奖励 ' + earned + ' / ' + totalReward + ' 星屑';
    const tabs = $('ach-tabs');
    tabs.innerHTML = ACH_CATS.map(c => {
      const list = c.id === 'all' ? ACHIEVEMENTS : ACHIEVEMENTS.filter(a => a.cat === c.id);
      const n = list.filter(a => save.ach && save.ach[a.id]).length;
      return '<button class="ach-tab' + (achFilter === c.id ? ' selected' : '') + '" data-cat="' + c.id + '">' + c.name + ' <b>' + n + '/' + list.length + '</b></button>';
    }).join('');
    tabs.querySelectorAll('.ach-tab').forEach(b => {
      b.onclick = () => { achFilter = b.dataset.cat; audio.sfx('ui'); renderAchPanel(); };
    });
    const list = achFilter === 'all' ? ACHIEVEMENTS : ACHIEVEMENTS.filter(a => a.cat === achFilter);
    wrap.innerHTML = list.map(a => {
      const un = !!(save.ach && save.ach[a.id]);
      const catName = (ACH_CATS.find(c => c.id === a.cat) || {}).name || '';
      return '<div class="ach-card tier-' + a.tier + (un ? ' unlocked' : ' locked') + '">' +
        '<div class="ach-ico"><img src="' + ART.iconUrl[a.icon] + '" alt=""></div>' +
        '<div class="ach-info"><div class="ach-name">' + a.name + '<span class="ach-cat">' + catName + '</span></div>' +
        '<div class="ach-desc">' + a.desc + '</div></div>' +
        '<div class="ach-side"><span class="ach-prize">+' + a.reward + '</span><span class="ach-state">' + (un ? '已达成' : '未达成') + '</span></div>' +
        '</div>';
    }).join('');
    $('ach-foot').textContent = '成就奖励会自动发放到当前存档；每个存档槽的成就进度相互独立。';
  }
  function openAch() {
    if (state !== 'menu' || achOpen || guideOpen || gachaOpen || wishOpen || saveOpen || newbieOpen) return;
    ensureAudio();
    achOpen = true; achFilter = 'all';
    renderAchPanel();
    $('screen-ach').classList.remove('hidden');
    audio.sfx('ui');
  }
  function closeAch() {
    if (!achOpen) return;
    achOpen = false;
    $('screen-ach').classList.add('hidden');
    audio.sfx('ui');
    refreshTitle();
  }

  /* ============================================================
   *  新手教程：新手/老手选择 + 6 步互动教学
   * ============================================================ */
  function inTutorial() { return !!(tutorial && tutorial.active); }
  function newbiePromptNeeded() {
    if (save.guideMode === 'veteran') return false;
    if (save.guideMode === 'newbie' && save.tutorialDone) return false;
    return true;
  }
  function openNewbie() {
    if (state !== 'menu' || newbieOpen) return;
    newbieOpen = true;
    $('screen-newbie').classList.remove('hidden');
    audio.sfx('ui');
  }
  function closeNewbie() {
    if (!newbieOpen) return;
    newbieOpen = false;
    $('screen-newbie').classList.add('hidden');
    audio.sfx('ui');
  }
  function chooseNewbie(isNewbie) {
    if (!newbieOpen) return;
    ensureAudio();
    newbieOpen = false;
    $('screen-newbie').classList.add('hidden');
    save.guideMode = isNewbie ? 'newbie' : 'veteran';
    saveGame();
    if (isNewbie) { startTutorial(); }
    else {
      audio.sfx('select');
      if (runForChapter(selectedChapter)) continueRun(); else startRun();
    }
  }
  function hideTutPanel() {
    const el = $('tut-panel');
    if (el) { el.classList.add('hidden'); el.classList.remove('done'); }
  }
  function startTutorial() {
    ensureAudio();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (state === 'menu') newbieOpen = false;
    resetWishUi();
    guideOpen = false; gachaOpen = false; saveOpen = false; achOpen = false; newbieOpen = false; pendingClearSlot = -1;
    clearTimeout(clearConfirmTimer);
    clearAchToast();
    clearKeys(); mouse.down = false;
    clearTimeout(bannerTimer); clearTimeout(toastTimer);
    ['screen-title', 'screen-end', 'screen-pause', 'screen-cards', 'screen-guide', 'screen-gacha', 'screen-save', 'screen-ach', 'screen-newbie', 'screen-tut-done'].forEach(id => $(id).classList.add('hidden'));
    ['stage-banner', 'stage-intro', 'toast'].forEach(id => $(id).classList.add('hidden'));
    $('hud').classList.remove('hidden');
    canvas.classList.add('playing');
    nextId = 1; currentCards = null; pendingStageToast = ''; pendingPickToast = '';
    selectedChar = CHARACTERS.some(c => c.id === selectedChar) ? selectedChar : 'ember';
    recentAch = [];
    game = blankGame();
    player = makePlayer(selectedChar);
    tutorial = { active: true, step: 0, phase: 0, advanceT: 0, uiT: 0, target: null, kills: 0, killBase: 0, baseDash: 0, manualShots: 0, cardPicked: false, eliteKilled: false };
    stage = 0; stageNo = 0; game.stage = 0; game.stageNo = 0;
    $('hud-portrait').src = ART.heroUrl[player.char.id];
    $('boss-bar').classList.add('hidden');
    $('hud-hint').classList.add('fade');
    clearTimeout(hintTimer);
    loadStage(0, 0);
    // 教学训练场：无地形障碍、自定义开场与站位（不写入任何存档 / 成就统计）
    game.obstacles = []; game.stageTime = 0; game.slowmoT = 0;
    player.x = A.x + A.w / 2 - 22; player.y = A.y + A.h / 2 + 28;
    player.invuln = 0; player.hp = player.maxHp; player.shield = player.shieldMax;
    game.introT = 1.9;
    const el = $('stage-intro');
    el.querySelector('.intro-num').textContent = '新 手 教 程 · T U T O R I A L';
    el.querySelector('.intro-name').textContent = '翠影林地 · 训练场';
    el.querySelector('.intro-sub').textContent = '6 步互动教学 · 教学过程中不会失败';
    let fl = el.querySelector('.intro-flavor');
    if (!fl) { fl = document.createElement('div'); fl.className = 'intro-flavor'; el.appendChild(fl); }
    fl.textContent = '“跟着画面上方的指引一步步来，完成后就能开始真正的冒险啦。”';
    el.classList.remove('hidden'); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    hideTutPanel();
    updateHud(true); buildHudChips();
    if (window.__ES && __ES.sync) __ES.sync();
  }
  function exitTutorial() {
    tutorial = null;
    hideTutPanel();
    goHome();
    showToast('已退出新手教程，可随时从营地「新手教程」再次进入', 2400);
  }
  function closeTutDone() {
    tutorial = null;
    $('screen-tut-done').classList.add('hidden');
  }
  function finishTutorial() {
    if (!inTutorial()) return;
    tutorial.active = false;
    state = 'tutdone';
    mouse.down = false; clearKeys();
    canvas.classList.remove('playing');
    hideTutPanel();
    audio.stopMusic(); audio.sfx('ach');
    const first = !save.tutorialDone;
    if (first) { save.tutorialDone = true; save.shards += TUTORIAL_REWARD; }
    if (save.guideMode !== 'veteran') save.guideMode = 'newbie';
    saveGame();
    const rw = $('tut-done-reward');
    rw.innerHTML = first
      ? '<b>+' + TUTORIAL_REWARD + '</b> 星屑 · 首次完成教程奖励已发放到营地'
      : '教程复习完成 · 当前共有 ' + save.shards + ' 枚星屑';
    rw.classList.toggle('again', !first);
    $('screen-tut-done').classList.remove('hidden');
    refreshTitle();
    if (window.__ES && __ES.sync) __ES.sync();
  }
  function tutGoalInfo() {
    if (!tutorial) return { text: '', pct: 0 };
    const step = TUTORIAL_STEPS[tutorial.step], t = tutorial, p = player;
    const flash = t.advanceT > 0;
    let text = step.goal, pct = flash ? 100 : 0;
    switch (step.id) {
      case 'move': {
        if (flash) { text = '✔ 已到达星环'; break; }
        const d = t.target ? dist(p.x, p.y, t.target.x, t.target.y) : 0;
        pct = clamp(1 - d / 150, 0, 1) * 100;
        text = d < 54 ? '就快到了！走进星环' : '走到发光的星环里';
        break;
      }
      case 'auto': {
        const n = Math.min(3, Math.max(0, (t.kills || 0) - (t.killBase || 0)));
        text = flash ? '✔ 击败训练史莱姆' : '击败训练史莱姆 ' + n + ' / 3';
        pct = n / 3 * 100;
        break;
      }
      case 'dash': {
        const ok = (game.dashUsed || 0) > (t.baseDash || 0);
        text = flash ? '✔ 冲刺成功' : '冲刺 1 次（' + (ok ? 1 : 0) + ' / 1）';
        pct = ok ? 100 : 0;
        break;
      }
      case 'aim': {
        const n = Math.min(4, t.manualShots || 0);
        text = flash ? '✔ 手动瞄准练习完成' : '按住鼠标左键手动射击 ' + n + ' / 4';
        pct = n / 4 * 100;
        break;
      }
      case 'levelup':
        text = flash ? '✔ 获得星辉祝福' : '选择一张祝福卡牌';
        pct = flash ? 100 : 0;
        break;
      case 'portal':
        if (flash) { text = '✔ 走入星门'; pct = 100; }
        else if (t.phase >= 1) { text = '星门已开启 · 走入星门完成教程'; pct = 70; }
        else { text = '击败训练精英（金冠史莱姆）'; pct = 20; }
        break;
    }
    return { text, pct };
  }
  function refreshTutPanel() {
    const el = $('tut-panel'); if (!el) return;
    const show = inTutorial() && state === 'fight';
    el.classList.toggle('hidden', !show);
    if (!show || !tutorial) return;
    const n = TUTORIAL_STEPS.length, t = tutorial, step = TUTORIAL_STEPS[t.step];
    const info = tutGoalInfo();
    el.classList.toggle('done', t.advanceT > 0);
    $('tut-step').textContent = '第 ' + (t.step + 1) + ' / ' + n + ' 步';
    $('tut-title').textContent = step.title;
    $('tut-text').textContent = step.text;
    $('tut-goal').textContent = info.text;
    $('tut-progress-fill').style.width = clamp(info.pct, 0, 100) + '%';
    const pips = $('tut-pips');
    if (pips.children.length !== n) {
      let h = ''; for (let i = 0; i < n; i++) h += '<i></i>';
      pips.innerHTML = h;
    }
    for (let i = 0; i < n; i++) {
      const pip = pips.children[i];
      const cls = (i < t.step || (i === t.step && t.advanceT > 0)) ? 'on' : (i === t.step ? 'cur' : '');
      if (pip.className !== cls) pip.className = cls;
    }
  }
  function beginTutorialStep() {
    if (!inTutorial()) return;
    const t = tutorial, p = player;
    if (t.step >= TUTORIAL_STEPS.length) { finishTutorial(); return; }
    const step = TUTORIAL_STEPS[t.step];
    t.phase = 0; t.advanceT = 0; t.target = null; t.uiT = 0;
    if (step.id === 'move') {
      t.target = { x: A.x + A.w / 2 + 96, y: A.y + A.h / 2 - 30 };
    } else if (step.id === 'auto') {
      t.killBase = t.kills || 0;
      // 三只训练史莱姆：低血量、低伤害、慢速，围绕玩家出现
      [[-84, -34], [82, -40], [4, 68]].forEach(([dx, dy]) => {
        const x = clamp(p.x + dx, A.x + 18, A.x + A.w - 18), y = clamp(p.y + dy, A.y + 18, A.y + A.h - 18);
        const e = spawnEnemy('slime', x, y, { hpMul: 0.42, dmgMul: 0.3, speedMul: 0.62, noSplit: true });
        if (e) { e.spawnT = 0.2; e.contactCd = 0.6; }
      });
    } else if (step.id === 'dash') {
      t.baseDash = game.dashUsed || 0;
      p.dashCd = 0;
    } else if (step.id === 'aim') {
      t.manualShots = 0;
      // 训练木桩：高血量、不移动、不造成伤害
      const x = clamp(p.x + 124, A.x + 36, A.x + A.w - 36), y = clamp(A.y + A.h / 2 - 18, A.y + 26, A.y + A.h - 26);
      const e = spawnEnemy('slime', x, y, { hpMul: 18, dmgMul: 0, speedMul: 0, noSplit: true });
      if (e) { e.spawnT = 0.2; e.contactCd = 99; e.isDummy = true; }
    } else if (step.id === 'levelup') {
      t.cardPicked = false;
      t.phase = 1;
      p.pendingLevels = Math.max(1, p.pendingLevels);
      // 直接打开一次选卡界面；若卡池已全满则直接通过，避免卡住
      if (!openLevelUp()) { p.pendingLevels = 0; t.cardPicked = true; }
    } else if (step.id === 'portal') {
      t.eliteKilled = false;
      // 训练精英（金冠史莱姆）：更耐打但不致命
      const x = clamp(p.x - 98, A.x + 24, A.x + A.w - 24), y = clamp(A.y + A.h / 2 + 20, A.y + 26, A.y + A.h - 26);
      const e = spawnEnemy('slime', x, y, { elite: true, hpMul: 0.85, dmgMul: 0.35, speedMul: 0.55, noSplit: true });
      if (e) { e.spawnT = 0.2; e.contactCd = 0.6; }
    }
    refreshTutPanel();
  }
  function tutAdvanceDelay() {
    if (!tutorial) return;
    tutorial.advanceT = 0.72;
    audio.sfx('select');
    if (player) { addRing(player.x, player.y, 24, '#8be28b', 0.34, 2); burst(player.x, player.y - 2, '#8be28b', 10, 55); }
    refreshTutPanel();
  }
  function updateTutorial(dt) {
    if (!inTutorial() || !game || !player) return;
    const t = tutorial, p = player;
    if (t.advanceT > 0) {
      t.advanceT -= dt;
      if (t.advanceT <= 0) {
        t.advanceT = 0;
        t.step++;
        if (t.step >= TUTORIAL_STEPS.length) { finishTutorial(); return; }
        beginTutorialStep();
      } else {
        t.uiT -= dt; if (t.uiT <= 0) { t.uiT = 0.1; refreshTutPanel(); }
      }
      return;
    }
    const step = TUTORIAL_STEPS[t.step];
    let done = false;
    if (step.id === 'move') {
      if (t.target && dist(p.x, p.y, t.target.x, t.target.y) < 18) done = true;
    } else if (step.id === 'auto') {
      if ((t.kills || 0) - t.killBase >= 3) done = true;
    } else if (step.id === 'dash') {
      if ((game.dashUsed || 0) > t.baseDash) done = true;
    } else if (step.id === 'aim') {
      if (t.manualShots >= 4) done = true;
    } else if (step.id === 'levelup') {
      if (t.cardPicked) done = true;
    } else if (step.id === 'portal') {
      if (t.phase === 0 && t.eliteKilled) {
        t.phase = 1;
        for (const e of game.enemies) { if (!e.dead) { e.dead = true; burst(e.x, e.y, '#d18bff', 8, 70); } }
        game.eBullets.length = 0; game.hazards.length = 0;
        spawnPortal();
        showToast('星门已开启！走入星门完成新手教程', 2200);
        audio.sfx('portal');
        refreshTutPanel();
      }
    }
    if (done) { tutAdvanceDelay(); return; }
    t.uiT -= dt;
    if (t.uiT <= 0) { t.uiT = 0.08; refreshTutPanel(); }
  }
  function drawTutorialMarks() {
    if (!inTutorial() || state !== 'fight' || tutorial.advanceT > 0) return;
    const step = TUTORIAL_STEPS[tutorial.step];
    if (step.id === 'move' && tutorial.target) {
      const { x, y } = tutorial.target;
      const pulse = 0.5 + 0.5 * Math.sin(clock * 5);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(255, 207, 92,' + (0.4 + 0.32 * pulse).toFixed(3) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, y + 9, 21 + pulse * 4, 9 + pulse * 2, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 240, 180,' + (0.7 + 0.3 * pulse).toFixed(3) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(x, y + 9, 13, 5.5, 0, 0, TAU); ctx.stroke();
      const bob = Math.sin(clock * 3.4) * 3;
      ctx.fillStyle = 'rgba(255, 226, 122,' + (0.2 + 0.16 * pulse).toFixed(3) + ')';
      ctx.fillRect(Math.round(x - 1), Math.round(y - 36 + bob), 2, 38);
      ctx.fillStyle = '#ffe27a';
      ctx.beginPath(); ctx.moveTo(x, y - 10 + bob); ctx.lineTo(x - 5, y - 18 + bob); ctx.lineTo(x + 5, y - 18 + bob); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else if (step.id === 'portal' && game.portal) {
      const pt = game.portal, pulse = 0.5 + 0.5 * Math.sin(clock * 5);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 207, 92,' + (0.5 + 0.38 * pulse).toFixed(3) + ')'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.ellipse(pt.x, pt.y + 8, 30 + pulse * 3, 15 + pulse * 2, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  function refreshTitle() {
    if (!$('meta-shards')) return;
    $('meta-shards').textContent = String(save.shards);
    if ($('wish-shards')) $('wish-shards').textContent = String(save.shards);
    $('btn-title-sound').textContent = save.muted ? '音效：关' : '音效：开';
    const cleared = save.chapterBest.filter(v => v >= STAGES_PER_CHAPTER).length;
    $('title-record').textContent = save.runs > 0
      ? '已肃清 ' + cleared + '/4 级 · 通关章节 ' + save.wins + ' 次 · 出发 ' + save.runs + ' 次'
      : '最佳纪录：尚未出发';
    const tag = $('slot-tag');
    if (tag) tag.textContent = SLOT_NAMES[slotStore.active];
    const rSel = runForChapter(selectedChapter), rLast = latestRun();
    const startBtn = $('btn-start'), contBtn = $('btn-continue');
    if (rSel) {
      startBtn.textContent = '继续冒险 · 第 ' + (rSel.stageNo + 1) + ' 关';
      contBtn.textContent = '重新开始本大级';
      contBtn.classList.remove('hidden');
      contBtn.title = '放弃当前大级自动保存的局内进度，从第' + getChapterNum(selectedChapter) + '级第 1 关重新出发';
    } else if (rLast) {
      startBtn.textContent = '开始冒险 · 第' + getChapterNum(selectedChapter) + '级';
      contBtn.textContent = '继续上次 · 第' + getChapterNum(rLast.chapter) + '级第' + (rLast.stageNo + 1) + '关';
      contBtn.classList.remove('hidden');
      contBtn.title = '读取「' + SLOT_NAMES[slotStore.active] + '」中第' + getChapterNum(rLast.chapter) + '级自动保存的局内进度';
    } else {
      startBtn.textContent = '开始冒险 · 第' + getChapterNum(selectedChapter) + '级';
      contBtn.classList.add('hidden');
    }
    renderChapters();
    renderChars();
    renderGachaPanel();
    renderTalents();
    updateAchBadge();
  }

  function renderChapters() {
    const cl = $('chapter-list'); if (!cl) return;
    cl.innerHTML = '';
    BIOMES.forEach((bio, ci) => {
      const unlocked = isChapterUnlocked(ci);
      const best = save.chapterBest[ci] || 0;
      const sel = selectedChapter === ci;
      const btn = document.createElement('button');
      btn.className = 'chapter-tab' + (sel ? ' selected' : '') + (unlocked ? '' : ' locked');
      let pips = '';
      for (let i = 0; i < STAGES_PER_CHAPTER; i++) pips += '<i class="' + (i < best ? 'on' : '') + '"></i>';
      let status;
      if (!unlocked) status = '未解锁';
      else if (best >= STAGES_PER_CHAPTER) status = '已通关 ' + best + '/' + STAGES_PER_CHAPTER;
      else if (best > 0) status = '最佳 ' + best + '/' + STAGES_PER_CHAPTER;
      else status = STAGES_PER_CHAPTER + ' 关待挑战';
      btn.innerHTML = '<div class="ct-top"><span class="ct-name">第' + getChapterNum(ci) + '级 · ' + bio.name + '</span><span class="ct-status">' + status + '</span></div>' +
        '<div class="ct-pips">' + pips + '</div>';
      btn.title = unlocked ? '选择「第' + getChapterNum(ci) + '级 · ' + bio.name + '」（每级 ' + STAGES_PER_CHAPTER + ' 关）' : '肃清第' + getChapterNum(ci - 1) + '级后解锁';
      btn.onclick = () => onChapterClick(ci);
      cl.appendChild(btn);
    });
  }

  function onChapterClick(ci) {
    ensureAudio();
    if (!isChapterUnlocked(ci)) {
      audio.sfx('error');
      showToast('先肃清第' + getChapterNum(ci - 1) + '级「' + BIOMES[ci - 1].name + '」才能解锁本级');
      return;
    }
    if (selectedChapter !== ci) {
      selectedChapter = ci; save.lastChapter = ci; saveGame();
      audio.sfx('ui'); refreshTitle();
    }
  }

  function renderChars() {
    const cl = $('char-list'); if (!cl) return;
    const pageCount = Math.ceil(CHARACTERS.length / 3);
    charPage = clamp(charPage, 0, pageCount - 1);
    $('char-page').textContent = (charPage + 1) + ' / ' + pageCount;
    $('char-prev').disabled = charPage <= 0;
    $('char-next').disabled = charPage >= pageCount - 1;
    cl.innerHTML = '';
    const pageChars = CHARACTERS.slice(charPage * 3, charPage * 3 + 3);
    pageChars.forEach(ch => {
      const unlocked = isCharUnlocked(ch);
      const sel = selectedChar === ch.id;
      const btn = document.createElement('button');
      btn.className = 'char-card' + (sel ? ' selected' : '') + (unlocked ? '' : ' locked');
      let stateText;
      if (!unlocked) stateText = '星屑 ×' + ch.cost;
      else stateText = sel ? '出战中' : '已解锁';
      btn.innerHTML =
        '<div class="char-portrait"><img src="' + ART.heroUrl[ch.id] + '" alt=""></div>' +
        '<div class="char-info">' +
          '<div class="char-name-line"><span class="char-name">' + ch.name + '</span><span class="char-title">' + ch.title + '</span></div>' +
          '<div class="char-desc">' + ch.desc + '</div>' +
          '<div class="char-perk">' + ch.perk + '</div>' +
        '</div>' +
        '<div class="char-stats"><span>生命 <b>' + ch.hp + '</b></span><span>攻击 <b>' + ch.dmg + '</b></span><span>攻速 <b>' + ch.rate + '</b></span><span>移速 <b>' + ch.speed + '</b></span></div>' +
        '<span class="char-state' + (unlocked ? '' : ' locked-tag') + '">' + stateText + '</span>';
      btn.title = unlocked ? ('选择猎手「' + ch.name + '」') : ('消耗 ' + ch.cost + ' 星屑解锁' + (ch.unlockChapter !== undefined ? '，或肃清第' + getChapterNum(ch.unlockChapter) + '级免费解锁' : ''));
      btn.onclick = () => onCharClick(ch);
      cl.appendChild(btn);
    });
  }

  function renderTalents() {
    const tl = $('talent-list'); if (!tl) return;
    tl.innerHTML = '';
    TALENTS.forEach(t => {
      const rank = save.talents[t.id] || 0;
      const maxed = rank >= t.costs.length;
      const cost = maxed ? 0 : t.costs[rank];
      const can = !maxed && save.shards >= cost;
      const row = document.createElement('div');
      row.className = 'talent-row';
      let pips = '';
      for (let i = 0; i < t.costs.length; i++) pips += '<i class="' + (i < rank ? 'on' : '') + '"></i>';
      row.innerHTML =
        '<div class="talent-ico"><img src="' + ART.iconUrl[t.icon] + '" alt=""></div>' +
        '<div class="talent-mid"><div class="talent-top"><span class="talent-name">' + t.name + '</span><span class="talent-pips">' + pips + '</span></div>' +
        '<div class="talent-desc">' + t.desc + '</div></div>' +
        '<button class="talent-btn' + (maxed ? ' maxed' : '') + '"' + (maxed || !can ? ' disabled' : '') + '>' + (maxed ? '已满级' : '升级 ' + cost) + '</button>';
      const b = row.querySelector('button');
      if (!maxed && can) b.onclick = () => onTalentClick(t);
      tl.appendChild(row);
    });
  }

  function renderGachaPanel() {
    const wrap = $('wish-tiers'); if (!wrap) return;
    wrap.innerHTML = '';
    GACHA_TIERS.forEach(t => {
      const pool = gachaPool(t);
      const can = save.shards >= t.cost && pool.length > 0;
      const div = document.createElement('div');
      div.className = 'gacha-tier';
      div.innerHTML =
        '<div class="gt-name">' + t.name + '</div>' +
        '<div class="gt-cost">' + t.cost + ' <small>星屑</small></div>' +
        '<div class="gt-desc">' + t.desc + '</div>' +
        '<div class="gt-tag">' + t.tag + '</div>' +
        '<button class="gt-btn"' + (can ? '' : ' disabled') + '>' + (pool.length ? '祈愿一次' : '已满层') + '</button>';
      if (can) div.querySelector('button').onclick = () => { ensureAudio(); drawGacha(t.id); };
      else div.querySelector('button').title = pool.length ? '星屑不足' : '该品质的卡牌均已满层';
      wrap.appendChild(div);
    });
    $('wish-owned-count').textContent = gachaOwnedCount() + ' 张';
    let html = '';
    for (const u of UPGRADES) {
      const n = save.gacha[u.id] || 0;
      if (n > 0) html += '<div class="gchip rarity-' + u.rarity + '" title="' + u.name + ' · 初始自带 ' + n + ' 层（上限 ' + u.max + '）· ' + upgradeGain(u, n) + '"><img src="' + ART.iconUrl[u.icon] + '" alt=""><b>' + n + '</b></div>';
    }
    $('wish-owned').innerHTML = html || '<div class="empty-owned">还没有初始卡牌。在祈愿中抽到的祝福会永久生效，每局开局自动携带；重复抽到可叠加初始层数。</div>';
  }

  function changeCharPage(delta) {
    const pageCount = Math.ceil(CHARACTERS.length / 3);
    const next = clamp(charPage + delta, 0, pageCount - 1);
    if (next !== charPage) { charPage = next; audio.sfx('ui'); refreshTitle(); }
  }

  function drawGacha(tierId) {
    const tier = GACHA_TIERS.find(t => t.id === tierId); if (!tier) return false;
    if (save.shards < tier.cost) { audio.sfx('error'); if (gachaOpen) $('gr-sub').textContent = '星屑不足，点击「收下卡牌」返回营地吧。'; else showToast('星屑不足，还需要 ' + (tier.cost - save.shards) + ' 枚'); return false; }
    const pool = gachaPool(tier);
    if (!pool.length) { audio.sfx('error'); return false; }
    const byR = {};
    pool.forEach(u => { (byR[u.rarity] = byR[u.rarity] || []).push(u); });
    const rars = Object.keys(byR);
    let total = 0; const ws = rars.map(r => { const w = tier.weights[r] || 0; total += w; return w; });
    let r = Math.random() * total, rarity = rars[rars.length - 1];
    for (let i = 0; i < rars.length; i++) { r -= ws[i]; if (r <= 0) { rarity = rars[i]; break; } }
    const card = byR[rarity][Math.floor(Math.random() * byR[rarity].length)];
    save.shards -= tier.cost;
    const prev = save.gacha[card.id] || 0;
    save.gacha[card.id] = prev + 1;
    save.gachaPulls = (save.gachaPulls || 0) + 1;
    saveGame();
    checkAch();
    gachaResult = { tier, card, prev, next: prev + 1 };
    gachaOpen = true;

    $('gr-kicker').textContent = '星辉祈愿 · ' + tier.name;
    $('gr-sub').textContent = rarity === 'legendary' ? '星辉璀璨——传说卡牌降临！' : rarity === 'epic' ? '星辉涌动，史诗卡牌现身！' : (prev === 0 ? '新的初始卡牌加入了你的营地。' : '同一张卡牌再次回应了你。');
    const cardEl = $('gr-card');
    cardEl.className = 'gr-card rarity-' + card.rarity;
    void cardEl.offsetWidth;
    $('gr-rarity').textContent = RARITY[card.rarity].name;
    $('gr-icon').src = ART.iconUrl[card.icon];
    $('gr-name').textContent = card.name;
    $('gr-gain').textContent = upgradeGain(card, prev + 1);
    let st;
    if (prev === 0) st = '新卡牌！每局开局自带 Lv.1（上限 ' + card.max + ' 层）';
    else st = '重复卡牌：初始层数 Lv.' + prev + ' → Lv.' + (prev + 1) + '（上限 ' + card.max + ' 层）';
    if (prev + 1 >= card.max) st += ' · 已满层';
    $('gr-state').textContent = st;
    const againBtn = $('btn-gacha-again');
    const canAgain = save.shards >= tier.cost && gachaPool(tier).length > 0;
    againBtn.textContent = canAgain ? '再抽一次 · ' + tier.cost : (gachaPool(tier).length ? '星屑不足' : '该池已满层');
    againBtn.disabled = !canAgain;
    $('btn-gacha-close').textContent = '收下卡牌';
    $('screen-gacha').classList.remove('hidden');
    refreshTitle();
    audio.sfx(rarity === 'legendary' ? 'gachaGold' : 'gacha');
    return true;
  }

  function closeGacha() {
    if (!gachaOpen) return;
    gachaOpen = false;
    $('screen-gacha').classList.add('hidden');
    audio.sfx('ui');
    refreshTitle();
  }

  /* ============================================================
   *  星辉祈愿独立页：鼠标左滑进入 / 右滑返回，渐入渐出
   * ============================================================ */
  function resetWishUi() {
    wishOpen = false;
    clearTimeout(wishTimer);
    const w = $('screen-wish');
    if (w) { w.classList.add('hidden'); w.classList.remove('show'); }
    const t = $('screen-title');
    if (t) t.classList.remove('wish-behind');
  }
  function openWish() {
    if (state !== 'menu' || wishOpen || guideOpen || gachaOpen || saveOpen || achOpen || newbieOpen) return false;
    ensureAudio();
    wishOpen = true;
    clearTimeout(wishTimer);
    const el = $('screen-wish');
    el.classList.remove('hidden');
    void el.offsetWidth; // 先以隐藏态完成布局，再加 show 触发渐入
    el.classList.add('show');
    $('screen-title').classList.add('wish-behind');
    renderGachaPanel();
    if ($('wish-shards')) $('wish-shards').textContent = String(save.shards);
    audio.sfx('wishOpen');
    return true;
  }
  function closeWish() {
    if (!wishOpen) return false;
    ensureAudio();
    wishOpen = false;
    const el = $('screen-wish');
    el.classList.remove('show');
    $('screen-title').classList.remove('wish-behind');
    clearTimeout(wishTimer);
    wishTimer = setTimeout(() => { if (!wishOpen) el.classList.add('hidden'); }, 380);
    audio.sfx('wishClose');
    return true;
  }
  function bindWishSwipe() {
    const sw = { active: false, id: null, x: 0, y: 0, source: '' };
    const start = source => e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('button, a, input, .overlay, .modal')) return;
      sw.active = true; sw.id = e.pointerId; sw.x = e.clientX; sw.y = e.clientY; sw.source = source;
    };
    const move = e => {
      if (!sw.active || (sw.id !== null && e.pointerId !== sw.id)) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.25) return; // 纵向滑动不触发
      const threshold = Math.max(56, 74 * uiScale);
      if (sw.source === 'title' && dx <= -threshold) {
        sw.active = false;
        openWish();
      } else if (sw.source === 'wish' && dx >= threshold) {
        sw.active = false;
        closeWish();
      }
    };
    const end = () => { sw.active = false; sw.id = null; };
    $('screen-title').addEventListener('pointerdown', start('title'));
    $('screen-wish').addEventListener('pointerdown', start('wish'));
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  function onCharClick(ch) {
    ensureAudio();
    if (!isCharUnlocked(ch)) {
      if (save.shards >= ch.cost) {
        save.shards -= ch.cost;
        save.unlocked[ch.id] = true;
        selectedChar = ch.id;
        save.lastChar = ch.id;
        charPage = Math.floor(CHARACTERS.findIndex(c => c.id === ch.id) / 3);
        saveGame();
        checkAch();
        audio.sfx('chest');
        showToast('已解锁猎手「' + ch.name + '」！');
        if (menu) menu.hero = ART.hero[selectedChar];
        refreshTitle();
      } else {
        audio.sfx('error');
        let msg = '星屑不足，还需要 ' + (ch.cost - save.shards) + ' 枚';
        if (ch.unlockChapter !== undefined) msg += '；肃清第' + getChapterNum(ch.unlockChapter) + '级也可免费解锁';
        showToast(msg, 2400);
      }
      return;
    }
    if (selectedChar !== ch.id) {
      selectedChar = ch.id;
      save.lastChar = ch.id;
      saveGame();
      audio.sfx('ui');
      if (menu) menu.hero = ART.hero[selectedChar];
      refreshTitle();
    }
  }

  function onTalentClick(t) {
    ensureAudio();
    const rank = save.talents[t.id] || 0;
    if (rank >= t.costs.length) return;
    const cost = t.costs[rank];
    if (save.shards < cost) { audio.sfx('error'); return; }
    save.shards -= cost;
    save.talents[t.id] = rank + 1;
    saveGame();
    checkAch();
    audio.sfx('select');
    showToast(t.name + ' 提升至 ' + (rank + 1) + ' 级！');
    refreshTitle();
  }

  function openGuide() { if (achOpen || saveOpen || gachaOpen || wishOpen || newbieOpen) return; guideOpen = true; $('screen-guide').classList.remove('hidden'); audio.sfx('ui'); }
  function closeGuide() { guideOpen = false; $('screen-guide').classList.add('hidden'); }

  /* ============================================================
   *  一局游戏的状态初始化
   * ============================================================ */
  function blankGame() {
    return {
      seed: Math.floor(Math.random() * 1e9), stage: 0, stageNo: 0, runTime: 0, stageTime: 0,
      kills: 0, shards: 0, damageDealt: 0, shotsFired: 0, shotsHit: 0,
      enemies: [], bullets: [], eBullets: [], pickups: [], particles: [], texts: [], hazards: [], rings: [], afterimages: [], beams: [], obstacles: [],
      boss: null, bossSpawned: false, bossDefeated: false, stageCleared: false, stageSpec: null,
      pendingBossReveal: false, restoredCleared: false, portal: null,
      slowmoT: 0, deathT: 0, introT: 0, shake: 0, spawnT: 1, addSpawnT: 1.2,
      bg: null, ambient: [],
      stats: { damageTaken: 0, elites: 0, bosses: 0, chests: 0 },
      hpLost: false, stageHpLost: false, dashUsed: 0, runPicks: 0,
    };
  }

  function makePlayer(charId) {
    const ch = CHARACTERS.find(c => c.id === charId) || CHARACTERS[0];
    const tal = save.talents || {};
    const forR = tal.for || 0, critR = tal.crit || 0, guardR = tal.guard || 0, leechR = tal.leech || 0, dashR = tal.dash || 0;
    const p = {
      char: ch, x: A.x + A.w / 2, y: A.y + A.h / 2 + 40, r: 4.5,
      baseAtk: ch.dmg * (1 + 0.06 * (tal.atk || 0)), atkMul: 1,
      baseRate: ch.rate, rateMul: 1,
      baseSpeed: ch.speed * (1 + 0.04 * (tal.agi || 0)), speedMul: 1,
      maxHp: ch.hp + 12 * (tal.vit || 0), hp: 0,
      shield: 0, shieldMax: 8 * guardR, dmgReduce: Math.min(0.5, 0.02 * guardR), dmgTaken: 1,
      crit: Math.min(0.9, ch.crit + 0.02 * critR), critMul: ch.critMul + 0.08 * critR, pierce: 0,
      multishot: ch.special === 'twin' ? 2 : (ch.special === 'blaze' ? 3 : 1),
      pickup: 30 * (1 + 0.15 * forR), xpMul: 1 + 0.08 * forR,
      killHeal: 0.6 * leechR, dashCdMul: Math.max(0.5, 1 - 0.08 * dashR),
      slowStrength: ch.special === 'frost' ? 0.3 : 0, slowDur: ch.special === 'frost' ? 1.4 : 0,
      burn: ch.special === 'blaze' ? 0.12 : 0, explodeOnKill: 0, orbs: 0, bounce: 0, giant: 0, execute: 0, echo: false, thorns: 0,
      regen: 0, shardMul: 1, bossDmg: 1, dmgAmp: 1, revive: 0,
      level: 1, xp: 0, xpNext: xpNeed(1), pendingLevels: 0, upgrades: {}, gachaInit: {},
      invuln: 0, hurtFlash: 0, dashT: 0, dashCd: 0, dashCdMax: 2.4, dashDirX: 0, dashDirY: 1, dashGhostT: 0,
      fireT: 0, shotCount: 0, aimAngle: -Math.PI / 2, facing: 1, orbAngle: 0, moving: false, stepT: 0,
      kx: 0, ky: 0, dead: false, footT: 0,
    };
    // 祈愿抽到的初始卡牌：每局开局自动生效
    for (const u of UPGRADES) {
      const n = Math.min(u.max, (save.gacha && save.gacha[u.id]) || 0);
      if (n > 0) {
        p.gachaInit[u.id] = n;
        p.upgrades[u.id] = n;
        for (let i = 1; i <= n; i++) u.apply(p, i);
      }
    }
    p.hp = p.maxHp;
    p.shield = p.shieldMax;
    return p;
  }

  /* ============================================================
   *  流程：开始 / 加载关卡 / 暂停 / 结算
   * ============================================================ */
  function startRun(chapterIdx) {
    ensureAudio();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    resetWishUi();
    guideOpen = false; gachaOpen = false; saveOpen = false; achOpen = false; pendingClearSlot = -1;
    clearTimeout(clearConfirmTimer);
    tutorial = null; newbieOpen = false; hideTutPanel();
    recentAch = [];
    clearAchToast();
    const wantCh = chapterIdx === undefined ? selectedChapter : chapterIdx;
    selectedChapter = isChapterUnlocked(wantCh) ? wantCh : 0;
    save.lastChapter = selectedChapter;
    slotStore.slots[slotStore.active].runs[selectedChapter] = null;
    runSaveT = 4;
    clearKeys(); mouse.down = false;
    clearTimeout(bannerTimer); clearTimeout(toastTimer);
    ['screen-title', 'screen-end', 'screen-pause', 'screen-cards', 'screen-guide', 'screen-gacha', 'screen-save', 'screen-ach', 'screen-newbie', 'screen-tut-done'].forEach(id => $(id).classList.add('hidden'));
    ['stage-banner', 'stage-intro', 'toast'].forEach(id => $(id).classList.add('hidden'));
    $('hud').classList.remove('hidden');
    canvas.classList.add('playing');
    nextId = 1;
    currentCards = null;
    pendingStageToast = '';
    pendingPickToast = '';
    game = blankGame();
    player = makePlayer(selectedChar);
    stage = selectedChapter; stageNo = 0;
    game.stage = stage; game.stageNo = 0;
    $('hud-portrait').src = ART.heroUrl[selectedChar];
    $('boss-bar').classList.add('hidden');
    const hintEl = $('hud-hint');
    hintEl.classList.remove('fade');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hintEl.classList.add('fade'), 12000);
    loadStage(stage, 0);
    updateHud(true);
    buildHudChips();
    if (window.__ES && __ES.sync) __ES.sync();
  }

  function showStageIntro(bio) {
    const spec = game.stageSpec;
    const el = $('stage-intro');
    const cn = getChapterNum(stage);
    let num, name, sub, tip;
    if (spec.type === 'boss') {
      const bd = BOSSES[spec.bossKey];
      num = '第' + cn + '级 · 第 ' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关 · 首领战';
      name = bd.name;
      sub = bd.title + ' · ' + bio.name;
      tip = bd.intro;
    } else if (spec.type === 'elite') {
      const bd = BOSSES[spec.bossKey];
      num = '第' + cn + '级 · 第 ' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关 · ' + spec.label;
      name = '精英 · ' + bd.name;
      sub = (stageNo === STAGES_PER_CHAPTER - 2 ? '强化精英守卫 · ' : '精英守卫挡路 · ') + '击败即可开启星门 · ' + bio.name;
      tip = bio.tip;
    } else {
      num = '第' + cn + '级 · ' + bio.name + ' · 第 ' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关';
      name = bio.name + ' · 第 ' + (stageNo + 1) + ' 关';
      sub = spec.label + ' · 坚持 ' + spec.duration + ' 秒清剿敌潮';
      tip = bio.tip;
    }
    el.querySelector('.intro-num').textContent = num;
    el.querySelector('.intro-name').textContent = name;
    el.querySelector('.intro-sub').textContent = sub;
    let fl = el.querySelector('.intro-flavor');
    if (!fl) { fl = document.createElement('div'); fl.className = 'intro-flavor'; el.appendChild(fl); }
    fl.textContent = '“' + tip + '”';
    el.classList.remove('hidden');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  function loadStage(chapterIdx, levelIdx) {
    stage = clamp(chapterIdx, 0, BIOMES.length - 1);
    stageNo = clamp(levelIdx === undefined ? 0 : levelIdx, 0, STAGES_PER_CHAPTER - 1);
    const bio = BIOMES[stage];
    const spec = getStageSpec(stage, stageNo);
    game.stage = stage; game.stageNo = stageNo; game.stageSpec = spec;
    game.stageTime = 0; game.stageCleared = false; game.pendingBossReveal = false; game.restoredCleared = false;
    game.stageHpLost = false; // 单关无伤标记：仅在本关实际扣除生命时置真
    game.bossSpawned = false; game.bossDefeated = false; game.boss = null; game.portal = null;
    game.enemies.length = 0; game.bullets.length = 0; game.eBullets.length = 0; game.pickups.length = 0;
    game.particles.length = 0; game.texts.length = 0; game.hazards.length = 0; game.rings.length = 0; game.afterimages.length = 0; game.beams.length = 0;
    const sseed = (game.seed + stage * 10007 + stageNo * 719) >>> 0;
    game.obstacles = genObstacles(stage, sseed);
    game.bg = buildBackground(stage, sseed);
    game.ambient = initAmbient(bio);
    game.spawnT = 0.7; game.addSpawnT = 2.0; game.shake = 0; game.slowmoT = 0;
    const p = player;
    p.x = A.x + A.w / 2; p.y = A.y + A.h / 2 + 40;
    p.invuln = 1.2; p.hurtFlash = 0; p.dashT = 0; p.dashCd = 0; p.fireT = 0; p.kx = 0; p.ky = 0;
    p.shield = p.shieldMax;
    p.aimAngle = -Math.PI / 2; p.facing = 1;
    $('boss-bar').classList.add('hidden');
    $('boss-bar').classList.remove('enraged', 'cleared');
    $('boss-phase').textContent = '';
    showStageIntro(bio);
    state = 'intro';
    game.introT = spec.type === 'wave' ? 1.45 : 2.0;
    audio.playMusic(bio.music);
    if (spec.type !== 'wave') {
      spawnStageBoss(spec);
      game.pendingBossReveal = true;
    }
    runSaveT = 4;
    updateHud(true);
    buildHudChips();
    saveRunSnapshot();
    checkAch();
  }

  function pauseGame() {
    if (state !== 'fight' && state !== 'intro') return;
    state = 'paused';
    saveRunSnapshot();
    mouse.down = false; clearKeys();
    canvas.classList.remove('playing');
    renderPause();
    refreshTutPanel();
    $('screen-pause').classList.remove('hidden');
    audio.sfx('ui');
  }
  function resumeGame() {
    if (state !== 'paused') return;
    $('screen-pause').classList.add('hidden');
    state = game.introT > 0 ? 'intro' : 'fight';
    canvas.classList.add('playing');
    lastTime = performance.now();
    refreshTutPanel();
  }

  function chipsHtml() {
    if (!player) return '';
    const order = [];
    for (const u of UPGRADES) if (player.upgrades[u.id]) order.push(u);
    if (!order.length) return '';
    return order.map(u => {
      const cur = player.upgrades[u.id] || 0;
      const init = (player.gachaInit && player.gachaInit[u.id]) || 0;
      if (u.id === 'revive' && cur > 0 && !(player.revive > 0)) {
        return '<div class="chip ' + u.rarity + ' spent" title="' + u.name + ' · 已触发（本局免死次数已耗尽）"><img src="' + ART.iconUrl[u.icon] + '" alt=""><b>0</b></div>';
      }
      const parts = [];
      if (init > 0) parts.push('初始自带 ' + init + ' 层');
      if (cur - init > 0) parts.push('本局获得 ' + (cur - init) + ' 层');
      const tip = u.name + ' · ' + (parts.length ? parts.join(' + ') + ' · ' : '') + '当前：' + upgradeGain(u, cur) + '（' + u.desc + '）';
      return '<div class="chip ' + u.rarity + (init > 0 ? ' initial' : '') + '" title="' + tip + '"><img src="' + ART.iconUrl[u.icon] + '" alt=""><b>' + cur + '</b></div>';
    }).join('');
  }
  function buildHudChips() {
    const html = chipsHtml();
    $('hud-build').innerHTML = html || '<div class="chip" style="display:none"></div>';
    // 只有本局真正选过新祝福才隐藏新手提示；仅靠初始卡牌开局时仍保留提示
    const hasRunUpgrade = Object.keys(player.upgrades).some(id => (player.upgrades[id] || 0) > ((player.gachaInit && player.gachaInit[id]) || 0));
    const cardCount = Object.keys(player.upgrades).filter(id => (player.upgrades[id] || 0) > 0).length;
    if (hasRunUpgrade || cardCount > 10) $('hud-hint').classList.add('fade');
  }
  function renderPause() {
    const bio = BIOMES[stage];
    const cn = getChapterNum(stage);
    const initCount = gachaInitCount();
    const tut = inTutorial();
    $('btn-resume').textContent = tut ? '继续教学' : '继续战斗';
    $('btn-restart').textContent = tut ? '重新开始教学' : '重新开始';
    $('btn-abandon').textContent = tut ? '退出教学' : '放弃本局';
    $('btn-save-exit').classList.toggle('hidden', tut);
    const ctrl = $('pause-controls');
    if (ctrl) ctrl.textContent = tut
      ? '「重新开始教学」会从第 1 步重新开始；「退出教学」返回营地，不结算星屑、不影响正式冒险进度'
      : '「保存并回营地」会保留当前关卡与构筑，可在主页继续；「放弃本局」按当前进度结算星屑并结束冒险';
    if (tut) {
      $('pause-summary').innerHTML =
        '<span class="pause-stat">新手教程 · 第 <b>' + (tutorial.step + 1) + ' / ' + TUTORIAL_STEPS.length + '</b> 步</span>' +
        '<span class="pause-stat">当前：<b>' + TUTORIAL_STEPS[tutorial.step].title + '</b></span>' +
        '<span class="pause-stat">目标：<b>' + tutGoalInfo().text.replace('✔ ', '') + '</b></span>';
      const thtml = chipsHtml();
      $('pause-build').innerHTML = thtml || '<span class="empty-build">完成第 5 步「升级选卡」后这里会显示获得的祝福</span>';
      return;
    }
    $('pause-summary').innerHTML =
      '<span class="pause-stat">第' + cn + '级 · ' + bio.name + '</span>' +
      '<span class="pause-stat">第 <b>' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + '</b> 关</span>' +
      '<span class="pause-stat">等级 <b>Lv.' + player.level + '</b></span>' +
      '<span class="pause-stat">击杀 <b>' + game.kills + '</b></span>' +
      '<span class="pause-stat">用时 <b>' + fmtTime(game.runTime) + '</b></span>' +
      '<span class="pause-stat">星屑 <b>' + game.shards + '</b></span>' +
      (initCount > 0 ? '<span class="pause-stat">初始卡牌 <b>' + initCount + '</b> 层</span>' : '');
    const html = chipsHtml();
    $('pause-build').innerHTML = html || '<span class="empty-build">还没有获得星辉祝福</span>';
  }
  function gachaInitCount() {
    let n = 0; for (const k in player.gachaInit) n += player.gachaInit[k]; return n;
  }

  function fmtBig(n) {
    n = Math.round(n);
    if (n >= 100000) return (n / 10000).toFixed(1) + '万';
    return String(n);
  }

  function endRun(won, opts) {
    opts = opts || {};
    if (inTutorial()) { exitTutorial(); return; } // 教学关不走结算
    if (state === 'ending' || state === 'end') return;
    state = 'ending';
    mouse.down = false; clearKeys();
    const bio = BIOMES[stage];
    const cn = getChapterNum(stage);
    const chapterBonus = won ? getChapterClearBonus(stage) : 0;
    const progressBonus = won ? 0 : Math.round(stageNo * 6);
    const killBonus = Math.floor(game.kills * 0.1);
    const total = game.shards + chapterBonus + progressBonus + killBonus;
    save.shards += total;
    save.runs += 1;
    const unlockedNotes = [];
    if (won) {
      save.wins += 1;
      if (stage === BIOMES.length - 1) save.fullWins = (save.fullWins || 0) + 1;
      save.chapterBest[stage] = STAGES_PER_CHAPTER;
      if (save.counters && player) {
        const cid = player.char.id;
        save.counters.charClears[cid] = (save.counters.charClears[cid] || 0) + 1;
      }
      if (stage < BIOMES.length - 1) {
        save.chapterUnlocked[stage + 1] = true;
        unlockedNotes.push('新大级解锁：第' + getChapterNum(stage + 1) + '级 · ' + BIOMES[stage + 1].name);
      }
      for (const ch of CHARACTERS) {
        if (ch.unlockChapter === stage && !save.unlocked[ch.id]) {
          save.unlocked[ch.id] = true;
          unlockedNotes.push('新猎手解锁：' + ch.name + '（' + ch.title + '）');
        }
      }
      if (stage < BIOMES.length - 1) { selectedChapter = stage + 1; save.lastChapter = stage + 1; }
    } else {
      save.chapterBest[stage] = Math.max(save.chapterBest[stage] || 0, stageNo);
    }
    if (save.counters && player) save.counters.maxLevel = Math.max(save.counters.maxLevel || 0, player.level);
    checkAch(won, true); // 结算时静默判定（含无伤通关、不借残影、赤手空拳等通关成就）
    const runAch = recentAch.map(achById).filter(Boolean);
    recentAch = [];
    clearAchToast(); // 结算面板会统一展示本次成就，收起尚未消失的局内弹条
    slotStore.slots[slotStore.active].runs[stage] = null; // 本局结束：清除当前大级的局内自动存档
    saveGame();

    ['screen-cards', 'screen-pause', 'screen-guide', 'screen-gacha', 'hud'].forEach(id => $(id).classList.add('hidden'));
    ['boss-bar', 'stage-banner', 'stage-intro', 'toast'].forEach(id => $(id).classList.add('hidden'));
    canvas.classList.remove('playing');
    audio.stopMusic();
    audio.sfx(won ? 'victory' : 'death');
    const finalWin = won && stage === BIOMES.length - 1;

    $('end-kicker').textContent = won ? (finalWin ? 'VICTORY' : 'CHAPTER CLEAR') : 'RUN OVER';
    const title = $('end-title');
    title.textContent = won ? (finalWin ? '星火归位' : '境地肃清') : (opts.abandon ? '暂别星途' : '星火熄灭');
    title.className = won ? 'victory' : 'defeat';
    let sub;
    if (won) {
      sub = finalWin ? '你击败了虚空之主，四境星火重归人间！' : '你击败了「' + BOSSES[bio.boss].name + '」，肃清了第' + cn + '级 · ' + bio.name + '！';
    } else if (opts.abandon) {
      sub = '你在第' + cn + '级 · ' + bio.name + ' · 第 ' + (stageNo + 1) + ' 关选择收队休整，星屑已安全带回营地。';
    } else {
      const where = game.boss && game.bossSpawned && !game.bossDefeated
        ? (game.boss.mini ? '精英「' : '首领「') + BOSSES[bio.boss].name + '」手中'
        : '第 ' + (stageNo + 1) + ' 关的敌潮中';
      sub = '你倒在了第' + cn + '级 · ' + bio.name + ' · ' + where + '，但带回了 ' + game.shards + ' 枚星屑。';
    }
    $('end-sub').textContent = sub;

    const reached = won ? STAGES_PER_CHAPTER : stageNo + 1;
    const stats = [
      ['Lv.' + player.level, '最终等级'],
      [String(game.kills), '击杀数'],
      [fmtBig(game.damageDealt), '造成伤害'],
      [fmtTime(game.runTime), '冒险用时'],
      [reached + ' / ' + STAGES_PER_CHAPTER, '第' + cn + '级 · 关卡'],
      [String(game.shards), '拾取星屑'],
    ];
    $('end-stats').innerHTML = stats.map(s => '<div class="end-stat"><div class="v">' + s[0] + '</div><div class="l">' + s[1] + '</div></div>').join('');
    const html = chipsHtml();
    $('end-build').innerHTML = html || '<span class="empty-build">还没有获得星辉祝福</span>';
    let breakdown = '局内收集 ' + game.shards;
    if (chapterBonus) breakdown += ' + 章节通关奖励 ' + chapterBonus;
    if (progressBonus) breakdown += ' + 前进奖励 ' + progressBonus;
    breakdown += ' + 击杀奖励 ' + killBonus + ' · 当前共有 ' + save.shards + ' 枚';
    if (unlockedNotes.length) breakdown += ' · ' + unlockedNotes.join(' · ');
    $('end-reward').innerHTML = '<b>+' + total + '</b> 星屑已带回营地<small>' + breakdown + '</small>';
    const achBox = $('end-ach');
    if (achBox) {
      if (runAch.length) {
        const ar = runAch.reduce((n, a) => n + a.reward, 0);
        achBox.innerHTML = '<div class="end-ach-title">本次新达成成就 · ' + runAch.length + ' 项 · 合计 <b>+' + ar + ' 星屑</b></div>' +
          '<div class="end-ach-list">' + runAch.map(a => '<div class="end-ach-item tier-' + a.tier + '"><img src="' + ART.iconUrl[a.icon] + '" alt=""><span class="ea-name">' + a.name + '</span><b>+' + a.reward + '</b></div>').join('') + '</div>';
        achBox.classList.remove('hidden');
      } else { achBox.innerHTML = ''; achBox.classList.add('hidden'); }
    }

    $('screen-end').classList.remove('hidden');
    state = 'end';
    refreshTitle();
    if (window.__ES && __ES.sync) __ES.sync();
  }

  function goHome() {
    state = 'menu';
    game = null; player = null; currentCards = null;
    gachaOpen = false; gachaResult = null; guideOpen = false;
    resetWishUi();
    saveOpen = false; achOpen = false; newbieOpen = false; pendingClearSlot = -1; clearTimeout(clearConfirmTimer);
    tutorial = null; hideTutPanel();
    clearAchToast();
    ['screen-end', 'screen-pause', 'screen-cards', 'screen-guide', 'screen-gacha', 'screen-save', 'screen-ach', 'screen-newbie', 'screen-tut-done', 'hud', 'stage-banner', 'stage-intro', 'toast'].forEach(id => $(id).classList.add('hidden'));
    $('screen-title').classList.remove('hidden');
    canvas.classList.remove('playing');
    if (!isChapterUnlocked(selectedChapter)) selectedChapter = 0;
    refreshTitle();
    initMenuScene();
    if (audio.ctx) audio.playMusic('menu');
    if (window.__ES && __ES.sync) __ES.sync();
  }

  /* ============================================================
   *  升级选卡
   * ============================================================ */
  function rollCards(n) {
    const pool = UPGRADES.filter(u => (player.upgrades[u.id] || 0) < u.max);
    const chosen = [];
    const wRarity = {
      common: Math.max(20, 52 - stage * 4), rare: 30,
      epic: 13 + stage * 2.2, legendary: 3.5 + stage * 1.3,
    };
    while (chosen.length < n && pool.length) {
      // 先按品质权重抽取品质组，再在组内等概率抽取，保证传说/史诗的稀有度符合预期
      const groups = {};
      for (const u of pool) { (groups[u.rarity] = groups[u.rarity] || []).push(u); }
      const rarities = Object.keys(groups);
      let total = 0; const ws = rarities.map(k => { const w = wRarity[k] || 10; total += w; return w; });
      let r = Math.random() * total, rarity = rarities[rarities.length - 1];
      for (let i = 0; i < rarities.length; i++) { r -= ws[i]; if (r <= 0) { rarity = rarities[i]; break; } }
      const arr = groups[rarity];
      const u = arr[Math.floor(Math.random() * arr.length)];
      chosen.push(u);
      pool.splice(pool.indexOf(u), 1);
    }
    return chosen;
  }

  /* —— 祝福卡牌：本次提升 + 升级后数值变化 —— */
  function statSnapshot(p) {
    return {
      atk: p.baseAtk * p.atkMul, rate: p.baseRate * p.rateMul, speed: p.baseSpeed * p.speedMul,
      maxHp: p.maxHp, crit: p.crit * 100, critDmg: p.critMul * 100,
      multishot: p.multishot, pierce: p.pierce, slow: p.slowStrength * 100, slowDur: p.slowDur,
      dmgReduce: p.dmgReduce * 100, shieldMax: p.shieldMax, killHeal: p.killHeal,
      burn: p.burn * 100, explode: p.explodeOnKill * 100, orbs: p.orbs, bounce: p.bounce,
      execute: p.execute * 100, echo: p.echo ? 1 : 0, pickup: p.pickup, xp: p.xpMul * 100,
      dashCd: 2.4 * p.dashCdMul, thorns: p.thorns * 100, dmgTaken: p.dmgTaken * 100,
      regen: p.regen, shard: (p.shardMul || 1) * 100, bossDmg: (p.bossDmg || 1) * 100,
      dmgAmp: (p.dmgAmp || 1) * 100, revive: p.revive || 0,
    };
  }
  const PREVIEW_STATS = [
    ['atk', '攻击力', v => v.toFixed(1)],
    ['rate', '攻击速度', v => v.toFixed(2) + ' 次/秒'],
    ['speed', '移动速度', v => v.toFixed(0)],
    ['maxHp', '生命上限', v => v.toFixed(0)],
    ['crit', '暴击率', v => v.toFixed(0) + '%'],
    ['critDmg', '暴击伤害', v => v.toFixed(0) + '%'],
    ['multishot', '弹丸数', v => v.toFixed(0) + ' 枚'],
    ['pierce', '穿透', v => v.toFixed(0)],
    ['slow', '寒霜减速', v => v.toFixed(0) + '%'],
    ['slowDur', '寒霜持续', v => v.toFixed(1) + ' 秒'],
    ['dmgReduce', '减伤', v => v.toFixed(0) + '%'],
    ['shieldMax', '护盾上限', v => v.toFixed(0)],
    ['killHeal', '击杀回复', v => v.toFixed(1)],
    ['burn', '灼烧伤害', v => v.toFixed(0) + '%'],
    ['explode', '击杀星爆', v => v.toFixed(0) + '%'],
    ['orbs', '环绕星灵', v => v.toFixed(0) + ' 颗'],
    ['bounce', '弹射次数', v => v.toFixed(0)],
    ['execute', '斩杀线', v => v > 0 ? '≤' + v.toFixed(0) + '%' : '未激活'],
    ['echo', '回响星环', v => v > 0 ? '已激活' : '未激活'],
    ['dashCd', '冲刺冷却', v => v.toFixed(2) + ' 秒'],
    ['thorns', '受击星爆', v => v.toFixed(0) + '%'],
    ['dmgTaken', '承受伤害', v => v.toFixed(0) + '%'],
    ['pickup', '拾取范围', v => v.toFixed(0)],
    ['xp', '经验获取', v => v.toFixed(0) + '%'],
    ['regen', '每秒回复', v => v.toFixed(2) + ' 生命'],
    ['shard', '星屑收益', v => v.toFixed(0) + '%'],
    ['bossDmg', '精英/首领伤害', v => v.toFixed(0) + '%'],
    ['dmgAmp', '伤害增幅', v => '+' + Math.max(0, Math.round(v - 100)) + '%'],
    ['revive', '不屈星魂', v => v > 0 ? '可免死 ' + v + ' 次' : '未激活'],
  ];
  function previewLines(u, nextStack) {
    const before = statSnapshot(player);
    const tmp = Object.assign({}, player, { upgrades: Object.assign({}, player.upgrades) });
    u.apply(tmp, nextStack);
    const after = statSnapshot(tmp);
    const lines = [];
    for (const [key, label, fmt] of PREVIEW_STATS) {
      const b = before[key], a = after[key];
      if (Math.abs(a - b) > 0.0001) lines.push({ label, before: fmt(b), after: fmt(a) });
    }
    return lines.slice(0, 4);
  }

  function openLevelUp() {
    if (state !== 'fight' && state !== 'choosing') return false;
    if (player.pendingLevels <= 0) return false;
    const cards = rollCards(3);
    if (!cards.length) {
      player.pendingLevels = 0;
      if (state === 'choosing') { state = 'fight'; canvas.classList.add('playing'); }
      return false;
    }
    state = 'choosing';
    mouse.down = false; clearKeys();
    currentCards = cards;
    saveRunSnapshot(); // 升级选卡时也记录：关掉页面后回来仍保留这次升级
    $('cards-level').textContent = 'Lv.' + player.level + (player.pendingLevels > 1 ? '  ×' + player.pendingLevels : '');
    $('card-list').innerHTML = currentCards.map((u, i) => {
      const cur = player.upgrades[u.id] || 0;
      const next = cur + 1;
      const stackTxt = cur > 0 ? 'Lv.' + cur + ' → Lv.' + next + ' · 上限 ' + u.max + ' 层' : '新祝福 · Lv.1 · 上限 ' + u.max + ' 层';
      const lines = previewLines(u, next);
      const pv = '<div class="pv-title">升级后变化</div>' + (lines.length
        ? lines.map(l => '<div class="pv-line"><span class="pv-name">' + l.label + '</span><span class="pv-val">' + l.before + '<span class="pv-arrow">→</span><span class="pv-after">' + l.after + '</span></span></div>').join('')
        : '<div class="pv-line"><span class="pv-name">效果已生效</span></div>');
      return '<button class="card rarity-' + u.rarity + '" data-idx="' + i + '">' +
        '<div class="card-rarity">' + RARITY[u.rarity].name + '</div>' +
        '<div class="card-icon"><img src="' + ART.iconUrl[u.icon] + '" alt=""></div>' +
        '<div class="card-name">' + u.name + '</div>' +
        '<div class="card-stack">' + stackTxt + '</div>' +
        '<div class="card-gain"><b>本次提升</b>' + upgradeGain(u, next) + '</div>' +
        '<div class="card-desc">' + u.desc + '</div>' +
        '<div class="card-preview">' + pv + '</div>' +
        '<div class="card-key">按 <b>' + (i + 1) + '</b> 选择</div></button>';
    }).join('');
    $('card-list').querySelectorAll('.card').forEach(btn => {
      btn.onclick = () => selectCard(parseInt(btn.dataset.idx, 10));
    });
    $('screen-cards').classList.remove('hidden');
    canvas.classList.remove('playing');
    audio.sfx('levelup');
    updateHud(true);
    return true;
  }

  function selectCard(idx) {
    if (state !== 'choosing' || !currentCards || !currentCards[idx]) return;
    const u = currentCards[idx];
    const prev = player.upgrades[u.id] || 0;
    player.upgrades[u.id] = prev + 1;
    u.apply(player, prev + 1);
    player.pendingLevels = Math.max(0, player.pendingLevels - 1);
    game.runPicks = (game.runPicks || 0) + 1;
    if (inTutorial()) tutorial.cardPicked = true;
    pendingPickToast = '获得「' + u.name + '」Lv.' + (prev + 1) + ' · ' + upgradeGain(u, prev + 1);
    audio.sfx('select');
    burst(player.x, player.y - 4, '#ffe27a', 14, 75);
    addRing(player.x, player.y, 26, '#ffe27a', 0.32);
    buildHudChips();
    updateHud(true);
    $('screen-cards').classList.add('hidden');
    currentCards = null;
    state = 'fight';
    if (player.pendingLevels > 0 && openLevelUp()) return;
    if (pendingPickToast) { showToast(pendingPickToast, 1800); pendingPickToast = ''; }
    canvas.classList.add('playing');
    lastTime = performance.now();
    if (state === 'fight') saveRunSnapshot();
    checkAch();
  }

  /* ============================================================
   *  玩家：移动、冲刺、射击
   * ============================================================ */
  function resolveWorld(obj) {
    for (const o of game.obstacles) {
      const cy = o.y - 3;
      let dx = obj.x - o.x, dy = obj.y - cy;
      const rr = o.r + obj.r; const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr) {
        let d = Math.sqrt(d2);
        if (d < 0.001) { dx = 1; dy = 0; d = 1; }
        const push = rr - d;
        obj.x += dx / d * push; obj.y += dy / d * push;
      }
    }
    obj.x = clamp(obj.x, A.x + obj.r, A.x + A.w - obj.r);
    obj.y = clamp(obj.y, A.y + obj.r, A.y + A.h - obj.r);
  }

  function tryDash() {
    const p = player;
    if (!p || p.dead || state !== 'fight' || p.dashCd > 0 || p.dashT > 0) return;
    let dx = 0, dy = 0;
    if (keys.KeyA || keys.ArrowLeft) dx--;
    if (keys.KeyD || keys.ArrowRight) dx++;
    if (keys.KeyW || keys.ArrowUp) dy--;
    if (keys.KeyS || keys.ArrowDown) dy++;
    if (!dx && !dy) { dx = Math.cos(p.aimAngle); dy = Math.sin(p.aimAngle); }
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    p.dashDirX = dx; p.dashDirY = dy; p.dashT = 0.16;
    p.dashCd = 2.4 * p.dashCdMul; p.dashCdMax = p.dashCd; p.dashGhostT = 0;
    p.invuln = Math.max(p.invuln, 0.34);
    game.dashUsed = (game.dashUsed || 0) + 1;
    addRing(p.x, p.y, 15, '#8ff0ff', 0.24);
    for (let i = 0; i < 8; i++) {
      const a = Math.atan2(-dy, -dx) + rand(-0.8, 0.8);
      addParticle(p.x + rand(-3, 3), p.y + rand(-2, 4), Math.cos(a) * rand(25, 70), Math.sin(a) * rand(25, 70), rand(0.2, 0.4), rand(1, 2), '#bff4ff', 0, true);
    }
    audio.sfx('dash');
  }

  function updatePlayer(dt) {
    const p = player;
    p.invuln = Math.max(0, p.invuln - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    p.stepT -= dt;

    // 回春星露：战斗中缓慢回复生命（不会超过上限）
    if (p.regen > 0 && p.hp > 0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + p.regen * dt);
      p.regenAcc = (p.regenAcc || 0) + dt;
      if (p.regenAcc >= 1.25) {
        p.regenAcc = 0;
        addFloatText(p.x, p.y - 16, '+' + p.regen.toFixed(2).replace(/\.?0+$/, ''), '#8be28b', false);
      }
    }

    // 击退速度
    p.x += p.kx * dt; p.y += p.ky * dt;
    const kd = Math.exp(-7 * dt); p.kx *= kd; p.ky *= kd;

    let dx = 0, dy = 0;
    if (keys.KeyA || keys.ArrowLeft) dx--;
    if (keys.KeyD || keys.ArrowRight) dx++;
    if (keys.KeyW || keys.ArrowUp) dy--;
    if (keys.KeyS || keys.ArrowDown) dy++;

    if (p.dashT > 0) {
      p.dashT -= dt;
      p.x += p.dashDirX * 270 * dt; p.y += p.dashDirY * 270 * dt;
      p.dashGhostT -= dt;
      if (p.dashGhostT <= 0) {
        p.dashGhostT = 0.028;
        game.afterimages.push({ x: p.x, y: p.y, life: 0.22, max: 0.22, spr: ART.hero[p.char.id], flip: p.facing < 0 });
      }
      if (dx) p.facing = dx > 0 ? 1 : -1;
      p.moving = false;
    } else {
      if (dx || dy) {
        const l = Math.hypot(dx, dy); dx /= l; dy /= l;
        const sp = p.baseSpeed * p.speedMul;
        p.x += dx * sp * dt; p.y += dy * sp * dt;
        if (dx) p.facing = dx > 0 ? 1 : -1;
        p.moving = true;
        if (p.stepT <= 0) {
          p.stepT = 0.13;
          addParticle(p.x - dx * 3 + rand(-2, 2), p.y + 6, -dx * 10 + rand(-6, 6), rand(-12, -3), 0.3, 1, 'rgba(255,255,255,.45)', 0, false);
        }
      } else p.moving = false;
    }
    resolveWorld(p);

    // 瞄准：鼠标按住优先，否则自动锁定最近敌人
    let target = null, best = 1e9;
    const R2 = 178 * 178;
    for (const e of game.enemies) {
      if (e.dead) continue;
      const ex = e.x - p.x, ey = e.y - p.y; let d2 = ex * ex + ey * ey;
      if (e.isBoss) d2 *= 0.55; // 首领在范围内时略微优先锁定
      if (d2 < best) { best = d2; target = e; }
    }
    let aiming = false, ang = p.aimAngle;
    if (mouse.down) { ang = Math.atan2(mouse.y - (p.y - 4), mouse.x - p.x); aiming = true; }
    else if (target && best <= R2) { ang = Math.atan2(target.y - (p.y - 4), target.x - p.x); aiming = true; }
    if (aiming) p.aimAngle = ang;

    p.fireT = Math.max(0, p.fireT - dt);
    if (aiming && p.fireT <= 0 && !p.dead) {
      playerShoot(p.aimAngle);
      // 教程「手动瞄准」：按住鼠标左键的射击才计入
      if (tutorial && tutorial.active && TUTORIAL_STEPS[tutorial.step].id === 'aim' && mouse.down) tutorial.manualShots++;
      p.fireT = Math.max(0.055, 1 / (p.baseRate * p.rateMul));
    }

    // 环绕星灵
    p.orbAngle += dt * 2.3;
    if (p.orbs > 0) updateOrbs(dt);
  }

  function playerShoot(angle) {
    const p = player;
    const special = p.char.special;
    p.shotCount++;
    const n = Math.max(1, p.multishot);
    const spread = special === 'blaze' ? 0.24 : 0.125;
    const dmgFactor = special === 'blaze' ? 0.82 : 1;
    const dmgBase = p.baseAtk * p.atkMul * dmgFactor;
    const col = special === 'frost' ? '#8be9ff' : special === 'gear' ? '#ffe08a' : special === 'storm' ? '#bfe9ff' : special === 'blaze' ? '#ff8a3d' : '#ffd166';
    const sx = p.x + Math.cos(angle) * 6, sy = p.y - 3 + Math.sin(angle) * 6;
    for (let i = 0; i < n; i++) {
      const a = angle + (i - (n - 1) / 2) * spread;
      const crit = Math.random() < p.crit;
      spawnPlayerBullet(sx, sy, a, dmgBase * (crit ? p.critMul : 1), crit, col, 1);
    }
    game.shotsFired += n;
    // 雷律：每第 5 次射击召来连锁落雷
    if (special === 'storm' && p.shotCount % 5 === 0) {
      castChainLightning();
    }
    if (p.echo && p.shotCount % 4 === 0) {
      const base = (p.shotCount * 0.41) % TAU;
      for (let k = 0; k < 8; k++) {
        const a = base + k * Math.PI / 4;
        const crit = Math.random() < p.crit;
        spawnPlayerBullet(p.x, p.y - 3, a, dmgBase * 0.6 * (crit ? p.critMul : 1), crit, '#ffcf4a', 0.85);
      }
      game.shotsFired += 8;
      addRing(p.x, p.y, 20, '#ffe27a', 0.24);
    }
    // 枪口火花
    const sparks = special === 'blaze' ? 5 : 3;
    for (let i = 0; i < sparks; i++) {
      const a = angle + rand(-0.6, 0.6);
      addParticle(sx, sy, Math.cos(a) * rand(20, 55), Math.sin(a) * rand(20, 55), rand(0.1, 0.22), 1, col, 0, true);
    }
    audio.sfx(special === 'frost' ? 'shootFrost' : special === 'gear' ? 'shootGear' : special === 'storm' ? 'shootStorm' : special === 'blaze' ? 'shootBlaze' : 'shoot');
  }

  function castChainLightning() {
    const p = player; const visited = new Set(); const dmg = p.baseAtk * p.atkMul * 0.9;
    let bx = p.x, by = p.y - 4, hops = 0;
    for (let hop = 0; hop < 3; hop++) {
      let best = null, bd = hop === 0 ? 170 * 170 : 100 * 100;
      for (const e of game.enemies) {
        if (e.dead || visited.has(e.id) || (e.isBoss && e.invuln)) continue;
        const d2 = (e.x - bx) * (e.x - bx) + (e.y - by) * (e.y - by);
        if (d2 < bd) { bd = d2; best = e; }
      }
      if (!best) break;
      visited.add(best.id); hops++;
      game.beams.push({ x1: bx, y1: by, x2: best.x, y2: best.y - 2, life: 0.24, maxLife: 0.24, color: '#9fe8ff', seed: Math.random() * 1000 });
      damageEnemy(best, dmg, { source: 'skill' });
      const k = best.isBoss ? 6 : 55; const ka = hop * 2.1 + 0.7;
      best.kx += Math.cos(ka) * k; best.ky += Math.sin(ka) * k;
      burst(best.x, best.y, '#bfe9ff', 7, 72); addRing(best.x, best.y, 15, '#9fe8ff', 0.22, 1);
      bx = best.x; by = best.y;
    }
    if (hops > 0) { audio.sfx('zap'); game.shake = Math.max(game.shake, 2); }
  }

  function spawnPlayerBullet(x, y, angle, dmg, crit, color, scale) {
    const p = player; const special = p.char.special;
    const isBlaze = special === 'blaze' && scale === 1;
    const isStorm = special === 'storm' && scale === 1;
    const speed = isBlaze ? 188 : (isStorm ? 228 : 214);
    const life = isBlaze ? 0.5 : 0.95;
    if (game.bullets.length > 150) return;
    game.bullets.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      r: (2.2 + 0.8 * p.giant + (isBlaze ? 0.4 : 0)) * scale, dmg, crit, pierce: p.pierce, hit: new Set(), bounce: p.bounce,
      scale, color, life, giant: p.giant, slowPow: p.slowStrength, slowDur: p.slowDur,
      burnDps: p.burn * p.atkMul * p.baseAtk, dead: false,
    });
  }

  function orbPositions() {
    const p = player; const arr = [];
    for (let i = 0; i < p.orbs; i++) {
      const a = p.orbAngle + i * TAU / Math.max(1, p.orbs);
      arr.push({ x: p.x + Math.cos(a) * 25, y: p.y - 1 + Math.sin(a) * 25 * 0.82 });
    }
    return arr;
  }

  function updateOrbs(dt) {
    const p = player; const orbs = orbPositions(); const dmg = p.baseAtk * p.atkMul * 0.65;
    for (const o of orbs) {
      for (const e of game.enemies) {
        if (e.dead || e.orbCd > 0) continue;
        const rr = e.r + 8;
        if ((e.x - o.x) * (e.x - o.x) + (e.y - o.y) * (e.y - o.y) < rr * rr) {
          e.orbCd = 0.45;
          damageEnemy(e, dmg, { source: 'orb' });
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          const k = e.isBoss ? 12 : 70; e.kx += Math.cos(a) * k; e.ky += Math.sin(a) * k;
          for (let i = 0; i < 3; i++) addParticle(o.x, o.y, rand(-35, 35), rand(-35, 35), 0.25, 1, '#ffe27a', 0, true);
        }
      }
    }
  }

  /* ============================================================
   *  效果：粒子 / 光环 / 飘字
   * ============================================================ */
  function addParticle(x, y, vx, vy, life, size, color, grav, glow) {
    if (game.particles.length > 340) return;
    game.particles.push({ x, y, vx, vy, life, maxLife: life, size: size || 1, color, grav: grav || 0, glow: !!glow, drag: true });
  }
  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, sp = speed * (0.3 + Math.random() * 0.8);
      addParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rand(0.22, 0.55), Math.random() < 0.32 ? 2 : 1, color, 0, true);
    }
  }
  function addRing(x, y, maxR, color, life, width) {
    if (game.rings.length > 60) game.rings.shift();
    game.rings.push({ x, y, maxR, color, life, maxLife: life, width: width || 2 });
  }
  function addDamageText(x, y, val, crit, color) {
    const life = crit ? 0.72 : 0.55;
    game.texts.push({ x: x + rand(-3, 3), y, val, scale: crit ? 2 : 1, color, life, maxLife: life, vy: -24 });
    if (game.texts.length > 75) game.texts.shift();
  }
  function addFloatText(x, y, str, color, crit) {
    const life = 0.9;
    game.texts.push({ x, y, val: str, scale: crit ? 2 : 1, color, life, maxLife: life, vy: -20 });
    if (game.texts.length > 75) game.texts.shift();
  }

  function updateEffects(dt) {
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const p = game.particles[i];
      p.life -= dt;
      if (p.life <= 0) { game.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt;
      if (p.drag) { const f = Math.exp(-3.2 * dt); p.vx *= f; p.vy *= f; }
    }
    for (let i = game.rings.length - 1; i >= 0; i--) {
      const r = game.rings[i]; r.life -= dt; if (r.life <= 0) game.rings.splice(i, 1);
    }
    for (let i = game.texts.length - 1; i >= 0; i--) {
      const t = game.texts[i]; t.life -= dt; t.y += t.vy * dt; t.vy *= Math.exp(-2 * dt); if (t.life <= 0) game.texts.splice(i, 1);
    }
    for (let i = game.afterimages.length - 1; i >= 0; i--) {
      const a = game.afterimages[i]; a.life -= dt; if (a.life <= 0) game.afterimages.splice(i, 1);
    }
    for (let i = game.beams.length - 1; i >= 0; i--) {
      const b = game.beams[i]; b.life -= dt; if (b.life <= 0) game.beams.splice(i, 1);
    }
    game.shake = Math.max(0, game.shake - dt * 28);
  }

  /* ============================================================
   *  伤害 / 击杀 / 掉落
   * ============================================================ */
  function healPlayer(amount, silent) {
    const p = player; if (!p || p.dead) return;
    const before = p.hp; p.hp = Math.min(p.maxHp, p.hp + amount);
    if (!silent && p.hp - before >= 1) addFloatText(p.x, p.y - 15, '+' + Math.round(p.hp - before), '#8be28b', false);
  }

  function damageEnemy(e, amount, opts) {
    opts = opts || {};
    if (!e || e.dead) return;
    if (e.isBoss && e.invuln) return;
    // 词条增伤：破界星辉（全伤害）与巨兽克星（精英 / 首领）
    let amp = (player && player.dmgAmp) || 1;
    if (e.isBoss || e.elite) amp *= (player && player.bossDmg) || 1;
    const dmg = Math.max(1, amount * amp);
    if (!inTutorial() && save.counters && dmg > save.counters.bigHit) {
      save.counters.bigHit = dmg;
      if (dmg >= BIG_HIT && !(save.ach && save.ach.big_hit)) checkAch();
    }
    e.hp -= dmg; e.hitFlash = 0.085;
    game.damageDealt += dmg;
    if (opts.source === 'bullet') {
      if (opts.crit) { audio.sfx('crit'); addDamageText(e.x, e.y - e.r - 4, Math.round(dmg), true, '#ffe066'); }
      else { audio.sfx('hit'); addDamageText(e.x, e.y - e.r - 4, Math.round(dmg), false, '#fff5dc'); }
      const col = e.isBoss ? e.bulletColor : (e.elite ? '#ffcf4a' : (BIOMES[stage].accent));
      for (let i = 0; i < 4; i++) addParticle(e.x + rand(-e.r, e.r), e.y + rand(-e.r, e.r), rand(-55, 55), rand(-65, 20), rand(0.15, 0.3), 1, col, 60, true);
    } else if (opts.source === 'burn') {
      if (Math.random() < 0.45) addDamageText(e.x, e.y - e.r - 4, Math.round(dmg), false, '#ffb05c');
    } else if (opts.source === 'aoe' || opts.source === 'orb') {
      if (Math.random() < 0.35) addDamageText(e.x, e.y - e.r - 4, Math.round(dmg), false, '#ffe27a');
    } else if (opts.source === 'skill') {
      addDamageText(e.x, e.y - e.r - 6, Math.round(dmg), false, '#9fe8ff');
    }
    if (e.hp > 0 && !e.isBoss && player.execute > 0 && e.hp / e.maxHp <= player.execute) {
      e.hp = 0;
      addFloatText(e.x, e.y - e.r - 12, '!', '#ff5c7a', true);
      burst(e.x, e.y, '#ff5c7a', 10, 80);
    }
    if (e.hp <= 0) { e.hp = 0; killEnemy(e); }
  }

  function starburstNova(x, y, radius, mult) {
    addRing(x, y, radius, '#ffcf4a', 0.34, 2);
    addRing(x, y, radius * 0.6, '#ff8a5c', 0.26, 1);
    burst(x, y, '#ffcf4a', 18, 120);
    const dmg = player.baseAtk * player.atkMul * mult;
    for (const o of game.enemies) {
      if (o.dead) continue;
      const dx = o.x - x, dy = o.y - y; const d = Math.hypot(dx, dy) || 1;
      if (d < radius + o.r) {
        damageEnemy(o, dmg, { source: 'aoe' });
        const k = o.isBoss ? 8 : 130; o.kx += dx / d * k; o.ky += dy / d * k;
      }
    }
  }

  function explodeAt(x, y, mult, source) {
    const radius = 36;
    addRing(x, y, radius, '#ffb347', 0.26, 2);
    burst(x, y, '#ffb347', 10, 85);
    audio.sfx('explode');
    game.shake = Math.max(game.shake, 2.2);
    const dmg = player.baseAtk * player.atkMul * mult;
    for (const o of game.enemies) {
      if (o.dead || o === source) continue;
      const dx = o.x - x, dy = o.y - y; const d = Math.hypot(dx, dy) || 1;
      if (d < radius + o.r) {
        damageEnemy(o, dmg, { source: 'aoe' });
        const k = o.isBoss ? 8 : 60; o.kx += dx / d * k; o.ky += dy / d * k;
      }
    }
  }

  function spawnPickup(type, x, y, value) {
    const a = Math.random() * TAU;
    const sp = type === 'xp' ? rand(22, 55) : rand(14, 38);
    game.pickups.push({
      type, x: clamp(x, A.x + 8, A.x + A.w - 8), y: clamp(y, A.y + 8, A.y + A.h - 8),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, value: value || 1, dead: false, age: 0,
    });
  }
  function dropXp(x, y, total, elite) {
    if (elite) {
      const n = 4; const each = Math.max(2, Math.round(total / n));
      for (let i = 0; i < n; i++) spawnPickup('xp', x, y, each);
    } else {
      spawnPickup('xp', x, y, Math.max(1, Math.round(total)));
    }
  }
  function killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    if (e.isBoss) { onBossDeath(e); return; }
    game.kills++;
    if (inTutorial()) {
      if (tutorial) { tutorial.kills = (tutorial.kills || 0) + 1; if (e.elite) tutorial.eliteKilled = true; }
    } else if (save.counters) { save.counters.kills++; if (e.elite) save.counters.giantKills++; }
    const bio = BIOMES[stage];
    const col = e.elite ? '#ffcf4a' : (e.def.sprite === 'slime' ? '#8ff08a' : e.def.color || bio.accent);
    burst(e.x, e.y, col, e.elite ? 24 : 9, e.elite ? 105 : 62);
    audio.sfx(e.elite ? 'explode' : 'kill');
    dropXp(e.x, e.y, e.xp, e.elite);
    // 星屑 / 红心（大级越靠后，星屑越值钱）
    const sv = 1 + Math.floor(stage / 2);
    if (Math.random() < (e.def.shard || 0.2) + 0.06) spawnPickup('shard', e.x, e.y, e.elite ? sv * 2 : sv);
    if (e.elite) {
      spawnPickup('shard', e.x + 4, e.y + 2, sv * 2);
      spawnPickup('shard', e.x - 4, e.y - 2, sv * 2);
      spawnPickup('chest', e.x, e.y, 1);
      addRing(e.x, e.y, 34, '#ffcf4a', 0.36, 2);
      game.stats.elites++;
    } else {
      const hpRatio = player.hp / player.maxHp;
      if (Math.random() < (hpRatio < 0.35 ? 0.08 : 0.045)) spawnPickup('heart', e.x, e.y, 16);
    }
    if (player.killHeal > 0) healPlayer(player.killHeal, true);
    if (player.explodeOnKill > 0) explodeAt(e.x, e.y, player.explodeOnKill, e);
    if (e.def && e.def.splitKey && !e.noSplit) {
      const cnt = e.def.splitCount || 2;
      for (let i = 0; i < cnt; i++) {
        const a = Math.random() * TAU;
        const ne = spawnEnemy(e.def.splitKey, e.x + Math.cos(a) * 9, e.y + Math.sin(a) * 9, { hpMul: 0.5, xpMul: 0.5, noSplit: true });
        if (ne) ne.spawnT = 0.08;
      }
    }
    checkAch();
  }

  function hurtPlayer(amount, sx, sy) {
    const p = player;
    if (!p || p.dead || state !== 'fight' || p.invuln > 0) return;
    let dmg = amount * p.dmgTaken * (1 - p.dmgReduce);
    let absorbed = 0;
    if (p.shield > 0) {
      absorbed = Math.min(p.shield, dmg); p.shield -= absorbed; dmg -= absorbed;
      addRing(p.x, p.y, 19, '#8fe3ff', 0.26, 2); burst(p.x, p.y, '#8fe3ff', 7, 55);
      if (absorbed >= 1) addFloatText(p.x, p.y - 15, '-' + Math.round(absorbed), '#8fe3ff', false);
    }
    if (dmg > 0) {
      p.hp -= dmg; p.hurtFlash = 0.32;
      game.hpLost = true; game.stageHpLost = true; // 无伤成就追踪：只有实际扣除生命才算受伤
      addFloatText(p.x, p.y - 14, '-' + Math.max(1, Math.round(dmg)), '#ff7d8e', true);
    }
    game.stats.damageTaken += absorbed + Math.max(0, dmg);
    p.invuln = 0.85;
    game.shake = Math.max(game.shake, 5.5);
    audio.sfx('hurt');
    const dx = p.x - sx, dy = p.y - sy; const d = Math.hypot(dx, dy) || 1;
    p.kx += dx / d * 170; p.ky += dy / d * 170;
    if (p.thorns > 0) starburstNova(p.x, p.y, 48, p.thorns);
    if (p.hp <= 0) {
      if (inTutorial()) {
        // 教学关不会失败：回满生命、清空弹幕并给予短暂无敌
        p.hp = p.maxHp; p.invuln = 1.5;
        game.eBullets.length = 0; game.hazards.length = 0;
        addRing(p.x, p.y, 36, '#8be28b', 0.5, 2); burst(p.x, p.y, '#8be28b', 16, 90);
        showToast('别担心，教程中不会失败～生命已回复', 1800);
        updateHud(true);
      } else if (p.revive > 0) {
        // 不屈星魂：消耗 1 层免死，回复半血、清弹并短暂无敌
        p.revive -= 1;
        if (!inTutorial() && save.counters) save.counters.revives++;
        p.hp = Math.max(1, Math.round(p.maxHp * 0.5));
        p.invuln = 2.0;
        game.eBullets.length = 0; game.hazards.length = 0;
        game.shake = Math.max(game.shake, 9);
        addRing(p.x, p.y, 64, '#ffe27a', 0.65, 3); addRing(p.x, p.y, 40, '#ffffff', 0.45, 2);
        burst(p.x, p.y, '#ffe27a', 34, 140);
        addFloatText(p.x, p.y - 18, '不屈星魂 · 重燃', '#ffe27a', true);
        showBanner('U N D Y I N G', '不屈星魂 · 重燃星火', 'calm', 1600);
        audio.sfx('levelup');
        showToast('不屈星魂触发：回复 50% 生命并获得 2 秒无敌！', 2200);
        buildHudChips();
        checkAch();
      } else { p.hp = 0; killPlayer(); }
    }
  }

  function killPlayer() {
    const p = player; if (p.dead) return;
    p.dead = true; p.hp = 0;
    state = 'dead'; game.deathT = 1.2; game.shake = 12; game.slowmoT = 0.5;
    burst(p.x, p.y, p.char.color, 36, 135);
    addRing(p.x, p.y, 52, '#ff5670', 0.6, 2);
    audio.sfx('death'); audio.stopMusic();
    clearRunSnapshot(); // 阵亡即清除局内存档，避免读档回到临死前
    canvas.classList.remove('playing');
    mouse.down = false; clearKeys();
  }

  /* ============================================================
   *  敌人：生成与 AI
   * ============================================================ */
  function findSpawnPos(r) {
    for (let i = 0; i < 24; i++) {
      const side = Math.floor(Math.random() * 4);
      const m = 13; let x, y;
      if (side === 0) { x = A.x + m + Math.random() * (A.w - 2 * m); y = A.y + m; }
      else if (side === 1) { x = A.x + m + Math.random() * (A.w - 2 * m); y = A.y + A.h - m; }
      else if (side === 2) { x = A.x + m; y = A.y + m + Math.random() * (A.h - 2 * m); }
      else { x = A.x + A.w - m; y = A.y + m + Math.random() * (A.h - 2 * m); }
      if (dist(x, y, player.x, player.y) < 88) continue;
      let ok = true;
      for (const o of game.obstacles) { if (dist(x, y, o.x, o.y - 3) < o.r + r + 4) { ok = false; break; } }
      if (ok) return { x, y };
    }
    return { x: A.x + A.w / 2, y: A.y + 18 };
  }

  function spawnEnemy(key, x, y, opts) {
    opts = opts || {};
    const def = ENEMIES[key]; if (!def) return null;
    const elite = !!opts.elite; const p = player;
    const lvlMul = 1 + 0.055 * (p.level - 1);
    const hpMul = lvlMul * (elite ? 3.3 : 1) * (opts.hpMul === undefined ? 1 : opts.hpMul);
    const e = {
      id: nextId++, key, def, x, y, r: def.r * (elite ? 1.28 : 1),
      hp: def.hp * hpMul, maxHp: def.hp * hpMul, speed: def.speed * (elite ? 1.12 : 1) * (opts.speedMul || 1),
      dmg: def.dmg * (elite ? 1.35 : 1) * (opts.dmgMul === undefined ? 1 : opts.dmgMul),
      xp: (def.xp || 0) * (elite ? 4 : 1) * (opts.xpMul || 1),
      elite, isBoss: false, dead: false, hitFlash: 0, slowT: 0, slowPow: 0, burnT: 0, burnDps: 0, burnTick: 0,
      contactCd: 0, orbCd: 0, shootCd: (def.shootCd || 2) * rand(0.55, 1.3) * (opts.shootCdMul || 1),
      wobbleT: Math.random() * 6, anim: Math.random() * 6, state: 'chase', stateT: rand(0.4, 1.2),
      dashDx: 0, dashDy: 0, kx: 0, ky: 0, spawnT: 0.45, noSplit: !!opts.noSplit,
    };
    resolveWorld(e);
    game.enemies.push(e);
    return e;
  }

  function spawnNormalEnemy(isAdd, eliteChance) {
    const bio = BIOMES[stage];
    const spec = game.stageSpec || getStageSpec(stage, stageNo);
    const isWave = spec.type === 'wave' && !isAdd;
    // 关卡可覆盖本关的敌人权重（例如第一关略微提高孢伞菇占比）
    const weights = (isWave && spec.enemyWeights) ? spec.enemyWeights : bio.enemyWeights;
    const key = pickWeighted(bio.enemyKeys, weights);
    const ch = eliteChance === undefined ? (isAdd ? 0 : (spec.eliteChance || 0)) : eliteChance;
    const elite = Math.random() < ch;
    const pos = findSpawnPos(elite ? 10 : 6);
    const e = spawnEnemy(key, pos.x, pos.y, {
      elite,
      hpMul: isWave ? spec.hpMul : 1,
      dmgMul: isWave ? spec.dmgMul : 1,
      speedMul: isWave ? (spec.speedMul || 1) : 1,
      shootCdMul: isWave ? (spec.shootCdMul || 1) : 1,
    });
    if (e) {
      for (let i = 0; i < 6; i++) addParticle(pos.x + rand(-6, 6), pos.y + rand(-6, 6), rand(-20, 20), rand(-30, 10), rand(0.25, 0.45), 1, elite ? '#ffcf4a' : bio.accent, 0, true);
      if (elite) addRing(pos.x, pos.y, 22, '#ffcf4a', 0.35, 2);
    }
  }

  // 生成精英（迷你首领）或正式首领：两者共用首领 AI，但数值与招式组不同
  function spawnStageBoss(spec) {
    const bio = BIOMES[stage]; const def = BOSSES[spec.bossKey] || BOSSES[bio.boss]; const mini = !!spec.mini;
    const hpMul = spec.hpMul !== undefined ? spec.hpMul : (mini ? 0.42 : 1);
    const dmgMul = spec.dmgMul !== undefined ? spec.dmgMul : (mini ? 0.9 : 1);
    const bx = A.x + A.w / 2, by = A.y + 56;
    const e = {
      id: nextId++, key: spec.bossKey, def, isBoss: true, mini, x: bx, y: by, r: def.r * (mini ? 0.86 : 1),
      hp: def.hp * hpMul, maxHp: def.hp * hpMul, speed: def.speed * (mini ? 0.9 : 1), dmg: def.dmg * dmgMul,
      xp: 0, elite: false, dead: false, hitFlash: 0, slowT: 0, slowPow: 0, burnT: 0, burnDps: 0, burnTick: 0,
      contactCd: 0, orbCd: 0, kx: 0, ky: 0, spawnT: 1.15, noSplit: true, state: 'idle', stateT: 0,
      atkTimer: 1.05, patternIdx: 0, enraged: false, enrageAt: def.enrageAt || 0.5, invuln: true,
      spiralT: 0, spiralShootT: 0, spiralAngle: 0, spiralArms: Math.max(2, (def.spiralArms || 2) - (mini ? 1 : 0)),
      chargeAngle: 0, chargeDistLeft: 0, chargesLeft: 0, phaseAnnounced: false,
      bulletColor: def.bulletColor || bio.accent,
      ringN: Math.round((def.ringN || 12) * (mini ? 0.68 : 1)),
      fanN: Math.max(3, (def.fanN || 5) - (mini ? 2 : 0)),
      pillars: Math.max(3, (def.pillars || 5) - (mini ? 1 : 0)),
      patterns: mini ? (def.elitePatterns || def.patterns.slice(0, 3)) : def.patterns, anim: 0,
    };
    resolveWorld(e);
    game.boss = e; game.enemies.push(e); game.bossSpawned = true; game.bossDefeated = false;
    $('boss-name').textContent = (mini ? '精英 · ' : '') + def.name;
    $('boss-phase').textContent = '';
    addRing(bx, by, mini ? 42 : 58, mini ? '#c78dff' : '#ff5670', 0.6, 2);
    burst(bx, by, bio.accent, mini ? 18 : 28, 115);
  }

  function announceBoss() {
    if (!game || !game.boss) return;
    const b = game.boss; const def = b.def; const mini = b.mini;
    showBanner(mini ? '精英试炼' : '首领降临', (mini ? '精英 · ' : '') + def.name, 'boss', 2000);
    audio.sfx('boss'); game.shake = Math.max(game.shake, mini ? 7 : 11);
    const e = b;
    window.setTimeout(() => {
      if (game && game.boss === e) showToast(mini ? (game.stageNo === STAGES_PER_CHAPTER - 2 ? '强化精英镇守深层，击败它才能开启星门。' : '精英守卫挡在前方，击败它才能开启星门。') : def.intro, 2400);
    }, 550);
  }

  function spawnPortal() {
    const pt = { x: A.x + A.w / 2, y: A.y + A.h / 2 - 6, t: 0 };
    game.portal = pt;
    addRing(pt.x, pt.y, 42, '#d18bff', 0.7, 3);
    burst(pt.x, pt.y, '#d18bff', 24, 80);
  }

  function clearWaveStage() {
    if (game.stageCleared) return;
    game.stageCleared = true;
    game.slowmoT = Math.max(game.slowmoT, 0.35);
    const bio = BIOMES[stage], spec = game.stageSpec;
    for (const e of game.enemies) { if (!e.dead) { e.dead = true; burst(e.x, e.y, bio.accent, 8, 75); } }
    for (const b of game.eBullets) burst(b.x, b.y, b.color, 1, 24);
    game.eBullets.length = 0; game.hazards.length = 0;
    const clearGain = Math.round(spec.clearBonus * ((player && player.shardMul) || 1));
    game.shards += clearGain;
    if (player && !player.dead) addFloatText(player.x, player.y - 18, '+' + clearGain + ' 星屑', '#ffcf4a', true);
    spawnPortal();
    showBanner('S T A G E  C L E A R', '第 ' + (stageNo + 1) + ' 关完成 · 星门开启', 'calm', 1700);
    audio.sfx('stageClear');
    checkAch();
    updateHud(true);
  }

  function updateWaves(dt) {
    if (inTutorial()) return; // 教学关由教程脚本控制刷怪
    const bio = BIOMES[stage]; const spec = game.stageSpec;
    if (!spec) return;
    if (spec.type !== 'wave') {
      // 精英 / 首领战：首领存活时持续补充少量小怪
      if (game.boss && !game.boss.dead && game.boss.spawnT <= 0) {
        game.addSpawnT -= dt;
        if (game.addSpawnT <= 0) {
          game.addSpawnT = spec.addInterval * bio.spawnRate * rand(0.9, 1.15);
          if (game.enemies.length < spec.addCap + 1) spawnNormalEnemy(true, 0);
        }
      }
      return;
    }
    if (game.stageCleared) return;
    game.spawnT -= dt;
    if (game.spawnT <= 0) {
      // 开局缓冲期（graceT）：出怪间隔放缓，给新手读招空间；缓冲期结束后进入完整压迫节奏
      let base = spec.spawnBase;
      if (spec.graceT && game.stageTime < spec.graceT) base *= (spec.graceSpawnMul || 1.4);
      game.spawnT = base * bio.spawnRate * rand(0.85, 1.15);
      if (game.enemies.length < spec.cap) {
        const count = 1 + (Math.random() < spec.batchExtra ? 1 : 0) + (Math.random() < (spec.batchThird || 0) ? 1 : 0);
        for (let i = 0; i < count; i++) spawnNormalEnemy(false, spec.eliteChance);
      }
    }
    if (game.stageTime >= spec.duration) clearWaveStage();
  }

  function updateEnemies(dt) {
    const enemies = game.enemies, p = player;
    for (const e of enemies) {
      if (e.dead) continue;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.orbCd = Math.max(0, e.orbCd - dt);
      e.contactCd = Math.max(0, e.contactCd - dt);
      e.anim += dt;
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowPow = 0; }
      if (!e.isBoss && e.spawnT > 0) e.spawnT = Math.max(0, e.spawnT - dt);

      // 灼烧
      if (e.burnT > 0) {
        e.burnT -= dt; e.burnTick -= dt;
        if (e.burnTick <= 0) {
          e.burnTick = 0.3;
          damageEnemy(e, e.burnDps * 0.3, { source: 'burn' });
          if (e.dead) continue;
        }
        if (Math.random() < dt * 16) addParticle(e.x + rand(-e.r, e.r), e.y + rand(-e.r, e.r * 0.5), rand(-8, 8), rand(-30, -12), 0.35, 1, Math.random() < 0.5 ? '#ff9a3d' : '#ffd45a', 0, true);
      }

      if (e.isBoss) { updateBoss(e, dt); continue; }

      const def = e.def;
      const slowF = 1 - (e.slowT > 0 ? e.slowPow : 0);
      const spd = e.speed * slowF * (e.spawnT > 0 ? 0.5 : 1);
      let dx = p.x - e.x, dy = p.y - e.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      e.wobbleT += dt * (slowF < 0.95 ? 0.55 : 1);
      let vx = 0, vy = 0;

      if (def.behavior === 'chase') {
        vx = dx * spd; vy = dy * spd;
        if (def.wobble) { const w = Math.sin(e.wobbleT * 5.2) * 0.38 * def.wobble; vx += -dy * w * spd; vy += dx * w * spd; }
      } else if (def.behavior === 'ranged') {
        const keep = def.keepDist || 95;
        if (d > keep + 15) { vx = dx * spd; vy = dy * spd; }
        else if (d < keep - 24) { vx = -dx * spd * 0.85; vy = -dy * spd * 0.85; }
        else { const s = Math.sin(e.wobbleT * 1.25) > 0 ? 1 : -1; vx = -dy * spd * 0.48 * s; vy = dx * spd * 0.48 * s; }
        e.shootCd -= dt * slowF;
        if (e.shootCd <= 0 && d < 178 && e.spawnT <= 0) {
          // 关卡专属修正：第一关的孢伞菇射击更频繁、弹丸更快
          const curSpec = game.stageSpec || {};
          e.shootCd = def.shootCd * rand(0.85, 1.25) * (0.85 + stage * 0.05) * (curSpec.shootCdMul || 1);
          const bn = def.bn || 1, base = Math.atan2(p.y - (e.y - 2), p.x - e.x), sp = def.spread || 0.24;
          const bSpeed = def.bs * (1 + stage * 0.04) * (curSpec.bulletSpeedMul || 1);
          for (let i = 0; i < bn; i++) {
            const a = base + (i - (bn - 1) / 2) * sp;
            const bd = e.dmg * 0.85;
            fireEnemyBullet(e.x + Math.cos(a) * 6, e.y - 2 + Math.sin(a) * 6, a, bSpeed, bd, def.color, 2.7);
          }
          for (let i = 0; i < 3; i++) addParticle(e.x, e.y - 3, rand(-25, 25), rand(-25, 25), 0.2, 1, def.color, 0, true);
        }
      } else if (def.behavior === 'dasher') {
        e.stateT -= dt * slowF;
        if (e.state === 'chase') {
          vx = dx * spd * 0.72; vy = dy * spd * 0.72;
          if (d < (def.dashRange || 105) && e.stateT <= 0 && e.spawnT <= 0) {
            e.state = 'windup'; e.stateT = 0.5; e.dashDx = dx; e.dashDy = dy;
          }
        } else if (e.state === 'windup') {
          if (e.stateT <= 0) { e.state = 'dash'; e.stateT = 0.27; audio.sfx('dashEnemy'); }
        } else if (e.state === 'dash') {
          vx = e.dashDx * def.dashSpeed; vy = e.dashDy * def.dashSpeed;
          if (Math.random() < dt * 40) addParticle(e.x + rand(-4, 4), e.y + rand(-4, 4), rand(-15, 15), rand(-15, 15), 0.25, 2, '#b56cff', 0, true);
          if (e.stateT <= 0) { e.state = 'chase'; e.stateT = 1.1; }
        }
      } else if (def.behavior === 'splitter') {
        vx = dx * spd; vy = dy * spd;
      }

      e.x += (vx + e.kx) * dt; e.y += (vy + e.ky) * dt;
      const kd = Math.exp(-6.5 * dt); e.kx *= kd; e.ky *= kd;
      resolveWorld(e);

      // 接触伤害
      if (e.spawnT <= 0 && e.contactCd <= 0 && p.invuln <= 0) {
        const rr = e.r + p.r - 0.5;
        if ((p.x - e.x) * (p.x - e.x) + (p.y - e.y) * (p.y - e.y) < rr * rr) {
          hurtPlayer(e.dmg * (e.state === 'dash' ? 1.25 : 1), e.x, e.y);
          e.contactCd = 0.75;
          if (e.state === 'dash') { e.state = 'chase'; e.stateT = 1.1; }
        }
      }
    }

    // 敌人之间轻微分离
    const es = game.enemies;
    for (let i = 0; i < es.length; i++) {
      const a = es[i]; if (a.dead) continue;
      for (let j = i + 1; j < es.length; j++) {
        const b = es[j]; if (b.dead) continue;
        let dx = b.x - a.x, dy = b.y - a.y; const rr = a.r + b.r - 1.5; const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        let d = Math.sqrt(d2); if (d < 0.001) { dx = rand(-1, 1); dy = rand(-1, 1); d = 1; }
        const push = (rr - d) * 0.5;
        const wa = a.isBoss ? 0.02 : (a.r * a.r), wb = b.isBoss ? 0.02 : (b.r * b.r); const ws = wa + wb || 1;
        a.x -= dx / d * push * (wb / ws); a.y -= dy / d * push * (wb / ws);
        b.x += dx / d * push * (wa / ws); b.y += dy / d * push * (wa / ws);
      }
    }
    // 清理已死亡的敌人，保证数量上限只统计存活单位
    for (let i = es.length - 1; i >= 0; i--) if (es[i].dead) es.splice(i, 1);
  }

  /* ============================================================
   *  首领 AI 与弹幕
   * ============================================================ */
  function fireEnemyBullet(x, y, angle, speed, dmg, color, r) {
    if (game.eBullets.length > 300) return;
    game.eBullets.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, dmg, color, r: r || 2.8, life: 4.6, dead: false });
  }

  function doBossPattern(b, pat) {
    const def = b.def, en = b.enraged, col = b.bulletColor, p = player;
    const speedK = (1 + stage * 0.05) * (en ? 1.16 : 1);
    const startR = b.r * 0.55;
    switch (pat) {
      case 'ring': {
        const n = b.ringN + (en ? 6 : 0); const off = Math.random() * TAU; const sp = (64 + stage * 3) * speedK;
        for (let i = 0; i < n; i++) { const a = off + i * TAU / n; fireEnemyBullet(b.x + Math.cos(a) * startR, b.y + Math.sin(a) * startR, a, sp, b.dmg * 0.76, col, 3); }
        // 第二阶段或高难度大级：追加一圈错位慢速弹环
        if (en || stage >= 2) {
          const off2 = off + Math.PI / n; const sp2 = sp * 0.74;
          for (let i = 0; i < n; i++) { const a = off2 + i * TAU / n; fireEnemyBullet(b.x + Math.cos(a) * startR, b.y + Math.sin(a) * startR, a, sp2, b.dmg * 0.64, col, 2.8); }
        }
        addRing(b.x, b.y, b.r + 12, col, 0.3, 2); audio.sfx('bossRing');
        b.atkTimer = en ? 0.95 : 1.3; break;
      }
      case 'fan': {
        const n = b.fanN + (en ? 2 : 0); const base = Math.atan2(p.y - b.y, p.x - b.x); const spread = 0.19; const sp = 102 * speedK;
        for (let i = 0; i < n; i++) { const a = base + (i - (n - 1) / 2) * spread; fireEnemyBullet(b.x + Math.cos(a) * startR, b.y + Math.sin(a) * startR, a, sp, b.dmg * 0.74, col, 3); }
        for (let i = 0; i < n - 1; i++) { const a = base + (i - (n - 2) / 2) * spread * 1.22; fireEnemyBullet(b.x + Math.cos(a) * startR, b.y + Math.sin(a) * startR, a, sp * 0.78, b.dmg * 0.64, col, 2.8); }
        if (en) {
          for (let i = 0; i < n - 2; i++) { const a = base + (i - (n - 3) / 2) * spread * 0.62; fireEnemyBullet(b.x + Math.cos(a) * startR, b.y + Math.sin(a) * startR, a, sp * 1.16, b.dmg * 0.68, col, 2.8); }
        }
        audio.sfx('bossRing'); b.atkTimer = en ? 1.12 : 1.5; break;
      }
      case 'summon': {
        const s = def.summon; if (!s) { b.atkTimer = 1.1; break; }
        let cnt = s.count + (en ? 2 : 1);
        if (b.mini) cnt = Math.max(2, cnt - 1);
        for (let i = 0; i < cnt; i++) {
          const a = (i / cnt) * TAU + Math.random() * 0.5;
          const sx = clamp(b.x + Math.cos(a) * 36, A.x + 12, A.x + A.w - 12), sy = clamp(b.y + Math.sin(a) * 36, A.y + 12, A.y + A.h - 12);
          const ne = spawnEnemy(s.key, sx, sy, { noSplit: true });
          if (ne) { ne.spawnT = 0.25; ne.contactCd = 0.6; burst(sx, sy, '#c78dff', 9, 55); }
        }
        addRing(b.x, b.y, 42, '#c78dff', 0.4, 2); audio.sfx('summon'); b.atkTimer = en ? 1.18 : 1.55; break;
      }
      case 'spiral': {
        b.spiralT = en ? 2.5 : 2.1; b.spiralShootT = 0; b.spiralAngle = Math.random() * TAU;
        b.spiralArms = Math.max(2, (def.spiralArms || 3) - (b.mini ? 1 : 0) + (en ? 1 : 0));
        b.atkTimer = (en ? 2.95 : 2.65); audio.sfx('teleport'); break;
      }
      case 'pillars': {
        const n = b.pillars + (en ? 2 : 0); const rgb = hexToRgbStr(col);
        const spots = [];
        for (let i = 0; i < n; i++) {
          let hx, hy;
          if (i === 0) { hx = p.x; hy = p.y; }
          else {
            let tries = 0; hx = p.x; hy = p.y;
            while (tries++ < 24) {
              const a = Math.random() * TAU, dd = i < 3 ? rand(28, 62) : rand(58, 160);
              hx = clamp(p.x + Math.cos(a) * dd, A.x + 16, A.x + A.w - 16); hy = clamp(p.y + Math.sin(a) * dd, A.y + 16, A.y + A.h - 16);
              let ok = true; for (const h of spots) { if (dist(hx, hy, h.x, h.y) < 28) { ok = false; break; } }
              if (ok) break;
            }
          }
          spots.push({ x: hx, y: hy });
          game.hazards.push({ x: hx, y: hy, r: 24, t: 0.9, max: 0.9, dmg: b.dmg * 1.12, rgb });
        }
        audio.sfx('telegraph'); b.atkTimer = en ? 1.08 : 1.42; break;
      }
      case 'charge': {
        b.chargesLeft = en ? 2 : 1;
        b.state = 'telegraph'; b.stateT = en ? 0.5 : 0.62;
        b.chargeAngle = Math.atan2(p.y - b.y, p.x - b.x); b.chargeDist = 135;
        b.atkTimer = 2.1; audio.sfx('telegraph'); break;
      }
      case 'teleport': {
        b.state = 'vanish'; b.stateT = 0.38; b.invuln = true; b.atkTimer = 1.4;
        burst(b.x, b.y, '#c95cff', 20, 100); addRing(b.x, b.y, 34, '#d18bff', 0.32, 2);
        audio.sfx('teleport'); break;
      }
      default: b.atkTimer = 1.1;
    }
  }

  function bossContact(b, mult) {
    const p = player;
    if (b.contactCd <= 0 && p.invuln <= 0) {
      const rr = b.r + p.r - 2;
      if ((p.x - b.x) * (p.x - b.x) + (p.y - b.y) * (p.y - b.y) < rr * rr) {
        hurtPlayer(b.dmg * (mult || 1), b.x, b.y); b.contactCd = 0.75; return true;
      }
    }
    return false;
  }

  function updateBoss(b, dt) {
    const p = player, en = b.enraged;
    if (b.spawnT > 0) {
      b.spawnT -= dt;
      if (b.spawnT <= 0) { b.spawnT = 0; b.invuln = false; game.shake = Math.max(game.shake, 6); }
      return;
    }
    // 生命降至阈值（默认 50%）进入第二阶段
    if (!en && b.hp <= b.maxHp * (b.enrageAt || 0.5)) {
      b.enraged = true; b.atkTimer = Math.min(b.atkTimer, 0.45);
      $('boss-bar').classList.add('enraged'); $('boss-phase').textContent = '第二阶段';
      showBanner(b.mini ? '精英 · 狂怒' : '第二阶段 · 狂怒', b.mini ? '精英守卫的攻击变得更加凶猛！' : '弹幕变得密集，还会连续突进，注意躲避！', 'boss', 1600);
      audio.sfx('boss'); game.shake = Math.max(game.shake, 10);
      addRing(b.x, b.y, 64, '#ff5670', 0.5, 2);
      burst(b.x, b.y, '#ff7a6a', 22, 110);
    }

    // 瞬移消失 → 出现在玩家附近并释放弹环
    if (b.state === 'vanish') {
      b.stateT -= dt;
      if (Math.random() < dt * 30) addParticle(b.x + rand(-14, 14), b.y + rand(-14, 14), rand(-30, 30), rand(-40, 10), 0.35, 2, '#c95cff', 0, true);
      if (b.stateT <= 0) {
        for (let tries = 0; tries < 24; tries++) {
          const a = Math.random() * TAU; const dd = rand(52, 74);
          const nx = clamp(p.x + Math.cos(a) * dd, A.x + 26, A.x + A.w - 26), ny = clamp(p.y + Math.sin(a) * dd, A.y + 26, A.y + A.h - 26);
          if (dist(nx, ny, p.x, p.y) < 38) continue;
          let ok = true; for (const o of game.obstacles) { if (dist(nx, ny, o.x, o.y - 3) < o.r + b.r + 4) { ok = false; break; } }
          if (!ok) continue;
          b.x = nx; b.y = ny; break;
        }
        b.state = 'idle'; b.invuln = false; b.contactCd = 0.35;
        burst(b.x, b.y, '#c95cff', 24, 115); addRing(b.x, b.y, 38, '#d18bff', 0.36, 2);
        const n = (b.mini ? 9 : 12) + (en ? 6 : 0); const off = Math.random() * TAU;
        const sp = 66 * (1 + stage * 0.05) * (en ? 1.12 : 1);
        for (let i = 0; i < n; i++) { const a = off + i * TAU / n; fireEnemyBullet(b.x + Math.cos(a) * b.r * 0.55, b.y + Math.sin(a) * b.r * 0.55, a, sp, b.dmg * 0.7, b.bulletColor, 3); }
        if (en || stage >= 2) {
          const base = Math.atan2(p.y - b.y, p.x - b.x);
          for (let i = 0; i < 5; i++) { const a = base + (i - 2) * 0.18; fireEnemyBullet(b.x + Math.cos(a) * b.r * 0.6, b.y + Math.sin(a) * b.r * 0.6, a, sp * 1.5, b.dmg * 0.62, b.bulletColor, 2.8); }
        }
        audio.sfx('bossRing'); b.atkTimer = en ? 0.8 : 1.0;
      }
      return;
    }

    // 蓄力突进（第二阶段可连续突进两次）
    if (b.state === 'telegraph') {
      b.stateT -= dt;
      if (b.stateT <= 0) { b.state = 'charge'; b.stateT = 0.46; b.chargeDistLeft = b.chargeDist; audio.sfx('bossDash'); }
      return;
    }
    if (b.state === 'charge') {
      const spd = 280 * (en ? 1.15 : 1); const step = spd * dt;
      b.x += Math.cos(b.chargeAngle) * step; b.y += Math.sin(b.chargeAngle) * step;
      b.chargeDistLeft -= step; b.stateT -= dt;
      if (Math.random() < dt * 45) addParticle(b.x + rand(-8, 8), b.y + rand(-8, 8), rand(-25, 25), rand(-25, 25), 0.3, 2, '#ff9a3d', 0, true);
      resolveWorld(b);
      const hit = bossContact(b, 1.3);
      if (hit) { game.shake = Math.max(game.shake, 8); burst(p.x, p.y, '#ff7a6a', 12, 80); }
      if (hit || b.chargeDistLeft <= 0 || b.stateT <= 0) {
        if (b.chargesLeft > 1 && !hit) {
          b.chargesLeft--; b.state = 'telegraph'; b.stateT = en ? 0.4 : 0.5;
          b.chargeAngle = Math.atan2(p.y - b.y, p.x - b.x); b.chargeDist = 135;
          audio.sfx('telegraph');
        } else {
          b.chargesLeft = 0; b.state = 'recover'; b.stateT = 0.62; game.shake = Math.max(game.shake, 5);
        }
      }
      return;
    }
    if (b.state === 'recover') {
      b.stateT -= dt;
      if (b.stateT <= 0) { b.state = 'idle'; b.atkTimer = en ? 0.78 : 1.05; }
      return;
    }

    // 旋转弹幕
    if (b.spiralT > 0) {
      b.spiralT -= dt; b.spiralShootT -= dt;
      if (b.spiralShootT <= 0) {
        b.spiralShootT = 0.08;
        const n = b.spiralArms || 2;
        const sp = 70 * (1 + stage * 0.05) * (en ? 1.14 : 1);
        for (let k = 0; k < n; k++) {
          const a = b.spiralAngle + k * TAU / n;
          fireEnemyBullet(b.x + Math.cos(a) * b.r * 0.55, b.y + Math.sin(a) * b.r * 0.55, a, sp, b.dmg * 0.64, b.bulletColor, 3);
        }
        b.spiralAngle += 0.275;
      }
    }

    // 缓慢逼近玩家
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1;
    const spd = b.speed * (en ? 1.28 : 1) * (1 - (b.slowT > 0 ? b.slowPow * 0.45 : 0));
    if (d > 44) { b.x += dx / d * spd * dt; b.y += dy / d * spd * dt; }
    b.x += b.kx * dt; b.y += b.ky * dt;
    const kd = Math.exp(-7 * dt); b.kx *= kd; b.ky *= kd;
    resolveWorld(b);

    bossContact(b, 1);

    if (b.atkTimer > 0) b.atkTimer -= dt;
    if (b.atkTimer <= 0 && b.state === 'idle') {
      const list = b.patterns || b.def.patterns;
      const pat = list[b.patternIdx % list.length]; b.patternIdx++;
      doBossPattern(b, pat);
    }
  }

  function onBossDeath(e) {
    game.stats.bosses++;
    game.kills++;
    if (save.counters) { save.counters.kills++; save.counters.giantKills++; }
    const mini = !!e.mini; const bio = BIOMES[stage]; const spec = game.stageSpec;
    game.slowmoT = mini ? 0.55 : 0.9; game.shake = mini ? 11 : 16;
    audio.sfx('bossDie');
    burst(e.x, e.y, '#ffe27a', mini ? 28 : 48, 150); burst(e.x, e.y, bio.accent, mini ? 20 : 36, 120);
    addRing(e.x, e.y, mini ? 54 : 80, '#ffe27a', mini ? 0.55 : 0.8, 3); addRing(e.x, e.y, mini ? 34 : 48, '#ffffff', 0.5, 2);
    for (const o of game.enemies) {
      if (o !== e && !o.dead) { o.dead = true; burst(o.x, o.y, bio.accent, 8, 70); }
    }
    for (const b of game.eBullets) burst(b.x, b.y, b.color, 2, 28);
    game.eBullets.length = 0; game.hazards.length = 0;
    const reward = Math.round((spec ? spec.clearBonus : (20 + stage * 6)) * ((player && player.shardMul) || 1));
    game.shards += reward;
    addFloatText(e.x, e.y - 26, '+' + reward, '#ffcf4a', true);
    game.bossDefeated = true; game.boss = null;
    spawnPortal();
    $('boss-bar').classList.add('hidden');
    if (mini) {
      showBanner('E L I T E  D O W N', '精英击破 · 星门开启', 'calm', 1900);
      audio.sfx('stageClear');
    } else {
      showBanner('S T A G E  C L E A R', '首领已讨伐 · 星门开启', 'calm', 2100);
      audio.sfx('portal');
    }
    // 背水一战：生命低于 10% 时击败完整首领
    if (!mini && player && !player.dead && player.maxHp > 0 && player.hp / player.maxHp <= 0.1 && save.counters) save.counters.lowHpBoss = 1;
    checkAch();
    updateHud(true);
  }

  /* ============================================================
   *  更新：子弹 / 敌方弹幕 / 掉落 / 危险区 / 星门
   * ============================================================ */
  function onBulletHit(b, e, dx, dy) {
    b.hit.add(e.id);
    game.shotsHit++;
    if (b.slowPow > 0 && b.slowDur > 0) {
      e.slowPow = Math.max(e.slowPow || 0, b.slowPow); e.slowT = Math.max(e.slowT || 0, b.slowDur);
      if (Math.random() < 0.5) addParticle(e.x + rand(-e.r, e.r), e.y + rand(-e.r, e.r), 0, rand(-15, 0), 0.3, 1, '#bff4ff', 0, true);
    }
    if (b.burnDps > 0) {
      e.burnDps = Math.max(e.burnDps || 0, b.burnDps); e.burnT = 2.0;
      if (e.burnTick <= 0) e.burnTick = 0.3;
    }
    damageEnemy(e, b.dmg, { source: 'bullet', crit: b.crit });
    const d = Math.hypot(dx, dy) || 1;
    const kb = (b.giant ? 120 : 62) * (e.isBoss ? 0.07 : (e.elite ? 0.5 : 1));
    e.kx += dx / d * kb; e.ky += dy / d * kb;

    if (!e.dead && b.bounce > 0) {
      let best = null, bd = 82 * 82;
      for (const o of game.enemies) {
        if (o.dead || b.hit.has(o.id) || (o.isBoss && o.invuln)) continue;
        const d2 = (o.x - b.x) * (o.x - b.x) + (o.y - b.y) * (o.y - b.y);
        if (d2 < bd) { bd = d2; best = o; }
      }
      if (best) {
        const a = Math.atan2(best.y - b.y, best.x - b.x); const sp = 214;
        b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.bounce--; b.dmg *= 0.7; b.life = Math.max(b.life, 0.5);
        return true;
      }
    }
    if (e.dead) return false;
    if (b.pierce > 0) { b.pierce--; return true; }
    return false;
  }

  function updateBullets(dt) {
    for (let i = game.bullets.length - 1; i >= 0; i--) {
      const b = game.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0 || b.x < A.x - 8 || b.x > A.x + A.w + 8 || b.y < A.y - 8 || b.y > A.y + A.h + 8) { game.bullets.splice(i, 1); continue; }
      // 障碍物阻挡
      let blocked = false;
      for (const o of game.obstacles) {
        const dx = b.x - o.x, dy = b.y - (o.y - 3); const rr = o.r + b.r - 1;
        if (dx * dx + dy * dy < rr * rr) { blocked = true; break; }
      }
      if (blocked) {
        for (let k = 0; k < 3; k++) addParticle(b.x, b.y, rand(-45, 45), rand(-45, 45), rand(0.12, 0.25), 1, b.color, 0, true);
        game.bullets.splice(i, 1); continue;
      }
      // 命中敌人
      let dead = false;
      for (const e of game.enemies) {
        if (e.dead || b.hit.has(e.id) || (e.isBoss && e.invuln)) continue;
        const dx = e.x - b.x, dy = e.y - b.y; const rr = e.r + b.r + 0.8;
        if (dx * dx + dy * dy < rr * rr) {
          const cont = onBulletHit(b, e, dx, dy);
          if (!cont || b.dead) { dead = true; break; }
        }
      }
      if (dead) game.bullets.splice(i, 1);
    }
  }

  function updateEnemyBullets(dt) {
    const p = player;
    for (let i = game.eBullets.length - 1; i >= 0; i--) {
      const b = game.eBullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      let gone = b.life <= 0 || b.x < A.x - 8 || b.x > A.x + A.w + 8 || b.y < A.y - 8 || b.y > A.y + A.h + 8;
      if (!gone) {
        for (const o of game.obstacles) {
          const dx = b.x - o.x, dy = b.y - (o.y - 3); const rr = o.r + b.r - 1.2;
          if (dx * dx + dy * dy < rr * rr) { gone = true; break; }
        }
        if (gone) for (let k = 0; k < 2; k++) addParticle(b.x, b.y, rand(-30, 30), rand(-30, 30), 0.2, 1, b.color, 0, true);
      }
      if (!gone && state === 'fight' && !p.dead) {
        const rr = b.r + p.r - 0.6;
        if ((p.x - b.x) * (p.x - b.x) + (p.y - b.y) * (p.y - b.y) < rr * rr) {
          if (p.invuln <= 0) { hurtPlayer(b.dmg, b.x - b.vx * 0.06, b.y - b.vy * 0.06); gone = true; }
        }
      }
      if (gone) game.eBullets.splice(i, 1);
    }
  }

  function collectPickup(pk) {
    const p = player;
    pk.dead = true;
    if (pk.type === 'xp') {
      addXp(pk.value); audio.sfx('xp');
      for (let i = 0; i < 2; i++) addParticle(pk.x, pk.y, rand(-25, 25), rand(-25, 25), 0.25, 1, '#8be9ff', 0, true);
    } else if (pk.type === 'shard') {
      const gain = Math.max(1, Math.round(pk.value * (p.shardMul || 1)));
      game.shards += gain; audio.sfx('shard');
      addFloatText(p.x, p.y - 15, '+' + gain + ' 星屑', '#ffcf4a', false);
      burst(pk.x, pk.y, '#ffcf4a', 5, 45);
    } else if (pk.type === 'heart') {
      const before = p.hp; p.hp = Math.min(p.maxHp, p.hp + pk.value);
      audio.sfx('heal');
      addFloatText(p.x, p.y - 15, '+' + Math.round(p.hp - before), '#8be28b', false);
      burst(pk.x, pk.y, '#ff7d8e', 7, 50);
    } else if (pk.type === 'chest') {
      const before = p.hp; const gain = Math.round(p.maxHp * 0.25);
      p.hp = Math.min(p.maxHp, p.hp + gain);
      game.shards += Math.max(1, Math.round(5 * (p.shardMul || 1))); game.stats.chests++;
      if (!inTutorial()) p.pendingLevels++; // 教学关宝箱不额外触发选卡，避免打断星门步骤
      audio.sfx('chest'); audio.sfx('heal');
      burst(pk.x, pk.y, '#ffcf4a', 26, 100); addRing(pk.x, pk.y, 42, '#ffcf4a', 0.45, 2);
      addFloatText(p.x, p.y - 17, '+' + Math.round(p.hp - before) + ' 生命', '#8be28b', false);
      if (!inTutorial()) showBanner('T R E A S U R E', '星辉宝箱 · 回复生命并提升 1 级', 'calm', 1500);
    }
  }

  function addXp(v) {
    if (inTutorial()) return; // 教学关经验不结算，升级由教程第 5 步直接触发
    const p = player;
    p.xp += v * p.xpMul;
    let leveled = false;
    while (p.xp >= p.xpNext) {
      p.xp -= p.xpNext; p.level++; p.xpNext = xpNeed(p.level); p.pendingLevels++;
      leveled = true;
      addRing(p.x, p.y, 26, '#ffe27a', 0.34, 2);
    }
    if (leveled) checkAch();
  }

  function updatePickups(dt) {
    const p = player;
    for (const pk of game.pickups) {
      if (pk.dead) continue;
      pk.age += dt;
      pk.x += pk.vx * dt; pk.y += pk.vy * dt;
      const f = Math.exp(-4.5 * dt); pk.vx *= f; pk.vy *= f;
      pk.x = clamp(pk.x, A.x + 7, A.x + A.w - 7); pk.y = clamp(pk.y, A.y + 7, A.y + A.h - 7);
      let dx = p.x - pk.x, dy = p.y - pk.y; let d = Math.hypot(dx, dy) || 1;
      const isGem = pk.type === 'xp' || pk.type === 'shard';
      let mr = isGem ? p.pickup * (1 + Math.min(0.7, pk.age * 0.05)) : (pk.type === 'chest' ? 14 : 12 + p.pickup * 0.15);
      if (game.portal) mr = 999;
      if (pk.age > 0.22 && d < mr) {
        const pull = isGem ? 165 + Math.max(0, 320 - d) : 150;
        const step = Math.min(d, pull * dt * (game.portal ? 2.2 : 1));
        pk.x += dx / d * step; pk.y += dy / d * step;
        dx = p.x - pk.x; dy = p.y - pk.y; d = Math.hypot(dx, dy) || 1;
      }
      const touch = pk.type === 'chest' ? 10 : 6.5;
      if (pk.age > 0.2 && d < touch) { collectPickup(pk); if (state !== 'fight') return; }
    }
    for (let i = game.pickups.length - 1; i >= 0; i--) if (game.pickups[i].dead) game.pickups.splice(i, 1);
  }

  function updateHazards(dt) {
    const p = player;
    for (let i = game.hazards.length - 1; i >= 0; i--) {
      const h = game.hazards[i]; h.t -= dt;
      if (h.t <= 0) {
        game.hazards.splice(i, 1);
        addRing(h.x, h.y, h.r + 4, 'rgb(' + h.rgb + ')', 0.32, 3);
        burst(h.x, h.y, '#ffb347', 14, 95); burst(h.x, h.y, '#ffe27a', 8, 60);
        game.shake = Math.max(game.shake, 6); audio.sfx('explode');
        if (state === 'fight' && !p.dead && dist(p.x, p.y, h.x, h.y) < h.r + p.r * 0.3) hurtPlayer(h.dmg, h.x, h.y);
      }
    }
  }

  function updatePortal(dt) {
    const pt = game.portal, p = player;
    if (!pt) return;
    pt.t += dt;
    if (pt.t > 0.9 && state === 'fight' && !p.dead) {
      const d = dist(p.x, p.y, pt.x, pt.y);
      if (d < 19) {
        if (inTutorial()) { finishTutorial(); return; }
        audio.sfx('portal');
        if (stageNo >= STAGES_PER_CHAPTER - 1) { endRun(true); return; }
        stageNo++;
        const heal = Math.round(p.maxHp * 0.15);
        p.hp = Math.min(p.maxHp, p.hp + heal);
        currentCards = null;
        pendingStageToast = '进入第 ' + (stageNo + 1) + ' 关 · 回复 ' + heal + ' 点生命';
        loadStage(stage, stageNo);
      }
    }
  }

  function updateFight(dt) {
    if (game.slowmoT > 0) game.slowmoT = Math.max(0, game.slowmoT - dt);
    const scale = game.slowmoT > 0 ? 0.4 : 1;
    const d = dt * scale;
    game.runTime += dt;
    game.stageTime += d;
    runSaveT -= dt;
    if (runSaveT <= 0) { runSaveT = 4; saveRunSnapshot(); }
    updatePlayer(d);
    updateWaves(d);
    updateEnemies(d);
    updateHazards(d);
    updateBullets(d);
    updateEnemyBullets(d);
    updatePickups(d);
    if (inTutorial()) { updateTutorial(d); if (state !== 'fight') { updateEffects(d); updateAmbientArray(game.ambient, dt); return; } }
    if (state !== 'fight') { updateEffects(d); updateAmbientArray(game.ambient, dt); return; }
    updatePortal(d);
    updateEffects(d);
    updateAmbientArray(game.ambient, dt);
  }

  /* ============================================================
   *  主循环
   * ============================================================ */
  function updateDeath(dt) {
    game.deathT -= dt;
    updateEffects(dt * 0.5);
    updateAmbientArray(game.ambient, dt * 0.5);
    if (game.deathT <= 0) endRun(false);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    clock += rawDt;

    if (state === 'menu') {
      updateMenu(rawDt);
      renderMenu();
      return;
    }
    if (!game || !player) return;

    if (state === 'intro') {
      updateAmbientArray(game.ambient, rawDt);
      game.introT -= rawDt;
      updateEffects(rawDt * 0.4);
      if (game.introT <= 0) {
        $('stage-intro').classList.add('hidden');
        state = 'fight';
        if (inTutorial()) {
          beginTutorialStep();
        } else if (game.pendingBossReveal) {
          game.pendingBossReveal = false;
          announceBoss();
        } else if (game.restoredCleared) {
          game.restoredCleared = false;
          showBanner('S T A G E  C L E A R', '星门已开启 · 走入其中继续', 'calm', 1700);
          audio.sfx('portal');
        } else {
          const spec = game.stageSpec;
          showBanner('第 ' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关', (spec ? spec.label : '清剿敌潮') + ' · 开始', '', 1400);
          audio.sfx('wave');
        }
        if (pendingStageToast) { showToast(pendingStageToast, 2000); pendingStageToast = ''; }
        lastTime = now;
      }
      updateHud(false);
      renderGame(rawDt * 0.3);
      return;
    }
    if (state === 'fight') {
      updateFight(rawDt);
      updateHud(false);
      renderGame(rawDt);
      if (state === 'fight' && player.pendingLevels > 0) openLevelUp();
      return;
    }
    if (state === 'dead') {
      updateDeath(rawDt);
      updateHud(false);
      renderGame(rawDt * 0.4);
      return;
    }
    if (state === 'choosing' || state === 'paused' || state === 'tutdone') {
      renderGame(0);
      return;
    }
    if (state === 'end' || state === 'ending') {
      updateAmbientArray(game.ambient, rawDt * 0.5);
      updateEffects(rawDt * 0.5);
      renderGame(rawDt * 0.3);
      return;
    }
  }

  /* ============================================================
   *  渲染：精灵 / 世界 / 特效
   * ============================================================ */
  function ellipseShadow(x, y, rx, ry, color) {
    ctx.save(); ctx.fillStyle = color || 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill(); ctx.restore();
  }

  function drawSprite(spr, cx, bottomY, opts) {
    opts = opts || {};
    const sc = opts.scale || 1;
    const w = spr.w * sc, h = spr.h * sc;
    const img = opts.flash ? spr.white : spr.canvas;
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.flip) {
      ctx.translate(Math.round(cx), Math.round(bottomY));
      ctx.scale(-1, 1);
      ctx.drawImage(img, -Math.round(w / 2), -Math.round(h), w, h);
    } else {
      ctx.drawImage(img, Math.round(cx - w / 2), Math.round(bottomY - h), w, h);
    }
    ctx.restore();
  }

  function drawObstacle(o) {
    ellipseShadow(o.x, o.y + 4, o.r * 1.45, o.r * 0.55, 'rgba(0,0,0,.28)');
    drawSprite(ART.obstacles[o.type], o.x, o.y + 6, {});
  }

  function drawEnemy(e) {
    if (e.isBoss) { drawBoss(e); return; }
    const def = e.def, spr = ART.enemies[def.sprite];
    const scale = e.elite ? 1.26 : 1;
    const bottom = e.y + e.r * 0.95;
    ellipseShadow(e.x, e.y + e.r * 0.8, e.r * (e.elite ? 1.5 : 1.15), e.r * 0.42, 'rgba(0,0,0,.3)');

    // 出生预警：地面收缩的星环 + 旋转刻度，提示敌人即将落地
    if (e.spawnT > 0) {
      const k = clamp(1 - e.spawnT / 0.45, 0, 1);
      const rrx = e.r + 13 * (1 - k) + 3, rry = rrx * 0.42;
      ctx.save();
      ctx.strokeStyle = e.elite ? '#ffcf4a' : BIOMES[stage].accent;
      ctx.globalAlpha = 0.25 + 0.5 * k; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.8, rrx, rry, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = e.elite ? '#ffe9a8' : '#ffffff'; ctx.globalAlpha = 0.45 + 0.45 * k;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + k * 1.7;
        ctx.fillRect(Math.round(e.x + Math.cos(a) * rrx), Math.round(e.y + e.r * 0.8 + Math.sin(a) * rry), 1, 1);
      }
      ctx.restore();
    }

    if (e.elite) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,207,92,' + (0.34 + 0.2 * Math.sin(clock * 5 + e.id)) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.82, e.r * 1.55, e.r * 0.62, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (def.behavior === 'dasher' && e.state === 'windup') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,92,225,.75)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + e.dashDx * 50, e.y + e.dashDy * 50); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = 'rgba(255,92,225,' + (0.35 + 0.25 * Math.sin(clock * 26)) + ')';
      ctx.beginPath(); ctx.arc(e.x, e.y, 10 + Math.sin(clock * 26) * 1.5, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (def.behavior === 'ranged' && e.shootCd < 0.55 && e.shootCd > -0.05) {
      // 蓄力提示：核心亮球随蓄力变大 + 外圈进度弧转到头即开火
      const k = clamp(1 - e.shootCd / 0.55, 0, 1);
      const col = def.color || '#ffcf4a';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = col;
      ctx.globalAlpha = 0.08 + 0.2 * k;
      ctx.beginPath(); ctx.arc(e.x, e.y - 2, 4 + k * 4.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(e.x, e.y - 2, 1.5 + k * 1.8, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.45 + 0.35 * k;
      ctx.strokeStyle = col; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(e.x, e.y - 1, e.r + 5, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
      ctx.restore();
    }
    if (e.slowT > 0) {
      ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = '#bff4ff';
      const a = clock * 3 + e.id; ctx.fillRect(Math.round(e.x + Math.cos(a) * 9), Math.round(e.y + Math.sin(a) * 7 - 3), 2, 2);
      ctx.fillRect(Math.round(e.x - Math.cos(a) * 9), Math.round(e.y - Math.sin(a) * 6 - 4), 1, 1); ctx.restore();
    }

    // 每类小怪的细微动作
    let bob = 0;
    if (def.sprite === 'slime') bob = Math.abs(Math.sin(e.wobbleT * 6)) * 2.2;
    else if (def.sprite === 'wasp' || def.sprite === 'snowbat' || def.sprite === 'voideye' || def.sprite === 'emberskull' || def.sprite === 'shade') bob = Math.sin(e.anim * 4 + e.id) * 1.6;
    else if (def.sprite === 'frostling') bob = Math.sin(e.anim * 2.6 + e.id) * 1.1;
    else if (def.sprite === 'imp') bob = Math.abs(Math.sin(e.anim * 7)) * 1.4;

    const flip = (def.sprite === 'wasp' || def.sprite === 'imp' || def.sprite === 'shade') ? (player.x < e.x) : false;
    drawSprite(spr, e.x, bottom - bob, { flip, scale, flash: e.hitFlash > 0, alpha: e.spawnT > 0 ? 0.55 : 1 });

    // 受伤的小怪显示细血条（满血时不显示，避免画面杂乱）
    if (!e.elite && e.spawnT <= 0 && e.hp < e.maxHp) {
      const bw = 14, r = clamp(e.hp / e.maxHp, 0, 1);
      const hx = Math.round(e.x - bw / 2), hy = Math.round(bottom - bob - spr.h * scale - 3);
      ctx.fillStyle = 'rgba(8,8,18,.72)'; ctx.fillRect(hx - 1, hy - 1, bw + 2, 3);
      ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(hx, hy, bw, 1);
      const fw = Math.max(1, Math.round(bw * r));
      ctx.fillStyle = def.color || BIOMES[stage].accent;
      ctx.fillRect(hx, hy, fw, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(hx + fw - 1, hy, 1, 1);
    }

    if (e.elite) {
      const ty = Math.round(bottom - bob - spr.h * scale - 4 + Math.sin(clock * 4 + e.id));
      ctx.fillStyle = '#ffcf5c';
      const cxp = Math.round(e.x);
      ctx.fillRect(cxp - 4, ty, 9, 1); ctx.fillRect(cxp - 4, ty - 1, 2, 2); ctx.fillRect(cxp - 3, ty - 2, 1, 1); ctx.fillRect(cxp, ty - 2, 1, 3); ctx.fillRect(cxp + 3, ty - 1, 2, 2);
      if (e.hp < e.maxHp) {
        const bw = 20; const r = clamp(e.hp / e.maxHp, 0, 1);
        ctx.fillStyle = '#0c0a18'; ctx.fillRect(cxp - bw / 2 - 1, ty + 3, bw + 2, 3);
        ctx.fillStyle = '#ffcf4a'; ctx.fillRect(cxp - bw / 2, ty + 4, Math.round(bw * r), 1);
      }
    }
  }

  function drawBoss(b) {
    const spr = ART.bosses[b.def.sprite];
    const sc = b.mini ? 0.84 : 1;
    ellipseShadow(b.x, b.y + b.r * 0.98, b.r * 1.55, b.r * 0.55, 'rgba(0,0,0,.36)');

    if (b.spawnT > 0) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,86,112,' + (0.4 + 0.4 * Math.sin(clock * 22)) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, 20 + b.spawnT * 26, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (b.mini && !b.enraged) {
      ctx.save(); ctx.strokeStyle = 'rgba(199,141,255,' + (0.32 + 0.18 * Math.sin(clock * 5)) + ')'; ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 7, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (b.enraged) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,86,112,' + (0.42 + 0.24 * Math.sin(clock * 8)) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 6 + Math.sin(clock * 8) * 1.5, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (b.spiralT > 0) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.34)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 5 + Math.sin(clock * 12) * 2, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (b.state === 'telegraph') {
      // 突进预警：粗红线 + 虚线（第二阶段连续突进时闪烁更快）
      const len = b.chargeDist || 135;
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(b.chargeAngle);
      ctx.fillStyle = 'rgba(255,77,106,' + (0.16 + 0.14 * Math.sin(clock * (b.enraged ? 34 : 26))) + ')';
      ctx.fillRect(0, -b.r * 0.72, len, b.r * 1.44);
      ctx.strokeStyle = 'rgba(255,120,130,.88)'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(len, 0); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = '#ff8a94';
      ctx.beginPath(); ctx.moveTo(len, -5); ctx.lineTo(len + 9, 0); ctx.lineTo(len, 5); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    if (b.state === 'vanish' && b.stateT < 0.3) {
      const a = 1 - b.stateT / 0.3;
      ctx.save(); ctx.strokeStyle = 'rgba(209,139,255,' + (0.3 + 0.5 * a) + ')'; ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4, 0, TAU); ctx.stroke(); ctx.restore();
    }

    const bottom = b.y + b.r * 1.05;
    let alpha = 1;
    if (b.spawnT > 0) alpha = clamp(1.15 - b.spawnT, 0.25, 1);
    if (b.state === 'vanish') alpha = 0.14 + 0.22 * clamp(b.stateT / 0.38, 0, 1);
    // 首领受击时只叠加半透明白色剪影，避免高频攻击下整只首领变成白块
    drawSprite(spr, b.x, bottom, { alpha, scale: sc });
    if (b.hitFlash > 0) drawSprite(spr, b.x, bottom, { flash: true, alpha: b.hitFlash > 0.045 ? 0.36 : 0.18, scale: sc });
  }

  function drawPlayer() {
    const p = player; if (!p || p.dead) return;
    if (p.dashT <= 0) ellipseShadow(p.x, p.y + 6.5, 6.2, 2.4, 'rgba(0,0,0,.32)');
    // 主角微光：随角色主色的柔和光晕，让人物从地面里"浮"出来
    if (p.dashT <= 0) {
      const rgb = hexToRgbStr(p.char.color);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const hg = ctx.createRadialGradient(p.x, p.y + 2, 1, p.x, p.y + 2, 26);
      hg.addColorStop(0, 'rgba(' + rgb + ',.16)'); hg.addColorStop(0.55, 'rgba(' + rgb + ',.06)'); hg.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(p.x, p.y + 2, 26, 0, TAU); ctx.fill();
      ctx.restore();
    }
    const blink = p.invuln > 0 && p.hurtFlash <= 0.04 && p.dashT <= 0;
    let alpha = blink ? (Math.floor(clock * 18) % 2 === 0 ? 0.45 : 0.95) : 1;
    const spr = ART.hero[p.char.id];
    drawSprite(spr, p.x, p.y + 8, { flip: p.facing < 0, flash: p.hurtFlash > 0.12, alpha });
    if (p.shield > 0) {
      ctx.save(); ctx.strokeStyle = 'rgba(126,222,255,' + (0.22 + 0.12 * Math.sin(clock * 4)) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y - 1, 11, 0, TAU); ctx.stroke(); ctx.restore();
    }
  }

  function drawOrbs() {
    const p = player; if (!p || p.orbs <= 0 || p.dead) return;
    const orbs = orbPositions();
    for (const o of orbs) {
      const x = Math.round(o.x), y = Math.round(o.y);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,205,90,.28)';
      ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#ffcf4a'; ctx.fillRect(x - 1, y - 3, 2, 7); ctx.fillRect(x - 3, y - 1, 7, 2);
      ctx.fillStyle = '#fff7cf'; ctx.fillRect(x - 1, y - 1, 3, 3);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x, y, 1, 1);
    }
  }

  function drawPortal() {
    const pt = game.portal; if (!pt) return;
    const x = pt.x, y = pt.y, t = clock;
    ctx.save();
    const grd = ctx.createLinearGradient(0, y - 76, 0, y + 8);
    grd.addColorStop(0, 'rgba(160,100,255,0)'); grd.addColorStop(0.65, 'rgba(190,130,255,.22)'); grd.addColorStop(1, 'rgba(255,230,170,.5)');
    ctx.fillStyle = grd; ctx.fillRect(x - 11, y - 76, 22, 82);
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(180,110,255,.24)';
    ctx.beginPath(); ctx.ellipse(x, y, 23, 10, 0, 0, TAU); ctx.fill();
    ctx.restore();

    const pulse = 1 + 0.08 * Math.sin(t * 4);
    const cg = ctx.createRadialGradient(x, y, 1, x, y, 14 * pulse);
    cg.addColorStop(0, '#fff8dc'); cg.addColorStop(0.35, '#e9b5ff'); cg.addColorStop(1, 'rgba(110,50,210,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(x, y, 15 * pulse, 8.5 * pulse, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 16; i++) {
      const a = t * 2.4 + i * TAU / 16; const rr = 8 + 3 * Math.sin(t * 3 + i * 0.8);
      const px = Math.round(x + Math.cos(a) * rr), py = Math.round(y + Math.sin(a) * rr * 0.48 + (i % 3 - 1) * 3);
      ctx.fillStyle = i % 3 === 0 ? '#ffe27a' : (i % 3 === 1 ? '#d18bff' : '#8ff0ff');
      ctx.fillRect(px - 1, py - 1, 2, 2);
    }
    // 上方指引菱形
    const my = Math.round(y - 26 + Math.sin(t * 5) * 2.5);
    ctx.fillStyle = '#fff2a8'; ctx.fillRect(x - 1, my - 3, 2, 6); ctx.fillRect(x - 3, my - 1, 6, 2);
    ctx.fillStyle = '#ffcf4a'; ctx.fillRect(x - 1, my - 1, 2, 2);
  }

  function drawHazards() {
    for (const h of game.hazards) {
      const prog = 1 - h.t / h.max; const pulse = 0.5 + 0.5 * Math.sin(clock * 22);
      ctx.save();
      ctx.fillStyle = 'rgba(' + h.rgb + ',' + (0.10 + 0.24 * prog) + ')';
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(' + h.rgb + ',' + (0.6 + 0.35 * pulse) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.25 + 0.3 * pulse) + ')'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(h.x, h.y, Math.max(2, h.r * prog), 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fillRect(h.x - 2, h.y - 1, 4, 2); ctx.fillRect(h.x - 1, h.y - 2, 2, 4);
      ctx.restore();
    }
  }

  function drawPickups() {
    for (const pk of game.pickups) {
      if (pk.dead) continue;
      const bob = Math.sin(clock * 5 + pk.x * 0.3) * 1.2;
      const x = Math.round(pk.x), y = Math.round(pk.y + bob);
      if (pk.type === 'xp') {
        const col = pk.value >= 8 ? '#ffd166' : (pk.value >= 5 ? '#8bffb0' : '#7fe6ff');
        const big = pk.value >= 8;
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.24; ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(x, y, big ? 7 : 5, 0, TAU); ctx.fill(); ctx.restore();
        ctx.fillStyle = col;
        if (big) { ctx.fillRect(x - 2, y - 2, 4, 4); ctx.fillRect(x - 1, y - 3, 2, 6); ctx.fillRect(x - 3, y - 1, 6, 2); }
        else { ctx.fillRect(x - 1, y - 2, 2, 4); ctx.fillRect(x - 2, y - 1, 4, 2); }
        ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 1, y - 1, 1, 1);
      } else if (pk.type === 'shard') {
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.25 + 0.1 * Math.sin(clock * 6 + pk.x); ctx.fillStyle = '#ffcf4a';
        ctx.beginPath(); ctx.arc(pk.x, pk.y + bob, 7, 0, TAU); ctx.fill(); ctx.restore();
        drawSprite(ART.ui.shard, pk.x, pk.y + bob + 5, {});
      } else if (pk.type === 'heart') {
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.18; ctx.fillStyle = '#ff7d8e';
        ctx.beginPath(); ctx.arc(pk.x, pk.y + bob, 7, 0, TAU); ctx.fill(); ctx.restore();
        drawSprite(ART.ui.heart, pk.x, pk.y + bob + 4.5, {});
      } else if (pk.type === 'chest') {
        const gl = 0.22 + 0.1 * Math.sin(clock * 5);
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = gl; ctx.fillStyle = '#ffcf4a';
        ctx.beginPath(); ctx.ellipse(pk.x, pk.y + 4, 14, 7, 0, 0, TAU); ctx.fill(); ctx.restore();
        drawSprite(ART.ui.chest, pk.x, pk.y + 5 + bob, {});
        ctx.fillStyle = '#fff2a8';
        const sx = Math.round(pk.x + Math.cos(clock * 3 + pk.x) * 10), sy = Math.round(pk.y - 6 + Math.sin(clock * 4) * 3);
        ctx.fillRect(sx, sy, 1, 1); ctx.fillRect(sx - 2, sy + 1, 1, 1);
      }
    }
  }

  function drawBullets() {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const b of game.bullets) { ctx.globalAlpha = 0.24; ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 3, 0, TAU); ctx.fill(); }
    ctx.restore();
    for (const b of game.bullets) {
      ctx.save(); ctx.globalAlpha = 0.6; ctx.strokeStyle = b.color; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.034, b.y - b.vy * 0.034); ctx.stroke(); ctx.restore();
      const spr = ART.getBullet(b.color, b.r >= 2.95);
      drawSprite(spr, b.x, b.y + spr.h / 2, {});
    }
  }

  function drawEnemyBullets() {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const b of game.eBullets) { ctx.globalAlpha = 0.25; ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 3.2, 0, TAU); ctx.fill(); }
    ctx.restore();
    for (const b of game.eBullets) {
      const spr = ART.getBullet(b.color, b.r >= 2.95);
      drawSprite(spr, b.x, b.y + spr.h / 2, {});
    }
  }

  function drawAfterimages() {
    for (const a of game.afterimages) {
      const alpha = clamp(a.life / a.max, 0, 1) * 0.35;
      drawSprite(a.spr, a.x, a.y + 8, { flip: a.flip, alpha });
    }
  }

  function drawRings() {
    for (const r of game.rings) {
      const p = clamp(1 - r.life / r.maxLife, 0, 1);
      const rad = r.maxR * (1 - Math.pow(1 - p, 3));
      ctx.save(); ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1) * 0.9; ctx.strokeStyle = r.color; ctx.lineWidth = r.width || 2;
      ctx.beginPath(); ctx.arc(r.x, r.y, Math.max(0.5, rad), 0, TAU); ctx.stroke(); ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of game.particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      if (p.glow) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a;
        ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); ctx.restore();
      } else {
        ctx.globalAlpha = a; ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); ctx.globalAlpha = 1;
      }
    }
  }

  // 3×5 像素字体（伤害数字）
  const PIXFONT = {
    '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'],
    '2': ['111', '001', '111', '100', '111'], '3': ['111', '001', '111', '001', '111'],
    '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
    '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'],
    '8': ['111', '101', '111', '101', '111'], '9': ['111', '101', '111', '001', '111'],
    '+': ['000', '010', '111', '010', '000'], '-': ['000', '000', '111', '000', '000'],
    '!': ['010', '010', '010', '000', '010'], 'x': ['000', '101', '010', '101', '000'], ' ': ['000', '000', '000', '000', '000'],
  };
  function drawPixelText(str, cx, y, scale, color) {
    str = String(str);
    const w = str.length * 4 * scale - scale;
    let x = Math.round(cx - w / 2), yy = Math.round(y);
    // 描边
    ctx.fillStyle = '#120d1e';
    for (let pass = 0; pass < 2; pass++) {
      let px = x;
      for (const ch of str) {
        const pat = PIXFONT[ch]; if (!pat) { px += 4 * scale; continue; }
        for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (pat[r][c] === '1') {
          if (pass === 0) ctx.fillRect(px + c * scale, yy + r * scale + 1, scale, scale);
        }
        px += 4 * scale;
      }
    }
    ctx.fillStyle = color;
    let px = x;
    for (const ch of str) {
      const pat = PIXFONT[ch]; if (!pat) { px += 4 * scale; continue; }
      for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (pat[r][c] === '1') ctx.fillRect(px + c * scale, yy + r * scale, scale, scale);
      px += 4 * scale;
    }
  }

  function drawTexts() {
    for (const t of game.texts) {
      const a = clamp(t.life / (t.maxLife * 0.4), 0, 1);
      ctx.save(); ctx.globalAlpha = a;
      drawPixelText(t.val, t.x, t.y, t.scale, t.color);
      ctx.restore();
    }
  }

  function drawBeams() {
    for (const bm of game.beams) {
      const k = clamp(bm.life / bm.maxLife, 0, 1);
      const rng = mulberry32(Math.floor(bm.seed));
      const pts = [[bm.x1, bm.y1]];
      for (let i = 1; i < 5; i++) {
        const t = i / 5;
        pts.push([bm.x1 + (bm.x2 - bm.x1) * t + (rng() - 0.5) * 16, bm.y1 + (bm.y2 - bm.y1) * t + (rng() - 0.5) * 16]);
      }
      pts.push([bm.x2, bm.y2]);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass === 0 ? 'rgba(110,220,255,' + (0.5 * k) + ')' : 'rgba(255,255,255,' + k + ')';
        ctx.lineWidth = pass === 0 ? 4 : 1.4;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function renderGame(dt) {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    if (!game) return;

    const sh = game.shake || 0;
    const ox = sh > 0 ? Math.round(rand(-1, 1) * sh * 0.55) : 0;
    const oy = sh > 0 ? Math.round(rand(-1, 1) * sh * 0.55) : 0;
    ctx.save(); ctx.translate(ox, oy);
    if (game.bg) ctx.drawImage(game.bg, 0, 0);
    drawPortal();
    drawHazards();
    drawPickups();
    drawAfterimages();

    const draws = [];
    for (const o of game.obstacles) draws.push({ y: o.y + 4, f: () => drawObstacle(o) });
    for (const e of game.enemies) {
      if (e.dead) continue;
      draws.push({ y: e.isBoss ? e.y + e.r * 0.9 : e.y + e.r * 0.72, f: () => drawEnemy(e) });
    }
    if (player) draws.push({ y: player.y + 7, f: drawPlayer });
    draws.sort((a, b) => a.y - b.y);
    for (const d of draws) d.f();

    drawOrbs();
    if (game.portal) {
      // 星门光晕覆盖在角色上方
      const pt = game.portal; ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(200,140,255,' + (0.16 + 0.05 * Math.sin(clock * 4)) + ')';
      ctx.beginPath(); ctx.ellipse(pt.x, pt.y, 26, 11, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
    drawRings();
    drawBullets();
    drawEnemyBullets();
    drawBeams();
    drawParticles();
    drawTexts();
    drawAmbientArray(game.ambient);
    if (inTutorial()) drawTutorialMarks();
    ctx.restore();

    // 前景框景与环境柔光（屏幕空间，不随镜头震动）
    drawAtmosphere(stage);
    drawForeground(stage);

    // 暗角与受击反馈
    ctx.drawImage(vignetteDark, 0, 0);
    if (player && !player.dead) {
      const hpR = player.hp / player.maxHp;
      if (hpR < 0.35) {
        ctx.save(); ctx.globalAlpha = (0.35 - hpR) / 0.35 * (0.35 + 0.18 * Math.sin(clock * 6)); ctx.drawImage(vignetteRed, 0, 0); ctx.restore();
      }
      if (player.hurtFlash > 0) {
        ctx.save(); ctx.globalAlpha = clamp(player.hurtFlash / 0.32, 0, 1) * 0.22; ctx.fillStyle = '#ff3b58'; ctx.fillRect(0, 0, W, H); ctx.restore();
      }
      if (game.slowmoT > 0.1) {
        ctx.save(); ctx.globalAlpha = Math.min(0.22, game.slowmoT * 0.25); ctx.fillStyle = state === 'dead' ? '#30060f' : '#fff3d0'; ctx.fillRect(0, 0, W, H); ctx.restore();
      }
    }
  }

  /* ============================================================
   *  HUD 更新
   * ============================================================ */
  const hudCache = {};
  function setTxt(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; const el = $(id); if (el) el.textContent = v; } }

  function updateHud() {
    if (!player || !game) return;
    setTxt('hud-char', player.char.name);
    setTxt('hud-level', 'Lv.' + player.level);
    const hpPct = clamp(player.hp / player.maxHp, 0, 1) * 100;
    $('hud-hp-fill').style.width = hpPct + '%';
    $('hud-hp-fill').parentElement.classList.toggle('low', hpPct < 30);
    setTxt('hud-hp-text', Math.ceil(player.hp) + ' / ' + player.maxHp);
    if (player.shieldMax > 0) {
      $('hud-shield-bar').classList.remove('hidden');
      $('hud-shield-fill').style.width = clamp(player.shield / player.shieldMax, 0, 1) * 100 + '%';
    } else $('hud-shield-bar').classList.add('hidden');
    $('hud-xp-fill').style.width = clamp(player.xp / player.xpNext, 0, 1) * 100 + '%';
    const dashPct = player.dashCd <= 0 ? 100 : clamp(1 - player.dashCd / player.dashCdMax, 0, 1) * 100;
    $('hud-dash-fill').style.width = dashPct + '%';
    const ready = player.dashCd <= 0;
    $('hud-dash-bar').classList.toggle('ready', ready);
    setTxt('hud-dash-text', ready ? '冲刺就绪' : (player.dashT > 0 ? '冲刺中' : '冲刺 ' + player.dashCd.toFixed(1) + 's'));

    const bio = BIOMES[stage];
    const spec = game.stageSpec || getStageSpec(stage, stageNo);
    if (tutorial && (tutorial.active || state === 'tutdone')) {
      const tstep = Math.min(tutorial.step, TUTORIAL_STEPS.length - 1);
      setTxt('hud-stage-num', '训练场');
      setTxt('hud-stage', bio.name);
      setTxt('hud-wave', '新手教程 · 第 ' + (tstep + 1) + ' / ' + TUTORIAL_STEPS.length + ' 步 · ' + TUTORIAL_STEPS[tstep].title);
      setTxt('hud-shards', String(game.shards));
      setTxt('hud-kills', String(game.kills));
      setTxt('hud-time', fmtTime(game.runTime));
      $('boss-bar').classList.add('hidden');
      return;
    }
    setTxt('hud-stage-num', '第' + getChapterNum(stage) + '级');
    setTxt('hud-stage', bio.name);
    let waveText;
    if (game.stageCleared || game.bossDefeated) {
      waveText = '第 ' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关 · 星门已开启';
    } else if (spec.type === 'boss') {
      waveText = '第 ' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关 · 首领战';
    } else if (spec.type === 'elite') {
      waveText = '第 ' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关 · ' + spec.label;
    } else {
      waveText = '第 ' + (stageNo + 1) + ' / ' + STAGES_PER_CHAPTER + ' 关 · ' + spec.label;
    }
    setTxt('hud-wave', waveText);
    setTxt('hud-shards', String(game.shards));
    setTxt('hud-kills', String(game.kills));
    setTxt('hud-time', fmtTime(game.runTime));

    // 顶部目标条：清剿关显示倒计时进度，精英/首领关显示血量
    const bar = $('boss-bar'), inner = $('boss-bar-inner'), fill = $('boss-fill');
    const b = game.boss;
    bar.classList.remove('cleared');
    inner.classList.remove('wave', 'elite', 'enraged');
    if (spec.type === 'wave') {
      bar.classList.remove('hidden');
      inner.classList.add('wave');
      $('boss-name').textContent = '第 ' + (stageNo + 1) + ' 关 · ' + spec.label;
      if (game.stageCleared) {
        bar.classList.add('cleared'); fill.style.width = '100%'; $('boss-phase').textContent = '星门已开启';
      } else {
        const prog = clamp(game.stageTime / spec.duration, 0, 1) * 100;
        fill.style.width = prog + '%';
        $('boss-phase').textContent = '剩余 ' + Math.max(0, Math.ceil(spec.duration - game.stageTime)) + ' 秒';
      }
    } else if (b && !b.dead) {
      bar.classList.remove('hidden');
      if (b.mini) inner.classList.add('elite');
      if (b.enraged) inner.classList.add('enraged');
      fill.style.width = clamp(b.hp / b.maxHp, 0, 1) * 100 + '%';
      $('boss-name').textContent = (b.mini ? '精英 · ' : '首领 · ') + b.def.name;
      $('boss-phase').textContent = b.enraged ? (b.mini ? '狂怒' : '第二阶段') : (b.spawnT > 0 ? '登场中' : (b.mini ? (stageNo === STAGES_PER_CHAPTER - 2 ? '强化精英' : '精英守卫') : '第一阶段'));
    } else if (game.bossDefeated) {
      bar.classList.remove('hidden');
      bar.classList.add('cleared'); fill.style.width = '100%';
      $('boss-name').textContent = '第 ' + (stageNo + 1) + ' 关 · 已完成';
      $('boss-phase').textContent = '星门已开启';
    } else {
      bar.classList.add('hidden');
    }
  }

  /* ============================================================
   *  事件绑定
   * ============================================================ */
  function onKeyDown(e) {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault();
    ensureAudio();
    if (e.repeat) return;
    keys[code] = true;

    if (code === 'KeyM') { toggleMute(); return; }
    if (newbieOpen) {
      if (code === 'Digit1' || code === 'Numpad1') chooseNewbie(true);
      else if (code === 'Digit2' || code === 'Numpad2' || code === 'Enter' || code === 'NumpadEnter' || code === 'Space') chooseNewbie(false);
      else if (code === 'Escape') closeNewbie();
      return;
    }
    if (achOpen) {
      if (code === 'Escape') closeAch();
      return;
    }
    if (saveOpen) {
      if (code === 'Escape') closeSave();
      return;
    }
    if (gachaOpen) {
      if (code === 'Escape') closeGacha();
      else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
        if (!$('btn-gacha-again').disabled) { ensureAudio(); if (gachaResult) drawGacha(gachaResult.tier.id); }
        else closeGacha();
      }
      return;
    }
    if (wishOpen) {
      if (code === 'Escape') closeWish();
      return;
    }
    if (guideOpen) {
      if (code === 'Escape' || code === 'Enter' || code === 'Space') closeGuide();
      return;
    }
    if (state === 'tutdone') {
      if (code === 'Enter' || code === 'NumpadEnter') { ensureAudio(); audio.sfx('select'); closeTutDone(); startRun(selectedChapter); }
      else if (code === 'Escape') { ensureAudio(); closeTutDone(); goHome(); }
      return;
    }
    if (state === 'menu') {
      if (code === 'Enter' || code === 'NumpadEnter') titlePrimaryAction();
      return;
    }
    if (state === 'choosing') {
      if (code === 'Digit1' || code === 'Numpad1') selectCard(0);
      else if (code === 'Digit2' || code === 'Numpad2') selectCard(1);
      else if (code === 'Digit3' || code === 'Numpad3') selectCard(2);
      return;
    }
    if (state === 'paused') {
      if (code === 'KeyP' || code === 'Escape') resumeGame();
      return;
    }
    if (state === 'end') {
      if (code === 'Enter' || code === 'NumpadEnter') startRun();
      return;
    }
    if (state === 'fight' || state === 'intro') {
      if (code === 'KeyP' || code === 'Escape') { pauseGame(); return; }
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') { if (state === 'fight') tryDash(); }
    }
  }
  function onKeyUp(e) { keys[e.code] = false; }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // 鼠标瞄准（换算到 480×270 逻辑坐标）
  function updateMouse(e) {
    const r = canvas.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    mouse.x = clamp((e.clientX - r.left) / r.width * W, 0, W);
    mouse.y = clamp((e.clientY - r.top) / r.height * H, 0, H);
  }
  canvas.addEventListener('pointermove', updateMouse);
  canvas.addEventListener('pointerdown', e => {
    updateMouse(e);
    if (e.button === 0 && state === 'fight') { mouse.down = true; e.preventDefault(); }
  });
  window.addEventListener('pointerup', () => { mouse.down = false; });
  window.addEventListener('pointercancel', () => { mouse.down = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  window.addEventListener('blur', () => {
    mouse.down = false; clearKeys();
    if (state === 'fight') pauseGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'fight') pauseGame();
  });

  function bindUi() {
    $('btn-start').onclick = () => { ensureAudio(); titlePrimaryAction(); };
    $('wish-tab').onclick = () => { ensureAudio(); openWish(); };
    $('btn-wish-back').onclick = () => { ensureAudio(); closeWish(); };
    $('btn-continue').onclick = () => { ensureAudio(); titleSecondaryAction(); };
    $('btn-save').onclick = () => { ensureAudio(); openSave(); };
    $('btn-save-close').onclick = closeSave;
    $('btn-ach').onclick = () => { ensureAudio(); openAch(); };
    $('btn-ach-close').onclick = closeAch;
    $('screen-ach').onclick = e => { if (e.target === $('screen-ach')) closeAch(); };
    $('btn-save-import').onclick = () => { ensureAudio(); const f = $('save-file'); if (f) f.click(); };
    $('save-file').onchange = e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; handleImportFile(f); };
    $('screen-save').onclick = e => { if (e.target === $('screen-save')) closeSave(); };
    $('btn-save-exit').onclick = () => { ensureAudio(); audio.sfx('ui'); saveAndExit(); };
    $('btn-guide').onclick = openGuide;
    $('btn-guide-close').onclick = closeGuide;
    $('btn-tutorial').onclick = () => { ensureAudio(); startTutorial(); };
    $('btn-newbie').onclick = () => chooseNewbie(true);
    $('btn-veteran').onclick = () => chooseNewbie(false);
    $('screen-newbie').onclick = e => { if (e.target === $('screen-newbie')) closeNewbie(); };
    $('btn-tut-go').onclick = () => { ensureAudio(); audio.sfx('select'); closeTutDone(); startRun(selectedChapter); };
    $('btn-tut-home').onclick = () => { ensureAudio(); audio.sfx('ui'); closeTutDone(); goHome(); };
    $('btn-title-sound').onclick = toggleMute;
    $('char-prev').onclick = () => { ensureAudio(); changeCharPage(-1); };
    $('char-next').onclick = () => { ensureAudio(); changeCharPage(1); };
    $('btn-gacha-again').onclick = () => { ensureAudio(); if (gachaResult) drawGacha(gachaResult.tier.id); };
    $('btn-gacha-close').onclick = () => { ensureAudio(); closeGacha(); };
    $('btn-pause').onclick = () => { ensureAudio(); pauseGame(); };
    $('btn-mute').onclick = toggleMute;
    $('btn-resume').onclick = resumeGame;
    $('btn-restart').onclick = () => { audio.sfx('ui'); if (inTutorial()) startTutorial(); else startRun(); };
    $('btn-abandon').onclick = () => { audio.sfx('ui'); if (inTutorial()) exitTutorial(); else endRun(false, { abandon: true }); };
    $('btn-again').onclick = () => { audio.sfx('ui'); startRun(); };
    $('btn-home').onclick = () => { audio.sfx('ui'); goHome(); };
  }

  /* ============================================================
   *  初始化
   * ============================================================ */
  function init() {
    resizeStage();
    vignetteDark = (function () {
      const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
      const grd = g.createRadialGradient(W / 2, H / 2, 62, W / 2, H / 2, 300);
      grd.addColorStop(0, 'rgba(5,4,14,0)'); grd.addColorStop(0.45, 'rgba(5,4,14,0)'); grd.addColorStop(1, 'rgba(5,4,14,.62)');
      g.fillStyle = grd; g.fillRect(0, 0, W, H); return c;
    })();
    vignetteRed = (function () {
      const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
      const grd = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 290);
      grd.addColorStop(0, 'rgba(200,20,50,0)'); grd.addColorStop(0.4, 'rgba(200,20,50,0)'); grd.addColorStop(1, 'rgba(200,20,50,.8)');
      g.fillStyle = grd; g.fillRect(0, 0, W, H); return c;
    })();
    initStaticUi();
    bindUi();
    bindWishSwipe();
    const retroAch = checkAch(undefined, true); // 旧存档 / 历史进度：补发已满足条件的成就
    refreshTitle();
    if (retroAch.length) {
      const rs = retroAch.reduce((n, a) => n + a.reward, 0);
      setTimeout(() => showToast('读取存档：补发 ' + retroAch.length + ' 项成就奖励 +' + rs + ' 星屑', 2800), 700);
    }
    initMenuScene();
    lastTime = performance.now();
    requestAnimationFrame(frame);
  }

  /* 调试 / 自动化测试接口（不影响正常游玩） */
  window.__ES = {
    get state() { return state; },
    get stage() { return stage; },
    get stageNo() { return stageNo; },
    get player() { return player; },
    get game() { return game; },
    get save() { return save; },
    get cards() { return currentCards; },
    get gachaOpen() { return gachaOpen; },
    get gachaResult() { return gachaResult; },
    get wishOpen() { return wishOpen; },
    get saveOpen() { return saveOpen; },
    get achOpen() { return achOpen; },
    get recentAch() { return recentAch.slice(); },
    get tutorial() { return tutorial; },
    get newbieOpen() { return newbieOpen; },
    get activeSlot() { return slotStore.active; },
    get slotStore() { return slotStore; },
    get activeRun() { return latestRun(); },
    get runFor() { return ci => runForChapter(ci); },
    sync() {},
    startRun, pauseGame, resumeGame, selectCard, endRun, goHome, closeGuide, closeGacha, drawGacha, refreshTitle,
    continueRun, switchSlot: useSlot, clearSlot, exportSlotData, importSlotData, saveRunSnapshot, saveAndExit,
    openSave, closeSave, titlePrimaryAction, titleSecondaryAction, openWish, closeWish,
    openAch, closeAch, checkAch,
    startTutorial, exitTutorial, finishTutorial, chooseNewbie, openNewbie, closeNewbie,
    debug: {
      hurt(n) { if (player) hurtPlayer(n || 10, player.x + 10, player.y); },
      addXp(n) { if (player) { addXp(n || 50); if (state === 'fight' && player.pendingLevels > 0) openLevelUp(); } },
      spawn(key, x, y, opts) { if (!game) return null; return spawnEnemy(key || BIOMES[stage].enemyKeys[0], x === undefined ? player.x + 40 : x, y === undefined ? player.y : y, opts || {}); },
      killOthers() { if (game) for (const e of game.enemies.slice()) if (!e.dead && !e.isBoss) killEnemy(e); },
      hurtBoss(n) { if (game && game.boss) damageEnemy(game.boss, n || 100, { source: 'aoe' }); },
      setTime(t) { if (game) game.stageTime = t; },
      finishWave() { if (game && game.stageSpec && game.stageSpec.type === 'wave' && !game.stageCleared) { game.stageTime = game.stageSpec.duration + 0.05; } },
      heal() { if (player) { player.hp = player.maxHp; player.shield = player.shieldMax; } },
      give(id) { if (player && UPGRADE_BY_ID[id]) { const u = UPGRADE_BY_ID[id]; const prev = player.upgrades[id] || 0; if (prev < u.max) { player.upgrades[id] = prev + 1; u.apply(player, prev + 1); buildHudChips(); updateHud(true); } } },
      clearBullets() { if (game) { game.eBullets.length = 0; game.hazards.length = 0; } },
      teleport(x, y) { if (player) { player.x = x; player.y = y; resolveWorld(player); } },
      gotoStage(chapterIdx, levelIdx) { if (game && player) loadStage(clamp(chapterIdx, 0, BIOMES.length - 1), clamp(levelIdx || 0, 0, STAGES_PER_CHAPTER - 1)); },
      roll(n) { return player ? rollCards(n || 3).map(u => u.rarity) : []; },
      preview(id) { if (!player || !UPGRADE_BY_ID[id]) return null; const u = UPGRADE_BY_ID[id]; const cur = player.upgrades[id] || 0; return { gain: upgradeGain(u, cur + 1), lines: previewLines(u, cur + 1) }; },
      setHp(n) { if (player) player.hp = clamp(n, 1, player.maxHp); },
      setShield(n) { if (player) player.shield = clamp(n, 0, player.shieldMax); },
      snapshot() { return game && player ? buildRunSnapshot() : null; },
    },
  };

  init();
})();
