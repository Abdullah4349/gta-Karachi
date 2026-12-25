import { RadioStationId, VehicleSpec } from './types';
import type { VoiceRole } from './npcDialogue';

export const RADIO_STATION_ORDER: RadioStationId[] = ['synthwave', 'qawwali', 'retro_fm', 'lofi', 'off'];
export const RADIO_STATION_LABELS: Record<RadioStationId, string> = {
  off: 'Radio Off',
  synthwave: 'Clifton Synth FM',
  qawwali: 'Bazaar Pulse FM',
  retro_fm: 'Shahrah 80s FM',
  lofi: 'Burns Rd Night',
};

export interface LyriaTrackMeta {
  station: Exclude<RadioStationId, 'off'>;
  url: string;
  mimeType: string;
  interactionId: string;
  prompt: string;
  lyrics: string;
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class KarachiAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;

  // Layered realistic engine nodes
  private engineOsc: OscillatorNode | null = null;
  private engineHarmOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private prevThrottle = false;
  private lastRpmRatio = 0;

  // Ambient beds
  private ambienceGain: GainNode | null = null;
  private seaGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private sandGain: GainNode | null = null;

  // Horn & siren
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;

  // Ambient event timers (birds, crickets, distant horns, thunder)
  private ambientEventTimer = 2.5;
  private isRainingNow = false;
  private isNightNow = false;

  // Radio state + Lyria 4 media element playback
  private radioStation: RadioStationId = 'synthwave';
  private radioActive = false;
  private radioDuck = 1.0;
  private radioStep = 0;
  private radioAccum = 0;
  private radioAudioEl: HTMLAudioElement | null = null;
  private radioMediaSrc: MediaElementAudioSourceNode | null = null;
  private lyriaTracks = new Map<Exclude<RadioStationId, 'off'>, LyriaTrackMeta>();

  // Spoken NPC / Police TTS voice cache & queue
  private ttsBufferCache = new Map<string, AudioBuffer>();
  private currentVoiceSrc: AudioBufferSourceNode | null = null;
  private speakingActive = false;
  private onVoiceError: ((msg: string) => void) | null = null;
  private lastVoiceErrorAt = 0;

  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;
  private lastStepTime = 0;
  private musicVolume = 0.55;
  private sfxVolume = 0.72;
  private voiceVolume = 0.92;

