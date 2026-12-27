import { CWEngine, computeCWTimings } from './cwEngine';
import { decodeMorsePattern } from './morseTable';

export type KeyerMode = 'straight' | 'iambic';

export interface KeyerCallbacks {
  onPatternChange: (pattern: string) => void;
  onDecodedChar: (char: string, pattern: string) => void;
  onWordSpace: () => void;
  onKeyStateChange?: (down: boolean) => void;
}

export class MorseKeyer {
  private engine: CWEngine;
  private callbacks: KeyerCallbacks;
  private characterWpm = 18;
  private pitchHz = 680;
  private mode: KeyerMode = 'straight';

  private keyDownAt: number | null = null;
  private currentPattern = '';
  private charTimer: number | null = null;
  private wordTimer: number | null = null;

  // Iambic state
  private ditPressed = false;
  private dahPressed = false;
  private iambicBusy = false;
  private lastElement: '.' | '-' = '-';
  private iambicTimeout: number | null = null;

  constructor(engine: CWEngine, callbacks: KeyerCallbacks) {
    this.engine = engine;
    this.callbacks = callbacks;
  }

  public configure(characterWpm: number, pitchHz: number, mode: KeyerMode): void {
    this.characterWpm = characterWpm;
    this.pitchHz = pitchHz;
    this.mode = mode;
  }

  public reset(): void {
    this.clearGapTimers();
    if (this.iambicTimeout !== null) {
      window.clearTimeout(this.iambicTimeout);
      this.iambicTimeout = null;
    }
    this.keyDownAt = null;
    this.ditPressed = false;
    this.dahPressed = false;
    this.iambicBusy = false;
    this.currentPattern = '';
    this.engine.stopSidetone();
    this.callbacks.onKeyStateChange?.(false);
    this.callbacks.onPatternChange('');
  }

  private clearGapTimers(): void {
    if (this.charTimer !== null) {
      window.clearTimeout(this.charTimer);
      this.charTimer = null;
    }
    if (this.wordTimer !== null) {
      window.clearTimeout(this.wordTimer);
      this.wordTimer = null;
    }
  }

  private scheduleGapTimers(): void {
    this.clearGapTimers();
    const { dit } = computeCWTimings(this.characterWpm, this.characterWpm);
    const charGapMs = Math.max(180, dit * 2.4 * 1000);
    const wordGapMs = Math.max(420, dit * 5.8 * 1000);

    this.charTimer = window.setTimeout(() => {
      if (this.currentPattern.length > 0) {
        const ch = decodeMorsePattern(this.currentPattern);
        const pat = this.currentPattern;
        this.currentPattern = '';
        this.callbacks.onPatternChange('');
        this.callbacks.onDecodedChar(ch, pat);
      }
    }, charGapMs);

    this.wordTimer = window.setTimeout(() => {
      this.callbacks.onWordSpace();
    }, wordGapMs);
  }

  public straightKeyDown(): void {
    if (this.mode !== 'straight' || this.keyDownAt !== null) return;
    this.clearGapTimers();
    this.keyDownAt = performance.now();
    this.engine.startSidetone(this.pitchHz);
    this.callbacks.onKeyStateChange?.(true);
  }

  public straightKeyUp(): void {
    if (this.mode !== 'straight' || this.keyDownAt === null) return;
    const elapsedMs = performance.now() - this.keyDownAt;
    this.keyDownAt = null;
    this.engine.stopSidetone();
    this.callbacks.onKeyStateChange?.(false);

    const { dit } = computeCWTimings(this.characterWpm, this.characterWpm);
    const thresholdMs = dit * 2 * 1000;
    const element = elapsedMs < thresholdMs ? '.' : '-';

    this.currentPattern += element;
    this.callbacks.onPatternChange(this.currentPattern);
    this.scheduleGapTimers();
  }

  public paddleDown(paddle: 'dit' | 'dah'): void {
    if (this.mode !== 'iambic') return;
    if (paddle === 'dit') this.ditPressed = true;
    if (paddle === 'dah') this.dahPressed = true;
    this.clearGapTimers();
    if (!this.iambicBusy) {
      this.runNextIambicElement();
    }
  }

  public paddleUp(paddle: 'dit' | 'dah'): void {
    if (paddle === 'dit') this.ditPressed = false;
    if (paddle === 'dah') this.dahPressed = false;
  }

  private runNextIambicElement(): void {
    let next: '.' | '-' | null = null;
    if (this.ditPressed && this.dahPressed) {
      next = this.lastElement === '.' ? '-' : '.';
    } else if (this.ditPressed) {
      next = '.';
    } else if (this.dahPressed) {
      next = '-';
    }

    if (!next) {
      this.iambicBusy = false;
      this.scheduleGapTimers();
      return;
    }

    this.iambicBusy = true;
    this.lastElement = next;
    const { dit, dah, intraGap } = computeCWTimings(this.characterWpm, this.characterWpm);
    const toneMs = (next === '.' ? dit : dah) * 1000;
    const gapMs = intraGap * 1000;

    this.engine.startSidetone(this.pitchHz);
    this.callbacks.onKeyStateChange?.(true);
    this.currentPattern += next;
    this.callbacks.onPatternChange(this.currentPattern);

    this.iambicTimeout = window.setTimeout(() => {
      this.engine.stopSidetone();
      this.callbacks.onKeyStateChange?.(false);
      this.iambicTimeout = window.setTimeout(() => {
        this.runNextIambicElement();
      }, gapMs);
    }, toneMs);
  }
}
