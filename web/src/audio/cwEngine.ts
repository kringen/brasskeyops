import { MORSE_TABLE } from './morseTable';

export type RadioProfile = 'clean' | 'tube_1940s' | 'b2_suitcase';

export interface CWPlaybackOptions {
  text: string;
  characterWpm: number;
  effectiveWpm: number;
  pitchHz?: number;
  qrn?: number;
  qsb?: number;
  qrm?: number;
  radioProfile?: RadioProfile;
  shortwaveStatic?: number;
  crackle?: number;
  hum?: number;
  tuningSweep?: boolean;
  volume?: number;
  onCharStart?: (index: number, char: string) => void;
  onComplete?: () => void;
}

export interface CWTimings {
  dit: number;
  dah: number;
  intraGap: number;
  charGap: number;
  wordGap: number;
}

/**
 * Computes PARIS standard element durations and Farnsworth spacing (in seconds).
 */
export function computeCWTimings(characterWpm: number, effectiveWpm: number): CWTimings {
  const charSpeed = Math.max(5, characterWpm);
  const effSpeed = Math.max(3, Math.min(effectiveWpm, charSpeed));

  const dit = 1.2 / charSpeed;
  const dah = 3 * dit;
  const intraGap = dit;

  if (effSpeed >= charSpeed) {
    return {
      dit,
      dah,
      intraGap,
      charGap: 3 * dit,
      wordGap: 7 * dit,
    };
  }

  // PARIS word = 50 dit units: 31 element+intra units, 19 inter-char+word units
  const totalWordSec = 60 / effSpeed;
  const elementsSec = 31 * dit;
  const gapsSec = Math.max(19 * dit, totalWordSec - elementsSec);

  return {
    dit,
    dah,
    intraGap,
    charGap: (3 / 19) * gapsSec,
    wordGap: (7 / 19) * gapsSec,
  };
}

