/* ============================================================
 *  星烬猎手 EMBERSTAR — 游戏数据（v5 二十关制）
 *  四境 = 四个大级，每级 20 关：1~9 关清剿、第 10 关精英、11~18 关深层清剿、第 19 关强化精英、第 20 关首领
 * ============================================================ */
'use strict';

const VIEW_W = 480;
const VIEW_H = 270;

// 可活动区域（以画布像素坐标计）
const ARENA = { x: 18, y: 20, w: 444, h: 234 };

// 每个大级的关卡数（20 关：9 清剿 + 精英 + 8 清剿 + 强化精英 + 首领）
const STAGES_PER_CHAPTER = 20;
// 17 个清剿关的时长与称号（第 10、19 关为精英，第 20 关为首领）
const WAVE_DURATIONS = [15, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 27, 28, 28, 29, 30];
const WAVE_STAGE_LABELS = [
  '初入试炼', '敌潮初现', '渐入险境', '杀机四伏', '危机四起', '重重围堵', '背水一战', '风暴前夕', '精英前哨',
  '深入腹地', '敌潮再临', '暗影追击', '危机加剧', '铁壁合围', '绝境突围', '破晓之前', '终局序曲',
];

/* ============================================================
 *  难度体系 v11：每一关都更硬核
 *  1) STAGE_TWEAKS：第一级 · 第 1~4 关的单独精调（前段节奏 + 新手读招缓冲）
 *  2) GLOBAL_LIFT：第 5 关起的所有清剿关、全部精英关与首领关统一抬升，
 *     四个大级同步生效（越靠后的大级本身倍率更高，因此绝对难度也更高）。
 *  设计原则：每一关都比原版更难，且同一大级内关卡强度随关数平稳递增，不出现回退。
 * ============================================================ */

/* 单独精调的 4 关（不再叠加 GLOBAL_LIFT），按初始猎手（生命 100 · 攻击 12 · 2.6 发/秒）校核：
 *   第 1 关（原 15 秒）：生命 ×1.10、伤害 ×1.12 → 史莱姆 24.2（2 发变 3 发）、
 *     孢伞菇 33（仍 3 发）、妖蜂 17.6（仍 2 发）；强度≈原第 2~3 关。
 *   第 2 关（原 17 秒）：生命 ×1.075→×1.14、伤害 ×1.035→×1.12 →
 *     史莱姆 25.1（2 发变 3 发）、孢伞菇 34.2（仍 3 发）、妖蜂 18.2（仍 2 发）；强度略高于新第 1 关。
 *   第 3 关（原 18 秒）：生命 ×1.15→×1.19、伤害 ×1.07→×1.16 →
 *     史莱姆 26.2（3 发）、孢伞菇 35.7（仍 3 发）、妖蜂 19.0（仍 2 发）；强度≈原第 4~5 关。
 *   第 4 关（原 19 秒）：生命 ×1.225→×1.27、伤害 ×1.105→×1.17 →
 *     史莱姆 27.9（3 发）、孢伞菇 38.1（仍 4 发）、妖蜂 20.3（仍 2 发）；强度≈原第 5 关。
 * 四关都不额外增加精英（第 4 关沿用原 3% 精英概率），清关星屑同步小幅上调。 */
const STAGE_TWEAKS = {
  0: { // 第一级 · 第 1 关 · 初入试炼
    duration: 16,            // 15 → 16 秒
    hpMul: 1.10,             // 生存能力 +10%（原 ×1.00）
    dmgMul: 1.12,            // 伤害输出 +12%（原 ×1.00）
    speedMul: 1.06,          // 移动速度 +6%
    shootCdMul: 0.85,        // 远程敌人射击间隔 -15%
    bulletSpeedMul: 1.08,    // 敌方弹丸速度 +8%
    spawnBase: 0.88,         // 出怪间隔 0.92 → 0.88 秒
    cap: 30,                 // 同屏上限 26 → 30
    batchExtra: 0.36,        // 一次刷 2 只的概率 0.32 → 0.36
    batchThird: 0.05,        // 一次刷 3 只的概率 0 → 0.05
    graceT: 3.0,             // 开局 3 秒缓冲期
    graceSpawnMul: 1.4,      // 缓冲期内出怪间隔 ×1.4（约 1.23 秒，比原来还从容）
    enemyWeights: [0.43, 0.33, 0.24], // 略微提高孢伞菇占比（0.48 / 0.28 / 0.24）
    clearBonus: 18,          // 清关星屑 14 → 18
  },
  1: { // 第一级 · 第 2 关 · 敌潮初现（原 17 秒，无精英）
    duration: 18,            // 17 → 18 秒
    hpMul: 1.14,             // 生存能力：原 ×1.075 → ×1.14
    dmgMul: 1.12,            // 伤害输出：原 ×1.035 → ×1.12
    speedMul: 1.04,
    shootCdMul: 0.90,        // 孢伞菇射击间隔 -10%
    bulletSpeedMul: 1.06,    // 敌方弹丸速度 +6%
    spawnBase: 0.87,         // 出怪间隔 0.894 → 0.87 秒
    cap: 31,                 // 同屏上限 28 → 31
    batchExtra: 0.37,        // 0.345 → 0.37
    batchThird: 0.05,        // 0 → 0.05
    graceT: 2.5,             // 开局 2.5 秒缓冲
    graceSpawnMul: 1.25,
    enemyWeights: [0.43, 0.33, 0.24],
    clearBonus: 18,          // 清关星屑 16 → 18
  },
  2: { // 第一级 · 第 3 关 · 渐入险境（原 18 秒，无精英）
    duration: 19,            // 18 → 19 秒
    hpMul: 1.19,             // 生存能力：原 ×1.15 → ×1.19（+3.5%）
    dmgMul: 1.16,            // 伤害输出：原 ×1.07 → ×1.16（+8.4%）
    speedMul: 1.05,
    shootCdMul: 0.86,        // 孢伞菇射击间隔 -14%
    bulletSpeedMul: 1.07,    // 敌方弹丸速度 +7%
    spawnBase: 0.85,         // 出怪间隔 0.868 → 0.85 秒
    cap: 33,                 // 同屏上限 30 → 33
    batchExtra: 0.39,        // 0.37 → 0.39
    batchThird: 0.12,        // 0.10 → 0.12
    graceT: 2.5,             // 开局 2.5 秒缓冲
    graceSpawnMul: 1.2,      // 缓冲期出怪间隔 ×1.2
    enemyWeights: [0.43, 0.33, 0.24],
    clearBonus: 21,          // 清关星屑 18 → 21
  },
  3: { // 第一级 · 第 4 关 · 杀机四伏（原 19 秒，3% 精英概率）
    duration: 20,            // 19 → 20 秒
    hpMul: 1.27,             // 生存能力：原 ×1.225 → ×1.27
    dmgMul: 1.17,            // 伤害输出：原 ×1.105 → ×1.17
    speedMul: 1.05,
    shootCdMul: 0.87,        // 孢伞菇射击间隔 -13%
    bulletSpeedMul: 1.07,    // 敌方弹丸速度 +7%
    spawnBase: 0.80,         // 出怪间隔 0.842 → 0.80 秒
    cap: 35,                 // 同屏上限 31 → 35
    batchExtra: 0.42,        // 0.395 → 0.42
    batchThird: 0.21,        // 0.184 → 0.21
    graceT: 2.5,             // 开局 2.5 秒缓冲
    graceSpawnMul: 1.15,     // 缓冲期出怪间隔 ×1.15
    enemyWeights: [0.43, 0.33, 0.24],
    clearBonus: 22,          // 清关星屑 20 → 22
  },
};

