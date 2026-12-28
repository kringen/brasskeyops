import React, { useEffect, useState } from 'react';
import { cwEngine } from '../audio/cwEngine';
import { transformCipher } from '../crypto/ciphers';
import { CipherConfig, CipherType } from '../types';
import {
  CaesarCipherDisk,
  EnigmaMachineTool,
  OneTimePadSheet,
  VigenereTabulaRecta,
} from './TactileCipherTools';

interface CipherWorkbenchProps {
  initialCipher?: CipherConfig;
  sourceText?: string;
  onApplyDecoded?: (decoded: string) => void;
  onCipherTypeChange?: (type: CipherType) => void;
  standalone?: boolean;
}

export const CipherWorkbench: React.FC<CipherWorkbenchProps> = ({
  initialCipher,
  sourceText = '',
  onApplyDecoded,
  onCipherTypeChange,
  standalone = false,
}) => {
  const [cipherType, setCipherType] = useState<CipherType>(initialCipher?.type ?? 'caesar');
  const [key, setKey] = useState(initialCipher?.key ?? '4');
  const [operation, setOperation] = useState<'decrypt' | 'encrypt'>('decrypt');
  const [input, setInput] = useState(sourceText);
  const [showTactile, setShowTactile] = useState(true);

  useEffect(() => {
    if (initialCipher) {
      setCipherType(initialCipher.type);
      setKey(initialCipher.key);
      setOperation('decrypt');
    }
  }, [initialCipher]);

  useEffect(() => {
    if (!standalone) {
      setInput(sourceText);
    }
  }, [sourceText, standalone]);

  const { output, error } = transformCipher(input, cipherType, key, operation);

  return (
    <div className="keyer-box" style={{ marginTop: standalone ? 0 : '1rem' }}>
      <div className="controls-row" style={{ justifyContent: 'space-between', marginBottom: '0.6rem' }}>
        <span className="sidebar-section-title" style={{ margin: 0 }}>
          Field Cipher Workbench
        </span>
        <div className="controls-row" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={`btn ${operation === 'decrypt' ? 'btn-primary' : ''}`}
            onClick={() => setOperation('decrypt')}
          >
            Decode (Cipher → Plain)
          </button>
          <button
            type="button"
            className={`btn ${operation === 'encrypt' ? 'btn-primary' : ''}`}
            onClick={() => setOperation('encrypt')}
          >
            Encode (Plain → Cipher)
          </button>
        </div>
      </div>

      {initialCipher?.hint && (
        <div className="campaign-meta" style={{ marginBottom: '0.6rem' }}>
          Hint: {initialCipher.hint}
        </div>
      )}

      <div className="controls-row">
        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Cipher:
          <select
            className="btn"
            value={cipherType}
            onChange={(e) => {
              const next = e.target.value as CipherType;
              setCipherType(next);
              onCipherTypeChange?.(next);
              if (!initialCipher) {
                if (next === 'caesar') setKey('4');
                else if (next === 'vigenere') setKey('CAEN');
                else if (next === 'one_time_pad') setKey('HVDF FEAW');
                else if (next === 'enigma') setKey('I-II-III|B|MCK|AB CD');
              }
            }}
            disabled={Boolean(initialCipher)}
          >
            <option value="caesar">Caesar Shift</option>
            <option value="vigenere">Vigenère Keyword</option>
            <option value="one_time_pad">One-Time Pad</option>
            <option value="enigma">Enigma I (3-Rotor)</option>
          </select>
        </label>

        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1 }}>
          Key:
          <input
            type="text"
            className="logbook-input"
            style={{ minHeight: 'unset', padding: '0.35rem 0.6rem', fontSize: '0.9rem' }}
            value={key}
            onChange={(e) => setKey(e.target.value.toUpperCase())}
            placeholder={cipherType === 'caesar' ? '4' : 'CAEN'}
          />
        </label>

        <button
          type="button"
          className="btn"
          onClick={() => setShowTactile((v) => !v)}
        >
          {showTactile ? 'Hide Tactile Tool' : 'Show Tactile Tool'}
        </button>
      </div>

      {standalone && (
        <div style={{ marginBottom: '0.65rem' }}>
          <label className="campaign-meta" style={{ display: 'block', marginBottom: '0.25rem' }}>
            Input Text:
          </label>
          <input
            type="text"
            className="logbook-input"
            style={{ minHeight: 'unset', padding: '0.45rem 0.65rem', fontSize: '0.95rem' }}
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            placeholder="ENTER PLAINTEXT OR CIPHERTEXT..."
          />
        </div>
      )}

      <div
        style={{
          background: 'var(--bg-primary)',
          border: '1px solid var(--border-brass)',
          borderRadius: '4px',
          padding: '0.65rem 0.8rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div className="campaign-meta">
            {operation === 'decrypt' ? 'Decoded Output:' : 'Encoded Output:'}
          </div>
          <div style={{ fontSize: '1.05rem', letterSpacing: '0.14em', color: 'var(--accent-amber)' }}>
            {output || '—'}
          </div>
          {error && <div style={{ color: 'var(--warn-red)', fontSize: '0.78rem' }}>{error}</div>}
        </div>

        <div className="controls-row" style={{ marginBottom: 0 }}>
          {standalone && output && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                cwEngine.play({
                  text: output,
                  characterWpm: 18,
                  effectiveWpm: 12,
                  pitchHz: 680,
                })
              }
            >
              Play Output CW
            </button>
          )}
          {onApplyDecoded && output && !error && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onApplyDecoded(output)}
            >
              Apply to Decoded Log
            </button>
          )}
        </div>
      </div>

      {showTactile && cipherType === 'caesar' && (
        <CaesarCipherDisk
          shift={Number.parseInt(key.trim(), 10) || 0}
          onShiftChange={(next) => setKey(String(next))}
          operation={operation}
        />
      )}

      {showTactile && cipherType === 'vigenere' && (
        <VigenereTabulaRecta
          inputText={input}
          cipherKey={key}
          operation={operation}
        />
      )}

      {showTactile && cipherType === 'one_time_pad' && (
        <OneTimePadSheet
          inputText={input}
          padKey={key}
          operation={operation}
        />
      )}

      {showTactile && cipherType === 'enigma' && (
        <EnigmaMachineTool
          inputText={input}
          rawKey={key}
          onKeyChange={setKey}
        />
      )}
    </div>
  );
};
