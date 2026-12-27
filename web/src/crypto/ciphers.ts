import { CipherType } from '../types';

function shiftChar(ch: string, shift: number): string {
  const code = ch.charCodeAt(0);
  if (code < 65 || code > 90) return ch;
  const offset = (((code - 65 + shift) % 26) + 26) % 26;
  return String.fromCharCode(65 + offset);
}

function normalizeAlphaKey(key: string): string {
  return key.toUpperCase().replace(/[^A-Z]/g, '');
}

export function transformCipher(
  input: string,
  type: CipherType,
  key: string,
  operation: 'encrypt' | 'decrypt',
): { output: string; error?: string } {
  const upper = input.toUpperCase();
  const dir = operation === 'encrypt' ? 1 : -1;

  if (type === 'caesar') {
    const shift = Number.parseInt(key.trim(), 10);
    if (Number.isNaN(shift)) {
      return { output: '', error: 'Caesar shift key must be an integer (e.g. 4).' };
    }
    const output = upper
      .split('')
      .map((ch) => shiftChar(ch, dir * shift))
      .join('');
    return { output };
  }

  if (type === 'vigenere') {
    const alphaKey = normalizeAlphaKey(key);
    if (!alphaKey) {
      return { output: '', error: 'Vigenere key must contain letters A-Z.' };
    }
    let keyIdx = 0;
    const output = upper
      .split('')
      .map((ch) => {
        if (ch >= 'A' && ch <= 'Z') {
          const shift = alphaKey.charCodeAt(keyIdx % alphaKey.length) - 65;
          keyIdx++;
          return shiftChar(ch, dir * shift);
        }
        return ch;
      })
      .join('');
    return { output };
  }

  if (type === 'one_time_pad') {
    const pad = normalizeAlphaKey(key);
    if (!pad) {
      return { output: '', error: 'One-Time Pad key must contain letters A-Z.' };
    }
    let keyIdx = 0;
    let shortPad = false;
    const output = upper
      .split('')
      .map((ch) => {
        if (ch >= 'A' && ch <= 'Z') {
          if (keyIdx >= pad.length) {
            shortPad = true;
            return '?';
          }
          const shift = pad.charCodeAt(keyIdx) - 65;
          keyIdx++;
          return shiftChar(ch, dir * shift);
        }
        return ch;
      })
      .join('');
    if (shortPad) {
      return { output, error: `Pad key (${pad.length} letters) is shorter than message.` };
    }
    return { output };
  }

  if (type === 'enigma') {
    return transformEnigma(upper, key);
  }

  return { output: '', error: `Unsupported cipher: ${type}` };
}

export type EnigmaRotorName = 'I' | 'II' | 'III' | 'IV' | 'V';
export type EnigmaReflectorName = 'B' | 'C';

export interface EnigmaSettings {
  rotors: [EnigmaRotorName, EnigmaRotorName, EnigmaRotorName];
  reflector: EnigmaReflectorName;
  positions: [string, string, string];
  plugboardPairs: string[];
}

export const ENIGMA_ROTORS: Record<EnigmaRotorName, { wiring: string; notch: number }> = {
  I: { wiring: 'EKMFLGDQVZNTOWYHXUSPAIBRCJ', notch: 'Q'.charCodeAt(0) - 65 },
  II: { wiring: 'AJDKSIRUXBLHWTMCQGZNPYFVOE', notch: 'E'.charCodeAt(0) - 65 },
  III: { wiring: 'BDFHJLCPRTXVZNYEIWGAKMUSQO', notch: 'V'.charCodeAt(0) - 65 },
  IV: { wiring: 'ESOVPZJAYQUIRHXLNFTGKDCMWB', notch: 'J'.charCodeAt(0) - 65 },
  V: { wiring: 'VZBRGITYUPSDNHLXAWMJQOFECK', notch: 'Z'.charCodeAt(0) - 65 },
};

export const ENIGMA_REFLECTORS: Record<EnigmaReflectorName, string> = {
  B: 'YRUHQSLDPXNGOKMIEBFZCWVJAT',
  C: 'FVPJIAOYEDRZXWGCTKUQSBNMHL',
};