/* 全局抬升（作用于第 5 关起的所有清剿关，以及全部精英 / 首领关，四个大级通用）
 *  - 清剿关：生命 +5%、伤害 +7%、移速 +3%、射击间隔 ×0.93、弹速 +4%、
 *            出怪间隔 ×0.975、多怪概率各 +1.5%、同屏上限 +2
 *            （综合威胁约 +17%，且不改变各大级 / 各关之间的相对难度比例）
 *  - 第 10 / 19 关精英：生命 +0.03、伤害 +0.03、小怪上限 +1、补怪间隔 ×0.94
 *  - 第 20 关首领：生命 +0.15、伤害 +0.03、小怪上限 +1、补怪间隔 ×0.94 */
const GLOBAL_LIFT = {
  wave: { hp: 1.05, dmg: 1.07, speed: 1.03, shootCd: 0.93, bullet: 1.04, spawn: 0.975, batch2: 0.015, batch3: 0.015, cap: 2 },
  miniHpAdd: 0.03, miniDmgAdd: 0.03,
  bossHpAdd: 0.15, bossDmgAdd: 0.03,
  addCapAdd: 1, addIntervalMul: 0.94,
};
function liftWaveSpec(s) {
  const L = GLOBAL_LIFT.wave, r4 = v => Math.round(v * 10000) / 10000;
  return Object.assign({}, s, {
    hpMul: r4(s.hpMul * L.hp),
    dmgMul: r4(s.dmgMul * L.dmg),
    speedMul: L.speed,
    shootCdMul: L.shootCd,
    bulletSpeedMul: L.bullet,
    spawnBase: r4(s.spawnBase * L.spawn),
    batchExtra: r4(Math.min(0.75, s.batchExtra + L.batch2)),
    batchThird: r4(Math.min(0.45, (s.batchThird || 0) + L.batch3)),
    cap: s.cap + L.cap,
  });
}

const RARITY = {
  common:    { name: '普通', color: '#b9c4d9', glow: 'rgba(185,196,217,.28)' },
  rare:      { name: '稀有', color: '#5cd6ff', glow: 'rgba(92,214,255,.32)' },
  epic:      { name: '史诗', color: '#c78dff', glow: 'rgba(199,141,255,.34)' },
  legendary: { name: '传说', color: '#ffcf4a', glow: 'rgba(255,207,74,.38)' },
};

/* ------------------------------ 四个大级（境地） ------------------------------ */
const BIOMES = [
  {
    id: 'forest', num: '第一级', short: '翠影林地', name: '翠影林地', en: 'VERDANT WOODS',
    sub: '被星烬唤醒的古老森林',
    tip: '每级共 20 关：第 1~9 关清剿敌潮，第 10 关迎战精英；第 11~18 关深入腹地，第 19 关再战强化精英，第 20 关挑战首领。',
    bgBase: '#1d3a31', bgPatch: '#26483a', bgDetail: '#316050', bgLight: '#3b6b54',
    border: '#10241d', borderHi: '#1c3b2e', accent: '#9be564', accent2: '#ffd166',
    groundRgb: '29,58,49',
    enemyKeys: ['slime', 'mushroom', 'wasp'], enemyWeights: [0.48, 0.28, 0.24],
    spawnRate: 1.0, boss: 'treant', obstacleTypes: ['tree', 'tree', 'rock'],
    obstacleCount: 9, ambient: 'leaf', ambientColors: ['#9fe07a', '#ffd166', '#5fbf8a', '#e8f5b0'],
    music: 'forest',
  },
  {
    id: 'snow', num: '第二级', short: '霜哭雪原', name: '霜哭雪原', en: 'FROSTWELL TUNDRA',
    sub: '永冻之心叹息的苍白荒原',
    tip: '冰原上的敌人更硬也更快，寒霜术士的扇形冰晶记得横向走位躲开。',
    bgBase: '#1b2d4b', bgPatch: '#243d61', bgDetail: '#2f5079', bgLight: '#3c6394',
    border: '#0f1b2e', borderHi: '#1b3050', accent: '#9fe8ff', accent2: '#d6f4ff',
    groundRgb: '27,45,75',
    enemyKeys: ['snowbat', 'frostling', 'snowgolem'], enemyWeights: [0.4, 0.3, 0.3],
    spawnRate: 0.92, boss: 'frostgiant', obstacleTypes: ['pine', 'pine', 'icecrystal'],
    obstacleCount: 9, ambient: 'snow', ambientColors: ['#ffffff', '#cfeaff', '#9fe8ff'],
    music: 'snow',
  },
  {
    id: 'volcano', num: '第三级', short: '熔心火山', name: '熔心火山', en: 'EMBER CALDERA',
    sub: '大地伤口中奔涌的赤红怒火',
    tip: '地面亮起橙红圆圈时立刻离开；熔岩团块倒下会分裂出两只小鬼。',
    bgBase: '#341c20', bgPatch: '#432323', bgDetail: '#532b27', bgLight: '#64332b',
    border: '#1b0e12', borderHi: '#2f181b', accent: '#ff9a3d', accent2: '#ffd45a',
    groundRgb: '52,28,32',
    enemyKeys: ['imp', 'emberskull', 'magmaslug'], enemyWeights: [0.36, 0.32, 0.32],
    spawnRate: 0.86, boss: 'tyrant', obstacleTypes: ['basalt', 'lavarock', 'basalt'],
    obstacleCount: 8, ambient: 'ember', ambientColors: ['#ffb03d', '#ff7a2f', '#ffd45a', '#ff5a2a'],
    music: 'volcano',
  },
  {
    id: 'void', num: '第四级', short: '虚空王座', name: '虚空王座', en: 'VOID THRONE',
    sub: '裂隙彼端凝视众生的寂静王座',
    tip: '虚影刺客蓄力时会定身，横向走位躲开突进；最终首领战别停下脚步。',
    bgBase: '#181230', bgPatch: '#221845', bgDetail: '#2e205a', bgLight: '#3c2a72',
    border: '#0c081b', borderHi: '#1a1236', accent: '#d18bff', accent2: '#ff6ee0',
    groundRgb: '24,18,48',
    enemyKeys: ['voideye', 'shade', 'rift'], enemyWeights: [0.34, 0.34, 0.32],
    spawnRate: 0.8, boss: 'voidlord', obstacleTypes: ['obelisk', 'voidcrystal', 'obelisk'],
    obstacleCount: 8, ambient: 'void', ambientColors: ['#d18bff', '#ff6ee0', '#8a6bff', '#7fe6ff'],
    music: 'void',
  },
];