export class CWEngine {
  private ctx: AudioContext | null = null;
  private sidetoneOsc: OscillatorNode | null = null;
  private sidetoneGain: GainNode | null = null;
  private activePlaybackTimers: number[] = [];
  private activeNodes: AudioNode[] = [];
  private isPlaying = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public startSidetone(pitchHz = 680, volume = 0.25): void {
    const ctx = this.ensureContext();
    if (this.sidetoneOsc && this.sidetoneGain) {
      const now = ctx.currentTime;
      this.sidetoneOsc.frequency.setValueAtTime(pitchHz, now);
      this.sidetoneGain.gain.cancelScheduledValues(now);
      this.sidetoneGain.gain.setValueAtTime(this.sidetoneGain.gain.value, now);
      this.sidetoneGain.gain.linearRampToValueAtTime(volume, now + 0.005);
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = pitchHz;
    gain.gain.value = 0;

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();

    const now = ctx.currentTime;
    gain.gain.linearRampToValueAtTime(volume, now + 0.005);

    this.sidetoneOsc = osc;
    this.sidetoneGain = gain;
  }

  public stopSidetone(): void {
    if (!this.ctx || !this.sidetoneGain) return;
    const now = this.ctx.currentTime;
    this.sidetoneGain.gain.cancelScheduledValues(now);
    this.sidetoneGain.gain.setValueAtTime(this.sidetoneGain.gain.value, now);
    this.sidetoneGain.gain.linearRampToValueAtTime(0, now + 0.005);
  }

  public stopPlayback(): void {
    this.isPlaying = false;
    for (const id of this.activePlaybackTimers) {
      window.clearTimeout(id);
    }
    this.activePlaybackTimers = [];

    for (const node of this.activeNodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
  }

  public play(opts: CWPlaybackOptions): number {
    this.stopPlayback();
    const ctx = this.ensureContext();
    const pitchHz = opts.pitchHz ?? 680;
    const volume = opts.volume ?? 0.25;
    const timings = computeCWTimings(opts.characterWpm, opts.effectiveWpm);

    this.isPlaying = true;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 1;

    const profile: RadioProfile = opts.radioProfile ?? 'clean';
    if (profile === 'tube_1940s' || profile === 'b2_suitcase') {
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      const drive = profile === 'b2_suitcase' ? 2.4 : 1.6;
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 255 - 1;
        curve[i] = Math.tanh(x * drive) / Math.tanh(drive);
      }
      shaper.curve = curve;

      const ifFilter = ctx.createBiquadFilter();
      ifFilter.type = 'bandpass';
      ifFilter.frequency.value = profile === 'b2_suitcase' ? 880 : 1050;
      ifFilter.Q.value = profile === 'b2_suitcase' ? 1.15 : 0.75;

      const makeupGain = ctx.createGain();
      makeupGain.gain.value = profile === 'b2_suitcase' ? 1.35 : 1.15;

      masterGain.connect(shaper);
      shaper.connect(ifFilter);
      ifFilter.connect(makeupGain);
      makeupGain.connect(ctx.destination);
      this.activeNodes.push(masterGain, shaper, ifFilter, makeupGain);
    } else {
      masterGain.connect(ctx.destination);
      this.activeNodes.push(masterGain);
    }

    // Signal oscillator + envelope gain
    const cwOsc = ctx.createOscillator();
    cwOsc.type = 'sine';
    cwOsc.frequency.value = pitchHz;

    const cwEnv = ctx.createGain();
    cwEnv.gain.value = 0;

    // QSB fading LFO layer
    const qsbGain = ctx.createGain();
    const qsbDepth = Math.max(0, Math.min(1, opts.qsb ?? 0));
    qsbGain.gain.value = 1 - qsbDepth * 0.35;

    if (qsbDepth > 0) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.22;
      lfoGain.gain.value = qsbDepth * 0.35;
      lfo.connect(lfoGain);
      lfoGain.connect(qsbGain.gain);
      lfo.start();
      this.activeNodes.push(lfo, lfoGain);
    }

    cwOsc.connect(cwEnv);
    cwEnv.connect(qsbGain);
    qsbGain.connect(masterGain);
    cwOsc.start();
    this.activeNodes.push(cwOsc, cwEnv, qsbGain);

    // Schedule CW characters
    const ramp = 0.005;
    const sweepLead = opts.tuningSweep ? 0.45 : 0.12;
    let t = ctx.currentTime + sweepLead;
    const startTime = t;

    if (opts.tuningSweep) {
      const sweepOsc = ctx.createOscillator();
      const sweepGain = ctx.createGain();
      sweepOsc.type = 'sine';
      const now = ctx.currentTime;
      sweepOsc.frequency.setValueAtTime(pitchHz + 1350, now);
      sweepOsc.frequency.exponentialRampToValueAtTime(Math.max(200, pitchHz - 90), now + 0.24);
      sweepOsc.frequency.exponentialRampToValueAtTime(pitchHz, now + 0.36);

      sweepGain.gain.setValueAtTime(0, now);
      sweepGain.gain.linearRampToValueAtTime(volume * 0.45, now + 0.04);
      sweepGain.gain.linearRampToValueAtTime(0, now + 0.38);

      sweepOsc.connect(sweepGain);
      sweepGain.connect(masterGain);
      sweepOsc.start(now);
      sweepOsc.stop(now + 0.4);
      this.activeNodes.push(sweepOsc, sweepGain);
    }

    const chars = opts.text.toUpperCase().split('');
    chars.forEach((ch, idx) => {
      if (ch === ' ') {
        t += timings.wordGap - timings.charGap;
        return;
      }
      const code = MORSE_TABLE[ch];
      if (!code) return;

      const charOffsetMs = Math.max(0, (t - ctx.currentTime) * 1000);
      const timerId = window.setTimeout(() => {
        if (this.isPlaying) {
          opts.onCharStart?.(idx, ch);
        }
      }, charOffsetMs);
      this.activePlaybackTimers.push(timerId);

      for (let i = 0; i < code.length; i++) {
        const dur = code[i] === '.' ? timings.dit : timings.dah;
        cwEnv.gain.setValueAtTime(0, t);
        cwEnv.gain.linearRampToValueAtTime(volume, t + ramp);
        cwEnv.gain.setValueAtTime(volume, t + Math.max(ramp, dur - ramp));
        cwEnv.gain.linearRampToValueAtTime(0, t + dur);
        t += dur;
        if (i < code.length - 1) {
          t += timings.intraGap;
        }
      }
      t += timings.charGap;
    });

    const totalDurationSec = t - startTime + 0.25;

    // QRN atmospheric static layer
    const qrnLevel = Math.max(0, Math.min(1, opts.qrn ?? 0));
    if (qrnLevel > 0) {
      const sampleRate = ctx.sampleRate;
      const bufferLength = Math.floor(sampleRate * (totalDurationSec + 0.5));
      const buffer = ctx.createBuffer(1, bufferLength, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferLength; i++) {
        data[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.random());
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = pitchHz;
      filter.Q.value = 1.6;

      const noiseGain = ctx.createGain();
      noiseGain.gain.value = qrnLevel * 0.16;

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(masterGain);
      noise.start(ctx.currentTime);
      noise.stop(ctx.currentTime + totalDurationSec + 0.3);
      this.activeNodes.push(noise, filter, noiseGain);
    }

    // 1940s Shortwave Ionospheric Hiss (pinkish noise + slow propagation sweep)
    const swStatic = Math.max(0, Math.min(1, opts.shortwaveStatic ?? 0));
    if (swStatic > 0) {
      const sampleRate = ctx.sampleRate;
      const bufferLength = Math.floor(sampleRate * (totalDurationSec + 0.6));
      const buffer = ctx.createBuffer(1, bufferLength, sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferLength; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.15;
      }
      const swSource = ctx.createBufferSource();
      swSource.buffer = buffer;

      const swFilter = ctx.createBiquadFilter();
      swFilter.type = 'bandpass';
      swFilter.frequency.value = 950;
      swFilter.Q.value = 0.8;

      const swLfo = ctx.createOscillator();
      const swLfoGain = ctx.createGain();
      swLfo.type = 'sine';
      swLfo.frequency.value = 0.14;
      swLfoGain.gain.value = 340;
      swLfo.connect(swLfoGain);
      swLfoGain.connect(swFilter.frequency);
      swLfo.start();

      const swGain = ctx.createGain();
      swGain.gain.value = swStatic * 0.32;

      swSource.connect(swFilter);
      swFilter.connect(swGain);
      swGain.connect(masterGain);
      swSource.start(ctx.currentTime);
      swSource.stop(ctx.currentTime + totalDurationSec + 0.45);
      this.activeNodes.push(swSource, swFilter, swLfo, swLfoGain, swGain);
    }

    // Ionospheric lightning crackle / static crashes
    const crackleLevel = Math.max(0, Math.min(1, opts.crackle ?? 0));
    if (crackleLevel > 0) {
      const sampleRate = ctx.sampleRate;
      const bufferLength = Math.floor(sampleRate * (totalDurationSec + 0.6));
      const buffer = ctx.createBuffer(1, bufferLength, sampleRate);
      const data = buffer.getChannelData(0);
      const prob = 0.0005 + crackleLevel * 0.0022;
      let decay = 0;
      for (let i = 0; i < bufferLength; i++) {
        if (Math.random() < prob) {
          decay = (Math.random() * 2 - 1) * (0.45 + 0.55 * Math.random());
        } else {
          decay *= 0.965;
        }
        data[i] = decay;
      }
      const crackleSource = ctx.createBufferSource();
      crackleSource.buffer = buffer;

      const crackleFilter = ctx.createBiquadFilter();
      crackleFilter.type = 'highpass';
      crackleFilter.frequency.value = 600;

      const crackleGain = ctx.createGain();
      crackleGain.gain.value = crackleLevel * 0.35;

      crackleSource.connect(crackleFilter);
      crackleFilter.connect(crackleGain);
      crackleGain.connect(masterGain);
      crackleSource.start(ctx.currentTime);
      crackleSource.stop(ctx.currentTime + totalDurationSec + 0.45);
      this.activeNodes.push(crackleSource, crackleFilter, crackleGain);
    }

    // Tube power-supply mains hum (60Hz + 120Hz)
    const humLevel = Math.max(0, Math.min(1, opts.hum ?? 0));
    if (humLevel > 0) {
      const hum60 = ctx.createOscillator();
      const hum120 = ctx.createOscillator();
      const humGain = ctx.createGain();
      hum60.type = 'sine';
      hum60.frequency.value = 60;
      hum120.type = 'sine';
      hum120.frequency.value = 120;
      humGain.gain.value = humLevel * 0.045;

      hum60.connect(humGain);
      hum120.connect(humGain);
      humGain.connect(ctx.destination);
      hum60.start(ctx.currentTime);
      hum120.start(ctx.currentTime);
      hum60.stop(ctx.currentTime + totalDurationSec + 0.4);
      hum120.stop(ctx.currentTime + totalDurationSec + 0.4);
      this.activeNodes.push(hum60, hum120, humGain);
    }

    // QRM off-pitch CW interference layer
    const qrmLevel = Math.max(0, Math.min(1, opts.qrm ?? 0));
    if (qrmLevel > 0) {
      const qrmOsc = ctx.createOscillator();
      qrmOsc.type = 'sine';
      qrmOsc.frequency.value = pitchHz + 145;
      const qrmEnv = ctx.createGain();
      qrmEnv.gain.value = 0;
      qrmOsc.connect(qrmEnv);
      qrmEnv.connect(masterGain);
      qrmOsc.start();
      this.activeNodes.push(qrmOsc, qrmEnv);

      let qt = startTime + 0.4;
      const qrmPattern = ['.', '-', '.', '.', '-', '-'];
      let pIdx = 0;
      while (qt < t - 0.2) {
        const dur = qrmPattern[pIdx % qrmPattern.length] === '.' ? 0.055 : 0.165;
        const amp = qrmLevel * 0.12;
        qrmEnv.gain.setValueAtTime(0, qt);
        qrmEnv.gain.linearRampToValueAtTime(amp, qt + 0.005);
        qrmEnv.gain.setValueAtTime(amp, qt + dur - 0.005);
        qrmEnv.gain.linearRampToValueAtTime(0, qt + dur);
        qt += dur + (pIdx % 3 === 2 ? 0.28 : 0.07);
        pIdx++;
      }
    }

    const doneTimer = window.setTimeout(() => {
      if (this.isPlaying) {
        this.stopPlayback();
        opts.onComplete?.();
      }
    }, Math.max(0, (t - ctx.currentTime + 0.15) * 1000));
    this.activePlaybackTimers.push(doneTimer);

    return totalDurationSec;
  }
}

export const cwEngine = new CWEngine();
