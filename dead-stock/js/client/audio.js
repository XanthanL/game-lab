// 程序化音效（WebAudio，无任何音频文件）

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.ready = false;
    this._amb = null;
    this._alarm = null;
    this._alarmTimer = null;
    this._hbT = 0;
    this._stepT = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.62;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      const N = 2 * len;
      const buf = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        // 棕噪为主（低频更厚）
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.04 * white) / 1.04;
          d[i] = white * 0.35 + last * 2.6;
        }
      }
      this.noiseBuf = buf;
      this.whiteBuf = (() => {
        const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        return b;
      })();
      this.ready = true;
      void N;
    } catch (e) {
      console.warn('audio init failed', e);
    }
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.62, this.ctx.currentTime, 0.03);
  }

  _out(pan) {
    const ctx = this.ctx;
    if (!pan) return this.master;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      p.connect(this.master);
      return p;
    }
    return this.master;
  }

  // 单音振荡器
  tone(o) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + o.dur);
    const g = ctx.createGain();
    const a = o.attack == null ? 0.006 : o.attack;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    let node = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = o.lp;
      osc.connect(f); node = f;
    }
    node.connect(g);
    g.connect(this._out(o.pan));
    osc.start(t);
    osc.stop(t + o.dur + 0.03);
  }

  // 噪声爆发
  burst(o) {
    if (!this.ready || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = o.white ? this.whiteBuf : this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f0 || 800, t);
    if (o.f1 && o.f1 !== o.f0) f.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t + o.dur);
    f.Q.value = o.q == null ? 1 : o.q;
    const g = ctx.createGain();
    const a = o.attack == null ? 0.005 : o.attack;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.gain), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(this._out(o.pan));
    src.start(t, Math.random());
    src.stop(t + o.dur + 0.05);
  }

  // ---------------- 环境音 ----------------
  ambience(level) {
    if (!this.ready) return;
    const ctx = this.ctx;
    if (!this._amb) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.master);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180; f.Q.value = 0.6;
      src.connect(f); f.connect(g); src.start();
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 43;
      const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 43.7;
      const og = ctx.createGain(); og.gain.value = 0.04;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 120;
      o1.connect(lp); o2.connect(lp); lp.connect(og); og.connect(g);
      o1.start(); o2.start();
      this._amb = { g, f };
    }
    const t = ctx.currentTime;
    const target = level === 1 ? 0.16 : level === 2 ? 0.1 : 0.035;
    this._amb.g.gain.setTargetAtTime(target, t, 0.8);
    this._amb.f.frequency.setTargetAtTime(level === 1 ? 260 : 160, t, 0.8);
  }

  // ---------------- 具体音效 ----------------
  uiClick() { this.tone({ type: 'square', f0: 520, f1: 380, dur: 0.05, gain: 0.05, lp: 1800 }); }

  step(sprint) {
    this.burst({ f0: sprint ? 420 : 340, f1: 200, type: 'bandpass', q: 1.4, dur: sprint ? 0.085 : 0.07, gain: sprint ? 0.11 : 0.075, white: true });
    this.tone({ type: 'sine', f0: 90, f1: 55, dur: 0.06, gain: 0.05 });
  }

  pickup() {
    this.tone({ type: 'triangle', f0: 520, f1: 780, dur: 0.07, gain: 0.08 });
    this.tone({ type: 'triangle', f0: 780, f1: 600, dur: 0.06, gain: 0.06, delay: 0.05 });
  }

  deposit() {
    this.tone({ type: 'square', f0: 880, dur: 0.06, gain: 0.055, lp: 3000 });
    this.tone({ type: 'square', f0: 1175, dur: 0.09, gain: 0.055, lp: 3200, delay: 0.065 });
    this.burst({ f0: 3200, f1: 1800, dur: 0.18, gain: 0.05, type: 'bandpass', q: 2 });
  }

  deny() {
    this.tone({ type: 'sawtooth', f0: 150, f1: 110, dur: 0.12, gain: 0.08, lp: 600 });
  }

  buy() {
    this.tone({ type: 'triangle', f0: 660, dur: 0.06, gain: 0.07 });
    this.tone({ type: 'triangle', f0: 990, dur: 0.1, gain: 0.07, delay: 0.06 });
  }

  sell() {
    this.tone({ type: 'triangle', f0: 880, dur: 0.06, gain: 0.06 });
    this.tone({ type: 'triangle', f0: 550, dur: 0.1, gain: 0.06, delay: 0.06 });
  }

  swing() {
    this.burst({ f0: 260, f1: 1400, type: 'bandpass', q: 1.2, dur: 0.12, gain: 0.13, white: true });
  }

  clang() {
    this.tone({ type: 'square', f0: 340, f1: 210, dur: 0.2, gain: 0.09, lp: 1400 });
    this.burst({ f0: 2400, f1: 900, type: 'bandpass', q: 2.5, dur: 0.22, gain: 0.14, white: true });
  }

  claw(pan) {
    this.burst({ f0: 900, f1: 180, type: 'bandpass', q: 1, dur: 0.22, gain: 0.16, white: true, pan });
  }

  hurt(pan) {
    this.burst({ f0: 160, f1: 60, type: 'lowpass', q: 0.8, dur: 0.28, gain: 0.32, pan });
    this.tone({ type: 'sawtooth', f0: 150, f1: 62, dur: 0.3, gain: 0.16, lp: 500, pan });
  }

  death() {
    this.tone({ type: 'sawtooth', f0: 220, f1: 48, dur: 1.1, gain: 0.18, lp: 520 });
    this.burst({ f0: 900, f1: 90, type: 'lowpass', dur: 1.0, gain: 0.18, attack: 0.02 });
    this.tone({ type: 'sine', f0: 880, f1: 1320, dur: 0.5, gain: 0.04, delay: 0.25 });
  }

  ward() {
    this.tone({ type: 'sine', f0: 740, dur: 0.25, gain: 0.1 });
    this.tone({ type: 'sine', f0: 1108, dur: 0.4, gain: 0.09, delay: 0.05 });
    this.tone({ type: 'sine', f0: 1480, dur: 0.5, gain: 0.07, delay: 0.1 });
  }

  throwWhistle() {
    this.tone({ type: 'sine', f0: 900, f1: 1500, dur: 0.18, gain: 0.07 });
  }

  decoyPulse(vol, pan) {
    const g = 0.06 * (vol == null ? 1 : vol);
    this.tone({ type: 'sine', f0: 1500, f1: 1850, dur: 0.1, gain: g, pan });
    this.tone({ type: 'sine', f0: 1850, f1: 1500, dur: 0.14, gain: g * 0.7, pan, delay: 0.1 });
  }

  smoke(pan) {
    this.burst({ f0: 1400, f1: 260, type: 'lowpass', dur: 0.7, gain: 0.16, attack: 0.08, pan });
  }

  shove(pan) {
    this.burst({ f0: 300, f1: 90, type: 'lowpass', dur: 0.25, gain: 0.2, pan });
    this.tone({ type: 'sine', f0: 140, f1: 60, dur: 0.2, gain: 0.12, pan });
  }

  rattle(pan) {
    for (let i = 0; i < 3; i++) {
      this.tone({ type: 'square', f0: 180 + i * 40, f1: 110, dur: 0.09, gain: 0.1, lp: 900, delay: i * 0.07, pan });
      this.burst({ f0: 700 + i * 120, type: 'bandpass', q: 2, dur: 0.08, gain: 0.1, delay: i * 0.07, white: true, pan });
    }
  }

  beacon() {
    this.tone({ type: 'sine', f0: 880, dur: 0.32, gain: 0.08 });
    this.tone({ type: 'sine', f0: 1320, dur: 0.45, gain: 0.07, delay: 0.12 });
    this.tone({ type: 'sine', f0: 880, dur: 0.32, gain: 0.06, delay: 0.26 });
  }

  growl(kind, vol, pan, soft) {
    if (!this.ready || this.muted) return;
    const v = Math.max(0.05, Math.min(1, vol == null ? 0.6 : vol));
    if (soft) {
      this.burst({ f0: 160, f1: 90, type: 'lowpass', q: 1.2, dur: 0.5, gain: 0.12 * v, attack: 0.12, pan });
      return;
    }
    if (kind === 'listener') {
      this.tone({ type: 'sawtooth', f0: 260, f1: 420, dur: 0.4, gain: 0.09 * v, lp: 900, pan });
      this.tone({ type: 'sawtooth', f0: 420, f1: 230, dur: 0.5, gain: 0.08 * v, lp: 800, delay: 0.35, pan });
      this.burst({ f0: 1800, f1: 900, type: 'bandpass', q: 2, dur: 0.4, gain: 0.08 * v, pan });
    } else if (kind === 'stalker') {
      this.tone({ type: 'sawtooth', f0: 66, f1: 44, dur: 0.9, gain: 0.22 * v, lp: 240, attack: 0.08, pan });
      this.burst({ f0: 220, f1: 80, type: 'lowpass', q: 1, dur: 0.9, gain: 0.16 * v, attack: 0.08, pan });
    } else {
      this.tone({ type: 'sawtooth', f0: 120, f1: 68, dur: 0.55, gain: 0.15 * v, lp: 520, attack: 0.04, pan });
      this.burst({ f0: 420, f1: 180, type: 'bandpass', q: 1.5, dur: 0.45, gain: 0.1 * v, pan });
    }
  }

  lever() {
    this.tone({ type: 'square', f0: 90, f1: 55, dur: 0.18, gain: 0.16, lp: 600 });
    this.burst({ f0: 1900, f1: 600, type: 'bandpass', q: 2.6, dur: 0.3, gain: 0.16, white: true });
    this.tone({ type: 'sawtooth', f0: 55, f1: 110, dur: 0.9, gain: 0.14, lp: 300, delay: 0.25, attack: 0.15 });
  }

  evacAlarm(on) {
    if (!this.ready) return;
    if (on && !this._alarmTimer) {
      const beep = () => {
        this.tone({ type: 'sawtooth', f0: 466, dur: 0.28, gain: 0.075, lp: 1200 });
        this.tone({ type: 'sawtooth', f0: 349, dur: 0.28, gain: 0.075, lp: 1200, delay: 0.3 });
        this.tone({ type: 'sawtooth', f0: 466, dur: 0.28, gain: 0.065, lp: 1200, delay: 1.15 });
        this.tone({ type: 'sawtooth', f0: 349, dur: 0.28, gain: 0.065, lp: 1200, delay: 1.45 });
      };
      beep();
      this._alarmTimer = setInterval(beep, 2300);
    } else if (!on && this._alarmTimer) {
      clearInterval(this._alarmTimer);
      this._alarmTimer = null;
    }
  }

  tickBeep(urgent) {
    this.tone({ type: 'square', f0: urgent ? 880 : 660, dur: 0.055, gain: 0.05, lp: 2400 });
  }

  heartbeat(intensity, dt) {
    if (!this.ready || intensity <= 0.04) { this._hbT = 0; return; }
    this._hbT -= dt;
    if (this._hbT <= 0) {
      this._hbT = 0.92 - 0.5 * Math.min(1, intensity);
      const g = 0.05 + 0.2 * Math.min(1, intensity);
      this.tone({ type: 'sine', f0: 62, f1: 44, dur: 0.14, gain: g, attack: 0.012 });
      this.tone({ type: 'sine', f0: 54, f1: 40, dur: 0.16, gain: g * 0.72, delay: 0.17, attack: 0.012 });
    }
  }

  stamp(ok) {
    this.tone({ type: 'sine', f0: 110, f1: 55, dur: 0.2, gain: 0.22 });
    this.burst({ f0: 500, f1: 140, type: 'lowpass', dur: 0.22, gain: 0.18 });
    if (ok) {
      this.tone({ type: 'triangle', f0: 523, dur: 0.14, gain: 0.07, delay: 0.22 });
      this.tone({ type: 'triangle', f0: 659, dur: 0.14, gain: 0.07, delay: 0.34 });
      this.tone({ type: 'triangle', f0: 784, dur: 0.34, gain: 0.08, delay: 0.46 });
    } else {
      this.tone({ type: 'sawtooth', f0: 180, f1: 90, dur: 0.6, gain: 0.12, lp: 480, delay: 0.22 });
    }
  }

  // 每帧维护：脚步 + 心跳
  frame(dt, local, nearestMonsterDist, moving, sprint) {
    if (!this.ready || this.muted) return;
    if (moving) {
      this._stepT -= dt;
      if (this._stepT <= 0) {
        this._stepT = sprint ? 0.27 : 0.36;
        this.step(sprint);
      }
    } else this._stepT = 0.05;
    if (local && !local.ghost && nearestMonsterDist < 420) {
      const inten = 1 - nearestMonsterDist / 420;
      this.heartbeat(inten, dt);
    } else this._hbT = 0;
  }
}
