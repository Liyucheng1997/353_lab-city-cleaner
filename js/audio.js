// 全部音效由 WebAudio 实时合成，无需外部音频文件
export class Sound {
  constructor() { this.ctx = null; this.volume = 0.55; this.toolKind = null; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    // 发动机
    this.eng = ctx.createOscillator(); this.eng.type = 'sawtooth'; this.eng.frequency.value = 40;
    this.eng2 = ctx.createOscillator(); this.eng2.type = 'square'; this.eng2.frequency.value = 20;
    this.engF = ctx.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 300; this.engF.Q.value = 3;
    this.engG = ctx.createGain(); this.engG.gain.value = 0;
    const e2 = ctx.createGain(); e2.gain.value = 0.5;
    this.eng.connect(this.engF); this.eng2.connect(e2); e2.connect(this.engF);
    this.engF.connect(this.engG); this.engG.connect(this.master);
    this.eng.start(); this.eng2.start();
    // 作业噪声
    this.toolSrc = ctx.createBufferSource(); this.toolSrc.buffer = buf; this.toolSrc.loop = true;
    this.toolF = ctx.createBiquadFilter(); this.toolF.type = 'bandpass'; this.toolF.frequency.value = 1000; this.toolF.Q.value = 0.7;
    this.toolG = ctx.createGain(); this.toolG.gain.value = 0;
    this.toolSrc.connect(this.toolF); this.toolF.connect(this.toolG); this.toolG.connect(this.master);
    this.toolSrc.start();
    // 刀片嗡鸣
    this.buzz = ctx.createOscillator(); this.buzz.type = 'sawtooth'; this.buzz.frequency.value = 96;
    this.buzzF = ctx.createBiquadFilter(); this.buzzF.type = 'lowpass'; this.buzzF.frequency.value = 900;
    this.buzzG = ctx.createGain(); this.buzzG.gain.value = 0;
    this.buzz.connect(this.buzzF); this.buzzF.connect(this.buzzG); this.buzzG.connect(this.master);
    this.buzz.start();
  }

  setEngine(on, ratio = 0, throttle = 0, small = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = small ? 70 : 34;
    const f = base + ratio * (small ? 90 : 60) + throttle * 6;
    this.eng.frequency.setTargetAtTime(f, t, 0.12);
    this.eng2.frequency.setTargetAtTime(f / 2, t, 0.12);
    this.engF.frequency.setTargetAtTime(220 + ratio * 650 + throttle * 250, t, 0.12);
    this.engG.gain.setTargetAtTime(on ? 0.13 + throttle * 0.05 + ratio * 0.04 : 0, t, 0.2);
  }

  setTool(kind, intensity = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    let tg = 0, bg = 0, f = 1000, q = 0.7;
    if (kind === 'mower') { tg = 0.05; bg = 0.06; f = 2500; q = 0.6; }
    else if (kind === 'brush') { tg = 0.1; f = 600; q = 0.5; }
    else if (kind === 'spray') { tg = 0.13; f = 3800; q = 0.35; }
    else if (kind === 'jet') { tg = 0.18; f = 1600; q = 0.4; }
    else if (kind === 'refill') { tg = 0.1; f = 900; q = 0.9; }
    else if (kind === 'hydraulic') { tg = 0.05; f = 300; q = 2; bg = 0.02; }
    this.toolF.frequency.setTargetAtTime(f, t, 0.05);
    this.toolF.Q.setTargetAtTime(q, t, 0.05);
    this.toolG.gain.setTargetAtTime(tg * intensity, t, 0.08);
    this.buzzG.gain.setTargetAtTime(bg * intensity, t, 0.08);
    this.buzz.frequency.setTargetAtTime(kind === 'hydraulic' ? 55 : 96, t, 0.05);
  }

  silence() { this.setEngine(false); this.setTool(null); }

  tone(freq, dur, type = 'sine', vol = 0.2, delay = 0, slide = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, freq, vol = 0.2, delay = 0, type = 'bandpass', q = 1, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'click': this.tone(900, 0.05, 'square', 0.05); break;
      case 'coin': this.tone(988, 0.08, 'square', 0.08); this.tone(1319, 0.25, 'square', 0.08, 0.08); break;
      case 'cash':
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.14, i * 0.07));
        this.noise(0.25, 6000, 0.05, 0.25, 'highpass'); break;
      case 'levelup':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.16, i * 0.1));
        this.tone(1568, 0.6, 'sine', 0.12, 0.5); break;
      case 'success':
        [523, 659, 784].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.15, i * 0.12));
        this.tone(1047, 0.5, 'triangle', 0.16, 0.36); break;
      case 'fail': [440, 392, 330, 262].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.08, i * 0.16)); break;
      case 'error': this.tone(160, 0.22, 'square', 0.09); this.tone(120, 0.25, 'square', 0.08, 0.1); break;
      case 'thud': this.tone(90, 0.25, 'sine', 0.35, 0, 40); this.noise(0.15, 300, 0.25, 0, 'lowpass'); break;
      case 'clang':
        this.tone(320, 0.35, 'square', 0.06); this.tone(470, 0.3, 'square', 0.05, 0.01);
        this.noise(0.12, 2500, 0.15); break;
      case 'dump': this.noise(1.1, 900, 0.25, 0, 'lowpass', 1, 150); this.tone(70, 0.8, 'sawtooth', 0.06, 0, 45); break;
      case 'pop': this.tone(500, 0.07, 'sine', 0.08, 0, 900); break;
      case 'hit': this.tone(660, 0.1, 'triangle', 0.16); this.noise(0.3, 1800, 0.2, 0, 'bandpass', 0.6); break;
      case 'perfect': this.tone(880, 0.1, 'triangle', 0.16); this.tone(1320, 0.18, 'triangle', 0.16, 0.06); this.noise(0.4, 2000, 0.25, 0, 'bandpass', 0.5); break;
      case 'miss': this.tone(200, 0.25, 'sawtooth', 0.1, 0, 90); break;
      case 'splash': this.noise(0.5, 1500, 0.22, 0, 'bandpass', 0.7, 400); break;
      case 'drain': this.noise(2.2, 500, 0.25, 0, 'lowpass', 2, 120); this.tone(300, 1.5, 'sine', 0.06, 0.2, 80); break;
      case 'beep': this.tone(1000, 0.08, 'square', 0.05); break;
      case 'crunch': this.noise(0.18, 1200, 0.25, 0, 'bandpass', 2); this.tone(150, 0.1, 'square', 0.05); break;
      case 'start': this.tone(110, 0.4, 'sawtooth', 0.12, 0, 60); this.noise(0.5, 300, 0.12, 0.05, 'lowpass'); break;
      case 'toggle': this.tone(700, 0.06, 'square', 0.06); this.tone(1100, 0.06, 'square', 0.05, 0.06); break;
    }
  }
}
