import React, { useMemo, useState } from 'react';
import {
  EnigmaReflectorName,
  EnigmaRotorName,
  EnigmaSettings,
  formatEnigmaKey,
  parseEnigmaKey,
  runEnigmaDetailed,
} from '../crypto/ciphers';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

interface CaesarDiskProps {
  shift: number;
  onShiftChange: (nextShift: number) => void;
  operation: 'encrypt' | 'decrypt';
}

export const CaesarCipherDisk: React.FC<CaesarDiskProps> = ({
  shift,
  onShiftChange,
  operation,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const normShift = ((shift % 26) + 26) % 26;

  const setBoundedShift = (s: number) => {
    const wrapped = ((s % 26) + 26) % 26;
    onShiftChange(wrapped);
  };

  const outerLetter = ALPHABET[selectedIdx];
  const innerLetter = ALPHABET[(selectedIdx + normShift) % 26];

  return (
    <div className="tactile-tool">
      <div className="tactile-header">
        <div>
          <strong>Brass Cipher Disk</strong>
          <div className="campaign-meta">
            Outer = Plaintext · Inner = Ciphertext (Shift +{normShift}: A → {ALPHABET[normShift]})
          </div>
        </div>
        <div className="controls-row" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="btn"
            onClick={() => setBoundedShift(normShift - 1)}
          >
            ↺ -1
          </button>
          <span className="badge badge-mode">+{normShift}</span>
          <button
            type="button"
            className="btn"
            onClick={() => setBoundedShift(normShift + 1)}
          >
            +1 ↻
          </button>
        </div>
      </div>

      <div className="disk-layout">
        <svg viewBox="-140 -140 280 280" className="cipher-disk-svg" aria-label="Caesar Brass Cipher Disk">
          {/* Outer fixed brass ring */}
          <circle cx="0" cy="0" r="130" className="disk-ring-outer" />
          <circle cx="0" cy="0" r="95" className="disk-ring-mid" />
          <circle cx="0" cy="0" r="58" className="disk-ring-center" />

          {ALPHABET.map((ch, idx) => {
            const angle = (idx * 360) / 26 - 90;
            const rad = (angle * Math.PI) / 180;
            const ox = Math.cos(rad) * 112;
            const oy = Math.sin(rad) * 112;

            // Inner ring rotates by normShift so outer[idx] aligns with inner[(idx + normShift) % 26]
            const innerCh = ALPHABET[(idx + normShift) % 26];
            const ix = Math.cos(rad) * 76;
            const iy = Math.sin(rad) * 76;

            const isSelected = idx === selectedIdx;

            return (
              <g
                key={ch}
                onClick={() => setSelectedIdx(idx)}
                style={{ cursor: 'pointer' }}
              >
                {isSelected && (
                  <line
                    x1={Math.cos(rad) * 58}
                    y1={Math.sin(rad) * 58}
                    x2={Math.cos(rad) * 128}
                    y2={Math.sin(rad) * 128}
                    className="disk-pointer-line"
                  />
                )}
                <text
                  x={ox}
                  y={oy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={`disk-letter ${isSelected ? 'selected' : ''}`}
                >
                  {ch}
                </text>
                <text
                  x={ix}
                  y={iy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className={`disk-letter inner ${isSelected ? 'selected' : ''}`}
                >
                  {innerCh}
                </text>
              </g>
            );
          })}

          <text x="0" y="-6" textAnchor="middle" className="disk-hub-title">
            {operation === 'decrypt' ? `${innerLetter} → ${outerLetter}` : `${outerLetter} → ${innerLetter}`}
          </text>
          <text x="0" y="12" textAnchor="middle" className="disk-hub-sub">
            SHIFT +{normShift}
          </text>
        </svg>

        <div className="disk-readout">
          <div className="campaign-meta">Click any spoke on the brass wheel to inspect mapping:</div>
          <div className="disk-mapping-card">
            {operation === 'decrypt' ? (
              <>
                <span>Cipher <strong>{innerLetter}</strong></span>
                <span>→</span>
                <span>Plain <strong>{outerLetter}</strong></span>
              </>
            ) : (
              <>
                <span>Plain <strong>{outerLetter}</strong></span>
                <span>→</span>
                <span>Cipher <strong>{innerLetter}</strong></span>
              </>
            )}
          </div>
          <input
            type="range"
            min={0}
            max={25}
            value={normShift}
            onChange={(e) => setBoundedShift(Number(e.target.value))}
            className="disk-slider"
            aria-label="Caesar shift slider"
          />
        </div>
      </div>
    </div>
  );
};

interface VigenereTabulaProps {
  inputText: string;
  cipherKey: string;
  operation: 'encrypt' | 'decrypt';
}

export const VigenereTabulaRecta: React.FC<VigenereTabulaProps> = ({
  inputText,
  cipherKey,
  operation,
}) => {
  const cleanKey = cipherKey.toUpperCase().replace(/[^A-Z]/g, '') || 'A';
  const letters = useMemo(() => {
    const out: { inChar: string; keyChar: string; outChar: string }[] = [];
    let kIdx = 0;
    for (const ch of inputText.toUpperCase()) {
      if (ch >= 'A' && ch <= 'Z') {
        const keyChar = cleanKey[kIdx % cleanKey.length];
        const kShift = keyChar.charCodeAt(0) - 65;
        const cCode = ch.charCodeAt(0) - 65;
        const oCode =
          operation === 'encrypt'
            ? (cCode + kShift) % 26
            : (((cCode - kShift) % 26) + 26) % 26;
        out.push({
          inChar: ch,
          keyChar,
          outChar: String.fromCharCode(65 + oCode),
        });
        kIdx++;
      }
    }
    return out;
  }, [inputText, cleanKey, operation]);

  const [activeStep, setActiveStep] = useState(0);
  const current = letters[Math.min(activeStep, Math.max(0, letters.length - 1))];
  const activeRow = current ? current.keyChar.charCodeAt(0) - 65 : 0;
  const activeCol = current
    ? (operation === 'encrypt' ? current.inChar : current.outChar).charCodeAt(0) - 65
    : 0;

  return (
    <div className="tactile-tool">
      <div className="tactile-header">
        <div>
          <strong>Vigenère Tabula Recta</strong>
          <div className="campaign-meta">
            Click a character tile below to highlight its Key Row × Plain Column intersection.
          </div>
        </div>
        {current && (
          <span className="badge badge-mode">
            KEY {current.keyChar} · {current.inChar} → {current.outChar}
          </span>
        )}
      </div>

      {letters.length > 0 && (
        <div className="ribbon-strip">
          {letters.map((item, idx) => (
            <button
              key={`${idx}-${item.inChar}`}
              type="button"
              className={`ribbon-cell ${idx === activeStep ? 'active' : ''}`}
              onClick={() => setActiveStep(idx)}
            >
              <span className="ribbon-key">{item.keyChar}</span>
              <span className="ribbon-in">{item.inChar}</span>
              <span className="ribbon-out">{item.outChar}</span>
            </button>
          ))}
        </div>
      )}

      <div className="tabula-scroll">
        <table className="tabula-grid">
          <thead>
            <tr>
              <th>+</th>
              {ALPHABET.map((c, cIdx) => (
                <th key={c} className={cIdx === activeCol ? 'highlight-col' : ''}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ALPHABET.map((r, rIdx) => (
              <tr key={r} className={rIdx === activeRow ? 'highlight-row' : ''}>
                <th>{r}</th>
                {ALPHABET.map((_, cIdx) => {
                  const val = ALPHABET[(rIdx + cIdx) % 26];
                  const isIntersection = rIdx === activeRow && cIdx === activeCol;
                  const isCol = cIdx === activeCol;
                  return (
                    <td
                      key={cIdx}
                      className={
                        isIntersection
                          ? 'highlight-cell'
                          : isCol
                            ? 'highlight-col'
                            : ''
                      }
                    >
                      {val}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface OneTimePadSheetProps {
  inputText: string;
  padKey: string;
  operation: 'encrypt' | 'decrypt';
}

export const OneTimePadSheet: React.FC<OneTimePadSheetProps> = ({
  inputText,
  padKey,
  operation,
}) => {
  const [burned, setBurned] = useState(false);
  const cleanPad = padKey.toUpperCase().replace(/[^A-Z]/g, '');

  const rows = useMemo(() => {
    const out: { inChar: string; padChar: string; outChar: string }[] = [];
    let pIdx = 0;
    for (const ch of inputText.toUpperCase()) {
      if (ch >= 'A' && ch <= 'Z') {
        const padChar = cleanPad[pIdx] ?? '?';
        let outChar = '?';
        if (padChar !== '?') {
          const shift = padChar.charCodeAt(0) - 65;
          const cCode = ch.charCodeAt(0) - 65;
          const oCode =
            operation === 'encrypt'
              ? (cCode + shift) % 26
              : (((cCode - shift) % 26) + 26) % 26;
          outChar = String.fromCharCode(65 + oCode);
        }
        out.push({ inChar: ch, padChar, outChar });
        pIdx++;
      }
    }
    return out;
  }, [inputText, cleanPad, operation]);

  const padGroups = cleanPad.match(/.{1,5}/g) ?? [];

  return (
    <div className={`tactile-tool silk-sheet ${burned ? 'burned' : ''}`}>
      <div className="tactile-header">
        <div>
          <strong>SOE Silk One-Time Pad Sheet</strong>
          <div className="campaign-meta">
            {burned
              ? 'Sheet destroyed per SOE security protocol.'
              : 'Modulo-26 character tape · Destroy sheet immediately after decoding.'}
          </div>
        </div>
        <button
          type="button"
          className={`btn ${burned ? '' : 'btn-danger'}`}
          onClick={() => setBurned((b) => !b)}
        >
          {burned ? 'Restore Silk Sheet' : '🔥 Burn Used Pad'}
        </button>
      </div>

      <div className="silk-groups">
        {padGroups.length > 0 ? (
          padGroups.map((grp, i) => (
            <span key={`${grp}-${i}`} className="silk-group">
              {grp}
            </span>
          ))
        ) : (
          <span className="campaign-meta">No pad key loaded.</span>
        )}
      </div>

      {!burned && rows.length > 0 && (
        <div className="ribbon-strip">
          {rows.map((item, idx) => (
            <div key={`${idx}-${item.inChar}`} className="ribbon-cell">
              <span className="ribbon-in">{item.inChar}</span>
              <span className="ribbon-key">
                {operation === 'decrypt' ? `-${item.padChar}` : `+${item.padChar}`}
              </span>
              <span className="ribbon-out">{item.outChar}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const ENIGMA_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K'],
  ['P', 'Y', 'X', 'C', 'V', 'B', 'N', 'M', 'L'],
];

const ROTOR_OPTIONS: EnigmaRotorName[] = ['I', 'II', 'III', 'IV', 'V'];

interface EnigmaMachineToolProps {
  inputText: string;
  rawKey: string;
  onKeyChange: (nextKey: string) => void;
}

export const EnigmaMachineTool: React.FC<EnigmaMachineToolProps> = ({
  inputText,
  rawKey,
  onKeyChange,
}) => {
  const [activeStep, setActiveStep] = useState(0);

  const parsed = useMemo(() => parseEnigmaKey(rawKey), [rawKey]);
  const settings: EnigmaSettings = parsed.settings ?? {
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: ['A', 'A', 'A'],
    plugboardPairs: [],
  };

  const detailed = useMemo(
    () => runEnigmaDetailed(inputText.toUpperCase(), rawKey),
    [inputText, rawKey],
  );

  const currentStep =
    detailed.steps.length > 0
      ? detailed.steps[Math.min(activeStep, detailed.steps.length - 1)]
      : null;

  const updateSettings = (next: EnigmaSettings) => {
    onKeyChange(formatEnigmaKey(next));
  };

  const stepRotor = (idx: 0 | 1 | 2, delta: number) => {
    const code = settings.positions[idx].charCodeAt(0) - 65;
    const nextChar = String.fromCharCode(65 + (((code + delta) % 26) + 26) % 26);
    const nextPos: [string, string, string] = [...settings.positions] as [string, string, string];
    nextPos[idx] = nextChar;
    updateSettings({ ...settings, positions: nextPos });
  };

  const setRotorModel = (idx: 0 | 1 | 2, model: EnigmaRotorName) => {
    const nextRotors: [EnigmaRotorName, EnigmaRotorName, EnigmaRotorName] = [
      ...settings.rotors,
    ] as [EnigmaRotorName, EnigmaRotorName, EnigmaRotorName];
    nextRotors[idx] = model;
    updateSettings({ ...settings, rotors: nextRotors });
  };

  return (
    <div className="tactile-tool">
      <div className="tactile-header">
        <div>
          <strong>Wehrmacht Enigma I (3-Rotor + UKW)</strong>
          <div className="campaign-meta">
            Symmetric cipher: set rotors, reflector, start positions, and Steckerbrett plugboard.
          </div>
        </div>
        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Reflector:
          <select
            className="btn"
            value={settings.reflector}
            onChange={(e) =>
              updateSettings({ ...settings, reflector: e.target.value as EnigmaReflectorName })
            }
          >
            <option value="B">UKW-B</option>
            <option value="C">UKW-C</option>
          </select>
        </label>
      </div>

      {/* Rotor Drum Rack */}
      <div className="enigma-rotors">
        {([0, 1, 2] as const).map((idx) => (
          <div key={idx} className="enigma-rotor-slot">
            <select
              className="btn"
              style={{ padding: '0.2rem 0.4rem', fontSize: '0.78rem' }}
              value={settings.rotors[idx]}
              onChange={(e) => setRotorModel(idx, e.target.value as EnigmaRotorName)}
              aria-label={`Rotor ${idx + 1}`}
            >
              {ROTOR_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  Rotor {r}
                </option>
              ))}
            </select>

            <button type="button" className="btn" onClick={() => stepRotor(idx, 1)}>
              ▲
            </button>
            <div className="enigma-window">
              {currentStep ? currentStep.positionsAfter[idx] : settings.positions[idx]}
            </div>
            <button type="button" className="btn" onClick={() => stepRotor(idx, -1)}>
              ▼
            </button>
          </div>
        ))}
      </div>

      {/* Plugboard */}
      <div className="campaign-meta" style={{ marginBottom: '0.65rem' }}>
        Steckerbrett:{' '}
        {settings.plugboardPairs.length > 0 ? (
          settings.plugboardPairs.map((pair) => (
            <span key={pair} className="badge" style={{ marginRight: '0.35rem' }}>
              {pair[0]}↔{pair[1]}
            </span>
          ))
        ) : (
          <span>No jumpers installed</span>
        )}
      </div>

      {/* Character stepping tape */}
      {detailed.steps.length > 0 && (
        <div className="ribbon-strip">
          {detailed.steps.map((st, idx) => (
            <button
              key={`${idx}-${st.inChar}`}
              type="button"
              className={`ribbon-cell ${idx === activeStep ? 'active' : ''}`}
              onClick={() => setActiveStep(idx)}
            >
              <span className="ribbon-key">{st.positionsAfter.join('')}</span>
              <span className="ribbon-in">{st.inChar}</span>
              <span className="ribbon-out">{st.outChar}</span>
            </button>
          ))}
        </div>
      )}

      {/* QWERTZ Lampboard */}
      <div className="enigma-lampboard">
        {ENIGMA_ROWS.map((row, rIdx) => (
          <div key={rIdx} className="enigma-lamp-row">
            {row.map((letter) => {
              const isOut = currentStep?.outChar === letter;
              const isIn = currentStep?.inChar === letter;
              return (
                <div
                  key={letter}
                  className={`enigma-lamp ${isOut ? 'lit' : ''} ${isIn ? 'input-key' : ''}`}
                >
                  {letter}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
};
