/* ============================================================
 *  星烬猎手 EMBERSTAR — 像素美术
 *  所有精灵均在启动时用像素网格程序化绘制，无外部图片素材
 * ============================================================ */
'use strict';

const ART = (function () {
  const OUT = '#17121f';

  /* ---------------- 像素网格 ---------------- */
  class Grid {
    constructor(w, h) {
      this.w = w; this.h = h;
      this.d = new Array(w * h).fill(null);
    }
    set(x, y, c) {
      x = Math.round(x); y = Math.round(y);
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c;
    }
    get(x, y) {
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
      return this.d[y * this.w + x];
    }
    rect(x, y, w, h, c) {
      x = Math.round(x); y = Math.round(y);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    }
    ellipse(cx, cy, rx, ry, c) {
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1.0) this.set(x, y, c);
      }
    }
    diamond(cx, cy, r, c) {
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        if (Math.abs(x - cx) + Math.abs(y - cy) <= r) this.set(x, y, c);
      }
    }
    copy() { const g = new Grid(this.w, this.h); g.d = this.d.slice(); return g; }
  }

  function line(g, x0, y0, x1, y1, c) {
    let dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    let dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let guard = 0; guard < 200; guard++) {
      g.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  function makeSprite(w, h, drawFn) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    const wv = document.createElement('canvas');
    wv.width = w; wv.height = h;
    const wc = wv.getContext('2d');
    drawFn(c, 'color');
    drawFn(wc, 'white');
    return { canvas: cv, white: wv, w, h };
  }

  // 自动为剪影加上 1px 外轮廓
  function finish(g, outline) {
    outline = outline || OUT;
    const w = g.w + 2, h = g.h + 2;
    return makeSprite(w, h, (c, mode) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let col = g.get(x - 1, y - 1);
        if (!col) {
          const n = g.get(x - 2, y - 1) || g.get(x, y - 1) || g.get(x - 1, y - 2) || g.get(x - 1, y);
          if (n) col = outline;
        }
        if (!col) continue;
        c.fillStyle = mode === 'white' ? '#ffffff' : col;
        c.fillRect(x, y, 1, 1);
      }
    });
  }

  // 直接按字符画生成（用于主角）
  function asciiSprite(rows, palette) {
    const w = Math.max(...rows.map(r => r.length)), h = rows.length;
    return makeSprite(w, h, (c, mode) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const ch = rows[y][x];
        const col = palette[ch];
        if (!col) continue;
        c.fillStyle = mode === 'white' ? '#ffffff' : col;
        c.fillRect(x, y, 1, 1);
      }
    });
  }

  const ART = {
    hero: {}, enemies: {}, bosses: {}, obstacles: {}, icons: {}, ui: {}, bullets: {},
    iconUrl: {}, heroUrl: {}, bulletCache: {},
  };

  /* ============================================================
   *  主角（猫耳斗篷猎手）—— 16x16 字符画
   * ============================================================ */
  const HERO_ROWS = [
    '...OO......OO...',
    '..OEEO....OEEO..',
    '..OEEEEEEEEEEO..',
    '..OEEeEEEEeEEO..',
    '..OEESSSSSSEEO..',
    '..OESSDSSDSSEO..',
    '..OESuSSSSuSEO..',
    '..OESSSSSSSSEO..',
    '..ORRRRrRRRRRO..',
    '..OKLKRRRRKLKO..',
    '..OKLKKKKKKLKO..',
    '..OKLKKGGKKLKO..',
    '..OKLKKKKKKLKO..',
    '..OKLKKKKKKLKO..',
    '....OttOOttO....',
    '....OttO.OttO...',
  ];
  const HERO_PALETTES = {
    ember: { O: '#1a1424', E: '#ffd166', e: '#d9963e', S: '#ffe0b5', u: '#ff9b8a', D: '#2a2038', R: '#e5484d', r: '#a82a3a', K: '#1d7f86', L: '#4fd6b8', G: '#ffe27a', t: '#4a3040' },
    frost: { O: '#141a33', E: '#dcf3ff', e: '#8fbde0', S: '#ffe4c4', u: '#ffb3c7', D: '#22305a', R: '#eaf8ff', r: '#a6cbe8', K: '#3b5bd9', L: '#8fe3ff', G: '#bff4ff', t: '#2b3266' },
    gear: { O: '#1a1424', E: '#ffb347', e: '#c4702a', S: '#ffe0b5', u: '#ff9b8a', D: '#2a2038', R: '#3fa7d6', r: '#25709e', K: '#6b4a2f', L: '#ffcf5c', G: '#ffe27a', t: '#3a2d33' },
    storm: { O: '#10122e', E: '#aeeaff', e: '#5aa7d6', S: '#ffe4c7', u: '#ff9fb4', D: '#1c2750', R: '#ffe066', r: '#d9a02e', K: '#4b3bb5', L: '#b9a8ff', G: '#fff2a8', t: '#29234f' },
    blaze: { O: '#1c1018', E: '#ff9a52', e: '#cf5a2e', S: '#ffe0b5', u: '#ff8f86', D: '#3a1820', R: '#ffd166', r: '#d99a2e', K: '#8a2230', L: '#ffb04a', G: '#fff2a8', t: '#40202a' },
  };
  Object.keys(HERO_PALETTES).forEach(id => { ART.hero[id] = asciiSprite(HERO_ROWS, HERO_PALETTES[id]); });

  /* ============================================================
   *  升级图标（12x12 像素绘制，自动加轮廓 → 14x14）
   * ============================================================ */
  function icon(fn) { const g = new Grid(12, 12); fn(g); return finish(g); }
  // 用 12×12 字符画定义图标：每一行 12 个字符，'.' 为透明，其余按调色板取色
  function iconRows(rows, pal) {
    return icon(g => {
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        const ch = rows[y][x];
        if (ch && pal[ch]) g.set(x, y, pal[ch]);
      }
    });
  }

  ART.icons = {
    sword: icon(g => {
      for (let i = 0; i < 6; i++) { g.set(4 + i, 8 - i, '#f4f8ff'); g.set(5 + i, 8 - i, '#a9c1e3'); }
      g.set(10, 2, '#f4f8ff'); g.set(11, 1, '#ffffff');
      line(g, 2, 7, 5, 10, '#ffcf5c'); line(g, 3, 7, 6, 10, '#ffcf5c');
      line(g, 2, 9, 1, 11, '#8a5a3c'); g.set(1, 11, '#ffcf5c'); g.set(0, 10, '#8a5a3c');
    }),
    bolt: icon(g => {
      const pts = [[7, 0], [2, 6], [5, 6], [3, 11], [10, 5], [6, 5], [9, 0]];
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
        }
        if (inside) g.set(x, y, '#ffe066');
      }
      g.set(5, 4, '#ffb347'); g.set(4, 5, '#ffb347'); g.set(4, 9, '#ffb347'); g.set(8, 1, '#fff7c2'); g.set(3, 6, '#fff7c2');
    }),
    boot: icon(g => {
      g.rect(4, 2, 4, 6, '#4fd6b8'); g.rect(4, 8, 7, 2, '#37b39a'); g.rect(3, 10, 8, 1, '#1b7d73');
      g.rect(4, 2, 4, 1, '#9ff5df'); g.rect(8, 6, 2, 2, '#37b39a'); g.rect(9, 8, 2, 1, '#37b39a');
      g.set(6, 4, '#ffe27a'); g.set(6, 5, '#ffe27a');
      g.set(2, 4, '#bff4ff'); g.set(1, 5, '#bff4ff'); g.set(2, 5, '#7fe6ff');
    }),
    heart: icon(g => {
      g.ellipse(3.6, 4, 2.6, 2.5, '#ff5a6e'); g.ellipse(8.4, 4, 2.6, 2.5, '#ff5a6e');
      for (let y = 5; y <= 11; y++) { const hw = (11 - y) * 0.92; for (let x = Math.round(6 - hw); x <= Math.round(5 + hw); x++) g.set(x, y, '#ff5a6e'); }
      g.set(3, 3, '#ffd0d8'); g.set(4, 2, '#ffd0d8'); g.ellipse(8.2, 8.2, 2.0, 2.0, '#c42f4e');
      g.ellipse(3.2, 3.4, 1.4, 1.2, '#ffd0d8'); g.ellipse(8.6, 9, 1.8, 1.6, '#ff5a6e');
    }),
    magnet: icon(g => {
      g.rect(2, 1, 3, 2, '#dfe7f5'); g.rect(7, 1, 3, 2, '#dfe7f5');
      g.rect(2, 3, 3, 4, '#ff5a6e'); g.rect(7, 3, 3, 4, '#ff5a6e');
      g.rect(2, 7, 8, 3, '#e54a5f'); g.rect(2, 9, 8, 1, '#b23048');
      g.rect(5, 4, 2, 4, '#2a2440'); g.rect(5, 8, 2, 2, '#2a2440');
      g.set(2, 3, '#ff9aa8'); g.set(2, 4, '#ff9aa8'); g.set(2, 1, '#ffffff');
    }),
    book: icon(g => {
      g.rect(2, 2, 8, 9, '#4f8fe8'); g.rect(2, 2, 2, 9, '#2a55a8'); g.rect(3, 2, 1, 9, '#7fb6ff');
      g.rect(9, 3, 1, 7, '#fff3d6'); g.rect(4, 10, 6, 1, '#dfe7f5');
      g.rect(5, 2, 4, 1, '#ffe27a');
      g.set(6, 5, '#ffe27a'); g.set(6, 6, '#ffe27a'); g.set(5, 6, '#ffe27a'); g.set(7, 6, '#ffe27a'); g.set(6, 7, '#ffe27a');
      g.set(8, 2, '#ff5a6e'); g.set(8, 3, '#ff5a6e'); g.set(8, 4, '#ff5a6e');
    }),
    eye: icon(g => {
      g.ellipse(5.5, 6, 5.2, 3.4, '#f4f1ff');
      g.ellipse(5.5, 6, 2.4, 2.6, '#3fd6ff'); g.ellipse(5.5, 6, 1.2, 1.6, '#1d2b5c');
      g.set(4, 5, '#ffffff'); g.set(9, 4, '#c9c1ee'); g.set(2, 6, '#c9c1ee');
    }),
    star: icon(g => {
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        const dx = Math.abs(x - 5.5), dy = Math.abs(y - 5.5);
        if (dx * dx + dy * dy <= 4.2 || (dx < 1 && dy < 5.6) || (dy < 1 && dx < 5.6)) g.set(x, y, '#ffcf4a');
      }
      g.ellipse(5.5, 5.5, 2.0, 2.0, '#fff2a8'); g.set(4, 4, '#ffffff'); g.set(9, 2, '#ffe27a'); g.set(1, 9, '#ffb347');
    }),
    arrow: icon(g => {
      line(g, 2, 10, 8, 4, '#7fe6ff'); line(g, 3, 10, 9, 4, '#3fa7d6');
      line(g, 10, 2, 5, 2, '#d6f8ff'); line(g, 10, 2, 10, 7, '#d6f8ff');
      line(g, 10, 2, 6, 6, '#7fe6ff'); line(g, 10, 2, 6, 2, '#7fe6ff'); line(g, 10, 2, 10, 6, '#7fe6ff');
      g.set(10, 2, '#ffffff'); g.set(2, 10, '#ffcf4a'); g.set(3, 9, '#ffcf4a');
    }),
    fang: icon(g => {
      for (let y = 1; y <= 10; y++) {
        const hw = y < 4 ? 1.2 + (y - 1) * 0.9 : Math.max(0.2, 3.8 - (y - 4) * 0.7);
        for (let x = Math.round(4.5 - hw); x <= Math.round(4.5 + hw); x++) g.set(x, y, y > 6 ? '#d9c7ea' : '#fff7ea');
      }
      g.set(6, 3, '#ffffff'); g.set(7, 6, '#c9b4e0');
      g.ellipse(9.5, 8, 1.6, 1.9, '#ff5a6e'); g.set(9, 7, '#ffd0d8'); g.set(10, 10, '#c42f4e');
    }),
    wind: icon(g => {
      const rows = [[2, '#bff4ff', 2, 8], [5, '#7fe6ff', 1, 10], [8, '#5cd6ff', 3, 9]];
      rows.forEach(([y, c, x0, x1]) => { for (let x = x0; x <= x1; x++) g.set(x, y, c); g.set(x1, y - 1, c); g.set(x1, y - 2, c); });
      g.set(1, 2, '#ffffff'); g.set(4, 5, '#ffffff'); g.set(2, 8, '#e8fbff');
    }),
    snow: icon(g => {
      for (let i = 0; i < 12; i++) { g.set(5, i, '#bff4ff'); g.set(i, 5, '#bff4ff'); }
      for (let d = -4; d <= 4; d++) { g.set(5 + d, 5 + d, '#7fe6ff'); g.set(5 + d, 5 - d, '#7fe6ff'); }
      g.diamond(5, 5, 1.6, '#ffffff');
      [[5, 1], [9, 3], [9, 7], [5, 9], [1, 7], [1, 3]].forEach(([x, y]) => g.set(x, y, '#5cd6ff'));
    }),
    shield: icon(g => {
      g.rect(2, 2, 8, 5, '#4f8fe8'); g.rect(3, 7, 6, 2, '#3f78d0'); g.rect(4, 9, 4, 1, '#3263b8'); g.rect(5, 10, 2, 1, '#284f9c');
      g.rect(2, 2, 8, 1, '#9fc8ff'); g.rect(2, 2, 1, 5, '#9fc8ff');
      g.rect(4, 5, 4, 4, '#ffcf4a'); g.rect(3, 6, 6, 2, '#ffcf4a'); g.set(4, 4, '#fff2a8');
      g.set(9, 7, '#2a55a8'); g.set(9, 8, '#2a55a8');
    }),
    nova: icon(g => {
      const rays = [[5.5, 0, 5.5, 3, '#ffcf4a'], [5.5, 8, 5.5, 11, '#ffcf4a'], [0, 5.5, 3, 5.5, '#ffcf4a'], [8, 5.5, 11, 5.5, '#ffcf4a'],
        [1, 1, 3, 3, '#ff8a5c'], [8, 8, 10, 10, '#ff8a5c'], [10, 1, 8, 3, '#ff8a5c'], [3, 8, 1, 10, '#ff8a5c']];
      rays.forEach(([x0, y0, x1, y1, c]) => { line(g, x0, y0, x1, y1, c); g.set(x0, y0, c); });
      g.diamond(5.5, 5.5, 2.8, '#ff9a3d'); g.diamond(5.5, 5.5, 1.8, '#ffe27a'); g.set(5, 5, '#ffffff'); g.set(6, 5, '#ffffff');
    }),
    split: icon(g => {
      g.ellipse(3, 8.5, 2.2, 2.2, '#5cd6ff'); g.ellipse(8.5, 8.5, 2.2, 2.2, '#ffcf4a'); g.ellipse(5.8, 3.2, 2.2, 2.2, '#ff8ae6');
      g.set(2, 7, '#ffffff'); g.set(7, 7, '#fff7d0'); g.set(5, 2, '#ffe6fa');
      g.set(5, 6, '#b9c4d9'); g.set(6, 6, '#b9c4d9'); g.set(6, 5, '#b9c4d9');
    }),
    flame: icon(g => {
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        const ny = 11 - y;
        const cx = 5.5 + (ny > 5 ? Math.sin(ny * 1.4) * 1.4 : 0.8);
        const rx = ny < 2 ? 1.3 : ny < 5 ? 3.0 : ny < 9 ? 4.2 : 3.2;
        const ry = 5.5;
        const dx = (x - cx) / rx, dy = (y - 6.2) / ry;
        if (dx * dx + dy * dy <= 1.0 && !(ny > 9 && Math.abs(x - 5.5) > 2.2)) g.set(x, y, '#ff7a2f');
      }
      g.ellipse(5.5, 8, 2.8, 3.0, '#ffb03d'); g.ellipse(5.5, 8.8, 1.7, 2.0, '#ffe27a'); g.set(4, 8, '#fff7d0');
      g.set(7, 2, '#ff5a2a'); g.set(3, 4, '#ff9a3d');
    }),
    bomb: icon(g => {
      g.ellipse(5.2, 7, 4.3, 4.3, '#3a3552'); g.ellipse(5.8, 7.6, 3.4, 3.4, '#4a4468');
      g.ellipse(3.7, 5.2, 1.5, 1.3, '#8f8ab5'); g.set(3, 4, '#ffffff');
      line(g, 7, 3, 9, 1, '#b07a4e'); g.set(10, 1, '#ffe066'); g.set(10, 0, '#ffb03d'); g.set(11, 1, '#ff7a2f'); g.set(9, 0, '#fff7c2');
      g.rect(3, 10, 5, 1, '#2a2640');
    }),
    orbit: icon(g => {
      g.ellipse(5.5, 5.5, 3.4, 3.4, '#ffcf4a'); g.ellipse(4.5, 4.5, 1.6, 1.4, '#fff2a8');
      const ring = [[1, 7], [2, 8], [4, 9], [7, 9], [9, 8], [10, 7], [2, 5], [3, 4], [8, 4], [9, 5]];
      ring.forEach(([x, y]) => g.set(x, y, '#7fe6ff'));
      g.set(1, 7, '#d6f8ff'); g.set(10, 7, '#d6f8ff'); g.set(0, 6, '#3fa7d6'); g.set(11, 6, '#3fa7d6');
      g.set(9, 9, '#ffe27a'); g.set(1, 9, '#b9c4d9');
    }),
    chain: icon(g => {
      const nodes = [[2, 9], [5.5, 5.5], [9.5, 2.5]];
      line(g, 2, 9, 5, 5, '#ffe27a'); line(g, 6, 5, 9, 3, '#ffe27a');
      nodes.forEach(([x, y], i) => { g.diamond(x, y, i === 1 ? 1.9 : 1.6, i === 1 ? '#7fe6ff' : '#ffcf4a'); g.set(x, y, '#ffffff'); });
      g.set(3, 3, '#ff8ae6'); g.set(9, 9, '#ff8ae6'); g.set(10, 8, '#ff8ae6');
    }),
    giant: icon(g => {
      g.ellipse(5.5, 6.2, 4.8, 4.8, '#8a6bff'); g.ellipse(5.0, 6.8, 3.4, 3.4, '#a68cff');
      g.ellipse(4.0, 4.6, 1.8, 1.5, '#d9ceff'); g.set(3, 4, '#ffffff'); g.ellipse(7.2, 8.4, 2, 1.8, '#6a4fe0');
      [[0, 3, '#c7b8ff'], [11, 3, '#c7b8ff'], [0, 8, '#c7b8ff'], [11, 8, '#c7b8ff'], [5, 0, '#c7b8ff']].forEach(([x, y, c]) => g.set(x, y, c));
      g.set(2, 10, '#6a4fe0'); g.set(8, 10, '#6a4fe0');
    }),
    skull: icon(g => {
      g.ellipse(5.5, 5.2, 4.3, 4.0, '#f4e9d0'); g.rect(3, 8, 6, 3, '#f4e9d0'); g.rect(4, 10, 4, 1, '#d9c7a8');
      g.rect(3, 5, 2, 3, '#2a1c2e'); g.rect(7, 5, 2, 3, '#2a1c2e');
      g.set(4, 6, '#ff5a6e'); g.set(8, 6, '#ff5a6e'); g.set(6, 8, '#2a1c2e');
      g.set(4, 10, '#2a1c2e'); g.set(6, 10, '#2a1c2e'); g.set(8, 10, '#2a1c2e');
      g.set(3, 2, '#ffffff');
    }),
    ring: icon(g => {
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        const d = Math.hypot(x - 5.5, y - 5.5);
        if (d >= 3.2 && d <= 5.2) g.set(x, y, (Math.abs(x - 5.5) < 1 || Math.abs(y - 5.5) < 1) ? '#fff2a8' : '#ffcf4a');
      }
      [[6, 0], [11, 6], [6, 11], [0, 6]].forEach(([x, y]) => g.set(x, y, '#7fe6ff'));
      g.set(5, 5, '#ffffff'); g.set(6, 5, '#ffffff'); g.set(5, 6, '#ffe27a'); g.set(6, 6, '#ffe27a');
      g.set(2, 2, '#7fe6ff'); g.set(9, 9, '#7fe6ff'); g.set(9, 2, '#ff8ae6'); g.set(2, 9, '#ff8ae6');
    }),
    crystal: icon(g => {
      const rows = [[1, 0], [2, 1], [3, 2], [4, 3], [5, 3], [6, 4], [7, 3], [8, 3], [9, 2], [10, 1], [11, 0]];
      rows.forEach(([y, hw]) => {
        for (let x = 5 - hw; x <= 5 + hw; x++) {
          const dx = x - 5;
          g.set(x + 0.5, y, dx < -hw * 0.3 ? '#d6f8ff' : dx > hw * 0.35 ? '#7c4fe0' : '#b28dff');
        }
      });
      g.set(4, 4, '#ffffff'); g.set(5, 4, '#ffffff'); g.set(8, 8, '#5cd6ff');
      g.set(1, 2, '#ff8ae6'); g.set(10, 3, '#7fe6ff'); g.set(10, 9, '#ffcf4a');
    }),
    contract: icon(g => {
      g.rect(2, 1, 8, 10, '#39235c'); g.rect(2, 1, 8, 1, '#6b4bb5'); g.rect(2, 1, 1, 10, '#6b4bb5'); g.rect(9, 2, 1, 9, '#251541');
      [[3, 3, '#c78dff'], [4, 3, '#c78dff'], [5, 3, '#8a5fd0'], [6, 3, '#c78dff'], [3, 4, '#8a5fd0'], [3, 5, '#c78dff'], [4, 5, '#c78dff']].forEach(([x, y, c]) => g.set(x, y, c));
      g.ellipse(6, 7.5, 2.2, 2.2, '#ff5a6e'); g.ellipse(6, 7.5, 1.1, 1.1, '#3a1020');
      g.set(5, 10, '#ff5a6e'); g.set(7, 10, '#ff5a6e');
      g.set(10, 0, '#ffcf4a'); g.set(0, 11, '#ffcf4a');
    }),

    /* —— v7 新词条专属图标（8 种，各 12×12 独立像素画） —— */
    // 回春星露：带新芽的水滴，清透的青绿色
    dew: iconRows([
      '......A.....',
      '.....AA...LL',
      '....AAA..LLL',
      '....AAAAGLL.',
      '...WAAAAAG..',
      '..WWAAAAA...',
      '..WAAAAAB...',
      '.WWAAAAAAB..',
      '.WAAAAAAAB..',
      '..AAAAAABB..',
      '...AAAABB...',
      '....AABB....',
    ], { A: '#6fe6d8', B: '#2aa8c0', W: '#ffffff', L: '#7be05a', G: '#3fa84a' }),

    // 星屑贪婪：系着金绳的星辉钱袋，袋口露出一枚星屑
    pouch: iconRows([
      '.....KK.....',
      '...KKKKKK...',
      '.....KK.....',
      '...RTTRTR...',
      '....TTTT....',
      '..SSSSSSSS..',
      '.SSSSKKSSSS.',
      '.SSSKKKKSSS.',
      '.SSKKKKKKSS.',
      '.SSSKKKKSSS.',
      '.SSSSKKSSSS.',
      '..SSSSSSSS..',
    ], { K: '#ffe27a', R: '#8a4f24', T: '#f4d06a', S: '#d99a52' }),

    // 迅影星步：青色与金色双箭锋 + 残影，突出“冲刺”
    step: icon(g => {
      for (let x = 0; x <= 2; x++) { g.set(x, 2, '#2f8fb8'); g.set(x, 9, '#237294'); }
      for (let y = 0; y < 12; y++) {
        const d = Math.round(6 - Math.abs(y - 5.5));
        const gx = d + 4;
        g.set(gx, y, y < 5 ? '#ffe89a' : '#ffcf4a');
        if (gx + 1 < 12) g.set(gx + 1, y, '#ffcf4a');
        g.set(d, y, y < 5 ? '#bff4ff' : '#5cd6ff');
        g.set(d + 1, y, '#5cd6ff');
      }
      g.set(6, 5, '#ffffff'); g.set(6, 6, '#ffffff');
    }),

    // 巨兽克星：被一记斜斩劈开的金冠（皇冠 = 精英与首领）
    slay: icon(g => {
      const rows = [
        '..C..CC..C..',
        '..C..CC..C..',
        '..CC.CC.CC..',
        '..CCCCCCCC..',
        '..CCCCCCCC..',
        '.CCCCCCCCCC.',
        '.CGCCggCCGC.',
        '.cccccccccc.',
      ];
      for (let i = 0; i < rows.length; i++) for (let x = 0; x < 12; x++) {
        const ch = rows[i][x];
        if (ch === 'C') g.set(x, i + 2, '#ffd85e');
        else if (ch === 'c') g.set(x, i + 2, '#d9962a');
        else if (ch === 'G') g.set(x, i + 2, '#ff5a6e');
        else if (ch === 'g') g.set(x, i + 2, '#7fe6ff');
      }
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        const s = x + y;
        if (s === 11) g.set(x, y, '#ffffff');
        else if (s === 10 || s === 12) g.set(x, y, '#ff5a6e');
      }
      g.set(10, 1, '#ffffff'); g.set(9, 1, '#ffe27a'); g.set(11, 0, '#ffe27a');
    }),

    // 星弹洪流：三枚自下而上扇形齐射的星弹（粉 / 金 / 青），尾迹汇向底部
    volley: iconRows([
      '.....BB.....',
      '....BBBB....',
      '...BBBBBB...',
      '..A.BBBB.C..',
      '.AAA.BB.CCC.',
      '..A..bb..C..',
      '..a..bb..c..',
      '...a.bb.c...',
      '...a.bb.c...',
      '....abbc....',
      '....abbc....',
      '.....bb.....',
    ], { A: '#ff8ae6', a: '#c05aa8', B: '#ffe066', b: '#c98a2a', C: '#7fe6ff', c: '#3f8fb8' }),

    // 绝对零度：棱角分明的寒冰棱块，表面刻着雪白雪花，底部垂着冰棱
    ice: icon(g => {
      const rows = [6, 8, 10, 12, 12, 12, 12, 12, 10, 8, 6];
      for (let y = 0; y < rows.length; y++) {
        const n = rows[y], x0 = Math.round((12 - n) / 2);
        for (let x = x0; x < x0 + n; x++) {
          const s = x * 0.55 + y;
          let c = s < 5.2 ? '#a8ecff' : s < 8.6 ? '#6fd0f8' : s < 12.2 ? '#45a8e6' : '#2f86cc';
          if ((x === x0 || x === x0 + n - 1) && y >= 4) c = '#2f86cc';
          g.set(x, y, c);
        }
      }
      // 底部冰棱
      [[4, 11, '#bfefff'], [6, 11, '#8fe4ff'], [8, 11, '#5cc0f2']].forEach(([x, y, c]) => g.set(x, y, c));
      // 雪白雪花（9×9 雪花纹，带分叉尖端）
      const flake = [
        '....W....',
        '.W..W..W.',
        '..W.W.W..',
        '...WWW...',
        'WWWWWWWWW',
        '...WWW...',
        '..W.W.W..',
        '.W..W..W.',
        '....W....',
      ];
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
        if (flake[y][x] === 'W') g.set(x + 1, y + 1, '#ffffff');
      }
      g.set(5, 5, '#ffffff');
    }),

    // 不屈星魂：环形回生箭头围绕一颗金色星魂
    rebirth: icon(g => {
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        const dx = x - 5.5, dy = y - 5.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        if (d >= 4.0 && d <= 5.15 && !(a > -1.32 && a < -0.28)) {
          g.set(x, y, dy > 1.2 ? '#2fa87c' : '#5fe8b0');
        }
      }
      for (const [x, y] of [[6, 0], [7, 0], [6, 1], [7, 1], [8, 1], [9, 1], [7, 2], [8, 2]]) g.set(x, y, '#c8ffe6');
      g.set(10, 1, '#ffffff'); g.set(7, 1, '#ffffff');
      for (const [x, y, c] of [
        [5, 3, '#fff7c2'], [6, 3, '#fff7c2'],
        [4, 4, '#ffe27a'], [5, 4, '#fff7d0'], [6, 4, '#fff7d0'], [7, 4, '#ffe27a'],
        [3, 5, '#ffcf4a'], [4, 5, '#ffe27a'], [5, 5, '#ffffff'], [6, 5, '#ffffff'], [7, 5, '#ffe27a'], [8, 5, '#ffcf4a'],
        [3, 6, '#ffcf4a'], [4, 6, '#ffe27a'], [5, 6, '#ffffff'], [6, 6, '#ffffff'], [7, 6, '#ffe27a'], [8, 6, '#ffcf4a'],
        [4, 7, '#ffe27a'], [5, 7, '#fff7d0'], [6, 7, '#fff7d0'], [7, 7, '#ffe27a'],
        [5, 8, '#fff7c2'], [6, 8, '#fff7c2'],
      ]) g.set(x, y, c);
    }),

    // 破界星辉：金色星核撑裂紫环，碎片向四角飞溅
    shatter: icon(g => {
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        const dx = x - 5.5, dy = y - 5.5, d = Math.hypot(dx, dy);
        if (d >= 4.4 && d <= 5.6 && Math.abs(Math.abs(dx) - Math.abs(dy)) >= 1.4) {
          g.set(x, y, d < 4.95 ? '#f0a8ff' : '#9a5cff');
        }
      }
      for (const [x, y, c] of [
        [5, 3, '#fff7c2'], [6, 3, '#fff7c2'],
        [4, 4, '#ffe27a'], [5, 4, '#fff7d0'], [6, 4, '#fff7d0'], [7, 4, '#ffe27a'],
        [3, 5, '#ffcf4a'], [4, 5, '#ffe27a'], [5, 5, '#ffffff'], [6, 5, '#ffffff'], [7, 5, '#ffe27a'], [8, 5, '#ffcf4a'],
        [3, 6, '#ffcf4a'], [4, 6, '#ffe27a'], [5, 6, '#ffffff'], [6, 6, '#ffffff'], [7, 6, '#ffe27a'], [8, 6, '#ffcf4a'],
        [4, 7, '#ffe27a'], [5, 7, '#fff7d0'], [6, 7, '#fff7d0'], [7, 7, '#ffe27a'],
        [5, 8, '#fff7c2'], [6, 8, '#fff7c2'],
        [0, 0, '#ff8ae6'], [1, 0, '#ffb0f0'], [0, 1, '#ff8ae6'],
        [11, 0, '#7fe6ff'], [10, 0, '#c8f6ff'], [11, 1, '#7fe6ff'],
        [0, 11, '#ffcf4a'], [1, 11, '#ffe89a'], [0, 10, '#ffcf4a'],
        [11, 11, '#ff8ae6'], [10, 11, '#ffb0f0'], [11, 10, '#ff8ae6'],
      ]) g.set(x, y, c);
    }),

    /* —— v7 成就徽章图标 —— */
    // 金杯奖杯（无伤通关 / 成就页招牌）
    trophy: iconRows([
      '..HHHHHHHH..',
      '..CCCCCCCC..',
      'GGCCCWWCCCGG',
      'G.CCWWWWCC.G',
      'GGCCCWWCCCGG',
      '..CCCCCCCC..',
      '...CCCCCC...',
      '....cccc....',
      '.....SS.....',
      '...SSSSSS...',
      '..ssssssss..',
      '............',
    ], { H: '#fff2a8', C: '#ffd85e', c: '#e0a232', G: '#ffb03d', S: '#d99a52', s: '#9a632a', W: '#ffffff' }),

    // 星辉奖章（赤手空拳 / 五曜同辉）
    medal: iconRows([
      '.RR......RR.',
      '..Rr....rR..',
      '...rr..rr...',
      '....rrrr....',
      '...CCCCCC...',
      '..CCCWWCCC..',
      '..CCWWWWCC..',
      '..CWWWWWWC..',
      '..CCWWWWCC..',
      '...CCWWCC...',
      '....cccc....',
      '............',
    ], { R: '#7fe6ff', r: '#3a8fd0', C: '#ffd85e', c: '#d9962a', W: '#fffbe6' }),

    // 金冠（群星齐聚）
    crown: iconRows([
      '..W..WW..W..',
      '..C..CC..C..',
      '..C..CC..C..',
      '..CC.CC.CC..',
      '..CCCCCCCC..',
      '..CCCCCCCC..',
      '.CCCCCCCCCC.',
      '.CGCCggCCGC.',
      '.cccccccccc.',
      '............',
      '............',
      '............',
    ], { W: '#fff7d0', C: '#ffd85e', c: '#d9962a', G: '#ff5a6e', g: '#7fe6ff' }),

    // 握紧的拳头（赤手空拳）
    fist: iconRows([
      '..WW.WW.WW..',
      '.WKKWKKWKKW.',
      '.WKKWKKWKKW.',
      '.WKKKKKKKKW.',
      'WWKHKKKKKKW.',
      'WKWKKKKKKKW.',
      'WKWKKKKKKKW.',
      '.WWKKKKKKW..',
      '..WKKKKKKW..',
      '...WKKKKW...',
      '...WWWWWW...',
      '............',
    ], { W: '#6b4a3a', K: '#f2b98a', H: '#ffe0c0' }),
  };

  /* ============================================================
   *  普通敌人（内容区 14xN，自动描边）
   * ============================================================ */
  ART.enemies = {};

  // 翠影史莱姆
  ART.enemies.slime = (() => {
    const g = new Grid(14, 11);
    g.ellipse(7, 6, 6, 4.4, '#58d66e');
    g.ellipse(7, 7.4, 5, 2.8, '#2f9a56');
    g.ellipse(6.2, 6.6, 3.8, 2.2, '#58d66e');
    g.ellipse(4.6, 4.7, 2.4, 1.5, '#8ff08a');
    g.set(3, 4, '#e8ffd9'); g.set(4, 3, '#e8ffd9');
    g.rect(4, 6, 1, 2, '#12241b'); g.rect(9, 6, 1, 2, '#12241b');
    g.set(4, 6, '#e8ffd9'); g.set(9, 6, '#e8ffd9');
    g.set(6, 8, '#12241b'); g.set(7, 8, '#12241b');
    return finish(g);
  })();

  // 孢伞菇
  ART.enemies.mushroom = (() => {
    const g = new Grid(14, 13);
    g.rect(4, 7, 6, 6, '#f4dcb0'); g.rect(8, 7, 2, 6, '#caa872'); g.rect(4, 12, 6, 1, '#b8935c');
    g.rect(5, 9, 1, 2, '#2a1f2a'); g.rect(8, 9, 1, 2, '#2a1f2a'); g.set(4, 10, '#f0a0a0'); g.set(10, 10, '#f0a0a0');
    g.ellipse(7, 4.8, 6.6, 3.9, '#e2574c');
    g.ellipse(7, 6.1, 6.1, 1.7, '#a82f3c');
    g.ellipse(7, 4.0, 6.1, 2.9, '#e2574c');
    g.ellipse(4, 3.2, 1.4, 1.0, '#ffe6c4'); g.ellipse(9, 3.8, 1.6, 1.1, '#ffe6c4');
    g.ellipse(6.5, 5.2, 1.1, 0.8, '#ffd3a8'); g.set(11, 2, '#fff2dc'); g.set(2, 5, '#c9403a');
    return finish(g);
  })();

  // 针尾妖蜂
  ART.enemies.wasp = (() => {
    const g = new Grid(14, 12);
    g.ellipse(3.4, 3.2, 2.8, 2.2, '#cfeaff'); g.ellipse(10.6, 3.2, 2.8, 2.2, '#cfeaff');
    g.ellipse(3.4, 3.9, 2.2, 0.8, '#9fd2f5'); g.ellipse(10.6, 3.9, 2.2, 0.8, '#9fd2f5');
    g.set(2, 2, '#ffffff'); g.set(11, 2, '#ffffff');
    g.ellipse(7, 6.6, 3.2, 3.8, '#ffd24a');
    g.ellipse(7, 8.4, 2.5, 1.6, '#e0a52f');
    g.rect(5, 6, 4, 1, '#3a2a1e'); g.rect(5, 8, 4, 1, '#3a2a1e');
    g.ellipse(7, 3.7, 2.6, 2.2, '#3a2a1e');
    g.set(6, 3, '#ff6b6b'); g.set(8, 3, '#ff6b6b');
    g.set(5, 1, '#ffd24a'); g.set(9, 1, '#ffd24a');
    g.rect(7, 10, 1, 1, '#3a2a1e'); g.set(7, 11, '#c9a03a');
    return finish(g);
  })();

  // 霜翼蝠
  ART.enemies.snowbat = (() => {
    const g = new Grid(14, 11);
    g.ellipse(3.2, 4.5, 3.3, 2.6, '#bfe3ff'); g.ellipse(10.8, 4.5, 3.3, 2.6, '#bfe3ff');
    g.ellipse(3.2, 5.3, 2.6, 1.0, '#8fc3ea'); g.ellipse(10.8, 5.3, 2.6, 1.0, '#8fc3ea');
    g.set(2, 3, '#f4fbff'); g.set(11, 3, '#f4fbff');
    g.ellipse(7, 6, 2.7, 3.2, '#7fb7e8'); g.ellipse(7, 7, 1.6, 2, '#cfe9ff');
    g.set(5, 2, '#bfe3ff'); g.set(5, 3, '#bfe3ff'); g.set(9, 2, '#bfe3ff'); g.set(9, 3, '#bfe3ff');
    g.set(6, 4, '#ff6b8a'); g.set(8, 4, '#ff6b8a'); g.set(6, 8, '#ffffff'); g.set(8, 8, '#ffffff');
    return finish(g);
  })();

  // 寒霜术士
  ART.enemies.frostling = (() => {
    const g = new Grid(14, 14);
    g.ellipse(7, 10.2, 4.3, 3.6, '#5a8fe0');
    g.rect(4, 11, 6, 2, '#3f6fc4'); g.rect(5, 8, 2, 4, '#8fc3ff'); g.rect(9, 8, 1.5, 4, '#3f6fc4');
    g.rect(2, 4, 10, 1, '#bfe3ff');
    g.set(6, 0, '#3f6fc4'); g.set(5, 1, '#3f6fc4'); g.set(6, 1, '#6fa7ff'); g.set(7, 1, '#3f6fc4');
    g.set(4, 2, '#3f6fc4'); g.set(5, 2, '#6fa7ff'); g.set(6, 2, '#6fa7ff'); g.set(7, 2, '#3f6fc4'); g.set(8, 2, '#3f6fc4');
    g.rect(3, 3, 8, 1, '#3f6fc4'); g.set(5, 3, '#6fa7ff'); g.set(6, 3, '#6fa7ff');
    g.ellipse(7, 7, 3.3, 3, '#e8f7ff'); g.ellipse(8, 7.8, 2, 1.8, '#bfe3ff');
    g.rect(5, 6, 1, 2, '#2a4a8a'); g.rect(8, 6, 1, 2, '#2a4a8a'); g.set(5, 6, '#5fe6ff'); g.set(8, 6, '#5fe6ff');
    g.set(6, 8, '#3fd6ff'); g.set(7, 8, '#3fd6ff');
    g.ellipse(1.8, 8, 1.5, 1.5, '#8fc3ff'); g.ellipse(12.2, 8, 1.5, 1.5, '#8fc3ff');
    g.set(1, 6, '#d6f6ff'); g.set(11, 5, '#d6f6ff');
    return finish(g);
  })();

  // 雪岩傀
  ART.enemies.snowgolem = (() => {
    const g = new Grid(16, 15);
    g.rect(4, 11, 3, 3, '#8fb4d9'); g.rect(9, 11, 3, 3, '#8fb4d9');
    g.rect(3, 13, 4, 1, '#6f95bf'); g.rect(9, 13, 4, 1, '#6f95bf');
    g.ellipse(2, 8, 2.1, 3.4, '#b8d8f0'); g.ellipse(13.8, 8, 2.1, 3.4, '#b8d8f0');
    g.rect(1, 10, 3, 2, '#e8f5ff'); g.rect(12, 10, 3, 2, '#e8f5ff');
    g.ellipse(7.5, 9, 5.1, 4, '#cfe6fa'); g.rect(5, 8, 5, 2, '#eef8ff'); g.rect(10, 8, 2, 3, '#9fc4e6');
    g.ellipse(7.5, 5, 3.9, 3.2, '#eef8ff'); g.rect(5, 6, 6, 2, '#d7ebfb'); g.rect(10, 6, 1, 2, '#b8d8f0');
    g.rect(5, 4, 1, 2, '#3fd6ff'); g.rect(9, 4, 1, 2, '#3fd6ff'); g.set(5, 4, '#bff4ff'); g.set(9, 4, '#bff4ff');
    g.rect(6, 7, 3, 1, '#4a78a8');
    // 肩部冰晶
    [[2, 4, '#8fe3ff'], [1, 3, '#bfeeff'], [2, 3, '#d6f6ff'], [3, 2, '#e8fbff'], [3, 3, '#8fe3ff'], [3, 4, '#8fe3ff'], [4, 3, '#bfeeff']].forEach(([x, y, c]) => g.set(x, y, c));
    [[13, 4, '#8fe3ff'], [14, 3, '#bfeeff'], [13, 3, '#d6f6ff'], [12, 2, '#e8fbff'], [12, 3, '#8fe3ff'], [12, 4, '#8fe3ff'], [11, 3, '#bfeeff']].forEach(([x, y, c]) => g.set(x, y, c));
    g.set(11, 9, '#6f9fd0'); g.set(10, 10, '#6f9fd0'); g.set(12, 10, '#6f9fd0');
    return finish(g, '#14233d');
  })();

  // 熔火小鬼
  ART.enemies.imp = (() => {
    const g = new Grid(14, 14);
    g.ellipse(2.4, 6.8, 2.5, 3, '#5f1b2a'); g.ellipse(11.6, 6.8, 2.5, 3, '#5f1b2a');
    g.set(1, 5, '#8f2f3f'); g.set(2, 5, '#8f2f3f'); g.set(12, 5, '#8f2f3f'); g.set(11, 5, '#8f2f3f');
    g.rect(5, 12, 2, 2, '#c23c36'); g.rect(8, 12, 2, 2, '#c23c36');
    g.ellipse(7, 9, 3.6, 3.6, '#e6543f'); g.ellipse(7, 10, 2, 2.1, '#ff9a3d'); g.set(6, 10, '#ffd45a'); g.set(7, 10, '#ffd45a');
    g.rect(2, 8, 2, 2, '#e6543f'); g.rect(10, 8, 2, 2, '#e6543f');
    g.ellipse(7, 5, 4.2, 3.5, '#e6543f'); g.ellipse(6, 3.8, 2.2, 1.2, '#ff8a5c');
    g.set(2, 2, '#ffe0b0'); g.set(3, 2, '#ffe0b0'); g.set(2, 3, '#ffe0b0'); g.set(3, 3, '#ffe0b0');
    g.set(11, 2, '#ffe0b0'); g.set(10, 2, '#ffe0b0'); g.set(11, 3, '#ffe0b0'); g.set(10, 3, '#ffe0b0');
    g.rect(5, 5, 1, 2, '#ffe066'); g.rect(8, 5, 1, 2, '#ffe066'); g.set(5, 6, '#5f1b2a'); g.set(8, 6, '#5f1b2a');
    g.rect(6, 7, 3, 1, '#5f1b2a'); g.set(6, 7, '#fff0d0'); g.set(11, 11, '#c23c36'); g.set(12, 10, '#c23c36');
    return finish(g);
  })();

  // 余烬颅骨
  ART.enemies.emberskull = (() => {
    const g = new Grid(14, 15);
    g.ellipse(7, 3.4, 4.2, 2.9, '#ff7a2f'); g.ellipse(5.6, 2.6, 2.2, 2.0, '#ffb03d'); g.ellipse(8.4, 2.2, 1.6, 1.9, '#ffd45a');
    g.set(4, 0, '#ff7a2f'); g.set(10, 0, '#ffb03d'); g.set(7, 0, '#ffd45a'); g.set(3, 2, '#ff5a2a'); g.set(11, 2, '#ff5a2a');
    g.ellipse(7, 8, 4.5, 4.0, '#f4e3c2'); g.ellipse(8.6, 9, 2.6, 2.3, '#d9bf96');
    g.rect(4, 11, 6, 3, '#f4e3c2'); g.rect(8, 11, 2, 3, '#d9bf96');
    g.rect(4, 7, 2, 3, '#2a1618'); g.rect(8, 7, 2, 3, '#2a1618');
    g.set(5, 8, '#ff9a3d'); g.set(8, 8, '#ff9a3d'); g.set(7, 9, '#5f3a2a');
    g.set(5, 12, '#5f3a2a'); g.set(7, 12, '#5f3a2a'); g.set(9, 12, '#5f3a2a');
    g.ellipse(5.2, 12.6, 1.3, 1.3, '#f4e3c2'); g.ellipse(8.8, 12.6, 1.3, 1.3, '#f4e3c2');
    g.set(3, 7, '#ffe8c2'); g.set(4, 6, '#ffe8c2');
    return finish(g);
  })();

  // 熔岩团块
  ART.enemies.magmaslug = (() => {
    const g = new Grid(16, 13);
    g.ellipse(8, 8, 7, 4.2, '#5a3438'); g.ellipse(8, 9.8, 6, 2.2, '#3f2229');
    g.ellipse(5.5, 5.8, 4, 3, '#6b3f42'); g.ellipse(5, 5, 2.2, 1.4, '#8a5350');
    [[6, 6, '#ff8a3d'], [6, 7, '#ffd45a'], [7, 7, '#ff8a3d'], [7, 8, '#ff8a3d'], [10, 6, '#ffd45a'], [10, 7, '#ff8a3d'], [11, 8, '#ffd45a'], [11, 9, '#ff8a3d'], [4, 9, '#ff6b2a'], [5, 9, '#ff6b2a'], [12, 10, '#ff8a3d'], [13, 10, '#ffd45a']].forEach(([x, y, c]) => g.set(x, y, c));
    g.rect(5, 7, 1, 2, '#ffe066'); g.rect(8, 7, 1, 2, '#ffe066'); g.set(5, 8, '#5a2b1a'); g.set(8, 8, '#5a2b1a');
    g.set(3, 12, '#ff8a3d'); g.set(12, 12, '#ffd45a'); g.set(9, 12, '#ff6b2a');
    return finish(g);
  })();

  // 窥界之眼
  ART.enemies.voideye = (() => {
    const g = new Grid(14, 13);
    [[3, 11, '#4a2378'], [4, 12, '#5b2b8a'], [6, 11, '#4a2378'], [7, 12, '#5b2b8a'], [9, 11, '#4a2378'], [10, 12, '#5b2b8a']].forEach(([x, y, c]) => g.set(x, y, c));
    g.ellipse(7, 6, 5.8, 5, '#5b2b8a'); g.ellipse(6.2, 5.2, 4.4, 3.6, '#7d42b5');
    g.set(2, 1, '#8a4fd8'); g.set(3, 1, '#8a4fd8'); g.set(11, 1, '#8a4fd8'); g.set(10, 1, '#8a4fd8');
    g.ellipse(7, 6.2, 3.6, 3.3, '#efe2ff'); g.ellipse(7, 6.4, 2.1, 2.3, '#d15cff');
    g.ellipse(7, 6.5, 0.95, 1.6, '#1a0b2e'); g.set(5, 5, '#ffffff'); g.set(6, 5, '#ffffff'); g.set(8, 8, '#ffd6ff');
    return finish(g, '#10091f');
  })();

  // 虚影刺客
  ART.enemies.shade = (() => {
    const g = new Grid(14, 15);
    g.rect(2, 12, 2, 2, '#2a1845'); g.rect(5, 12, 2, 2, '#2a1845'); g.rect(8, 12, 2, 2, '#2a1845'); g.rect(11, 12, 1, 1, '#2a1845');
    for (let y = 7; y <= 12; y++) {
      const hw = 3 + (y - 7) * 0.5;
      for (let x = Math.round(7 - hw); x <= Math.round(6 + hw); x++) g.set(x, y, '#2a1845');
      g.set(Math.round(7 - hw) + 1, y, '#4a2c78');
    }
    g.ellipse(2.3, 9, 1.7, 2.2, '#3c2560'); g.ellipse(11.7, 9, 1.7, 2.2, '#3c2560');
    g.ellipse(7, 4.6, 4.3, 4.2, '#3c2560'); g.ellipse(6, 3.6, 2.4, 1.8, '#5a3a8c');
    g.ellipse(7, 5.8, 2.7, 2.7, '#120a24');
    g.rect(5, 5, 1, 2, '#ff5ce1'); g.rect(8, 5, 1, 2, '#ff5ce1'); g.set(5, 5, '#ffd6ff'); g.set(8, 5, '#ffd6ff');
    g.set(2, 11, '#ff5ce1'); g.set(11, 11, '#ff5ce1');
    return finish(g, '#0e081d');
  })();

  // 裂隙造物
  ART.enemies.rift = (() => {
    const g = new Grid(14, 14);
    [[6, 0, '#8a4fd8'], [7, 0, '#8a4fd8'], [6, 1, '#8a4fd8'], [7, 1, '#b56cff'], [8, 1, '#8a4fd8'], [7, 2, '#8a4fd8'], [1, 7, '#8a4fd8'], [2, 6, '#8a4fd8'], [2, 7, '#b56cff'], [3, 7, '#8a4fd8'], [13, 7, '#8a4fd8'], [12, 6, '#8a4fd8'], [12, 7, '#b56cff'], [11, 7, '#8a4fd8'], [4, 12, '#8a4fd8'], [10, 12, '#8a4fd8']].forEach(([x, y, c]) => g.set(x, y, c));
    g.ellipse(1.6, 10, 1.4, 1.6, '#3c2560'); g.ellipse(12.4, 10, 1.4, 1.6, '#3c2560');
    g.ellipse(7, 8, 5, 4.5, '#5b2b8a'); g.ellipse(5.4, 6.4, 2.4, 1.6, '#7d42b5');
    g.ellipse(7, 8.2, 2.9, 2.9, '#d15cff'); g.ellipse(7, 8.4, 1.15, 1.7, '#2a0b45'); g.set(6, 7, '#ffd6ff'); g.set(9, 10, '#ff9af0');
    return finish(g, '#10091f');
  })();

  /* ============================================================
   *  首领
   * ============================================================ */
  ART.bosses = {};

  // 古树妖王
  ART.bosses.treant = (() => {
    const g = new Grid(30, 30);
    // 树根与腿
    g.rect(9, 25, 5, 4, '#5a3a2a'); g.rect(16, 25, 5, 4, '#5a3a2a');
    g.rect(8, 27, 14, 2, '#6b4630'); g.rect(4, 28, 22, 2, '#8a5a3c');
    g.rect(1, 29, 6, 1, '#5a3a2a'); g.rect(23, 29, 6, 1, '#5a3a2a');
    // 手臂
    g.rect(2, 17, 8, 4, '#6b4630'); g.ellipse(3, 19, 2.8, 3.2, '#7d5238'); g.rect(1, 14, 1, 4, '#5a3a2a');
    g.rect(20, 17, 8, 4, '#6b4630'); g.ellipse(26.8, 19, 2.8, 3.2, '#7d5238'); g.rect(28, 14, 1, 4, '#5a3a2a');
    g.ellipse(2, 15, 2.2, 1.8, '#4fa85f'); g.ellipse(27.5, 14.5, 2.0, 1.6, '#4fa85f'); g.set(1, 14, '#8fdc6a'); g.set(27, 13, '#8fdc6a');
    // 躯干
    g.rect(9, 13, 12, 13, '#8a5a3c'); g.rect(9, 13, 2, 13, '#5a3a2a'); g.rect(19, 13, 2, 13, '#5a3a2a');
    g.rect(12, 14, 2, 10, '#b07a4e'); g.rect(16, 15, 1, 8, '#a06c46'); g.rect(10, 24, 3, 1, '#4fa85f'); g.rect(18, 16, 1, 4, '#3f8f55');
    // 树冠
    g.ellipse(14.5, 8.5, 12.5, 7.5, '#245c3c');
    g.ellipse(9.5, 7.8, 7, 5.4, '#2f7d4f'); g.ellipse(19.5, 7.8, 7, 5.4, '#2f7d4f');
    g.ellipse(14.5, 5.2, 7.5, 4.8, '#4fa85f'); g.ellipse(10.5, 4.8, 4.8, 3.2, '#7fd16a'); g.ellipse(20, 6, 3.6, 2.6, '#6cc45c');
    [[8, 3, '#b6f08a'], [9, 3, '#b6f08a'], [20, 4, '#a4e884'], [21, 4, '#a4e884'], [5, 7, '#1d4a32'], [24, 8, '#1d4a32'], [12, 10, '#1d4a32'], [17, 11, '#1d4a32'], [14, 2, '#c8f59c']].forEach(([x, y, c]) => g.set(x, y, c));
    // 垂藤
    g.rect(5, 13, 1, 4, '#3f8f55'); g.rect(24, 12, 1, 5, '#3f8f55'); g.set(5, 17, '#7fd16a'); g.set(24, 17, '#7fd16a');
    // 眼睛与嘴
    g.rect(11, 18, 4, 1, '#3a241a'); g.rect(17, 18, 4, 1, '#3a241a');
    g.rect(12, 19, 3, 2, '#ffe066'); g.rect(17, 19, 3, 2, '#ffe066'); g.set(13, 20, '#ff9f1c'); g.set(18, 20, '#ff9f1c');
    g.rect(13, 23, 5, 2, '#2a1a16'); g.set(13, 23, '#e8cba0'); g.set(15, 24, '#e8cba0'); g.set(17, 23, '#e8cba0');
    return finish(g, '#0f1f17');
  })();

  // 霜晶巨像
  ART.bosses.frostgiant = (() => {
    const g = new Grid(30, 30);
    // 腿与脚
    g.rect(7, 24, 7, 6, '#b8d8f0'); g.rect(16, 24, 7, 6, '#b8d8f0');
    g.rect(7, 24, 2, 6, '#8fb4d9'); g.rect(16, 24, 2, 6, '#8fb4d9');
    g.rect(5, 28, 9, 2, '#7fa2c8'); g.rect(16, 28, 9, 2, '#7fa2c8');
    g.rect(6, 25, 2, 2, '#e8f5ff'); g.rect(21, 25, 2, 2, '#e8f5ff');
    // 手臂
    g.rect(1, 14, 5, 12, '#c3dff5'); g.rect(1, 14, 1, 10, '#9fc4e6'); g.rect(24, 14, 5, 12, '#c3dff5'); g.rect(28, 14, 1, 10, '#9fc4e6');
    g.ellipse(3.5, 25.5, 4, 3.2, '#e8f5ff'); g.ellipse(26.5, 25.5, 4, 3.2, '#e8f5ff');
    g.rect(2, 26, 1, 2, '#7fa2c8'); g.rect(5, 26, 1, 2, '#7fa2c8'); g.rect(25, 26, 1, 2, '#7fa2c8'); g.rect(28, 26, 1, 2, '#7fa2c8');
    // 肩与躯干
    g.ellipse(5.8, 13.2, 5.6, 5.0, '#b8d8f0'); g.ellipse(23.2, 13.2, 5.6, 5.0, '#b8d8f0');
    g.ellipse(5, 12.3, 3, 2, '#d6ecff'); g.ellipse(22.4, 12.3, 3, 2, '#d6ecff');
    g.ellipse(14.5, 18.5, 10.3, 9.2, '#cfe6fa'); g.ellipse(14.5, 20.8, 6.6, 6.0, '#eaf6ff');
    g.ellipse(11, 16, 4.5, 3, '#e2f2ff'); g.ellipse(20.5, 22, 2.6, 4.2, '#a9cdeb');
    // 冰晶肩甲
    [[3, 8, '#8fe3ff'], [4, 7, '#bfeeff'], [4, 8, '#bfeeff'], [5, 6, '#e8fbff'], [5, 7, '#8fe3ff'], [5, 8, '#8fe3ff'], [6, 7, '#bfeeff'], [6, 8, '#8fe3ff']].forEach(([x, y, c]) => g.set(x, y, c));
    [[26, 8, '#8fe3ff'], [25, 7, '#bfeeff'], [25, 8, '#bfeeff'], [24, 6, '#e8fbff'], [24, 7, '#8fe3ff'], [24, 8, '#8fe3ff'], [23, 7, '#bfeeff'], [23, 8, '#8fe3ff']].forEach(([x, y, c]) => g.set(x, y, c));
    // 头
    g.ellipse(14.5, 9, 6.2, 5.2, '#e8f5ff'); g.rect(11, 12, 7, 2, '#cfe6fa');
    g.rect(10, 8, 9, 1, '#7fa2c8'); g.rect(11, 9, 2, 2, '#3fd6ff'); g.rect(16, 9, 2, 2, '#3fd6ff');
    g.set(12, 10, '#eaffff'); g.set(17, 10, '#eaffff'); g.rect(12, 12, 5, 1, '#3f5f8f');
    g.set(13, 12, '#ffffff'); g.set(15, 12, '#ffffff');
    // 冰角
    [[7, 5, '#8fe3ff'], [6, 4, '#bfeeff'], [6, 5, '#bfeeff'], [5, 3, '#bfeeff'], [5, 2, '#e8fbff'], [4, 1, '#e8fbff'], [4, 2, '#bfeeff']].forEach(([x, y, c]) => g.set(x, y, c));
    [[21, 5, '#8fe3ff'], [22, 4, '#bfeeff'], [22, 5, '#bfeeff'], [23, 3, '#bfeeff'], [23, 2, '#e8fbff'], [24, 1, '#e8fbff'], [24, 2, '#bfeeff']].forEach(([x, y, c]) => g.set(x, y, c));
    // 裂纹
    [[9, 18, '#7fb4dc'], [9, 19, '#7fb4dc'], [10, 20, '#7fb4dc'], [19, 16, '#7fb4dc'], [20, 17, '#7fb4dc'], [20, 21, '#7fb4dc'], [21, 22, '#7fb4dc'], [2, 20, '#7fb4dc'], [3, 21, '#7fb4dc'], [26, 20, '#7fb4dc'], [27, 21, '#7fb4dc']].forEach(([x, y, c]) => g.set(x, y, c));
    return finish(g, '#12243d');
  })();

  // 熔岩暴君
  ART.bosses.tyrant = (() => {
    const g = new Grid(30, 30);
    // 火焰之冠
    g.ellipse(14.5, 3.4, 4.8, 2.6, '#ff7a2f'); g.ellipse(13.2, 3.2, 2.2, 1.8, '#ffd45a'); g.ellipse(16, 2.8, 1.8, 1.8, '#ffb03d');
    g.set(12, 0, '#ff9a3d'); g.set(14, 0, '#ffd45a'); g.set(17, 0, '#ff7a2f'); g.set(10, 2, '#ff7a2f'); g.set(19, 2, '#ff7a2f');
    // 腿脚
    g.rect(7, 24, 7, 5, '#8f2632'); g.rect(16, 24, 7, 5, '#8f2632');
    g.rect(5, 28, 9, 2, '#5f1b2a'); g.rect(16, 28, 9, 2, '#5f1b2a');
    g.rect(8, 25, 1, 3, '#c94045'); g.rect(20, 25, 1, 3, '#c94045');
    // 手臂
    g.rect(1, 14, 5, 11, '#b3343c'); g.rect(1, 14, 1, 9, '#8f2632'); g.rect(24, 14, 5, 11, '#b3343c'); g.rect(28, 14, 1, 9, '#8f2632');
    g.ellipse(3.5, 25, 4.2, 3.4, '#7d2030'); g.ellipse(26.5, 25, 4.2, 3.4, '#7d2030');
    g.set(1, 24, '#ff8a3d'); g.set(2, 25, '#ffb03d'); g.set(4, 26, '#ff8a3d'); g.set(28, 24, '#ff8a3d'); g.set(27, 25, '#ffb03d'); g.set(25, 26, '#ff8a3d');
    // 肩与躯干
    g.ellipse(6, 13, 5.2, 4.3, '#8f2632'); g.ellipse(23, 13, 5.2, 4.3, '#8f2632');
    g.ellipse(5, 12, 2.6, 1.5, '#c94a4a'); g.ellipse(22, 12, 2.6, 1.5, '#c94a4a');
    g.ellipse(14.5, 18.5, 10, 9, '#b3343c'); g.ellipse(10.6, 16, 3.4, 2.4, '#d14a4a');
    g.ellipse(14.5, 21, 6.2, 5.5, '#ff8a3d'); g.ellipse(14.5, 21.5, 4.2, 3.6, '#ffd45a'); g.ellipse(14.5, 21.8, 2.4, 2.0, '#fff0a8');
    [[11, 18, '#b3343c'], [11, 19, '#b3343c'], [12, 20, '#b3343c'], [17, 17, '#b3343c'], [17, 18, '#b3343c'], [18, 19, '#b3343c'], [18, 20, '#b3343c'], [14, 24, '#b3343c']].forEach(([x, y, c]) => g.set(x, y, c));
    // 头
    g.ellipse(14.5, 9, 6, 5, '#c94045'); g.ellipse(12.6, 7.4, 2.6, 1.5, '#e25a52');
    g.rect(10, 8, 9, 1, '#5f1b2a');
    g.rect(11, 9, 2, 2, '#ffe066'); g.rect(16, 9, 2, 2, '#ffe066'); g.set(12, 10, '#5f1b2a'); g.set(17, 10, '#5f1b2a');
    g.rect(11, 12, 7, 2, '#3a1420');
    g.set(12, 12, '#fff0d0'); g.set(14, 12, '#fff0d0'); g.set(16, 12, '#fff0d0'); g.set(12, 13, '#fff0d0'); g.set(16, 13, '#fff0d0');
    // 巨角
    [[7, 5, '#ffe0b0'], [8, 5, '#ffe0b0'], [7, 6, '#e8c08a'], [8, 6, '#ffe0b0'], [5, 4, '#ffe0b0'], [6, 4, '#fff6d8'], [4, 3, '#ffe0b0'], [5, 3, '#ffe0b0'], [4, 1, '#fff6d8'], [4, 2, '#ffe0b0'], [5, 2, '#ffe0b0'], [3, 2, '#e8c08a']].forEach(([x, y, c]) => g.set(x, y, c));
    [[21, 5, '#ffe0b0'], [22, 5, '#ffe0b0'], [21, 6, '#ffe0b0'], [22, 6, '#e8c08a'], [23, 4, '#ffe0b0'], [24, 4, '#fff6d8'], [24, 3, '#ffe0b0'], [25, 3, '#e8c08a'], [24, 1, '#fff6d8'], [24, 2, '#ffe0b0'], [25, 2, '#ffe0b0'], [25, 1, '#e8c08a']].forEach(([x, y, c]) => g.set(x, y, c));
    // 身体裂纹
    [[8, 17, '#ff7a2f'], [8, 18, '#ffb03d'], [9, 19, '#ff7a2f'], [22, 17, '#ff7a2f'], [21, 18, '#ffb03d'], [22, 19, '#ff7a2f'], [20, 20, '#ff7a2f']].forEach(([x, y, c]) => g.set(x, y, c));
    return finish(g, '#1a0c12');
  })();

  // 虚空之主
  ART.bosses.voidlord = (() => {
    const g = new Grid(34, 34);
    // 触须
    const tent = [
      [5, 25, 2, 4, '#4a2378'], [4, 29, 2, 3, '#5b2b8a'], [3, 31, 2, 2, '#7d42b5'],
      [11, 26, 2, 4, '#2f1a52'], [11, 30, 2, 3, '#4a2378'], [10, 32, 2, 1, '#5b2b8a'],
      [16, 27, 2, 4, '#4a2378'], [16, 30, 2, 3, '#7d42b5'], [17, 32, 2, 1, '#b56cff'],
      [21, 26, 2, 4, '#2f1a52'], [22, 30, 2, 3, '#4a2378'], [22, 32, 2, 1, '#5b2b8a'],
      [27, 25, 2, 4, '#4a2378'], [28, 29, 2, 3, '#5b2b8a'], [29, 31, 2, 2, '#7d42b5'],
    ];
    tent.forEach(([x, y, w, h, c]) => g.rect(x, y, w, h, c));
    // 悬浮的侧球
    g.ellipse(2, 20, 2.2, 2.2, '#8a4fd8'); g.ellipse(31.5, 20, 2.2, 2.2, '#8a4fd8');
    g.set(1, 19, '#d6a8ff'); g.set(30, 19, '#d6a8ff');
    // 本体
    g.ellipse(16.5, 16, 12, 11, '#3d1f66'); g.ellipse(14, 12, 8, 6, '#5b2b8a');
    g.ellipse(16.5, 16, 10.5, 9.5, '#4a2378'); g.ellipse(16.5, 16, 9.2, 8.3, '#5b2b8a');
    // 眼白、虹膜、瞳孔
    g.ellipse(16.5, 16, 8, 7.2, '#efe2ff'); g.ellipse(16.5, 14.2, 7.6, 2.8, '#d6c4f5');
    g.ellipse(16.5, 16.4, 5, 5.4, '#c95cff'); g.ellipse(16.5, 16.4, 3.4, 4.0, '#ff8ae6');
    g.ellipse(16.5, 16.5, 1.9, 3.6, '#1a0b2e'); g.ellipse(13.3, 13.2, 1.5, 1.2, '#ffffff'); g.set(19, 19, '#ffffff'); g.set(20, 19, '#ffe6ff');
    // 王冠
    g.rect(10, 4, 13, 2, '#ffcf4a'); g.rect(10, 5, 13, 1, '#d99a2e');
    [[9, 1, '#ffcf4a'], [8, 2, '#ffcf4a'], [9, 2, '#ffcf4a'], [10, 2, '#fff0a8'], [9, 3, '#ffcf4a'], [10, 3, '#ffcf4a'],
     [16, 0, '#fff0a8'], [15, 1, '#ffcf4a'], [16, 1, '#fff0a8'], [17, 1, '#ffcf4a'], [15, 2, '#ffcf4a'], [16, 2, '#ffcf4a'], [17, 2, '#ffcf4a'], [15, 3, '#ffcf4a'], [16, 3, '#fff0a8'], [17, 3, '#ffcf4a'],
     [23, 1, '#ffcf4a'], [22, 2, '#ffcf4a'], [23, 2, '#ffcf4a'], [22, 3, '#ffcf4a'], [23, 3, '#fff0a8'], [24, 2, '#ffcf4a']].forEach(([x, y, c]) => g.set(x, y, c));
    g.set(13, 4, '#ff5c8a'); g.set(20, 4, '#5ce1ff'); g.set(13, 5, '#ff5c8a'); g.set(20, 5, '#5ce1ff');
    // 躯干符文
    [[7, 13, '#c95cff'], [8, 14, '#ff8ae6'], [25, 14, '#c95cff'], [26, 15, '#ff8ae6'], [8, 22, '#c95cff'], [9, 23, '#7fe6ff'], [23, 22, '#c95cff'], [24, 23, '#7fe6ff']].forEach(([x, y, c]) => g.set(x, y, c));
    return finish(g, '#0b0618');
  })();

  /* ============================================================
   *  障碍物
   * ============================================================ */
  ART.obstacles = {};

  // 阔叶古树（18x24 内容 → 20x26）
  ART.obstacles.tree = (() => {
    const g = new Grid(18, 24);
    g.rect(7, 15, 4, 9, '#6b4630'); g.rect(10, 15, 1, 9, '#4a2f24'); g.rect(7, 16, 1, 6, '#8a5f40');
    g.rect(5, 22, 8, 2, '#5a3a2a'); g.rect(3, 23, 4, 1, '#5a3a2a'); g.rect(11, 23, 4, 1, '#5a3a2a');
    g.ellipse(8.5, 10, 8.4, 7.8, '#1f5a3a'); g.ellipse(6.2, 8.6, 5.2, 4.8, '#2f7d4f'); g.ellipse(11.6, 8, 4.6, 4.4, '#2f7d4f');
    g.ellipse(8.2, 6.4, 5.2, 4.0, '#4fa85f'); g.ellipse(6.6, 5.4, 2.6, 2.0, '#7fd16a');
    [[4, 10, '#1f5a3a'], [13, 11, '#1f5a3a'], [9, 11, '#256b44'], [3, 6, '#8fdc6a'], [13, 5, '#8fdc6a'], [8, 2, '#b6f08a'], [7, 2, '#b6f08a']].forEach(([x, y, c]) => g.set(x, y, c));
    g.set(4, 9, '#ff6b5c'); g.set(12, 11, '#ffd166'); g.set(10, 5, '#ff6b5c');
    return finish(g, '#0f2018');
  })();

  // 青苔岩石（16x11 → 18x13）
  ART.obstacles.rock = (() => {
    const g = new Grid(16, 11);
    g.ellipse(8, 7, 7, 4, '#6f7686'); g.ellipse(5.5, 5.5, 4.2, 3.2, '#8b93a3'); g.ellipse(11.2, 8.2, 4, 2.2, '#566070');
    g.set(4, 4, '#b6bfcf'); g.set(5, 3, '#b6bfcf'); g.set(3, 5, '#b6bfcf');
    g.ellipse(11, 4.6, 2.4, 1.4, '#4fa85f'); g.set(10, 4, '#8fdc6a'); g.set(12, 4, '#2f7d4f'); g.set(6, 9, '#4a5364');
    return finish(g, '#141821');
  })();

  // 雪松（18x26 → 20x28）
  ART.obstacles.pine = (() => {
    const g = new Grid(18, 26);
    function tier(top, bottom, maxW, col, snow) {
      for (let y = top; y <= bottom; y++) {
        const t = (y - top) / (bottom - top);
        const hw = 0.7 + t * maxW;
        for (let x = Math.floor(8.5 - hw); x <= Math.ceil(8.5 + hw); x++) g.set(x, y, col);
        if (y < top + (bottom - top) * 0.45) {
          for (let x = Math.floor(8.5 - hw * 0.75); x <= Math.ceil(8.5 + hw * 0.55); x++) g.set(x, y, snow);
        }
      }
    }
    g.rect(7.5, 21, 3, 5, '#5a3a2a'); g.rect(9, 21, 1, 5, '#422a20'); g.rect(6, 25, 6, 1, '#3f281f');
    tier(14, 22, 8.2, '#245c52', '#bfe3f5');
    tier(8, 16, 6.8, '#2f7d68', '#d6f0ff');
    tier(3, 10, 5.2, '#3f9a7c', '#eefaff');
    g.set(8, 0, '#ffffff'); g.set(8, 1, '#d6f0ff'); g.set(8, 2, '#eefaff');
    [[4, 19, '#1c4a42'], [13, 18, '#1c4a42'], [5, 12, '#245c52'], [12, 11, '#245c52'], [6, 6, '#2f7d68']].forEach(([x, y, c]) => g.set(x, y, c));
    return finish(g, '#0e2230');
  })();

  // 冰晶簇（17x19 → 19x21）
  ART.obstacles.icecrystal = (() => {
    const g = new Grid(17, 19);
    function crystal(cx, top, bottom, maxW, cols) {
      const h = bottom - top;
      for (let y = top; y <= bottom; y++) {
        const t = (y - top) / h;
        let w = t < 0.38 ? (t / 0.38) * maxW : (1 - (t - 0.38) / 0.62) * maxW;
        w = Math.max(0, Math.round(w));
        for (let x = cx - w; x <= cx + w; x++) {
          const dx = x - cx;
          g.set(x, y, dx < -w * 0.3 ? cols[0] : dx > w * 0.35 ? cols[2] : cols[1]);
        }
      }
      g.set(cx - 1, top + Math.floor(h * 0.4), '#ffffff');
    }
    crystal(4, 9, 18, 2.6, ['#bfeeff', '#6fc4ea', '#3f8fc4']);
    crystal(12, 8, 18, 3.0, ['#bfeeff', '#6fc4ea', '#3f8fc4']);
    crystal(8.5, 1, 18, 4.2, ['#e8fbff', '#8fe3ff', '#4f9fd6']);
    g.set(3, 18, '#d6f6ff'); g.set(13, 18, '#d6f6ff'); g.set(7, 10, '#ffffff'); g.set(10, 12, '#d6f6ff');
    return finish(g, '#10233d');
  })();

  // 玄武岩柱（16x24 → 18x26）
  ART.obstacles.basalt = (() => {
    const g = new Grid(16, 24);
    const widths = [3, 3, 4, 5, 5, 6, 5, 5, 6, 6, 5, 5, 6, 6, 6, 5, 6, 6, 7, 7, 7, 8, 8];
    widths.forEach((hw, i) => {
      const y = i + 1, cx = 7.5 + Math.sin(i * 0.7) * 0.6;
      const c = i % 5 === 2 ? '#4c323b' : '#3f2a33';
      for (let x = Math.round(cx - hw / 2); x <= Math.round(cx + hw / 2); x++) {
        g.set(x, y, x < cx - hw / 2 + 1.2 ? '#5c3d47' : x > cx + hw / 2 - 1.2 ? '#2c1c24' : c);
      }
    });
    g.ellipse(8, 2, 2.8, 1.4, '#ff7a2f'); g.ellipse(8, 2, 1.6, 0.8, '#ffd45a'); g.set(8, 1, '#fff2a8');
    [[6, 8, '#ff8a3d'], [6, 9, '#ffd45a'], [7, 10, '#ff8a3d'], [10, 15, '#ffb03d'], [9, 16, '#ff8a3d'], [10, 17, '#ffd45a'], [5, 20, '#ff8a3d'], [6, 21, '#ffd45a']].forEach(([x, y, c]) => g.set(x, y, c));
    return finish(g, '#170d12');
  })();

  // 熔岩岩块（18x13 → 20x15）
  ART.obstacles.lavarock = (() => {
    const g = new Grid(18, 13);
    g.ellipse(9, 8, 8, 4.6, '#3a242b'); g.ellipse(6, 5.6, 4.6, 3.2, '#4d3038'); g.ellipse(5.2, 4.8, 2.2, 1.3, '#6b444a');
    g.ellipse(13.2, 6.6, 3.2, 2.4, '#452a32');
    [[7, 5, '#ffb03d'], [8, 6, '#ffd45a'], [8, 7, '#ff8a3d'], [9, 8, '#ffd45a'], [10, 9, '#ff8a3d'], [11, 10, '#ffb03d'], [4, 9, '#ff8a3d'], [5, 10, '#ffd45a'], [13, 8, '#ff8a3d'], [14, 9, '#ffb03d']].forEach(([x, y, c]) => g.set(x, y, c));
    g.set(8, 11, '#ff6b2a'); g.set(12, 11, '#ffb03d'); g.set(3, 11, '#ff8a3d');
    return finish(g, '#150c10');
  })();

  // 虚空方尖碑（14x26 → 16x28）
  ART.obstacles.obelisk = (() => {
    const g = new Grid(14, 26);
    for (let y = 2; y <= 24; y++) {
      let hw;
      if (y < 5) hw = [1, 2, 3][y - 2]; else if (y < 22) hw = 4; else hw = 5;
      for (let x = 6 - hw; x <= 7 + hw; x++) {
        g.set(x, y, x <= 6 - hw + 1 ? '#4a3278' : x > 6 + hw - 1 ? '#1c1236' : '#2a1d47');
      }
    }
    g.diamond(6.5, 1.5, 1.8, '#ff5ce1'); g.set(6, 1, '#ffd6ff');
    [[6, 7, '#d18bff'], [7, 7, '#d18bff'], [6, 8, '#8a6bff'], [7, 8, '#d18bff'], [6, 9, '#d18bff'], [7, 9, '#8a6bff'],
     [5, 12, '#ff8ae6'], [6, 12, '#ff8ae6'], [8, 12, '#ff8ae6'], [6, 13, '#d18bff'], [6, 14, '#ff8ae6'], [7, 14, '#ff8ae6'],
     [6, 18, '#7fe6ff'], [7, 18, '#7fe6ff'], [5, 19, '#7fe6ff'], [6, 19, '#d18bff'], [7, 19, '#7fe6ff'], [8, 20, '#7fe6ff'], [6, 21, '#7fe6ff']].forEach(([x, y, c]) => g.set(x, y, c));
    return finish(g, '#0b0618');
  })();

  // 虚空晶簇（18x20 → 20x22）
  ART.obstacles.voidcrystal = (() => {
    const g = new Grid(18, 20);
    function crystal(cx, top, bottom, maxW, cols) {
      const h = bottom - top;
      for (let y = top; y <= bottom; y++) {
        const t = (y - top) / h;
        let w = t < 0.36 ? (t / 0.36) * maxW : (1 - (t - 0.36) / 0.64) * maxW;
        w = Math.max(0, Math.round(w));
        for (let x = cx - w; x <= cx + w; x++) {
          const dx = x - cx;
          g.set(x, y, dx < -w * 0.3 ? cols[0] : dx > w * 0.3 ? cols[2] : cols[1]);
        }
      }
      g.set(cx - 1, top + Math.floor(h * 0.36), '#ffe6ff');
    }
    crystal(4, 10, 19, 2.8, ['#e0a8ff', '#8a4fd8', '#4a2378']);
    crystal(13, 9, 19, 4.0, ['#e0a8ff', '#8a4fd8', '#4a2378']);
    crystal(8.5, 1, 19, 4.8, ['#ffb8f6', '#b56cff', '#5b2b8a']);
    [[15, 5, '#ff5ce1'], [2, 6, '#7fe6ff'], [16, 2, '#d18bff']].forEach(([x, y, c]) => g.set(x, y, c));
    return finish(g, '#0b0618');
  })();

  /* ============================================================
   *  小物件：生命、宝箱、UI 图标
   * ============================================================ */
  ART.ui.heart = (() => {
    const g = new Grid(9, 8);
    g.ellipse(2.5, 2.6, 2.1, 2.1, '#ff5a6e'); g.ellipse(6.5, 2.6, 2.1, 2.1, '#ff5a6e');
    for (let y = 4; y <= 7; y++) { const hw = (7 - y) * 0.95; for (let x = Math.round(4.5 - hw); x <= Math.round(4.5 + hw); x++) g.set(x, y, '#ff5a6e'); }
    g.set(2, 1, '#ffd0d8'); g.set(3, 1, '#ffd0d8'); g.set(2, 2, '#ffd0d8'); g.ellipse(6, 5.2, 1.4, 1.4, '#c42f4e');
    return finish(g);
  })();

  ART.ui.chest = (() => {
    const g = new Grid(13, 11);
    g.rect(1, 2, 11, 4, '#c98a3e'); g.rect(1, 6, 11, 4, '#9c642c'); g.rect(1, 2, 11, 1, '#f0c060');
    g.rect(1, 2, 1, 8, '#7a4a1e'); g.rect(11, 2, 1, 8, '#7a4a1e'); g.rect(1, 5, 11, 1, '#6b3f1b');
    g.rect(6, 4, 2, 3, '#ffe27a'); g.set(6, 5, '#3a2410'); g.set(5, 3, '#ffe27a'); g.set(8, 3, '#ffe27a');
    return finish(g, '#23150f');
  })();

  // 星屑（菱形宝石）
  ART.ui.shard = (() => {
    const g = new Grid(9, 9);
    g.diamond(4, 4, 3.8, '#ffcf4a'); g.diamond(4, 4, 2.4, '#fff2a8'); g.set(3, 3, '#ffffff'); g.set(5, 6, '#ff9f43'); g.set(2, 4, '#ffb347');
    return finish(g, '#4a2510');
  })();

  // 小怪灵魂残片 / 击杀计数用
  ART.ui.kill = (() => {
    const g = new Grid(10, 10);
    g.ellipse(5, 4.4, 3.8, 3.4, '#c9c1ee'); g.rect(3, 7, 4, 2, '#c9c1ee');
    g.rect(3, 4, 2, 2, '#241a3a'); g.rect(6, 4, 2, 2, '#241a3a'); g.set(5, 6, '#241a3a');
    g.set(4, 8, '#241a3a'); g.set(6, 8, '#241a3a');
    return finish(g, '#1a142c');
  })();

  /* ============================================================
   *  弹丸贴图（按颜色生成 7x7 / 9x9 像素光球）
   * ============================================================ */
  function shadeColor(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }
  function bulletSprite(color, size) {
    const key = color + '_' + size;
    if (ART.bulletCache[key]) return ART.bulletCache[key];
    const g = new Grid(size, size), c = (size - 1) / 2;
    const r = c;
    g.ellipse(c, c, r, r, shadeColor(color, 0.62));
    g.ellipse(c, c, r - 1, r - 1, color);
    g.ellipse(c, c, r - 2, r - 2, '#fffbe8');
    if (size >= 9) { g.ellipse(c, c, r - 1.2, r - 1.2, color); g.ellipse(c - 0.5, c - 0.5, r - 2.6, r - 2.6, '#ffffff'); }
    const spr = finish(g, shadeColor(color, 0.28));
    spr.tint = color;
    ART.bulletCache[key] = spr;
    return spr;
  }
  ART.getBullet = function (color, big) {
    return bulletSprite(color, big ? 9 : 7);
  };

  // 供 DOM 使用的 dataURL
  Object.keys(ART.icons).forEach(k => { ART.iconUrl[k] = ART.icons[k].canvas.toDataURL(); });
  Object.keys(ART.hero).forEach(k => { ART.heroUrl[k] = ART.hero[k].canvas.toDataURL(); });

  return ART;
})();