/* ------------------------------ 普通敌人 ------------------------------ */
const ENEMIES = {
  slime: {
    name: '翠影史莱姆', sprite: 'slime', r: 6, hp: 22, speed: 33, dmg: 8, xp: 3,
    behavior: 'chase', shard: 0.22, wobble: 0.5,
  },
  mushroom: {
    name: '孢伞菇', sprite: 'mushroom', r: 6, hp: 30, speed: 25, dmg: 9, xp: 4,
    behavior: 'ranged', shootCd: 2.3, bs: 62, bd: 7, bn: 1, color: '#ffb35c',
    keepDist: 96, shard: 0.25,
  },
  wasp: {
    name: '针尾妖蜂', sprite: 'wasp', r: 5, hp: 16, speed: 57, dmg: 7, xp: 3,
    behavior: 'chase', wobble: 2.4, shard: 0.2,
  },
  snowbat: {
    name: '霜翼蝠', sprite: 'snowbat', r: 5, hp: 34, speed: 62, dmg: 9, xp: 4,
    behavior: 'chase', wobble: 2.8, shard: 0.22,
  },
  frostling: {
    name: '寒霜术士', sprite: 'frostling', r: 6, hp: 50, speed: 28, dmg: 10, xp: 5,
    behavior: 'ranged', shootCd: 2.5, bs: 64, bd: 8, bn: 3, spread: 0.36, color: '#9fe8ff',
    keepDist: 104, shard: 0.28,
  },
  snowgolem: {
    name: '雪岩傀', sprite: 'snowgolem', r: 7, hp: 66, speed: 27, dmg: 12, xp: 5,
    behavior: 'chase', shard: 0.25,
  },
  imp: {
    name: '熔火小鬼', sprite: 'imp', r: 5.5, hp: 55, speed: 53, dmg: 11, xp: 5,
    behavior: 'chase', wobble: 2.2, shard: 0.25,
  },
  emberskull: {
    name: '余烬颅骨', sprite: 'emberskull', r: 5.5, hp: 48, speed: 34, dmg: 10, xp: 5,
    behavior: 'ranged', shootCd: 2.1, bs: 70, bd: 9, bn: 2, spread: 0.26, color: '#ff9a3d',
    keepDist: 100, shard: 0.26,
  },
  magmaslug: {
    name: '熔岩团块', sprite: 'magmaslug', r: 7.5, hp: 100, speed: 22, dmg: 13, xp: 7,
    behavior: 'splitter', splitKey: 'imp', splitCount: 2, shard: 0.35,
  },
  voideye: {
    name: '窥界之眼', sprite: 'voideye', r: 6, hp: 72, speed: 35, dmg: 12, xp: 6,
    behavior: 'ranged', shootCd: 2.2, bs: 68, bd: 10, bn: 3, spread: 0.32, color: '#d18bff',
    keepDist: 106, shard: 0.28,
  },
  shade: {
    name: '虚影刺客', sprite: 'shade', r: 5.5, hp: 88, speed: 50, dmg: 14, xp: 7,
    behavior: 'dasher', dashSpeed: 215, dashRange: 105, shard: 0.3,
  },
  rift: {
    name: '裂隙造物', sprite: 'rift', r: 6.5, hp: 105, speed: 32, dmg: 14, xp: 7,
    behavior: 'chase', shard: 0.3, wobble: 0.9,
  },
};