  public setVoiceErrorCallback(cb: ((msg: string) => void) | null): void {
    this.onVoiceError = cb;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.05);
    }
    if (this.radioAudioEl) {
      this.radioAudioEl.muted = muted;
    }
  }

  public setVolumes(music: number, sfx: number, voice: number): void {
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    this.voiceVolume = Math.max(0, Math.min(1, voice));
    if (this.ctx && this.radioGain) {
      this.radioGain.gain.setTargetAtTime(this.musicVolume * this.radioDuck, this.ctx.currentTime, 0.08);
    }
    if (this.ctx && this.voiceGain) {
      this.voiceGain.gain.setTargetAtTime(this.voiceVolume, this.ctx.currentTime, 0.05);
    }
  }

  public getVolumes(): { music: number; sfx: number; voice: number } {
    return { music: this.musicVolume, sfx: this.sfxVolume, voice: this.voiceVolume };
  }

  public getLyriaTrack(station: RadioStationId): LyriaTrackMeta | null {
    if (station === 'off') return null;
    return this.lyriaTracks.get(station) ?? null;
  }

  public getAllLyriaTracks(): LyriaTrackMeta[] {
    return Array.from(this.lyriaTracks.values());
  }

  public registerLyriaTrack(meta: LyriaTrackMeta, autoPlay = true): void {
    const prev = this.lyriaTracks.get(meta.station);
    if (prev && prev.url !== meta.url && prev.url.startsWith('blob:')) {
      URL.revokeObjectURL(prev.url);
    }
    this.lyriaTracks.set(meta.station, meta);
    if (autoPlay && this.radioStation === meta.station) {
      this.syncRadioElement();
    }
  }

  public setSuspended(suspended: boolean): void {
    if (!this.ctx) return;
    if (suspended) {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
      this.radioAudioEl?.pause();
    } else if (this.unlocked && !this.muted && this.ctx.state === 'suspended') {
      void this.ctx.resume();
      this.syncRadioElement();
    }
  }

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.syncRadioElement();
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master bus with gentle limiter/compressor so crashes + radio + voices stay clean
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.16;
      compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.48;
      this.masterGain.connect(compressor);

      // Dedicated Radio bus (ducks when NPCs / Police talk)
      this.radioGain = this.ctx.createGain();
      this.radioGain.gain.value = this.musicVolume;
      this.radioGain.connect(this.masterGain);

      // Dedicated Voice bus (NPC speech & police radio)
      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = this.voiceVolume;
      this.voiceGain.connect(this.masterGain);

      // Shared white noise buffer for ambience, rain, screech, footsteps, crashes
      const sampleRate = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;

      // Multi-layer realistic engine synth + subtle saturation waveshaper + turbo whine
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 360;
      this.engineFilter.Q.value = 1.6;

      const engineShaper = this.ctx.createWaveShaper();
      engineShaper.curve = makeDistortionCurve(18);
      engineShaper.oversample = '2x';

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 60;

      this.engineHarmOsc = this.ctx.createOscillator();
      this.engineHarmOsc.type = 'triangle';
      this.engineHarmOsc.frequency.value = 90;

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'sine';
      this.engineSubOsc.frequency.value = 30;

      const harmGain = this.ctx.createGain();
      harmGain.gain.value = 0.45;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.72;

      this.engineOsc.connect(engineShaper);
      this.engineHarmOsc.connect(harmGain);
      harmGain.connect(engineShaper);
      this.engineSubOsc.connect(subGain);
      subGain.connect(this.engineFilter);
      engineShaper.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();
      this.engineHarmOsc.start();
      this.engineSubOsc.start();

      // Turbo whistle / high-RPM whine
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 1200;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // City ambience (distant warm traffic hum)
      const ambSrc = this.ctx.createBufferSource();
      ambSrc.buffer = buffer;
      ambSrc.loop = true;
      const ambFilter = this.ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 240;
      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = 0.048;
      ambSrc.connect(ambFilter);
      ambFilter.connect(this.ambienceGain);
      this.ambienceGain.connect(this.masterGain);
      ambSrc.start();

      // Rain noise bed (filtered pink-ish hiss)
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = buffer;
      rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1950;
      rainFilter.Q.value = 0.55;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      // Arabian Sea waves
      const seaSrc = this.ctx.createBufferSource();
      seaSrc.buffer = buffer;
      seaSrc.loop = true;
      const seaFilter = this.ctx.createBiquadFilter();
      seaFilter.type = 'lowpass';
      seaFilter.frequency.value = 420;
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
      scrFilter.frequency.value = 1480;
      scrFilter.Q.value = 4.6;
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
      windFilter.frequency.value = 540;
      windFilter.Q.value = 0.45;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      // Sand / offroad gravel hiss
      const sandSrc = this.ctx.createBufferSource();
      sandSrc.buffer = buffer;
      sandSrc.loop = true;
      const sandFilter = this.ctx.createBiquadFilter();
      sandFilter.type = 'bandpass';
      sandFilter.frequency.value = 1040;
      sandFilter.Q.value = 0.85;
      this.sandGain = this.ctx.createGain();
      this.sandGain.gain.value = 0;
      sandSrc.connect(sandFilter);
      sandFilter.connect(this.sandGain);
      this.sandGain.connect(this.masterGain);
      sandSrc.start();

      // Dual-tone Karachi horn
      this.hornGain = this.ctx.createGain();
      this.hornGain.gain.value = 0;
      const hornFilter = this.ctx.createBiquadFilter();
      hornFilter.type = 'bandpass';
      hornFilter.frequency.value = 760;
      hornFilter.Q.value = 1.2;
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

      // Police siren oscillator
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      const sirenFilter = this.ctx.createBiquadFilter();
      sirenFilter.type = 'bandpass';
      sirenFilter.frequency.value = 960;
      sirenFilter.Q.value = 1.7;
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.value = 660;
      this.sirenOsc.connect(sirenFilter);
      sirenFilter.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();

      // Prepare HTMLAudioElement routed through Web Audio radio bus for Lyria 4 tracks
      const el = new Audio();
      el.loop = true;
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.muted = this.muted;
      this.radioAudioEl = el;
      this.radioMediaSrc = this.ctx.createMediaElementSource(el);
      const cabinEq = this.ctx.createBiquadFilter();
      cabinEq.type = 'highshelf';
      cabinEq.frequency.value = 4200;
      cabinEq.gain.value = -2.2;
      this.radioMediaSrc.connect(cabinEq);
      cabinEq.connect(this.radioGain);

      this.unlocked = true;
      this.syncRadioElement();
    } catch {
      // Audio unavailable
    }
  }

  private syncRadioElement(): void {
    const el = this.radioAudioEl;
    if (!el || !this.unlocked) return;
    if (!this.radioActive || this.radioStation === 'off') {
      el.pause();
      return;
    }
    const track = this.lyriaTracks.get(this.radioStation);
    if (!track) {
      el.pause();
      return;
    }
    if (el.src !== track.url) {
      el.src = track.url;
      el.currentTime = 0;
    }
    if (el.paused) {
      void el.play().catch(() => {
        // Autoplay may require user gesture; will retry on next unlock()
      });
    }
  }

  public updateEngine(
    active: boolean,
    speedRatio: number,
    throttle: boolean,
    engineType: VehicleSpec['engineType'] = 'car'
  ): void {
    this.updateEngineRpm(active, speedRatio, throttle, engineType);
  }

  public updateEngineRpm(
    active: boolean,
    rpmRatio: number,
    throttle: boolean,
    engineType: VehicleSpec['engineType'] = 'car'
  ): void {
    if (
      !this.ctx ||
      !this.engineGain ||
      !this.engineOsc ||
      !this.engineHarmOsc ||
      !this.engineSubOsc ||
      !this.engineFilter
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.08);
      this.prevThrottle = false;
      this.lastRpmRatio = 0;
      return;
    }

    const r = Math.max(0, Math.min(1.25, rpmRatio));
    let baseFreq = 46;
    let span = 152;
    let cutoff = 360;
    let vol = 0.11 * this.sfxVolume;
    let harmMult = 1.5;

    if (engineType === 'bike') {
      baseFreq = 72;
      span = 228;
      cutoff = 820;
      vol = 0.095 * this.sfxVolume;
      harmMult = 2.0;
      this.engineOsc.type = 'sawtooth';
    } else if (engineType === 'rickshaw') {
      baseFreq = 60;
      span = 165;
      cutoff = 680;
      vol = 0.092 * this.sfxVolume;
      harmMult = 1.33;
      this.engineOsc.type = 'sawtooth';
    } else if (engineType === 'bus') {
      baseFreq = 32;
      span = 76;
      cutoff = 240;
      vol = 0.145 * this.sfxVolume;
      harmMult = 1.25;
      this.engineOsc.type = 'sawtooth';
    } else if (engineType === 'boat') {
      baseFreq = 42;
      span = 112;
      cutoff = 310;
      vol = 0.125 * this.sfxVolume;
      harmMult = 1.5;
      this.engineOsc.type = 'triangle';
    } else {
      this.engineOsc.type = 'sawtooth';
    }

    // Subtle lift-off exhaust pop / diesel air brake release
    if (this.prevThrottle && !throttle && this.lastRpmRatio > 0.52) {
      if (engineType === 'bus') {
        this.playAirBrakeHiss();
      } else {
        this.playShiftPop(false);
      }
    }
    this.prevThrottle = throttle;
    this.lastRpmRatio = r;

    const targetFreq = baseFreq + r * span;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.038);
    this.engineHarmOsc.frequency.setTargetAtTime(targetFreq * harmMult, now, 0.04);
    this.engineSubOsc.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(cutoff + r * (throttle ? 760 : 420), now, 0.05);
    this.engineGain.gain.setTargetAtTime(throttle ? vol * 1.18 : vol * 0.58, now, 0.048);

    // Turbo spool whine on high RPM cars / buses
    if (this.turboOsc && this.turboGain) {
      const spool = engineType === 'rickshaw' ? 0 : Math.max(0, r - 0.52) * (throttle ? 1.0 : 0.35);
      this.turboOsc.frequency.setTargetAtTime(1100 + r * 2400, now, 0.06);
      this.turboGain.gain.setTargetAtTime(spool * 0.014 * this.sfxVolume, now, 0.08);
    }
  }

  public playAirBrakeHiss(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.085 * this.sfxVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.42);
  }

  public setHorn(active: boolean, engineType: VehicleSpec['engineType'] = 'car'): void {
    if (!this.ctx || !this.hornGain || !this.hornOsc1 || !this.hornOsc2) return;
    const now = this.ctx.currentTime;
    if (engineType === 'bus') {
      this.hornOsc1.frequency.setValueAtTime(196, now);
      this.hornOsc2.frequency.setValueAtTime(247, now);
    } else if (engineType === 'boat') {
      this.hornOsc1.frequency.setValueAtTime(155, now);
      this.hornOsc2.frequency.setValueAtTime(185, now);
    } else if (engineType === 'rickshaw' || engineType === 'bike') {
      this.hornOsc1.frequency.setValueAtTime(523, now);
      this.hornOsc2.frequency.setValueAtTime(659, now);
    } else {
      this.hornOsc1.frequency.setValueAtTime(392, now);
      this.hornOsc2.frequency.setValueAtTime(494, now);
    }
    this.hornGain.gain.setTargetAtTime(active ? 0.13 * this.sfxVolume : 0, now, 0.02);
  }

  public playDistantHorn(pitchScale = 1.0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const bp = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o1.type = 'sawtooth';
    o2.type = 'square';
    o1.frequency.setValueAtTime(370 * pitchScale, now);
    o2.frequency.setValueAtTime(466 * pitchScale, now);
    bp.type = 'bandpass';
    bp.frequency.value = 680;
    bp.Q.value = 1.6;
    const dur = 0.22 + Math.random() * 0.22;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.022 * this.sfxVolume, now + 0.03);
    g.gain.setValueAtTime(0.022 * this.sfxVolume, now + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o1.connect(bp);
    o2.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    o1.start(now);
    o2.start(now);
    o1.stop(now + dur + 0.02);
    o2.stop(now + dur + 0.02);
  }

  public playBirdChirp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chirps = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < chirps; i++) {
      const t = now + i * (0.09 + Math.random() * 0.06);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const base = 2400 + Math.random() * 1400;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.38, t + 0.045);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.085);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.014 * this.sfxVolume, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  public playCricketPulse(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.042;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 4150 + Math.random() * 350;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.008 * this.sfxVolume, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.036);
    }
  }

  public playThunder(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(190, now);
    lp.frequency.exponentialRampToValueAtTime(55, now + 2.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28 * this.sfxVolume, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 2.7);
  }

  public updateWeather(isRaining: boolean, isNight: boolean): void {
    this.isRainingNow = isRaining;
    this.isNightNow = isNight;
    if (!this.ctx || !this.rainGain || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(isRaining ? 0.16 * this.sfxVolume : 0, now, 0.35);
    this.ambienceGain.gain.setTargetAtTime((isNight ? 0.025 : 0.052) * this.sfxVolume, now, 0.35);
  }

  public tickAmbienceEvents(dt: number, inVehicle: boolean): void {
    if (!this.ctx || !this.unlocked || this.muted || this.ctx.state !== 'running') return;
    this.ambientEventTimer -= dt;
    if (this.ambientEventTimer > 0) return;

    if (this.isRainingNow && Math.random() < 0.28) {
      this.playThunder();
      this.ambientEventTimer = 9 + Math.random() * 14;
      return;
    }

    const roll = Math.random();
    if (!inVehicle && !this.isNightNow && !this.isRainingNow && roll < 0.38) {
      this.playBirdChirp();
    } else if (!inVehicle && this.isNightNow && roll < 0.42) {
      this.playCricketPulse();
    } else if (roll < 0.78) {
      this.playDistantHorn(0.75 + Math.random() * 0.55);
    }
    this.ambientEventTimer = 3.2 + Math.random() * 5.2;
  }

  public updateOceanAmbience(distanceToCoastM: number): void {
    if (!this.ctx || !this.seaGain) return;
    const norm = Math.max(0, 1 - Math.max(0, distanceToCoastM) / 160);
    const wavePulse = 0.68 + Math.sin(this.ctx.currentTime * 0.62) * 0.32;
    this.seaGain.gain.setTargetAtTime(norm * norm * 0.17 * wavePulse * this.sfxVolume, this.ctx.currentTime, 0.18);
  }

  public updateTireScreech(intensity: number): void {
    if (!this.ctx || !this.screechGain) return;
    const vol = Math.min(0.12, Math.max(0, intensity) * 0.095) * this.sfxVolume;
    this.screechGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.04);
  }

  public playTireScreech(duration = 0.65): void {
    if (!this.ctx || !this.screechGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.screechGain.gain.setValueAtTime(0.13 * this.sfxVolume, now);
    this.screechGain.gain.setTargetAtTime(0, now + duration * 0.5, duration * 0.4);
  }

  public updateWindAndSurface(speedMs: number, offAsphalt: boolean): void {
    if (!this.ctx) return;
    const absSpd = Math.abs(speedMs);
    if (this.windGain) {
      const windNorm = Math.max(0, Math.min(1, (absSpd - 9) / 30));
      this.windGain.gain.setTargetAtTime(windNorm * 0.085 * this.sfxVolume, this.ctx.currentTime, 0.12);
    }
    if (this.sandGain) {
      const sandVol = offAsphalt && absSpd > 2.0 ? Math.min(0.1, (absSpd / 20) * 0.09) * this.sfxVolume : 0;
      this.sandGain.gain.setTargetAtTime(sandVol, this.ctx.currentTime, 0.08);
    }
  }

  public playShiftPop(boost = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(boost ? 132 : 94, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + (boost ? 0.14 : 0.075));
    gain.gain.setValueAtTime((boost ? 0.1 : 0.048) * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (boost ? 0.16 : 0.09));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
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
      gain.gain.setValueAtTime(0.11 * this.sfxVolume, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.27);
    });
  }

  public playImpact(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(1.4, Math.max(0.15, strength));
    const vol = Math.min(0.48, Math.max(0.08, clamped * 0.36)) * this.sfxVolume;

    // Heavy body thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);

    if (this.noiseBuffer) {
      // Metal crunch layer
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 680 + clamped * 400;
      filter.Q.value = 0.8;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.72, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.2);

      // Subtle glass/debris tinkle on heavy collisions
      if (clamped > 0.65) {
        const glass = this.ctx.createBufferSource();
        glass.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 4600;
        const gg = this.ctx.createGain();
        gg.gain.setValueAtTime(vol * 0.25, now + 0.02);
        gg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        glass.connect(hp);
        hp.connect(gg);
        gg.connect(this.masterGain);
        glass.start(now + 0.02);
        glass.stop(now + 0.26);
      }
    }
  }

  public playFootstep(sprint: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const interval = sprint ? 0.25 : 0.37;
    if (now - this.lastStepTime < interval) return;
    this.lastStepTime = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = (sprint ? 520 : 380) + Math.random() * 120;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime((sprint ? 0.052 : 0.032) * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.075);
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      gain.gain.setValueAtTime(0.14 * this.sfxVolume, now + i * 0.07);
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
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16 * this.sfxVolume, t);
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
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.095);
    gain.gain.setValueAtTime(0.16 * this.sfxVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public updateSiren(active: boolean, closeness: number, dt: number, urgent = false): void {
    if (!this.ctx || !this.sirenGain || !this.sirenOsc) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted || closeness <= 0.02) {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const sweepRate = urgent ? 9.2 : 4.4;
    this.sirenPhase += dt * sweepRate;
    const wail = Math.sin(this.sirenPhase) * 0.5 + 0.5;
    const freq = urgent ? 720 + wail * 440 : 620 + wail * 360;
    this.sirenOsc.frequency.setTargetAtTime(freq, now, urgent ? 0.015 : 0.03);
    this.sirenGain.gain.setTargetAtTime(Math.min(0.095, 0.018 + closeness * 0.078) * this.sfxVolume, now, 0.05);
  }

  public playPoliceRadioChirp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(940, now);
    osc.frequency.setValueAtTime(1420, now + 0.035);
    g.gain.setValueAtTime(0.085 * this.sfxVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2400;
      bp.Q.value = 3.5;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.055 * this.sfxVolume, now + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now + 0.02);
      src.stop(now + 0.13);
    }
  }

  public playPoliceBullhorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.08);
    g.gain.setValueAtTime(0.07 * this.sfxVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  // ===== REAL SPOKEN NPC & POLICE RADIO VOICES (Gemini 3.8 TTS via /api/audio/tts) =====

  public async speakNpcLine(text: string, role: VoiceRole = 'calm', isRadioFilter = false): Promise<void> {
    if (!text.trim() || this.muted) return;
    this.unlock();
    if (!this.ctx || !this.voiceGain) return;

    const key = `${role}:${text.trim()}`;
    let buffer = this.ttsBufferCache.get(key);

    if (!buffer) {
      try {
        const res = await fetch('/api/audio/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: text.trim().slice(0, 260), role }),
        });
        if (!res.ok) {
          let errMsg = `Voice API HTTP ${res.status}`;
          try {
            const j = (await res.json()) as { error?: string };
            if (j.error) errMsg = j.error;
          } catch {
            // ignore
          }
          const nowMs = Date.now();
          if (this.onVoiceError && nowMs - this.lastVoiceErrorAt > 12000) {
            this.lastVoiceErrorAt = nowMs;
            this.onVoiceError(errMsg);
          }
          return;
        }
        const arrayBuf = await res.arrayBuffer();
        buffer = await this.ctx.decodeAudioData(arrayBuf.slice(0));
        if (this.ttsBufferCache.size > 60) {
          const first = this.ttsBufferCache.keys().next().value;
          if (first) this.ttsBufferCache.delete(first);
        }
        this.ttsBufferCache.set(key, buffer);
      } catch (err) {
        const nowMs = Date.now();
        if (this.onVoiceError && nowMs - this.lastVoiceErrorAt > 12000) {
          this.lastVoiceErrorAt = nowMs;
          this.onVoiceError(err instanceof Error ? err.message : 'Unable to reach voice service.');
        }
        return;
      }
    }

    if (!this.ctx || !this.voiceGain || this.muted) return;

    // Stop any previous overlapping voice line cleanly
    try {
      this.currentVoiceSrc?.stop();
    } catch {
      // ignore already ended
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    this.currentVoiceSrc = src;

    if (isRadioFilter) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1480;
      bp.Q.value = 1.35;
      const shaper = this.ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(14);
      src.connect(bp);
      bp.connect(shaper);
      shaper.connect(this.voiceGain);
    } else {
      src.connect(this.voiceGain);
    }

    // Duck car radio smoothly while speaking
    this.speakingActive = true;
    this.radioDuck = 0.28;
    if (this.radioGain) {
      this.radioGain.gain.setTargetAtTime(this.musicVolume * this.radioDuck, this.ctx.currentTime, 0.08);
    }

    src.onended = () => {
      if (this.currentVoiceSrc === src) {
        this.currentVoiceSrc = null;
        this.speakingActive = false;
        this.radioDuck = 1.0;
        if (this.ctx && this.radioGain) {
          this.radioGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.22);
        }
      }
    };
    src.start();
  }

  public isSpeaking(): boolean {
    return this.speakingActive;
  }

  // ===== CAR RADIO (Plays Lyria 4 generated tracks, falls back to procedural groove) =====

  public setRadioStation(station: RadioStationId): void {
    this.radioStation = station;
    this.radioStep = 0;
    this.radioAccum = 0;
    this.syncRadioElement();
  }

  public tickRadio(dt: number, active: boolean): void {
    const changed = this.radioActive !== active;
    this.radioActive = active;
    if (changed) {
      this.syncRadioElement();
    }

    // If a real Lyria 4 track is loaded for the current station, let the HTMLAudioElement play it!
    if (active && this.radioStation !== 'off' && this.lyriaTracks.has(this.radioStation)) {
      if (this.radioAudioEl?.paused && !this.muted && this.unlocked) {
        this.syncRadioElement();
      }
      return;
    }

    if (!active || this.radioStation === 'off' || !this.ctx || !this.radioGain || this.muted || !this.unlocked) return;
    if (this.ctx.state !== 'running') return;

    const bpm =
      this.radioStation === 'synthwave'
        ? 112
        : this.radioStation === 'qawwali'
          ? 126
          : this.radioStation === 'retro_fm'
            ? 120
            : 88;
    const stepDur = 60 / bpm / 2;
    this.radioAccum += dt;
    if (this.radioAccum < stepDur) return;
    this.radioAccum -= stepDur;

    const step = this.radioStep++ % 16;
    const now = this.ctx.currentTime;
    const radioOut = this.radioGain;

    const playTone = (freq: number, dur: number, vol: number, type: OscillatorType, cutoff = 1600) => {
      if (!this.ctx) return;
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
      g.connect(radioOut);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    };

    const playDrum = (isKick: boolean, vol: number) => {
      if (!this.ctx) return;
      if (isKick) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(125, now);
        osc.frequency.exponentialRampToValueAtTime(36, now + 0.12);
        g.gain.setValueAtTime(vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(g);
        g.connect(radioOut);
        osc.start(now);
        osc.stop(now + 0.16);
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
        g.connect(radioOut);
        src.start(now);
        src.stop(now + 0.06);
      }
    };

    if (this.radioStation === 'synthwave') {
      const bass = [110, 110, 87.3, 87.3, 98, 98, 82.4, 82.4];
      const arp = [220, 261.6, 329.6, 392, 174.6, 220, 261.6, 349.2, 196, 246.9, 293.7, 392, 164.8, 196, 246.9, 329.6];
      if (step % 4 === 0) playDrum(true, 0.11);
      if (step % 4 === 2) playDrum(false, 0.036);
      playTone(arp[step], stepDur * 0.9, 0.036, 'sawtooth', 1400);
      if (step % 2 === 0) playTone(bass[(step / 2) % bass.length], stepDur * 1.6, 0.055, 'triangle', 460);
    } else if (this.radioStation === 'qawwali') {
      const dScale = [293.7, 329.6, 349.2, 392, 440, 493.9, 440, 392];
      if (step === 0 || step === 6 || step === 10) playDrum(true, 0.095);
      if (step % 2 === 1) playDrum(false, 0.032);
      if (step % 8 === 0) playTone(146.8, stepDur * 7.2, 0.044, 'triangle', 620);
      playTone(dScale[(step + Math.floor(this.radioStep / 16)) % dScale.length], stepDur * 0.85, 0.032, 'square', 960);
    } else if (this.radioStation === 'retro_fm') {
      const bass = [130.8, 130.8, 146.8, 130.8, 98, 98, 110, 123.5];
      if (step % 2 === 0) playDrum(true, 0.095);
      if (step % 4 === 2) playDrum(false, 0.04);
      playTone(bass[step % bass.length], stepDur * 0.72, 0.048, 'sawtooth', 780);
      if (step === 0 || step === 6 || step === 12) playTone(523.3, stepDur * 1.9, 0.028, 'triangle', 1900);
    } else if (this.radioStation === 'lofi') {
      const chords = [
        [220, 261.6, 329.6],
        [174.6, 220, 261.6],
        [196, 246.9, 293.7],
        [164.8, 196, 246.9],
      ];
      if (step === 0 || step === 8) playDrum(true, 0.068);
      if (step === 4 || step === 12) playDrum(false, 0.024);
      if (step % 4 === 0) {
        const ch = chords[Math.floor(this.radioStep / 16) % chords.length];
        ch.forEach((f) => playTone(f, stepDur * 3.8, 0.024, 'sine', 720));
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
    g.gain.setValueAtTime(0.11 * this.sfxVolume, now);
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
    g.gain.setValueAtTime(0.14 * this.sfxVolume, now);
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
      g.gain.setValueAtTime(0.14 * this.sfxVolume, t);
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
      g.gain.setValueAtTime(0.12 * this.sfxVolume, t);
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
    g.gain.setValueAtTime(0.16 * this.sfxVolume, now);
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
    g.gain.setValueAtTime((isKick ? 0.24 : 0.18) * this.sfxVolume, now);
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
      ng.gain.setValueAtTime(0.11 * this.sfxVolume, now);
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
    g.gain.setValueAtTime(0.06 * this.sfxVolume, now);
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
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    og.gain.setValueAtTime(0.32 * this.sfxVolume, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);

    if (this.noiseBuffer) {
      // Sharp muzzle crack
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(3800, now);
      bp.frequency.exponentialRampToValueAtTime(340, now + 0.25);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.36 * this.sfxVolume, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.28);

      // Street canyon slapback echo
      const echo = this.ctx.createBufferSource();
      echo.buffer = this.noiseBuffer;
      const elp = this.ctx.createBiquadFilter();
      elp.type = 'lowpass';
      elp.frequency.value = 950;
      const eg = this.ctx.createGain();
      eg.gain.setValueAtTime(0.001, now + 0.12);
      eg.gain.linearRampToValueAtTime(0.08 * this.sfxVolume, now + 0.15);
      eg.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      echo.connect(elp);
      elp.connect(eg);
      eg.connect(this.masterGain);
      echo.start(now + 0.12);
      echo.stop(now + 0.58);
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
      g.gain.setValueAtTime(0.06 * this.sfxVolume, t);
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
    g.gain.setValueAtTime(0.055 * this.sfxVolume, now);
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
    g.gain.setValueAtTime(0.075 * this.sfxVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public dispose(): void {
    try {
      this.currentVoiceSrc?.stop();
    } catch {
      // ignore
    }
    this.radioAudioEl?.pause();
    for (const track of this.lyriaTracks.values()) {
      if (track.url.startsWith('blob:')) URL.revokeObjectURL(track.url);
    }
    this.lyriaTracks.clear();
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
