import { RadioStationId, VehicleSpec } from './types';

export const RADIO_STATION_ORDER: RadioStationId[] = ['synthwave', 'qawwali', 'retro_fm', 'lofi', 'off'];
export const RADIO_STATION_LABELS: Record<RadioStationId, string> = {
  off: 'Radio Off',
  synthwave: 'Clifton Synth FM',
  qawwali: 'Bazaar Pulse FM',
  retro_fm: 'Shahrah 80s FM',
  lofi: 'Burns Rd Night',
};

export class KarachiAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private ambienceGain: GainNode | null = null;
  private seaGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private sandGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;
  private radioStation: RadioStationId = 'synthwave';
  private radioStep = 0;
  private radioAccum = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;
  private lastStepTime = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.05);
    }
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Shared white noise buffer for ambience, rain, screech, footsteps
      const sampleRate = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;

      // Engine synth loop
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 340;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;
      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 30;

      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();
      this.engineSubOsc.start();

      // City ambience (distant warm hum)
      const ambSrc = this.ctx.createBufferSource();
      ambSrc.buffer = buffer;
      ambSrc.loop = true;
      const ambFilter = this.ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 260;
      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = 0.04;
      ambSrc.connect(ambFilter);
      ambFilter.connect(this.ambienceGain);
      this.ambienceGain.connect(this.masterGain);
      ambSrc.start();

      // Rain noise bed
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = buffer;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1800;
      rainFilter.Q.value = 0.7;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      // Arabian Sea waves (attenuated by distance to Clifton/Sea View coastline)
      const seaSrc = this.ctx.createBufferSource();
      seaSrc.buffer = buffer;
      seaSrc.loop = true;
      const seaFilter = this.ctx.createBiquadFilter();
      seaFilter.type = 'lowpass';
      seaFilter.frequency.value = 380;
      this.seaGain = this.ctx.createGain();
      this.seaGain.gain.value = 0;
      seaSrc.connect(seaFilter);
      seaFilter.connect(this.seaGain);
      this.seaGain.connect(this.masterGain);
      seaSrc.start();

      // Tire screech / drift noise
      const scrSrc = this.ctx.createBufferSource();
      scrSrc.buffer = buffer;
      scrSrc.loop = true;
      const scrFilter = this.ctx.createBiquadFilter();
      scrFilter.type = 'bandpass';
      scrFilter.frequency.value = 1420;
      scrFilter.Q.value = 4.2;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      scrSrc.connect(scrFilter);
      scrFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      scrSrc.start();

      // Speed wind rush bed
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = buffer;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 520;
      windFilter.Q.value = 0.5;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      // Sand / offroad tire hiss
      const sandSrc = this.ctx.createBufferSource();
      sandSrc.buffer = buffer;
      sandSrc.loop = true;
      const sandFilter = this.ctx.createBiquadFilter();
      sandFilter.type = 'bandpass';
      sandFilter.frequency.value = 980;
      sandFilter.Q.value = 0.9;
      this.sandGain = this.ctx.createGain();
      this.sandGain.gain.value = 0;
      sandSrc.connect(sandFilter);
      sandFilter.connect(this.sandGain);
      this.sandGain.connect(this.masterGain);
      sandSrc.start();

      // Horn oscillators (dual-tone Karachi horn)
      this.hornGain = this.ctx.createGain();
      this.hornGain.gain.value = 0;
      const hornFilter = this.ctx.createBiquadFilter();
      hornFilter.type = 'bandpass';
      hornFilter.frequency.value = 720;
      hornFilter.Q.value = 1.4;
      this.hornOsc1 = this.ctx.createOscillator();
      this.hornOsc2 = this.ctx.createOscillator();
      this.hornOsc1.type = 'sawtooth';
      this.hornOsc2.type = 'square';
      this.hornOsc1.frequency.value = 392;
      this.hornOsc2.frequency.value = 494;
      this.hornOsc1.connect(hornFilter);
      this.hornOsc2.connect(hornFilter);
      hornFilter.connect(this.hornGain);
      this.hornGain.connect(this.masterGain);
      this.hornOsc1.start();
      this.hornOsc2.start();

      // Police siren oscillator (frequency swept during active pursuit)
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      const sirenFilter = this.ctx.createBiquadFilter();
      sirenFilter.type = 'bandpass';
      sirenFilter.frequency.value = 920;
      sirenFilter.Q.value = 1.6;
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.value = 660;
      this.sirenOsc.connect(sirenFilter);
      sirenFilter.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();

      this.unlocked = true;
    } catch {
      // Audio unavailable
    }
  }

  public updateEngine(
    active: boolean,
    speedRatio: number,
    throttle: boolean,
    engineType: VehicleSpec['engineType'] = 'car'
  ): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.engineFilter) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const clamped = Math.max(0, Math.min(1.25, speedRatio));
    let baseFreq = 58;
    let span = 125;
    let cutoff = 420;
    let vol = 0.095;
    if (engineType === 'bike') {
      baseFreq = 86;
      span = 190;
      cutoff = 720;
      vol = 0.085;
      this.engineOsc.type = 'square';
    } else if (engineType === 'rickshaw') {
      baseFreq = 74;
      span = 145;
      cutoff = 620;
      vol = 0.08;
      this.engineOsc.type = 'sawtooth';
    } else if (engineType === 'bus') {
      baseFreq = 38;
      span = 70;
      cutoff = 260;
      vol = 0.13;
      this.engineOsc.type = 'sawtooth';
    } else {
      this.engineOsc.type = 'sawtooth';
    }

    const gearCycle = (clamped * 3.1) % 1;
    const rpm = throttle ? clamped * 0.65 + gearCycle * 0.35 + 0.18 : clamped * 0.72 + 0.08;
    const targetFreq = baseFreq + rpm * span;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.05);
    this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(cutoff + rpm * 480, now, 0.06);
    this.engineGain.gain.setTargetAtTime(throttle ? vol * 1.15 : vol * 0.65, now, 0.06);
  }

  public setHorn(active: boolean, engineType: VehicleSpec['engineType'] = 'car'): void {
    if (!this.ctx || !this.hornGain || !this.hornOsc1 || !this.hornOsc2) return;
    const now = this.ctx.currentTime;
    if (engineType === 'bus') {
      this.hornOsc1.frequency.setValueAtTime(220, now);
      this.hornOsc2.frequency.setValueAtTime(277, now);
    } else if (engineType === 'rickshaw' || engineType === 'bike') {
      this.hornOsc1.frequency.setValueAtTime(520, now);
      this.hornOsc2.frequency.setValueAtTime(659, now);
    } else {
      this.hornOsc1.frequency.setValueAtTime(392, now);
      this.hornOsc2.frequency.setValueAtTime(494, now);
    }
    this.hornGain.gain.setTargetAtTime(active ? 0.12 : 0, now, 0.02);
  }

  public updateWeather(isRaining: boolean, isNight: boolean): void {
    if (!this.ctx || !this.rainGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(isRaining ? 0.14 : 0, now, 0.35);
    this.ambienceGain.gain.setTargetAtTime(isNight ? 0.022 : 0.045, now, 0.35);
  }

  public updateOceanAmbience(distanceToCoastM: number): void {
    if (!this.ctx || !this.seaGain) return;
    const norm = Math.max(0, 1 - Math.max(0, distanceToCoastM) / 140);
    const wavePulse = 0.72 + Math.sin(this.ctx.currentTime * 0.65) * 0.28;
    this.seaGain.gain.setTargetAtTime(norm * norm * 0.14 * wavePulse, this.ctx.currentTime, 0.18);
  }

  public updateTireScreech(intensity: number): void {
    if (!this.ctx || !this.screechGain) return;
    const vol = Math.min(0.11, Math.max(0, intensity) * 0.09);
    this.screechGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.04);
  }

  public updateWindAndSurface(speedMs: number, offAsphalt: boolean): void {
    if (!this.ctx) return;
    const absSpd = Math.abs(speedMs);
    if (this.windGain) {
      const windNorm = Math.max(0, Math.min(1, (absSpd - 10) / 30));
      this.windGain.gain.setTargetAtTime(windNorm * 0.075, this.ctx.currentTime, 0.12);
    }
    if (this.sandGain) {
      const sandVol = offAsphalt && absSpd > 2.0 ? Math.min(0.09, (absSpd / 22) * 0.08) : 0;
      this.sandGain.gain.setTargetAtTime(sandVol, this.ctx.currentTime, 0.08);
    }
  }

  public playShiftPop(boost = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(boost ? 120 : 88, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (boost ? 0.12 : 0.07));
    gain.gain.setValueAtTime(boost ? 0.09 : 0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (boost ? 0.14 : 0.08));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playRepairChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.27);
    });
  }

  public updateEngineRpm(
    active: boolean,
    rpmRatio: number,
    throttle: boolean,
    engineType: VehicleSpec['engineType'] = 'car'
  ): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.engineFilter) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const r = Math.max(0, Math.min(1.15, rpmRatio));
    let baseFreq = 52;
    let span = 165;
    let cutoff = 380;
    let vol = 0.095;
    if (engineType === 'bike') {
      baseFreq = 78;
      span = 225;
      cutoff = 720;
      vol = 0.085;
      this.engineOsc.type = 'square';
    } else if (engineType === 'rickshaw') {
      baseFreq = 66;
      span = 170;
      cutoff = 620;
      vol = 0.082;
      this.engineOsc.type = 'sawtooth';
    } else if (engineType === 'bus') {
      baseFreq = 36;
      span = 88;
      cutoff = 260;
      vol = 0.13;
      this.engineOsc.type = 'sawtooth';
    } else {
      this.engineOsc.type = 'sawtooth';
    }
    const targetFreq = baseFreq + r * span;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.04);
    this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(cutoff + r * 620, now, 0.05);
    this.engineGain.gain.setTargetAtTime(throttle ? vol * 1.18 : vol * 0.62, now, 0.05);
  }

  public playImpact(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const vol = Math.min(0.45, Math.max(0.08, strength * 0.35));

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 650;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.65, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.14);
    }
  }

  public playFootstep(sprint: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const interval = sprint ? 0.26 : 0.38;
    if (now - this.lastStepTime < interval) return;
    this.lastStepTime = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprint ? 480 : 360;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(sprint ? 0.045 : 0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.07);
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 880];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(0.14, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.24);
    });
  }

  public playMissionComplete(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playDoorToggle(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public updateSiren(active: boolean, closeness: number, dt: number): void {
    if (!this.ctx || !this.sirenGain || !this.sirenOsc) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted || closeness <= 0.02) {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    this.sirenPhase += dt * 4.4;
    const wail = Math.sin(this.sirenPhase) * 0.5 + 0.5;
    const freq = 620 + wail * 360;
    this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.03);
    this.sirenGain.gain.setTargetAtTime(Math.min(0.085, 0.015 + closeness * 0.068), now, 0.06);
  }

  public setRadioStation(station: RadioStationId): void {
    this.radioStation = station;
    this.radioStep = 0;
    this.radioAccum = 0;
  }

  public tickRadio(dt: number, active: boolean): void {
    if (!active || this.radioStation === 'off' || !this.ctx || !this.masterGain || this.muted || !this.unlocked) return;
    if (this.ctx.state !== 'running') return;
    const bpm =
      this.radioStation === 'synthwave'
        ? 112
        : this.radioStation === 'qawwali'
          ? 126
          : this.radioStation === 'retro_fm'
            ? 120
            : 88;
    const stepDur = 60 / bpm / 2; // 8th-note groove
    this.radioAccum += dt;
    if (this.radioAccum < stepDur) return;
    this.radioAccum -= stepDur;

    const step = this.radioStep++ % 16;
    const now = this.ctx.currentTime;

    const playTone = (freq: number, dur: number, vol: number, type: OscillatorType, cutoff = 1600) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    };

    const playDrum = (isKick: boolean, vol: number) => {
      if (!this.ctx || !this.masterGain) return;
      if (isKick) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(125, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.12);
        g.gain.setValueAtTime(vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 3400;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        src.connect(hp);
        hp.connect(g);
        g.connect(this.masterGain);
        src.start(now);
        src.stop(now + 0.06);
      }
    };

    if (this.radioStation === 'synthwave') {
      // Clifton Vice City-inspired sunset synthwave arpeggio + sub bass
      const bass = [110, 110, 87.3, 87.3, 98, 98, 82.4, 82.4];
      const arp = [220, 261.6, 329.6, 392, 174.6, 220, 261.6, 349.2, 196, 246.9, 293.7, 392, 164.8, 196, 246.9, 329.6];
      if (step % 4 === 0) playDrum(true, 0.085);
      if (step % 4 === 2) playDrum(false, 0.025);
      playTone(arp[step], stepDur * 0.9, 0.026, 'sawtooth', 1200);
      if (step % 2 === 0) playTone(bass[(step / 2) % bass.length], stepDur * 1.6, 0.04, 'triangle', 420);
    } else if (this.radioStation === 'qawwali') {
      // D-Dorian tabla-inspired upbeat Karachi pulse
      const dScale = [293.7, 329.6, 349.2, 392, 440, 493.9, 440, 392];
      if (step === 0 || step === 6 || step === 10) playDrum(true, 0.075);
      if (step % 2 === 1) playDrum(false, 0.022);
      if (step % 8 === 0) playTone(146.8, stepDur * 7.2, 0.032, 'triangle', 580);
      playTone(dScale[(step + Math.floor(this.radioStep / 16)) % dScale.length], stepDur * 0.85, 0.024, 'square', 900);
    } else if (this.radioStation === 'retro_fm') {
      // Punchy Shahrah 80s electro groove
      const bass = [130.8, 130.8, 146.8, 130.8, 98, 98, 110, 123.5];
      if (step % 2 === 0) playDrum(true, 0.075);
      if (step % 4 === 2) playDrum(false, 0.03);
      playTone(bass[step % bass.length], stepDur * 0.72, 0.036, 'sawtooth', 720);
      if (step === 0 || step === 6 || step === 12) playTone(523.3, stepDur * 1.9, 0.02, 'triangle', 1800);
    } else if (this.radioStation === 'lofi') {
      // Calm Burns Road night keys
      const chords = [
        [220, 261.6, 329.6],
        [174.6, 220, 261.6],
        [196, 246.9, 293.7],
        [164.8, 196, 246.9],
      ];
      if (step === 0 || step === 8) playDrum(true, 0.05);
      if (step === 4 || step === 12) playDrum(false, 0.015);
      if (step % 4 === 0) {
        const ch = chords[Math.floor(this.radioStep / 16) % chords.length];
        ch.forEach((f) => playTone(f, stepDur * 3.8, 0.016, 'sine', 680));
      }
    }
  }

  public playRadarFlash(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.setValueAtTime(1960, now + 0.07);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playSprayPaint(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.48);
  }

  public playStuntLand(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [392, 523.25, 659.25, 783.99].forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  public playFareChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [659.25, 987.77].forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playWastedOrBusted(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.9);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 360;
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  public playPunch(isKick = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isKick ? 135 : 175, now);
    osc.frequency.exponentialRampToValueAtTime(isKick ? 38 : 52, now + (isKick ? 0.14 : 0.095));
    g.gain.setValueAtTime(isKick ? 0.24 : 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isKick ? 0.15 : 0.11));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isKick ? 520 : 880;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.11, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.08);
    }
  }

  public playWhoosh(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(980, now + 0.08);
    bp.Q.value = 1.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.11);
  }

  public playGunshot(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.13);
    og.gain.setValueAtTime(0.28, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(3200, now);
      bp.frequency.exponentialRampToValueAtTime(380, now + 0.22);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.32, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.25);
    }
  }

  public playReload(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [0, 0.34, 0.62].forEach((offset, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      const t = now + offset;
      osc.frequency.setValueAtTime(i === 2 ? 780 : i === 1 ? 520 : 380, t);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.045);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.06);
    });
  }

  public playDryFire(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.03);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playHitConfirm(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.045);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