/* ------------------------------ 四境首领（强化版） ------------------------------ */
const BOSSES = {
  treant: {
    name: '古树妖王', title: '翠影林地的守望者', sprite: 'treant', r: 15, hp: 1900, speed: 25, dmg: 16,
    color: '#9be564', bulletColor: '#9be564', summon: { key: 'slime', count: 4 },
    ringN: 14, fanN: 7, pillars: 5, spiralArms: 2, enrageAt: 0.5,
    patterns: ['fan', 'pillars', 'summon', 'ring', 'fan'],
    elitePatterns: ['fan', 'ring', 'summon'],
    intro: '古树妖王的根须破土而出，整片林地都成了它的武器……',
  },
  frostgiant: {
    name: '霜晶巨像', title: '永冻之心的化身', sprite: 'frostgiant', r: 17, hp: 3200, speed: 24, dmg: 18,
    color: '#9fe8ff', bulletColor: '#9fe8ff', summon: { key: 'snowbat', count: 4 },
    ringN: 16, fanN: 7, pillars: 5, spiralArms: 3, enrageAt: 0.5,
    patterns: ['ring', 'fan', 'summon', 'spiral', 'pillars'],
    elitePatterns: ['ring', 'fan', 'spiral'],
    intro: '冰层炸裂，霜晶巨像高举冰晶重拳，暴风雪随之而来……',
  },
  tyrant: {
    name: '熔岩暴君', title: '火山深处的怒火', sprite: 'tyrant', r: 17, hp: 4600, speed: 27, dmg: 20,
    color: '#ff9a3d', bulletColor: '#ff9a3d', summon: { key: 'imp', count: 4 },
    ringN: 18, fanN: 8, pillars: 6, spiralArms: 2, enrageAt: 0.5,
    patterns: ['ring', 'pillars', 'charge', 'fan', 'spiral', 'pillars'],
    elitePatterns: ['ring', 'pillars', 'charge', 'fan'],
    intro: '岩浆沸腾，熔岩暴君拖着燃烧的巨拳踏出火海……',
  },
  voidlord: {
    name: '虚空之主', title: '裂隙彼端的凝视者', sprite: 'voidlord', r: 19, hp: 6200, speed: 25, dmg: 22,
    color: '#d18bff', bulletColor: '#d18bff', summon: { key: 'voideye', count: 3 },
    ringN: 20, fanN: 9, pillars: 6, spiralArms: 3, enrageAt: 0.5,
    patterns: ['teleport', 'spiral', 'fan', 'ring', 'pillars', 'charge'],
    elitePatterns: ['teleport', 'fan', 'ring'],
    intro: '王座之上，虚空之主的巨眼缓缓睁开，整个空间开始扭曲……',
  },
};

/* ------------------------------ 关卡配置生成 ------------------------------ */
function getChapterNum(chapter) {
  return ['一', '二', '三', '四'][chapter] || String(chapter + 1);
}

function getChapterClearBonus(chapter) {
  return 200 + chapter * 80;
}

// 返回第 chapter 级、第 idx 关（0~19）的配置
function getStageSpec(chapter, idx) {
  const bio = BIOMES[chapter];
  const bossKey = bio.boss;
  const mult = 1 + chapter * 0.35;
  const firstElite = Math.floor((STAGES_PER_CHAPTER - 2) / 2); // 20 关 → 第 10 关（idx 9）
  // 第一级 · 第 1~4 关单独精调（其余关卡走基础曲线 + GLOBAL_LIFT 全局抬升）
  const early = chapter === 0 ? STAGE_TWEAKS[idx] : null;
  if (early) {
    const earlyElite = idx >= 3 ? Math.min(0.11, 0.03 + (idx - 3) * 0.008) : 0;
    return Object.assign({
      type: 'wave', label: WAVE_STAGE_LABELS[clampStageWave(idx)], eliteChance: earlyElite,
    }, early);
  }
  if (idx === STAGES_PER_CHAPTER - 1) {
    // 第 20 关：完整首领，生命与伤害额外强化，作为 20 关长线的终点
    return {
      type: 'boss', label: '首领战', duration: 0, bossKey, mini: false,
      hpMul: 3.0 + GLOBAL_LIFT.bossHpAdd, dmgMul: 1.15 + GLOBAL_LIFT.bossDmgAdd,
      clearBonus: Math.round(60 * mult),
      addCap: 6 + GLOBAL_LIFT.addCapAdd, addInterval: 2.4 * GLOBAL_LIFT.addIntervalMul,
    };
  }
  if (idx === STAGES_PER_CHAPTER - 2) {
    // 第 19 关：强化精英（比第 10 关的精英更硬、更痛）
    return {
      type: 'elite', label: '精英试炼 · 深层', duration: 0, bossKey, mini: true,
      hpMul: 0.6 + GLOBAL_LIFT.miniHpAdd, dmgMul: 0.95 + GLOBAL_LIFT.miniDmgAdd,
      clearBonus: Math.round(46 * mult),
      addCap: 7 + GLOBAL_LIFT.addCapAdd, addInterval: 2.3 * GLOBAL_LIFT.addIntervalMul,
    };
  }
  if (idx === firstElite) {
    // 第 10 关：前半程精英
    return {
      type: 'elite', label: '精英试炼', duration: 0, bossKey, mini: true,
      hpMul: 0.45 + GLOBAL_LIFT.miniHpAdd, dmgMul: 0.9 + GLOBAL_LIFT.miniDmgAdd,
      clearBonus: Math.round(36 * mult),
      addCap: 6 + GLOBAL_LIFT.addCapAdd, addInterval: 2.7 * GLOBAL_LIFT.addIntervalMul,
    };
  }
  const w = idx < firstElite ? idx : idx - 1; // 清剿进度 0~16（跨过第 10 关后继续爬升）
  const duration = WAVE_DURATIONS[clampStageWave(w)];
  return liftWaveSpec({
    type: 'wave', label: WAVE_STAGE_LABELS[clampStageWave(w)], duration,
    eliteChance: w >= 3 ? Math.min(0.11, 0.03 + (w - 3) * 0.008) : 0,
    spawnBase: Math.max(0.5, 0.92 - w * 0.026),
    cap: Math.round(26 + w * 1.75),
    batchExtra: Math.min(0.72, 0.32 + w * 0.025),
    batchThird: w >= 4 ? Math.min(0.4, 0.2 + (w - 4) * 0.016) : (w >= 2 ? 0.1 : 0),
    hpMul: 1 + w * 0.075,
    dmgMul: 1 + w * 0.035,
    clearBonus: Math.round((14 + w * 2.1) * mult),
  });
}
function clampStageWave(w) {
  return Math.max(0, Math.min(WAVE_DURATIONS.length - 1, w));
}

/* ------------------------------ 障碍物 ------------------------------ */
const OBSTACLES = {
  tree:       { r: 6,   solid: true },
  rock:       { r: 6.5, solid: true },
  pine:       { r: 6,   solid: true },
  icecrystal: { r: 6.5, solid: true },
  basalt:     { r: 6.5, solid: true },
  lavarock:   { r: 7,   solid: true },
  obelisk:    { r: 5.5, solid: true },
  voidcrystal:{ r: 6.5, solid: true },
};

