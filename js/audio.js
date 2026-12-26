/* ============================================================
 *  星烬猎手 EMBERSTAR — 音频引擎
 *  全部音效与四境背景音乐均由 WebAudio 实时合成
 * ============================================================ */
'use strict';

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.muted = false;
    this.timer = null;
    this.track = null;
    this.trackId = null;
    this.step = 0;
    this.nextTime = 0;
    this.noiseBuf = null;
    this.lastHit = 0;
    this.lastXp = 0;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.62;
      this.master.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.62;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.4;
      this.musicBus.connect(lp); lp.connect(this.master);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.85;
      this.sfxBus.connect(this.master);

      // 预生成白噪声
      const len = this.ctx.sampleRate * 1.0;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) {
      this.ctx = null;
    }
  }

  resume() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      try { this.ctx.resume(); } catch (e) { /* ignore */ }
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.62, this.ctx.currentTime, 0.02);
    }
  }

  /* ---------------- 基础发声 ---------------- */
  note(type, freq, start, dur, vol, bus, freqEnd, attack) {
    if (!this.ctx || this.muted) return;
    if (!isFinite(freq) || !isFinite(start) || !isFinite(dur) || !isFinite(vol)) return;
    if (freqEnd !== null && freqEnd !== undefined && !isFinite(freqEnd)) freqEnd = null;
    const ctx = this.ctx;
    const t0 = Math.max(start, ctx.currentTime);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const a = attack === undefined ? 0.004 : attack;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(bus === 'music' ? this.musicBus : this.sfxBus);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
  }

  noise(start, dur, vol, cutoff, type) {
    if (!this.ctx || this.muted || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t0 = Math.max(start, ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = type || 'lowpass';
    flt.frequency.setValueAtTime(cutoff || 1200, t0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(this.sfxBus);
    src.start(t0, Math.random() * 0.4, dur + 0.02);
  }

  seq(notes, type, step, dur, vol) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + 0.01;
    notes.forEach((f, i) => this.note(type, f, t + i * step, dur, vol));
  }

  /* ---------------- 音效 ---------------- */
  sfx(name) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + 0.002;
    switch (name) {
      case 'shoot':
        this.note('square', 760 + Math.random() * 80, t, 0.055, 0.022, 'sfx', 420);
        break;
      case 'shootFrost':
        this.note('triangle', 900 + Math.random() * 60, t, 0.07, 0.032, 'sfx', 600);
        break;
      case 'shootGear':
        this.note('square', 620 + Math.random() * 50, t, 0.04, 0.018, 'sfx', 470);
        break;
      case 'shootStorm':
        this.note('triangle', 1020 + Math.random() * 100, t, 0.06, 0.03, 'sfx', 760);
        break;
      case 'shootBlaze':
        this.note('sawtooth', 360 + Math.random() * 50, t, 0.07, 0.022, 'sfx', 180);
        this.noise(t, 0.06, 0.03, 1800, 'bandpass');
        break;
      case 'hit':
        if (t - this.lastHit < 0.035) return;
        this.lastHit = t;
        this.noise(t, 0.045, 0.035, 2200, 'bandpass');
        this.note('square', 300 + Math.random() * 80, t, 0.04, 0.018, 'sfx', 170);
        break;
      case 'crit':
        this.note('square', 980, t, 0.06, 0.045, 'sfx', 1350);
        this.noise(t, 0.05, 0.04, 3200, 'bandpass');
        break;
      case 'kill':
        this.noise(t, 0.09, 0.045, 800, 'lowpass');
        this.note('square', 230, t, 0.08, 0.03, 'sfx', 70);
        break;
      case 'xp':
        if (t - this.lastXp < 0.045) return;
        this.lastXp = t;
        this.note('triangle', 880, t, 0.05, 0.028, 'sfx', 1180);
        break;
      case 'shard':
        this.note('triangle', 1180, t, 0.05, 0.038, 'sfx', 1560);
        this.note('triangle', 1560, t + 0.045, 0.08, 0.032, 'sfx', 1880);
        break;
      case 'heal':
        this.note('sine', 520, t, 0.1, 0.06, 'sfx', 780);
        this.note('sine', 780, t + 0.09, 0.14, 0.05, 'sfx', 1040);
        break;
      case 'hurt':
        this.note('sawtooth', 210, t, 0.2, 0.075, 'sfx', 65);
        this.noise(t, 0.14, 0.07, 500, 'lowpass');
        break;
      case 'dash':
        this.noise(t, 0.16, 0.055, 1400, 'bandpass');
        this.note('sine', 320, t, 0.15, 0.045, 'sfx', 960);
        break;
      case 'dashEnemy':
        this.note('sawtooth', 180, t, 0.14, 0.045, 'sfx', 420);
        break;
      case 'levelup':
        this.seq([523, 659, 784, 1047, 1319], 'triangle', 0.075, 0.24, 0.075);
        this.seq([262, 330, 392], 'square', 0.075, 0.18, 0.022);
        break;
      case 'select':
        this.seq([660, 990], 'triangle', 0.06, 0.14, 0.07);
        break;
      case 'chest':
        this.seq([784, 988, 1175, 1568, 1976], 'triangle', 0.055, 0.2, 0.07);
        break;
      case 'ui':
        this.note('square', 520, t, 0.035, 0.025, 'sfx', 660);
        break;
      case 'wishOpen':
        this.note('triangle', 659, t, 0.1, 0.042, 'sfx', 988);
        this.note('triangle', 988, t + 0.055, 0.14, 0.034, 'sfx', 1319);
        this.noise(t, 0.22, 0.018, 4600, 'highpass');
        break;
      case 'wishClose':
        this.note('triangle', 880, t, 0.09, 0.032, 'sfx', 587);
        break;
      case 'wave':
        this.seq([392, 523, 659], 'square', 0.09, 0.16, 0.038);
        break;
      case 'boss':
        this.note('sawtooth', 88, t, 1.15, 0.11, 'sfx', 42);
        this.note('square', 132, t + 0.08, 0.9, 0.045, 'sfx', 55);
        this.noise(t, 0.9, 0.085, 260, 'lowpass');
        break;
      case 'bossDie':
        this.note('sawtooth', 160, t, 0.85, 0.1, 'sfx', 32);
        this.noise(t, 0.7, 0.12, 500, 'lowpass');
        this.seq([392, 523, 659, 784, 1047], 'triangle', 0.1, 0.35, 0.07);
        break;
      case 'explode':
        this.noise(t, 0.22, 0.075, 420, 'lowpass');
        this.note('sine', 130, t, 0.2, 0.08, 'sfx', 42);
        break;
      case 'telegraph':
        this.note('sine', 660, t, 0.08, 0.035, 'sfx', 880);
        break;
      case 'bossRing':
        this.note('square', 240, t, 0.16, 0.045, 'sfx', 120);
        break;
      case 'teleport':
        this.note('sine', 240, t, 0.32, 0.055, 'sfx', 1200);
        this.note('triangle', 480, t + 0.06, 0.3, 0.04, 'sfx', 1500);
        break;
      case 'summon':
        this.note('sawtooth', 150, t, 0.3, 0.045, 'sfx', 300);
        this.note('sawtooth', 300, t, 0.25, 0.03, 'sfx', 150);
        break;
      case 'portal':
        this.seq([392, 523, 659, 784, 988, 1319], 'sine', 0.085, 0.4, 0.065);
        this.noise(t, 0.7, 0.03, 2400, 'bandpass');
        break;
      case 'death':
        this.note('sawtooth', 260, t, 0.9, 0.09, 'sfx', 40);
        this.seq([392, 349, 294, 220, 147], 'triangle', 0.14, 0.4, 0.065);
        break;
      case 'victory':
        this.seq([523, 659, 784, 1047, 1319, 1568, 2093], 'triangle', 0.11, 0.35, 0.085);
        this.seq([262, 330, 392, 523], 'square', 0.16, 0.3, 0.032);
        break;
      case 'bossDash':
        this.noise(t, 0.24, 0.065, 1400, 'bandpass');
        this.note('sawtooth', 190, t, 0.22, 0.055, 'sfx', 80);
        break;
      case 'zap':
        this.note('triangle', 1600, t, 0.1, 0.05, 'sfx', 420);
        this.note('square', 1100, t + 0.03, 0.07, 0.025, 'sfx', 300);
        this.noise(t, 0.08, 0.035, 3200, 'bandpass');
        break;
      case 'stageClear':
        this.seq([523, 659, 784, 1047, 1319], 'triangle', 0.065, 0.22, 0.068);
        break;
      case 'gacha':
        this.seq([659, 784, 988, 1319, 1568], 'triangle', 0.055, 0.2, 0.07);
        this.noise(t, 0.35, 0.025, 5200, 'highpass');
        break;
      case 'gachaGold':
        this.seq([523, 659, 784, 1047, 1319, 1568, 2093], 'triangle', 0.07, 0.3, 0.082);
        this.seq([262, 330, 392, 523], 'square', 0.1, 0.24, 0.03);
        this.noise(t, 0.55, 0.035, 6000, 'highpass');
        break;
      case 'ach':
        this.seq([784, 988, 1175, 1568], 'triangle', 0.07, 0.24, 0.075);
        this.seq([392, 523, 659], 'square', 0.09, 0.2, 0.026);
        this.noise(t, 0.4, 0.024, 5600, 'highpass');
        break;
      case 'error':
        this.note('square', 160, t, 0.11, 0.045, 'sfx', 110);
        break;
      default: break;
    }
  }

  /* ---------------- 背景音乐（程序化芯片音乐） ---------------- */
  playMusic(id) {
    this.init();
    if (!this.ctx) return;
    if (this.trackId === id && this.timer) return;
    this.stopMusic();
    const tr = this.buildTrack(id);
    if (!tr) return;
    this.trackId = id;
    this.track = tr;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.12;
    this.timer = setInterval(() => this.schedule(), 55);
  }

  stopMusic() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.track = null;
    this.trackId = null;
  }

  buildTrack(id) {
    const cfg = {
      menu:    { bpm: 84,  root: 57, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 3, 4], bass: 'triangle', arp: 'triangle', lead: 'sine',     leadVol: 0.030, padVol: 0.024, perc: 0.006 },
      forest:  { bpm: 94,  root: 57, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 3, 4], bass: 'triangle', arp: 'triangle', lead: 'triangle', leadVol: 0.026, padVol: 0.022, perc: 0.007 },
      snow:    { bpm: 82,  root: 60, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 3, 5, 4], bass: 'sine',     arp: 'sine',     lead: 'triangle', leadVol: 0.028, padVol: 0.028, perc: 0.004 },
      volcano: { bpm: 114, root: 50, scale: [0, 1, 4, 5, 7, 8, 10], prog: [0, 1, 0, 4], bass: 'sawtooth', arp: 'square',   lead: 'sawtooth', leadVol: 0.016, padVol: 0.014, perc: 0.016 },
      void:    { bpm: 100, root: 53, scale: [0, 1, 3, 5, 7, 8, 10], prog: [0, 5, 1, 4], bass: 'triangle', arp: 'triangle', lead: 'sine',     leadVol: 0.026, padVol: 0.026, perc: 0.006 },
    }[id];
    if (!cfg) return null;
    const rng = mulberry32(id.length * 7919 + cfg.root * 131 + 17);
    // 4 小节旋律（每步 16 分音符，数组元素为音高或 null）
    const lead = new Array(64).fill(null);
    const motifs = [
      [0, null, 2, null, 4, null, 2, null, 5, null, 4, null, 2, null, null, null],
      [4, null, null, 5, null, 4, 2, null, 0, null, 2, null, null, null, null, null],
      [0, null, 2, 4, null, 5, null, 4, 2, null, 0, null, -1, null, null, null],
      [4, null, 5, null, 7, null, 5, null, 4, null, 2, null, 0, null, null, null],
    ];
    for (let bar = 0; bar < 4; bar++) {
      const motif = motifs[Math.floor(rng() * motifs.length)];
      for (let s = 0; s < 16; s++) {
        const d = motif[s];
        if (d !== null && d !== undefined && rng() < 0.82) lead[bar * 16 + s] = d;
      }
    }
    return { cfg, lead };
  }

  schedule() {
    if (!this.ctx || !this.track) return;
    if (this.ctx.state === 'suspended') return;
    const stepDur = 60 / this.track.cfg.bpm / 4;
    const horizon = this.ctx.currentTime + 0.16;
    let guard = 0;
    while (this.nextTime < horizon && guard < 8) {
      this.scheduleStep(this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % 64;
      guard++;
    }
  }

  scheduleStep(step, time, stepDur) {
    if (this.muted) return;
    const { cfg, lead } = this.track;
    const bar = Math.floor(step / 16), s = step % 16;
    const chordDeg = cfg.prog[bar];
    const sc = cfg.scale;
    const rootDeg = cfg.root;

    // 低音
    if (s === 0) this.note(cfg.bass, rootDeg + sc[chordDeg] - 24, time, stepDur * 5.2, cfg.bass === 'sawtooth' ? 0.045 : 0.07, 'music');
    if (s === 6) this.note(cfg.bass, rootDeg + sc[chordDeg] - 24, time, stepDur * 1.8, 0.045, 'music');
    if (s === 8) this.note(cfg.bass, rootDeg + sc[(chordDeg + 4) % 7] - 24, time, stepDur * 4.2, 0.06, 'music');
    if (s === 14) this.note(cfg.bass, rootDeg + sc[(chordDeg + 2) % 7] - 24, time, stepDur * 1.6, 0.04, 'music');

    // 琶音（8 分音符）
    if (s % 2 === 0) {
      const arpSeq = [0, 2, 4, 2, 5, 4, 2, 4];
      const deg = (chordDeg + arpSeq[s / 2]) % 7;
      if (!(s === 14 && bar % 2 === 1)) {
        this.note(cfg.arp, rootDeg + sc[deg] + 12, time, stepDur * 1.65, cfg.arp === 'square' ? 0.016 : 0.032, 'music');
      }
      // 和声垫音（每小节开始）
      if (s === 0) {
        this.note('sine', rootDeg + sc[chordDeg] + 12, time, stepDur * 15.5, cfg.padVol, 'music', null, 0.25);
        this.note('triangle', rootDeg + sc[(chordDeg + 4) % 7] + 12, time, stepDur * 15.5, cfg.padVol * 0.75, 'music', null, 0.3);
      }
    }

    // 主旋律
    const ld = lead[step];
    if (ld !== null && ld !== undefined && ld >= 0) {
      const oct = ld >= 7 ? 12 : 0;
      const deg = (chordDeg + ld) % 7;
      const freq = rootDeg + sc[deg] + 12 + oct;
      if (isFinite(freq)) this.note(cfg.lead, freq, time, stepDur * 2.6, cfg.leadVol, 'music', null, 0.012);
    }

    // 打击 / 沙锤
    if (s % 4 === 2) this.noise(time, 0.03, cfg.perc, 6000, 'highpass');
    if (cfg.perc > 0.012 && (s === 0 || s === 8)) this.noise(time, 0.11, cfg.perc * 1.5, 160, 'lowpass');
    if (cfg.perc > 0.012 && (s === 4 || s === 12)) this.noise(time, 0.06, cfg.perc, 1800, 'bandpass');
  }
}