export function parseEnigmaKey(rawKey: string): { settings?: EnigmaSettings; error?: string } {
  const parts = rawKey.trim().toUpperCase().split('|');
  if (parts.length < 3) {
    return { error: 'Enigma key format: I-II-III|B|AAA or I-II-III|B|AAA|AB CD' };
  }

  const rotorParts = parts[0].trim().split('-').map((s) => s.trim()) as EnigmaRotorName[];
  if (rotorParts.length !== 3 || rotorParts.some((r) => !(r in ENIGMA_ROTORS))) {
    return { error: 'Rotors must be 3 of I, II, III, IV, V (e.g. I-II-III).' };
  }

  const refl = parts[1].trim() as EnigmaReflectorName;
  if (!(refl in ENIGMA_REFLECTORS)) {
    return { error: 'Reflector must be B or C.' };
  }

  const posClean = parts[2].replace(/[^A-Z]/g, '');
  if (posClean.length !== 3) {
    return { error: 'Rotor start positions must be 3 letters A-Z (e.g. AAA).' };
  }

  const pairs = parts[3] ? parts[3].trim().split(/\s+/).filter(Boolean) : [];
  const used = new Set<string>();
  for (const p of pairs) {
    if (!/^[A-Z]{2}$/.test(p) || p[0] === p[1]) {
      return { error: `Invalid plugboard pair "${p}" (use 2 distinct letters like AB).` };
    }
    if (used.has(p[0]) || used.has(p[1])) {
      return { error: `Duplicate letter in plugboard pair "${p}".` };
    }
    used.add(p[0]);
    used.add(p[1]);
  }

  return {
    settings: {
      rotors: [rotorParts[0], rotorParts[1], rotorParts[2]],
      reflector: refl,
      positions: [posClean[0], posClean[1], posClean[2]],
      plugboardPairs: pairs,
    },
  };
}

export function formatEnigmaKey(settings: EnigmaSettings): string {
  const base = `${settings.rotors.join('-')}|${settings.reflector}|${settings.positions.join('')}`;
  return settings.plugboardPairs.length > 0
    ? `${base}|${settings.plugboardPairs.join(' ')}`
    : base;
}

function rotorPassForward(c: number, wiring: string, pos: number): number {
  const entered = (c + pos) % 26;
  const mapped = wiring.charCodeAt(entered) - 65;
  return (mapped - pos + 26) % 26;
}

function rotorPassBackward(c: number, wiring: string, pos: number): number {
  const entered = (c + pos) % 26;
  const target = String.fromCharCode(65 + entered);
  const idx = wiring.indexOf(target);
  return (idx - pos + 26) % 26;
}

export interface EnigmaStep {
  inChar: string;
  outChar: string;
  positionsAfter: [string, string, string];
}

export function runEnigmaDetailed(
  upper: string,
  rawKey: string,
): { output: string; steps: EnigmaStep[]; error?: string } {
  const parsed = parseEnigmaKey(rawKey);
  if (!parsed.settings) {
    return { output: '', steps: [], error: parsed.error };
  }

  const { rotors, reflector, positions, plugboardPairs } = parsed.settings;
  const specs = rotors.map((r) => ENIGMA_ROTORS[r]);
  const refl = ENIGMA_REFLECTORS[reflector];
  const pos: [number, number, number] = [
    positions[0].charCodeAt(0) - 65,
    positions[1].charCodeAt(0) - 65,
    positions[2].charCodeAt(0) - 65,
  ];

  const plug = Array.from({ length: 26 }, (_, i) => i);
  for (const p of plugboardPairs) {
    const a = p.charCodeAt(0) - 65;
    const b = p.charCodeAt(1) - 65;
    plug[a] = b;
    plug[b] = a;
  }

  const steps: EnigmaStep[] = [];
  let output = '';

  for (const ch of upper) {
    if (ch < 'A' || ch > 'Z') {
      output += ch;
      continue;
    }

    const midAtNotch = pos[1] === specs[1].notch;
    const rightAtNotch = pos[2] === specs[2].notch;
    if (midAtNotch) {
      pos[0] = (pos[0] + 1) % 26;
      pos[1] = (pos[1] + 1) % 26;
    } else if (rightAtNotch) {
      pos[1] = (pos[1] + 1) % 26;
    }
    pos[2] = (pos[2] + 1) % 26;

    let c = plug[ch.charCodeAt(0) - 65];
    c = rotorPassForward(c, specs[2].wiring, pos[2]);
    c = rotorPassForward(c, specs[1].wiring, pos[1]);
    c = rotorPassForward(c, specs[0].wiring, pos[0]);
    c = refl.charCodeAt(c) - 65;
    c = rotorPassBackward(c, specs[0].wiring, pos[0]);
    c = rotorPassBackward(c, specs[1].wiring, pos[1]);
    c = rotorPassBackward(c, specs[2].wiring, pos[2]);
    c = plug[c];

    const outChar = String.fromCharCode(65 + c);
    output += outChar;
    steps.push({
      inChar: ch,
      outChar,
      positionsAfter: [
        String.fromCharCode(65 + pos[0]),
        String.fromCharCode(65 + pos[1]),
        String.fromCharCode(65 + pos[2]),
      ],
    });
  }

  return { output, steps };
}

export function transformEnigma(
  upper: string,
  rawKey: string,
): { output: string; error?: string } {
  const { output, error } = runEnigmaDetailed(upper, rawKey);
  return { output, error };
}