/* ------------------------------ 可选猎手（5 名） ------------------------------ */
const CHARACTERS = [
  {
    id: 'ember', name: '星烬', title: '余火剑士', cost: 0,
    desc: '从余烬中归来的猫耳剑士，攻守均衡，适合任何祝福组合。',
    perk: '均衡型 · 生命 100 · 暴击 8%',
    hp: 100, dmg: 12, rate: 2.6, speed: 80, crit: 0.08, critMul: 1.6, special: null,
    color: '#ffd166',
  },
  {
    id: 'frost', name: '霜铃', title: '雪境巫女', cost: 80,
    desc: '雪原尽头的守铃人，弹丸自带寒霜，让靠近的敌人都慢下来。',
    perk: '寒霜附魔 · 命中减速 30%（1.4 秒）· 移速更快',
    hp: 80, dmg: 10.5, rate: 2.9, speed: 86, crit: 0.08, critMul: 1.6, special: 'frost',
    color: '#8be9ff',
  },
  {
    id: 'gear', name: '机核', title: '齿轮游侠', cost: 300, unlockChapter: 0,
    desc: '把星屑装进双联星铳的发明家，射速飞快，双弹齐发。',
    perk: '双联星铳 · 每次发射 2 枚弹丸 · 攻速 3.6',
    hp: 90, dmg: 8, rate: 3.6, speed: 78, crit: 0.06, critMul: 1.6, special: 'twin',
    color: '#ffe08a',
  },
  {
    id: 'storm', name: '雷律', title: '惊雷术士', cost: 600, unlockChapter: 1,
    desc: '把雷霆缝进弹丸的猫耳术士，落雷会在敌群之间连锁跳跃。',
    perk: '落雷 · 每第 5 次射击召来闪电，在至多 3 名敌人间弹跳（90% 攻击力）',
    hp: 86, dmg: 10, rate: 2.9, speed: 84, crit: 0.10, critMul: 1.7, special: 'storm',
    color: '#9fe8ff',
  },
  {
    id: 'blaze', name: '焰尾', title: '赤焰剑客', cost: 900, unlockChapter: 2,
    desc: '尾巴尖永远燃着一簇星火的猫耳剑客，贴近敌群时爆发惊人。',
    perk: '近距焰扇 · 每次射出 3 枚短程火焰弹（各 82% 伤害），自带灼烧',
    hp: 118, dmg: 10, rate: 2.3, speed: 78, crit: 0.08, critMul: 1.6, special: 'blaze',
    color: '#ff9a3d',
  },
];

/* ------------------------------ 永久天赋 ------------------------------ */
const TALENTS = [
  { id: 'vit', name: '生命印记', icon: 'heart',  desc: '每级：最大生命 +12', costs: [40, 80, 140] },
  { id: 'atk', name: '锋刃印记', icon: 'sword',  desc: '每级：攻击力 +6%',   costs: [50, 100, 180] },
  { id: 'agi', name: '疾风印记', icon: 'boot',   desc: '每级：移动速度 +4%', costs: [40, 80, 140] },
  { id: 'for', name: '星运印记', icon: 'magnet', desc: '每级：经验 +8%、拾取 +15%', costs: [50, 100, 160] },
  { id: 'crit', name: '星锐印记', icon: 'crystal', desc: '每级：暴击率 +2%、暴伤 +8%', costs: [60, 130, 220] },
  { id: 'guard', name: '星盾印记', icon: 'shield', desc: '每级：开局护盾 +8、减伤 +2%', costs: [60, 130, 220] },
  { id: 'leech', name: '噬魂印记', icon: 'fang', desc: '每级：击杀回复 +0.6 生命', costs: [50, 100, 170] },
  { id: 'dash', name: '迅影印记', icon: 'wind', desc: '每级：冲刺冷却 -8%', costs: [50, 100, 170] },
];

/* ------------------------------ 主页卡牌祈愿（抽到的卡牌开局自带） ------------------------------ */
const GACHA_TIERS = [
  {
    id: 'basic', name: '简单祈愿', cost: 500, color: '#8be28b',
    weights: { common: 60, rare: 32, epic: 8 },
    desc: '普通 60% · 稀有 32% · 史诗 8%',
    tag: '适 合 起 步',
  },
  {
    id: 'mid', name: '中级祈愿', cost: 1000, color: '#5cd6ff',
    weights: { rare: 45, epic: 43, legendary: 12 },
    desc: '稀有 45% · 史诗 43% · 传说 12%',
    tag: '史 诗 以 上',
  },
  {
    id: 'top', name: '终极祈愿', cost: 1500, color: '#ffcf4a',
    weights: { epic: 45, legendary: 55 },
    desc: '史诗 45% · 传说 55%',
    tag: '传 说 概 率 最 高',
  },
];

