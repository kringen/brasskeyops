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
  tubeWarmup?: boolean;
  chirp?: number;
  fistJitter?: number;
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
    const warmupLead = opts.tubeWarmup ? 1.15 : 0;
    const sweepLead = opts.tuningSweep ? 1.45 : 0.12;
    let t = ctx.currentTime + warmupLead + sweepLead;
    const startTime = t;

    const chirpLevel = Math.max(0, Math.min(1, opts.chirp ?? 0));
    const fistLevel = Math.max(0, Math.min(1, opts.fistJitter ?? 0));

    // Mechanical toggle switch + vacuum-tube filament/B+ warmup before tuning
    if (opts.tubeWarmup) {
      const now = ctx.currentTime;
      // Switch click transient
      const clickLen = Math.floor(ctx.sampleRate * 0.045);
      const clickBuf = ctx.createBuffer(1, clickLen, ctx.sampleRate);
      const clickData = clickBuf.getChannelData(0);
      for (let i = 0; i < clickLen; i++) {
        clickData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.006));
      }
      const clickSrc = ctx.createBufferSource();
      clickSrc.buffer = clickBuf;
      const clickFilter = ctx.createBiquadFilter();
      clickFilter.type = 'bandpass';
      clickFilter.frequency.value = 1800;
      clickFilter.Q.value = 1.2;
      const clickGain = ctx.createGain();
      clickGain.gain.value = 0.45;
      clickSrc.connect(clickFilter);
      clickFilter.connect(clickGain);
      clickGain.connect(ctx.destination);
      clickSrc.start(now);

      // Low mechanical thump + rising tube filament hum
      const thumpOsc = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thumpOsc.type = 'sine';
      thumpOsc.frequency.setValueAtTime(110, now);
      thumpOsc.frequency.exponentialRampToValueAtTime(42, now + 0.08);
      thumpGain.gain.setValueAtTime(0.28, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      thumpOsc.connect(thumpGain);
      thumpGain.connect(ctx.destination);
      thumpOsc.start(now);
      thumpOsc.stop(now + 0.1);

      const warmOsc = ctx.createOscillator();
      const warmGain = ctx.createGain();
      warmOsc.type = 'triangle';
      warmOsc.frequency.setValueAtTime(60, now + 0.05);
      warmOsc.frequency.linearRampToValueAtTime(120, now + warmupLead);
      warmGain.gain.setValueAtTime(0.001, now + 0.05);
      warmGain.gain.linearRampToValueAtTime(0.055, now + warmupLead * 0.7);
      warmGain.gain.linearRampToValueAtTime(0.0, now + warmupLead + 0.15);
      warmOsc.connect(warmGain);
      warmGain.connect(ctx.destination);
      warmOsc.start(now + 0.05);
      warmOsc.stop(now + warmupLead + 0.2);

      this.activeNodes.push(
        clickSrc,
        clickFilter,
        clickGain,
        thumpOsc,
        thumpGain,
        warmOsc,
        warmGain,
      );
    }

    const scheduleHeterodyneSweep = (
      atTime: number,
      durationSec: number,
      startFreq: number,
      midFreq: number,
      endFreq: number,
      peakGain: number,
    ) => {
      const sweepOsc = ctx.createOscillator();
      const sweepGain = ctx.createGain();
      sweepOsc.type = 'sine';

      sweepOsc.frequency.setValueAtTime(Math.max(180, startFreq), atTime);
      sweepOsc.frequency.exponentialRampToValueAtTime(
        Math.max(180, midFreq),
        atTime + durationSec * 0.55,
      );
      sweepOsc.frequency.exponentialRampToValueAtTime(
        Math.max(180, endFreq),
        atTime + durationSec * 0.92,
      );

      sweepGain.gain.setValueAtTime(0, atTime);
      sweepGain.gain.linearRampToValueAtTime(peakGain, atTime + durationSec * 0.15);
      sweepGain.gain.setValueAtTime(peakGain * 0.85, atTime + durationSec * 0.72);
      sweepGain.gain.linearRampToValueAtTime(0, atTime + durationSec);

      sweepOsc.connect(sweepGain);
      sweepGain.connect(masterGain);
      sweepOsc.start(atTime);
      sweepOsc.stop(atTime + durationSec + 0.03);
      this.activeNodes.push(sweepOsc, sweepGain);
    };

    if (opts.tuningSweep) {
      scheduleHeterodyneSweep(
        ctx.currentTime + warmupLead,
        1.4,
        pitchHz + 1650,
        Math.max(220, pitchHz - 140),
        pitchHz,
        volume * 0.42,
      );
    }

    const jitterScale = () =>
      fistLevel > 0 ? 1 + (Math.random() * 2 - 1) * (fistLevel * 0.15) : 1;

    const chars = opts.text.toUpperCase().split('');
    chars.forEach((ch, idx) => {
      if (ch === ' ') {
        t += (timings.wordGap - timings.charGap) * jitterScale();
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
        const baseDur = code[i] === '.' ? timings.dit : timings.dah;
        const dur = baseDur * jitterScale();
        if (chirpLevel > 0) {
          const chirpShift = chirpLevel * 42;
          cwOsc.frequency.setValueAtTime(pitchHz + chirpShift, t);
          cwOsc.frequency.exponentialRampToValueAtTime(
            pitchHz,
            t + Math.min(0.03, dur * 0.6),
          );
        }
        cwEnv.gain.setValueAtTime(0, t);
        cwEnv.gain.linearRampToValueAtTime(volume, t + ramp);
        cwEnv.gain.setValueAtTime(volume, t + Math.max(ramp, dur - ramp));
        cwEnv.gain.linearRampToValueAtTime(0, t + dur);
        t += dur;
        if (i < code.length - 1) {
          t += timings.intraGap * jitterScale();
        }
      }
      t += timings.charGap * jitterScale();
    });

    const cwDurationSec = t - startTime;
    const totalDurationSec = t - ctx.currentTime + 0.25;

    // Mid-transmission heterodyne drift / re-tuning sweeps
    if (opts.tuningSweep && cwDurationSec >= 3.5) {
      scheduleHeterodyneSweep(
        startTime + cwDurationSec * 0.36,
        1.35,
        pitchHz + 920,
        pitchHz + 190,
        pitchHz + 1450,
        volume * 0.24,
      );
      if (cwDurationSec >= 7.0) {
        scheduleHeterodyneSweep(
          startTime + cwDurationSec * 0.72,
          1.45,
          pitchHz + 1280,
          Math.max(240, pitchHz - 180),
          pitchHz + 420,
          volume * 0.22,
        );
      }
    }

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

    // Ionospheric lightning crackle / static crashes that swell and recede
    const crackleLevel = Math.max(0, Math.min(1, opts.crackle ?? 0));
    if (crackleLevel > 0) {
      const sampleRate = ctx.sampleRate;
      const bufferLength = Math.floor(sampleRate * (totalDurationSec + 0.6));
      const buffer = ctx.createBuffer(1, bufferLength, sampleRate);
      const data = buffer.getChannelData(0);
      const baseProb = 0.0004 + crackleLevel * 0.0018;
      let decay = 0;
      let burstSamples = 0;
      for (let i = 0; i < bufferLength; i++) {
        // Occasional short static-storm clusters
        if (burstSamples === 0 && Math.random() < 0.00003 * (0.5 + crackleLevel)) {
          burstSamples = Math.floor(sampleRate * (0.35 + Math.random() * 0.8));
        }
        const prob = burstSamples > 0 ? baseProb * 4.5 : baseProb;
        if (burstSamples > 0) burstSamples--;

        if (Math.random() < prob) {
          decay = (Math.random() * 2 - 1) * (0.4 + 0.6 * Math.random());
        } else {
          decay *= 0.962;
        }
        data[i] = decay;
      }
      const crackleSource = ctx.createBufferSource();
      crackleSource.buffer = buffer;

      const crackleFilter = ctx.createBiquadFilter();
      crackleFilter.type = 'bandpass';
      crackleFilter.frequency.value = 1400;
      crackleFilter.Q.value = 0.7;

      const crackleGain = ctx.createGain();
      const baseCrackleGain = crackleLevel * 0.28;
      crackleGain.gain.value = baseCrackleGain;

      // Slow LFO so crackle naturally comes and goes
      const crackleLfo = ctx.createOscillator();
      const crackleLfoGain = ctx.createGain();
      crackleLfo.type = 'sine';
      crackleLfo.frequency.value = 0.17;
      crackleLfoGain.gain.value = baseCrackleGain * 0.85;
      crackleLfo.connect(crackleLfoGain);
      crackleLfoGain.connect(crackleGain.gain);
      crackleLfo.start(ctx.currentTime);

      crackleSource.connect(crackleFilter);
      crackleFilter.connect(crackleGain);
      crackleGain.connect(masterGain);
      crackleSource.start(ctx.currentTime);
      crackleSource.stop(ctx.currentTime + totalDurationSec + 0.45);
      this.activeNodes.push(
        crackleSource,
        crackleFilter,
        crackleGain,
        crackleLfo,
        crackleLfoGain,
      );
    }

    // Faint distant shortwave band traffic (adjacent off-pitch CW fading in and out)
    if (swStatic > 0 || profile !== 'clean') {
      const bandLevel = Math.max(swStatic, profile !== 'clean' ? 0.25 : 0);
      const distantStations = [
        { freq: Math.max(260, pitchHz - 220), startOffset: 0.6, speed: 0.048, amp: 0.032 },
        { freq: pitchHz + 340, startOffset: 2.1, speed: 0.062, amp: 0.025 },
      ];
      const pattern = ['-', '.', '-', '.', '.', '-', '-', '.', '.', '.'];

      distantStations.forEach((st, sIdx) => {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        const fade = ctx.createGain();
        const fadeLfo = ctx.createOscillator();
        const fadeLfoGain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.value = st.freq;
        env.gain.value = 0;

        const peak = bandLevel * st.amp;
        fade.gain.value = peak * 0.5;
        fadeLfo.type = 'sine';
        fadeLfo.frequency.value = 0.11 + sIdx * 0.05;
        fadeLfoGain.gain.value = peak * 0.5;

        fadeLfo.connect(fadeLfoGain);
        fadeLfoGain.connect(fade.gain);
        fadeLfo.start(ctx.currentTime);

        osc.connect(env);
        env.connect(fade);
        fade.connect(masterGain);
        osc.start(ctx.currentTime);
        this.activeNodes.push(osc, env, fade, fadeLfo, fadeLfoGain);

        let dt = ctx.currentTime + st.startOffset;
        let idx = sIdx * 3;
        const endAt = ctx.currentTime + totalDurationSec;
        while (dt < endAt - 0.2) {
          const sym = pattern[idx % pattern.length];
          const dur = sym === '.' ? st.speed : st.speed * 3;
          env.gain.setValueAtTime(0, dt);
          env.gain.linearRampToValueAtTime(1, dt + 0.005);
          env.gain.setValueAtTime(1, dt + dur - 0.005);
          env.gain.linearRampToValueAtTime(0, dt + dur);
          dt += dur + (idx % 4 === 3 ? st.speed * 4 : st.speed);
          idx++;
        }
      });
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
