/** 全部即時合成，不需要音檔。 */
export class Sound {
  private ctx?: AudioContext;
  private master?: GainNode;
  private bus: Record<'sfx' | 'wind' | 'music', GainNode> = {} as never;
  private vol = { volume: 0.7, sfx: 1, wind: 0.8, music: 0.6 };
  private next = 0;
  private beat = 0;
  private crunch: AudioBuffer[] = [];
  private noise?: AudioBuffer;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = this.ctx = new AudioContext();
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    for (const k of ['sfx', 'wind', 'music'] as const) this.bus[k] = ctx.createGain();
    this.bus.sfx.connect(this.master); this.bus.wind.connect(this.master);
    // 音樂帶一點房間殘響
    const hall = ctx.createConvolver(), ir = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate), wet = ctx.createGain(); wet.gain.value = 0.5;
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.2; }
    hall.buffer = ir; this.bus.music.connect(this.master); this.bus.music.connect(hall).connect(wet).connect(this.master);
    this.setVolume(this.vol); this.next = ctx.currentTime + 1.5;
    const make = (sec: number, fill: (i: number, n: number) => number) => {
      const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = fill(i, d.length);
      return b;
    };
    this.noise = make(2, () => Math.random() * 2 - 1);
    // 雪的「喀滋」聲：許多短促碎裂疊在細雜訊上
    for (let v = 0; v < 5; v++) {
      let env = 0;
      this.crunch.push(make(0.6, () => {
        if (Math.random() < 0.006) env = Math.min(1, env + 0.35 + Math.random() * 0.65);
        env *= 0.992;
        return (Math.random() * 2 - 1) * (env * 0.9 + 0.07);
      }));
    }
    const wind = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    wind.buffer = this.noise; wind.loop = true; f.type = 'lowpass'; f.frequency.value = 320; g.gain.value = 0.06;
    lfo.frequency.value = 0.09; lg.gain.value = 0.03; lfo.connect(lg).connect(g.gain);
    wind.connect(f).connect(g).connect(this.bus.wind); wind.start(); lfo.start();
  }
  setVolume(v: { volume: number; sfx: number; wind: number; music: number }) {
    this.vol = { volume: v.volume, sfx: v.sfx, wind: v.wind, music: v.music }; if (!this.master) return;
    this.master.gain.value = v.volume; this.bus.sfx.gain.value = v.sfx; this.bus.wind.gain.value = v.wind; this.bus.music.gain.value = v.music * 0.55;
  }
  /** 即時譜出的慢板音樂盒。warm 0~1：院子越亮，音越密。每次更新時呼叫。 */
  music(warm: number) {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.vol.music) return; if (this.next < c.currentTime - 1) this.next = c.currentTime + 0.1;
    const CH = [[50, 57, 62, 66, 69], [47, 54, 59, 62, 66], [43, 50, 59, 62, 67], [45, 52, 57, 61, 64], [50, 57, 62, 66, 69], [40, 47, 55, 59, 64], [43, 50, 59, 62, 69], [45, 52, 57, 62, 64]], hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
    while (this.next < c.currentTime + 0.4) {
      const b = this.beat++, bar = Math.floor(b / 8), ch = CH[bar % 8], t = this.next - c.currentTime, rest = bar % 24 >= 17; this.next += 0.46 + Math.random() * 0.015;
      if (rest) continue; // 每隔一段留白，只剩風聲
      if (b % 8 === 0) { this.note(hz(ch[0]), t, 5, 0.1); this.note(hz(ch[1]), t + 0.05, 4.5, 0.05); }
      if (b % 8 === 0 || Math.random() < 0.26 + warm * 0.22) { const n = ch[2 + Math.floor(Math.random() * 3)] + (Math.random() < 0.55 ? 12 : 0); this.note(hz(n), t + Math.random() * 0.03, 3, 0.055 + Math.random() * 0.03); }
    }
  }
  private note(f: number, at: number, dur: number, gain: number) {
    const c = this.ctx!, t = c.currentTime + Math.max(0, at);
    for (const [m, g, d] of [[1, 1, 1], [2, 0.28, 0.55], [3.01, 0.1, 0.3]] as const) {
      const o = c.createOscillator(), a = c.createGain(); o.frequency.value = f * m; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(gain * g, t + 0.012); a.gain.exponentialRampToValueAtTime(0.0004, t + dur * d); o.connect(a).connect(this.bus.music); o.start(t); o.stop(t + dur * d + 0.05);
    }
  }
  pause() { void this.ctx?.suspend(); }

  private play(buf: AudioBuffer | undefined, type: BiquadFilterType, freq: number, q: number, gain: number, dur: number, rate = 1, attack = 0.012) {
    if (!this.ctx || !this.master || !buf) return;
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = buf; s.playbackRate.value = rate * (0.9 + Math.random() * 0.2);
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.bus.sfx);
    s.start(t, type === 'lowpass' ? 0 : Math.random() * 0.1, dur + 0.05);
  }
  private grain() { return this.crunch[Math.floor(Math.random() * this.crunch.length)]; }
  dig(load: number, dur: number) {
    this.play(this.grain(), 'bandpass', 1500, 0.6, 0.5 + load * 0.7, dur + 0.12, 1);
    this.play(this.grain(), 'lowpass', 380, 0.8, 0.5 + load * 0.9, dur + 0.08, 0.6);
  }
  scrape(dur: number) {
    this.play(this.noise, 'bandpass', 2700, 5, 0.3, dur + 0.1, 0.9);
    this.play(this.noise, 'bandpass', 4300, 9, 0.16, dur + 0.05, 1.1);
  }
  toss(load: number) { this.play(this.noise, 'bandpass', 650, 0.8, 0.1 + load * 0.12, 0.26, 1, 0.08); }
  land(load: number) { this.play(this.grain(), 'lowpass', 480, 0.7, 0.25 + load * 0.65, 0.24, 0.55); }
  private tone(freq: number, at: number, dur: number, gain: number, type: OscillatorType = 'sine') {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.bus.sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  coin(n: number) { this.tone(1050 + Math.min(12, n) * 55, 0, 0.12, 0.05, 'triangle'); this.play(this.noise, 'highpass', 3200, 0.5, 0.05, 0.14); }
  buy() { this.tone(520, 0, 0.18, 0.12, 'triangle'); this.tone(780, 0.07, 0.3, 0.12, 'triangle'); }
  deny() { this.tone(180, 0, 0.14, 0.1, 'triangle'); }
  honk() { for (const t of [0, 0.28]) for (const f of [392, 494]) this.tone(f, t, 0.2, 0.05, 'sawtooth'); }
  lamp() { [587, 740, 880, 1175].forEach((f, i) => this.tone(f, i * 0.09, 1.3, 0.07)); this.play(this.noise, 'bandpass', 1800, 1, 0.12, 0.25, 1, 0.02); }
  chime() { [392, 494, 587, 784].forEach((f, i) => this.tone(f, i * 0.13, 1.5, 0.1)); }
  find() { [330, 311, 466].forEach((f, i) => this.tone(f, i * 0.22, 1.8, 0.09)); }
  tie() { this.play(this.noise, 'highpass', 2400, 0.6, 0.16, 0.32, 1.2, 0.05); this.play(this.noise, 'bandpass', 5200, 2, 0.1, 0.18, 1.4); }
  crack(broke: boolean) { this.play(this.noise, 'highpass', 2600, 1.2, broke ? 0.5 : 0.25, broke ? 0.35 : 0.1, 1.3, 0.002); this.play(this.noise, 'bandpass', 900, 3, 0.4, 0.12, 0.8, 0.002); if (broke) [2100, 2700, 3350].forEach((f, i) => this.tone(f, 0.03 + i * 0.05, 0.25, 0.03)); }
  rumble() { this.play(this.noise, 'lowpass', 130, 0.7, 1, 2.2, 0.5, 0.25); this.play(this.grain(), 'lowpass', 600, 0.6, 0.8, 1.8, 0.5, 0.3); }
  motor(load: number) { this.play(this.noise, 'lowpass', 210, 4, 0.34, 0.2, 0.55, 0.04); this.tone(58 + load * 9, 0, 0.17, 0.09, 'sawtooth'); if (load > 0) this.play(this.grain(), 'bandpass', 1100, 0.6, 0.3 * load, 0.2, 1.2, 0.04); }
  roll(v: number) { this.play(this.grain(), 'lowpass', 520, 0.7, 0.3 * v, 0.28, 0.6, 0.05); }
  thud() { this.play(this.noise, 'lowpass', 170, 0.9, 0.9, 0.2); this.land(0.8); }
  clank() { this.tone(610, 0, 0.35, 0.09, 'square'); this.tone(930, 0.01, 0.22, 0.05, 'square'); }
  step(depth: number) { this.play(this.grain(), 'bandpass', depth > 0.05 ? 900 : 420, 0.7, depth > 0.05 ? 0.34 : 0.15, 0.2, 0.75); }
}