/* ------------------------------ 肉鸽升级（星辉祝福） ------------------------------ */
/* gain：本次升级直接增加的明确数值；apply(p, stack)：第 stack 层生效的效果 */
const UPGRADES = [
  // —— 普通 ——
  { id: 'atk', name: '星火淬炼', icon: 'sword', rarity: 'common', max: 6,
    gain: '攻击力 +22%', desc: '淬炼星火，让每一次弹丸都更具威力。',
    apply(p) { p.atkMul *= 1.22; } },
  { id: 'rate', name: '疾风弹匣', icon: 'bolt', rarity: 'common', max: 6,
    gain: '攻击速度 +16%', desc: '装填更快，弹幕更密。',
    apply(p) { p.rateMul *= 1.16; } },
  { id: 'speed', name: '轻盈之靴', icon: 'boot', rarity: 'common', max: 4,
    gain: '移动速度 +10%', desc: '脚步轻快，走位更从容。',
    apply(p) { p.speedMul *= 1.10; } },
  { id: 'hp', name: '星辉体质', icon: 'heart', rarity: 'common', max: 5,
    gain: '生命上限 +25 · 立刻回复 25', desc: '星辉温养身体，同时回复 25 点生命。',
    apply(p) { p.maxHp += 25; p.hp = Math.min(p.maxHp, p.hp + 25); } },
  { id: 'magnet', name: '引力星核', icon: 'magnet', rarity: 'common', max: 3,
    gain: '拾取范围 +40%', desc: '经验与星屑会被更远地吸引过来。',
    apply(p) { p.pickup *= 1.4; } },
  { id: 'xp', name: '智慧星图', icon: 'book', rarity: 'common', max: 3,
    gain: '经验获取 +20%', desc: '更快升级，更快变强。',
    apply(p) { p.xpMul *= 1.2; } },
  { id: 'regen', name: '回春星露', icon: 'dew', rarity: 'common', max: 4,
    gain: '每秒回复 0.35 生命', desc: '星露持续滋养伤口，在战斗中缓慢回复生命。',
    apply(p) { p.regen += 0.35; } },
  { id: 'greed', name: '星屑贪婪', icon: 'pouch', rarity: 'common', max: 4,
    gain: '局内星屑获取 +15%', desc: '拾取星屑、清关奖励与首领奖励都会变多。',
    apply(p) { p.shardMul *= 1.15; } },

  // —— 稀有 ——
  { id: 'crit', name: '精准星镜', icon: 'eye', rarity: 'rare', max: 4,
    gain: '暴击率 +10%', desc: '看穿弱点，更容易打出暴击。',
    apply(p) { p.crit += 0.10; } },
  { id: 'critdmg', name: '致命星芒', icon: 'star', rarity: 'rare', max: 4,
    gain: '暴击伤害 +40%', desc: '暴击时绽放更耀眼的星芒。',
    apply(p) { p.critMul += 0.4; } },
  { id: 'pierce', name: '穿透星矢', icon: 'arrow', rarity: 'rare', max: 3,
    gain: '弹丸穿透 +1', desc: '弹丸可多穿透 1 名敌人。',
    apply(p) { p.pierce += 1; } },
  { id: 'lifesteal', name: '嗜血星纹', icon: 'fang', rarity: 'rare', max: 4,
    gain: '每次击杀回复 1.5 生命', desc: '击杀回复生命，越战越勇。',
    apply(p) { p.killHeal += 1.5; } },
  { id: 'dash', name: '相位闪避', icon: 'wind', rarity: 'rare', max: 3,
    gain: '冲刺冷却 -18%', desc: '更频繁地使用无敌冲刺。',
    apply(p) { p.dashCdMul *= 0.82; } },
  { id: 'slow', name: '寒霜附魔', icon: 'snow', rarity: 'rare', max: 2,
    gain: '寒霜减速 +20% · 持续 +0.5 秒', desc: '弹丸附带寒霜，命中后减速敌人。',
    apply(p) { p.slowStrength = Math.min(0.65, p.slowStrength + 0.20); p.slowDur += 0.5; } },
  { id: 'shield', name: '星屑护盾', icon: 'shield', rarity: 'rare', max: 3,
    gain: '减伤 +8% · 护盾上限 +20', desc: '获得的护盾会立刻充满；进入新关卡时重置。',
    apply(p) { p.dmgReduce = Math.min(0.5, p.dmgReduce + 0.08); p.shieldMax += 20; p.shield = p.shieldMax; } },
  { id: 'nova', name: '荆棘星甲', icon: 'nova', rarity: 'rare', max: 2,
    gain: '受击星爆 +200% 攻击力', desc: '受击时向四周释放星爆，伤害并击退附近敌人。',
    apply(p) { p.thorns += 2.0; } },
  { id: 'dash2', name: '迅影星步', icon: 'step', rarity: 'rare', max: 3,
    gain: '冲刺冷却 -12%', desc: '残影更轻，冲刺几乎不会停顿。',
    apply(p) { p.dashCdMul *= 0.88; } },
  { id: 'slayer', name: '巨兽克星', icon: 'slay', rarity: 'rare', max: 3,
    gain: '对精英与首领伤害 +18%', desc: '金冠精英、精英试炼与首领都会承受更多伤害。',
    apply(p) { p.bossDmg *= 1.18; } },

  // —— 史诗 ——
  { id: 'split', name: '分裂星弹', icon: 'split', rarity: 'epic', max: 2,
    gain: '每次攻击弹丸 +1', desc: '弹幕数量增加，火力覆盖更广。',
    apply(p) { p.multishot += 1; } },
  { id: 'burn', name: '烈焰附魔', icon: 'flame', rarity: 'epic', max: 3,
    gain: '灼烧伤害 +25% 攻击力 / 秒', desc: '弹丸点燃敌人：2 秒内持续灼烧。',
    apply(p) { p.burn += 0.25; } },
  { id: 'explode', name: '爆裂星火', icon: 'bomb', rarity: 'epic', max: 3,
    gain: '击杀星爆 +70% 攻击力', desc: '击杀敌人时引发星爆，伤害 36 范围内的其他敌人。',
    apply(p) { p.explodeOnKill += 0.7; } },
  { id: 'orbit', name: '环绕星灵', icon: 'orbit', rarity: 'epic', max: 3,
    gain: (n) => n === 1 ? '环绕星灵 +2 颗' : '环绕星灵 +1 颗',
    desc: '星灵环绕自身旋转，接触敌人造成 65% 攻击力伤害（0.45 秒冷却）。',
    apply(p, stack) { p.orbs += (stack === 1 ? 2 : 1); } },
  { id: 'bounce', name: '折射星链', icon: 'chain', rarity: 'epic', max: 2,
    gain: '弹射次数 +1', desc: '弹丸命中后弹射至附近另一名敌人，每次弹射造成 70% 伤害。',
    apply(p) { p.bounce += 1; } },
  { id: 'giant', name: '巨力重弹', icon: 'giant', rarity: 'epic', max: 2,
    gain: '攻击力 +25% · 弹丸变大 · 击退增强', desc: '更大更重的弹丸，更容易命中并击退敌人。',
    apply(p) { p.giant += 1; p.atkMul *= 1.25; } },
  { id: 'cursed', name: '诅咒契约', icon: 'contract', rarity: 'epic', max: 1,
    gain: '攻击力 +40% · 承受伤害 +15%', desc: '与星隙签订的契约：输出更高，但自己也更脆弱。',
    apply(p) { p.atkMul *= 1.4; p.dmgTaken += 0.15; } },
  { id: 'volley', name: '星弹洪流', icon: 'volley', rarity: 'epic', max: 1,
    gain: '每次攻击弹丸 +1', desc: '额外追加一枚星弹，弹幕覆盖更宽。',
    apply(p) { p.multishot += 1; } },
  { id: 'frostbite', name: '绝对零度', icon: 'ice', rarity: 'epic', max: 2,
    gain: '寒霜减速 +15% · 持续 +0.5 秒', desc: '强化寒霜附魔：减速更强、持续更久（其他猎手也会获得寒霜）。',
    apply(p) { p.slowStrength = Math.min(0.85, p.slowStrength + 0.15); p.slowDur += 0.5; } },

  // —— 传说 ——
  { id: 'execute', name: '终焉裁决', icon: 'skull', rarity: 'legendary', max: 1,
    gain: '斩杀线：非首领敌人生命 ≤18% 直接击杀', desc: '被星火标记的残血敌人会瞬间湮灭。',
    apply(p) { p.execute = 0.18; } },
  { id: 'echo', name: '回响星环', icon: 'ring', rarity: 'legendary', max: 1,
    gain: '解锁：每第 4 次射击额外释放 8 枚星弹（60% 伤害）', desc: '周期性向四周释放一圈回响星弹。',
    apply(p) { p.echo = true; } },
  { id: 'resonance', name: '星之共鸣', icon: 'crystal', rarity: 'legendary', max: 2,
    gain: '攻击力 +18% · 攻击速度 +8%', desc: '与星之核心共鸣，攻守节奏全面加快。',
    apply(p) { p.atkMul *= 1.18; p.rateMul *= 1.08; } },
  { id: 'revive', name: '不屈星魂', icon: 'rebirth', rarity: 'legendary', max: 1,
    gain: '濒死免死 1 次 · 回复 50% 生命', desc: '受到致命伤害时重燃星火：回复一半生命、清除周围弹幕并获得 2 秒无敌。',
    apply(p) { p.revive += 1; } },
  { id: 'amp', name: '破界星辉', icon: 'shatter', rarity: 'legendary', max: 1,
    gain: '造成的所有伤害 +25%', desc: '星辉穿透界限，弹丸、星灵、灼烧、星爆与技能伤害全面提升。',
    apply(p) { p.dmgAmp *= 1.25; } },
];

