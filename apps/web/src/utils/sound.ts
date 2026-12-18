class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private beep(freq: number, dur: number, type: OscillatorType = 'triangle', gainVal = 0.08) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  click() {
    this.beep(520, 0.05, 'triangle', 0.05);
  }

  shot() {
    this.beep(180, 0.09, 'sawtooth', 0.09);
  }

  shield() {
    this.beep(390, 0.1, 'sine', 0.07);
  }

  merge() {
    this.beep(523, 0.1, 'triangle', 0.08);
    setTimeout(() => this.beep(659, 0.12, 'triangle', 0.08), 80);
    setTimeout(() => this.beep(784, 0.18, 'triangle', 0.09), 160);
  }

  victory() {
    this.beep(440, 0.12, 'triangle', 0.08);
    setTimeout(() => this.beep(554, 0.12, 'triangle', 0.08), 110);
    setTimeout(() => this.beep(659, 0.22, 'triangle', 0.09), 220);
  }
}

export const sfx = new SoundEngine();
