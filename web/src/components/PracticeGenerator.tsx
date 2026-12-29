import React, { useState } from 'react';
import { KOCH_ORDER } from '../audio/morseTable';
import { CipherType, GenerateResponse, Mission } from '../types';

interface PracticeGeneratorProps {
  activeOperationId?: string;
  onMissionGenerated: (mission: Mission, generatedBy: string, seed?: number) => void;
}

export const PracticeGenerator: React.FC<PracticeGeneratorProps> = ({
  activeOperationId,
  onMissionGenerated,
}) => {
  const [kochCount, setKochCount] = useState(12);
  const [selectedLetters, setSelectedLetters] = useState<string[]>(KOCH_ORDER.slice(0, 12));
  const [language, setLanguage] = useState<'english' | 'german' | 'french' | 'russian'>('english');
  const [framingMode, setFramingMode] = useState<'none' | 'station_hdr' | 'full_net'>('none');
  const [salt, setSalt] = useState('');
  const [cipherType, setCipherType] = useState<'none' | CipherType>('none');
  const [cipherKey, setCipherKey] = useState('4');
  const [charWpm, setCharWpm] = useState(20);
  const [effWpm, setEffWpm] = useState(10);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleKochCountChange = (count: number) => {
    setKochCount(count);
    setSelectedLetters(KOCH_ORDER.slice(0, count));
  };

  const toggleLetter = (ch: string) => {
    setSelectedLetters((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch],
    );
  };

  const handleCipherTypeChange = (next: 'none' | CipherType) => {
    setCipherType(next);
    if (next === 'caesar') setCipherKey('4');
    else if (next === 'vigenere') setCipherKey('CAEN');
    else if (next === 'one_time_pad') setCipherKey('HVDF FEAW XQPL MNR');
    else if (next === 'enigma') setCipherKey('I-II-III|B|MCK|AB CD');
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedLetters.length < 2 || generating) return;
    setGenerating(true);
    setError(null);

    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operation_id: activeOperationId,
          koch_pool: selectedLetters,
          language,
          framing_mode: framingMode,
          salt: salt.trim() || undefined,
          character_wpm: charWpm,
          effective_wpm: effWpm,
          cipher:
            cipherType === 'none'
              ? undefined
              : {
                  type: cipherType,
                  key: cipherKey,
                  hint: `Encrypted with ${cipherType.replace(/_/g, ' ')}`,
                },
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data: GenerateResponse = await res.json();
      onMissionGenerated(data.mission, data.generated_by, data.seed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <form className="panel" onSubmit={handleGenerate}>
      <div className="tactile-header">
        <div>
          <h3 className="sidebar-section-title" style={{ margin: 0 }}>
            Procedural Koch &amp; Cipher Practice Generator
          </h3>
          <div className="campaign-meta">
            Pick your Koch letters, language, and radio framing; the deterministic Go engine builds and optionally encrypts the intercept with zero AI calls.
          </div>
        </div>
      </div>

      <div className="controls-row">
        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1 }}>
          Koch Sequence ({kochCount} chars):
          <input
            type="range"
            min={2}
            max={KOCH_ORDER.length}
            value={kochCount}
            onChange={(e) => handleKochCountChange(Number(e.target.value))}
            className="disk-slider"
            style={{ maxWidth: '220px' }}
          />
        </label>

        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Char WPM:
          <input
            type="number"
            min={5}
            max={45}
            value={charWpm}
            onChange={(e) => setCharWpm(Number(e.target.value))}
            className="btn"
            style={{ width: '68px' }}
          />
        </label>

        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Eff WPM:
          <input
            type="number"
            min={3}
            max={45}
            value={effWpm}
            onChange={(e) => setEffWpm(Number(e.target.value))}
            className="btn"
            style={{ width: '68px' }}
          />
        </label>
      </div>

      <div className="koch-pool" style={{ marginBottom: '0.75rem' }}>
        {KOCH_ORDER.map((ch) => {
          const active = selectedLetters.includes(ch);
          return (
            <button
              key={ch}
              type="button"
              onClick={() => toggleLetter(ch)}
              className="koch-chip"
              style={{
                cursor: 'pointer',
                opacity: active ? 1 : 0.35,
                borderColor: active ? 'var(--accent-amber)' : 'var(--border-brass)',
              }}
            >
              {ch}
            </button>
          );
        })}
      </div>

      <div className="controls-row">
        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Language:
          <select
            className="btn"
            value={language}
            onChange={(e) =>
              setLanguage(e.target.value as 'english' | 'german' | 'french' | 'russian')
            }
          >
            <option value="english">English</option>
            <option value="german">German</option>
            <option value="french">French</option>
            <option value="russian">Russian (Romanized)</option>
          </select>
        </label>

        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Framing:
          <select
            className="btn"
            value={framingMode}
            onChange={(e) =>
              setFramingMode(e.target.value as 'none' | 'station_hdr' | 'full_net')
            }
          >
            <option value="none">None</option>
            <option value="station_hdr">Station Header (DE / K)</option>
            <option value="full_net">Full Net (CQ DE / AR SK)</option>
          </select>
        </label>

        <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          Encryption:
          <select
            className="btn"
            value={cipherType}
            onChange={(e) => handleCipherTypeChange(e.target.value as 'none' | CipherType)}
          >
            <option value="none">None (Koch Clear-Text CW)</option>
            <option value="caesar">Caesar Shift</option>
            <option value="vigenere">Vigenère Keyword</option>
            <option value="one_time_pad">One-Time Pad</option>
            <option value="enigma">Enigma I (3-Rotor)</option>
          </select>
        </label>

        {cipherType !== 'none' && (
          <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1 }}>
            Key / Settings:
            <input
              type="text"
              className="logbook-input"
              style={{ minHeight: 'unset', padding: '0.35rem 0.6rem', fontSize: '0.88rem' }}
              value={cipherKey}
              onChange={(e) => setCipherKey(e.target.value.toUpperCase())}
            />
          </label>
        )}
      </div>

      <div style={{ marginBottom: '0.75rem' }}>
        <label className="campaign-meta" style={{ display: 'block', marginBottom: '0.25rem' }}>
          Optional Replay Salt / Daily Code (leave blank for new drill):
        </label>
        <input
          type="text"
          className="logbook-input"
          placeholder="e.g. 2026-06-06 or club-net-alpha"
          style={{ minHeight: 'unset', padding: '0.45rem 0.65rem', fontSize: '0.9rem', textTransform: 'none', letterSpacing: 'normal' }}
          value={salt}
          onChange={(e) => setSalt(e.target.value)}
        />
      </div>

      <div className="controls-row" style={{ marginBottom: 0 }}>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={generating || selectedLetters.length < 2}
          title="Attempts to generate real words and radio abbreviations from your selected characters; falls back to code groups when few letters are selected."
        >
          {generating ? 'Generating Intercept...' : 'Generate Intercept'}
        </button>
        {selectedLetters.length < 2 && (
          <span className="campaign-meta">Select at least 2 characters.</span>
        )}
        {error && <span style={{ color: 'var(--warn-red)', fontSize: '0.82rem' }}>{error}</span>}
      </div>
    </form>
  );
};