const UPGRADE_BY_ID = {};
UPGRADES.forEach(u => { UPGRADE_BY_ID[u.id] = u; });

function upgradeGain(u, stack) {
  return typeof u.gain === 'function' ? u.gain(stack) : u.gain;
}

/* ------------------------------ 小工具 ------------------------------ */
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function xpNeed(level) {
  return Math.floor(10 + (level - 1) * 6 + Math.pow(Math.max(0, level - 1), 1.55) * 2.2);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ============================================================
 *  成就系统（v7）
 *  cond(save, counters, run)：满足返回 true；run 只在局内/结算时存在
 *  run = { won, chapter, stageNo, game, player, hpLost, stageHpLost,
 *          stageCleared, dashUsed, runPicks, legendCount, maxedCount, allMaxed }
 * ============================================================ */
const BIG_HIT = 500; // 「星辰重击」要求的单次伤害

const ACH_CATS = [
  { id: 'all', name: '全部' },
  { id: 'journey', name: '征途' },
  { id: 'battle', name: '战斗' },
  { id: 'challenge', name: '挑战' },
  { id: 'build', name: '构筑' },
  { id: 'collect', name: '收藏' },
];

const ACHIEVEMENTS = [
  /* —— 征途 —— */
  { id: 'first_adv', cat: 'journey', tier: 'bronze', icon: 'wind', reward: 30, name: '初入星途',
    desc: '完成第一次冒险（任意结局结算一次）。',
    cond: s => s.runs >= 1 },
  { id: 'reach_10', cat: 'journey', tier: 'bronze', icon: 'arrow', reward: 40, name: '精英前哨',
    desc: '在任意大级抵达第 10 关（精英试炼）。',
    cond: (s, c, run) => s.chapterBest.some(v => v >= 9) || !!(run && run.stageNo >= 9) },
  { id: 'clear_1', cat: 'journey', tier: 'silver', icon: 'dew', reward: 100, name: '林地肃清',
    desc: '首次完整肃清一个大级（20 关 + 首领）。',
    cond: s => s.chapterBest.some(v => v >= STAGES_PER_CHAPTER) },
  { id: 'clear_2', cat: 'journey', tier: 'silver', icon: 'ice', reward: 130, name: '霜原行者',
    desc: '肃清第 2 级 · 霜哭雪原。',
    cond: s => s.chapterBest[1] >= STAGES_PER_CHAPTER },
  { id: 'clear_3', cat: 'journey', tier: 'gold', icon: 'flame', reward: 160, name: '熔心征服者',
    desc: '肃清第 3 级 · 熔心火山。',
    cond: s => s.chapterBest[2] >= STAGES_PER_CHAPTER },
  { id: 'clear_4', cat: 'journey', tier: 'rainbow', icon: 'shatter', reward: 300, name: '星火归位',
    desc: '肃清第 4 级 · 虚空王座，让星火重归人间。',
    cond: s => s.chapterBest[3] >= STAGES_PER_CHAPTER },

  /* —— 战斗 —— */
  { id: 'kills_100', cat: 'battle', tier: 'bronze', icon: 'sword', reward: 40, name: '初露锋芒',
    desc: '累计击杀 100 名敌人。',
    cond: (s, c) => c.kills >= 100 },
  { id: 'kills_1000', cat: 'battle', tier: 'silver', icon: 'skull', reward: 150, name: '百战猎手',
    desc: '累计击杀 1000 名敌人。',
    cond: (s, c) => c.kills >= 1000 },
  { id: 'kills_5000', cat: 'battle', tier: 'gold', icon: 'nova', reward: 400, name: '星海清道夫',
    desc: '累计击杀 5000 名敌人。',
    cond: (s, c) => c.kills >= 5000 },
  { id: 'giant_bane', cat: 'battle', tier: 'silver', icon: 'slay', reward: 120, name: '巨兽讨伐者',
    desc: '累计击败 20 只精英或首领。',
    cond: (s, c) => c.giantKills >= 20 },
  { id: 'big_hit', cat: 'battle', tier: 'silver', icon: 'bolt', reward: 120, name: '星辰重击',
    desc: '单次攻击造成 ' + BIG_HIT + ' 点以上伤害。',
    cond: (s, c) => c.bigHit >= BIG_HIT },
  { id: 'kill_run', cat: 'battle', tier: 'silver', icon: 'bomb', reward: 120, name: '势如破竹',
    desc: '单局击杀 300 名敌人。',
    cond: (s, c, run) => !!(run && run.game.kills >= 300) },

  /* —— 挑战 —— */
  { id: 'flawless_stage', cat: 'challenge', tier: 'silver', icon: 'shield', reward: 80, name: '一尘不染',
    desc: '任意一关通关时未损失生命（护盾吸收与闪避不算受伤）。',
    cond: (s, c, run) => !!(run && run.stageCleared && !run.stageHpLost) },
  { id: 'flawless_chapter', cat: 'challenge', tier: 'rainbow', icon: 'trophy', reward: 500, name: '无伤通关',
    desc: '不损失任何生命，完整肃清一个大级（20 关全程无伤，护盾吸收不算受伤）。',
    cond: (s, c, run) => !!(run && run.won && !run.hpLost) },
  { id: 'no_dash_clear', cat: 'challenge', tier: 'gold', icon: 'step', reward: 250, name: '不借残影',
    desc: '整局不使用冲刺（空格 / Shift），完整肃清一个大级。',
    cond: (s, c, run) => !!(run && run.won && run.dashUsed === 0) },
  { id: 'bare_clear', cat: 'challenge', tier: 'gold', icon: 'fist', reward: 300, name: '赤手空拳',
    desc: '不拾取任何本局祝福（初始卡牌除外），完整肃清一个大级。',
    cond: (s, c, run) => !!(run && run.won && run.runPicks === 0) },
  { id: 'low_hp_boss', cat: 'challenge', tier: 'gold', icon: 'heart', reward: 150, name: '背水一战',
    desc: '在生命低于 10% 时击败一名首领。',
    cond: (s, c) => c.lowHpBoss >= 1 },
  { id: 'revive_first', cat: 'challenge', tier: 'silver', icon: 'rebirth', reward: 80, name: '向死而生',
    desc: '首次触发「不屈星魂」免死效果。',
    cond: (s, c) => c.revives >= 1 },

  /* —— 构筑 —— */
  { id: 'level_20', cat: 'build', tier: 'silver', icon: 'book', reward: 150, name: '星辉满溢',
    desc: '单局等级达到 Lv.20。',
    cond: (s, c, run) => c.maxLevel >= 20 || !!(run && run.player.level >= 20) },
  { id: 'legend_3', cat: 'build', tier: 'silver', icon: 'star', reward: 120, name: '传说加身',
    desc: '单局同时拥有 3 种不同的传说祝福。',
    cond: (s, c, run) => !!(run && run.legendCount >= 3) },
  { id: 'all_max_run', cat: 'build', tier: 'rainbow', icon: 'giant', reward: 500, name: '万象归一',
    desc: '单局内让全部 32 种星辉祝福都达到上限层数（初始卡牌层数计入）。',
    cond: (s, c, run) => !!(run && run.allMaxed) },
  { id: 'shards_run', cat: 'build', tier: 'bronze', icon: 'pouch', reward: 60, name: '星屑猎人',
    desc: '单局收集 150 枚星屑。',
    cond: (s, c, run) => !!(run && run.game.shards >= 150) },

  /* —— 收藏 —— */
  { id: 'gacha_first', cat: 'collect', tier: 'bronze', icon: 'ring', reward: 40, name: '初次祈愿',
    desc: '完成第一次星辉祈愿。',
    cond: s => (s.gachaPulls || 0) >= 1 },
  { id: 'gacha_10', cat: 'collect', tier: 'silver', icon: 'orbit', reward: 100, name: '祈愿常客',
    desc: '累计进行 10 次星辉祈愿。',
    cond: s => (s.gachaPulls || 0) >= 10 },
  { id: 'gacha_legends', cat: 'collect', tier: 'gold', icon: 'split', reward: 250, name: '传说收藏家',
    desc: '集齐全部 5 张传说品质的初始卡牌。',
    cond: s => UPGRADES.filter(u => u.rarity === 'legendary').every(u => (s.gacha[u.id] || 0) >= 1) },
  { id: 'talents_full', cat: 'collect', tier: 'gold', icon: 'crystal', reward: 300, name: '天赋圆满',
    desc: '8 项星火天赋全部升到满级。',
    cond: s => TALENTS.every(t => (s.talents[t.id] || 0) >= t.costs.length) },
  { id: 'chars_all', cat: 'collect', tier: 'gold', icon: 'crown', reward: 200, name: '群星齐聚',
    desc: '解锁全部 5 名猎手。',
    cond: s => CHARACTERS.every(ch => !ch.cost || s.unlocked[ch.id] || (ch.unlockChapter !== undefined && (s.chapterBest[ch.unlockChapter] || 0) >= STAGES_PER_CHAPTER)) },
  { id: 'chars_clear', cat: 'collect', tier: 'rainbow', icon: 'medal', reward: 450, name: '五曜同辉',
    desc: '使用全部 5 名猎手，各肃清一个大级。',
    cond: (s, c) => CHARACTERS.every(ch => (c.charClears[ch.id] || 0) >= 1) },
];

/* ============================================================
 *  新手教程（v8）：6 步互动教学
 * ============================================================ */
const TUTORIAL_REWARD = 100; // 首次完成教程的星屑奖励
const TUTORIAL_STEPS = [
  { id: 'move', title: '移动走位', text: '用 WASD 或方向键移动角色，走进发光的星环里。', goal: '走到星环处' },
  { id: 'auto', title: '自动射击', text: '靠近敌人时会自动锁定并射击。击败 3 只训练史莱姆吧！', goal: '击败训练史莱姆' },
  { id: 'dash', title: '冲刺闪避', text: '按 空格 或 Shift 冲刺：冲刺时短暂无敌，可以穿过弹幕与敌群。试着冲刺一次！', goal: '冲刺 1 次' },
  { id: 'aim', title: '手动瞄准', text: '按住鼠标左键可朝准星手动射击（松开恢复自动瞄准）。按住左键朝训练木桩射击 4 次！', goal: '按住鼠标左键手动射击' },
  { id: 'levelup', title: '升级选卡', text: '击败敌人获得经验，升级后从三张祝福中选一张。卡面写明了「本次提升」与「升级后变化」，按 1 / 2 / 3 或点击卡牌选择。', goal: '选择一张祝福卡牌' },
  { id: 'portal', title: '精英与星门', text: '金冠精英更耐打，击败它后星门会出现，走入星门就能进入下一关。先击败训练精英，再走进星门完成教程！', goal: '击败训练精英并走入星门' },
];
