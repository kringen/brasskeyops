import React, { useEffect, useRef, useState } from 'react';
import { cwEngine } from '../audio/cwEngine';
import { KOCH_ORDER } from '../audio/morseTable';
import { AttemptResult, GenerateResponse, Mission, RadioProfile } from '../types';
import { CipherWorkbench } from './CipherWorkbench';
import { KeyerPad } from './KeyerPad';
import { MissionSceneCard } from './MissionSceneCard';

interface AudioOverrides {
  radioProfile: RadioProfile;
  shortwaveStatic: number;
  crackle: number;
  hum: number;
  tuningSweep: boolean;
  tubeWarmup: boolean;
  chirp: number;
  fistJitter: number;
}

function defaultAudioFromMission(mission: Mission): AudioOverrides {
  const m = mission.modifiers;
  return {
    radioProfile: m.radio_profile || 'clean',
    shortwaveStatic: m.shortwave_static ?? 0,
    crackle: m.crackle ?? 0,
    hum: m.hum ?? 0,
    tuningSweep: m.tuning_sweep ?? false,
    tubeWarmup: m.tube_warmup ?? false,
    chirp: m.chirp ?? 0,
    fistJitter: m.fist_jitter ?? 0,
  };
}

interface MissionConsoleProps {
  mission: Mission;
  operatorCallsign?: string;
  onAttemptSubmitted: (result: AttemptResult) => void;
  onMissionRegenerated?: (mission: Mission) => void;
}

export const MissionConsole: React.FC<MissionConsoleProps> = ({
  mission,
  operatorCallsign,
  onAttemptSubmitted,
  onMissionRegenerated,
}) => {
  const [inputText, setInputText] = useState('');
  const [decodedText, setDecodedText] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeCharIndex, setActiveCharIndex] = useState<number | null>(null);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [genNotice, setGenNotice] = useState<string | null>(null);
  const [dfRemaining, setDfRemaining] = useState<number | null>(null);
  const [selectedPool, setSelectedPool] = useState<string[]>(mission.koch_pool);
  const [language, setLanguage] = useState<string>(mission.language || 'english');
  const [charWpm, setCharWpm] = useState<number>(mission.character_wpm);
  const [effWpm, setEffWpm] = useState<number>(mission.effective_wpm);
  const [showAllKoch, setShowAllKoch] = useState(false);
  const [showAdvancedAudio, setShowAdvancedAudio] = useState(false);
  const [audioOpts, setAudioOpts] = useState<AudioOverrides>(() => defaultAudioFromMission(mission));
  const logbookRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    cwEngine.stopPlayback();
    setInputText('');
    setDecodedText('');
    setIsPlaying(false);
    setActiveCharIndex(null);
    setResult(null);
    setError(null);
    setDfRemaining(mission.df_timer_seconds ?? null);
    setSelectedPool(mission.koch_pool);
    setLanguage(mission.language || 'english');
    setCharWpm(mission.character_wpm);
    setEffWpm(mission.effective_wpm);
    setAudioOpts(defaultAudioFromMission(mission));
  }, [
    mission.id,
    mission.df_timer_seconds,
    mission.koch_pool,
    mission.language,
    mission.character_wpm,
    mission.effective_wpm,
    mission.modifiers,
  ]);

  useEffect(() => {
    if (dfRemaining === null || dfRemaining <= 0 || result?.passed) return;
    const id = window.setInterval(() => {
      setDfRemaining((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [dfRemaining, result?.passed]);

  const handlePlayTraffic = () => {
    setIsPlaying(true);
    setActiveCharIndex(null);
    logbookRef.current?.focus();
    cwEngine.play({
      text: mission.traffic_text,
      characterWpm: charWpm,
      effectiveWpm: Math.min(effWpm, charWpm),
      pitchHz: mission.modifiers.pitch_hz || 680,
      qrn: mission.modifiers.qrn,
      qsb: mission.modifiers.qsb,
      qrm: mission.modifiers.qrm,
      radioProfile: audioOpts.radioProfile,
      shortwaveStatic: audioOpts.shortwaveStatic,
      crackle: audioOpts.crackle,
      hum: audioOpts.hum,
      tuningSweep: audioOpts.tuningSweep,
      tubeWarmup: audioOpts.tubeWarmup,
      chirp: audioOpts.chirp,
      fistJitter: audioOpts.fistJitter,
      onCharStart: (idx) => setActiveCharIndex(idx),
      onComplete: () => {
        setIsPlaying(false);
        setActiveCharIndex(null);
      },
    });
  };

  const handleStopTraffic = () => {
    cwEngine.stopPlayback();
    setIsPlaying(false);
    setActiveCharIndex(null);
  };

  const toggleKochLetter = (ch: string) => {
    setSelectedPool((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch],
    );
  };

  const handleRegenerate = async () => {
    if (!onMissionRegenerated || regenerating || selectedPool.length < 2) return;
    setRegenerating(true);
    setError(null);
    setGenNotice(null);
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mission_id: mission.id,
          operation_id: mission.operation_id,
          koch_pool: selectedPool,
          language,
          prompt: mission.prompt || mission.briefing,
          system_prompt: mission.system_prompt,
          cipher: mission.cipher,
          character_wpm: charWpm,
          effective_wpm: Math.min(effWpm, charWpm),
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data: GenerateResponse = await res.json();
      const seedLabel = data.seed !== undefined ? ` (seed: ${data.seed})` : '';
      if (data.used_fallback) {
        setGenNotice(
          `New practice intercept generated using code groups${seedLabel} — limited characters selected, so full words were unavailable.`,
        );
      } else {
        setGenNotice(`New practice intercept generated deterministically${seedLabel}.`);
      }
      onMissionRegenerated(data.mission);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to regenerate traffic');
    } finally {
      setRegenerating(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/attempts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mission_id: mission.id,
          operator_id: operatorCallsign || undefined,
          submitted: inputText,
          decoded_submitted: mission.cipher ? decodedText : undefined,
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data: AttemptResult = await res.json();
      setResult(data);
      onAttemptSubmitted(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to grade attempt');
    } finally {
      setSubmitting(false);
    }
  };

  const targetPrompt =
    mission.mode === 'qso'
      ? mission.response_text || mission.traffic_text
      : mission.traffic_text;

  return (
    <div className="panel">
      <div className="console-header">
        <div>
          <h1>{mission.title}</h1>
          <div className="telemetry-strip">
            <span className="badge badge-mode">MODE: {mission.mode.toUpperCase()}</span>
            {mission.cipher && (
              <span className="badge badge-mode">
                CIPHER: {mission.cipher.type.replace(/_/g, ' ').toUpperCase()}
              </span>
            )}
            {mission.callsign && <span className="badge">STATION: {mission.callsign}</span>}
            {mission.frequency_mhz && (
              <span className="badge">FREQ: {mission.frequency_mhz.toFixed(3)} MHz</span>
            )}
            {operatorCallsign && <span className="badge badge-pass">OP: {operatorCallsign}</span>}
            <span className="badge">
              SPEED: {charWpm} WPM (EFF {Math.min(effWpm, charWpm)})
            </span>
            <span className="badge">PASS: {Math.round(mission.pass_threshold * 100)}%</span>
            {mission.modifiers.qrn > 0 && (
              <span className="badge">QRN {Math.round(mission.modifiers.qrn * 100)}%</span>
            )}
            {mission.modifiers.qsb > 0 && (
              <span className="badge">QSB {Math.round(mission.modifiers.qsb * 100)}%</span>
            )}
            {mission.modifiers.qrm > 0 && (
              <span className="badge">QRM {Math.round(mission.modifiers.qrm * 100)}%</span>
            )}
            {audioOpts.radioProfile && audioOpts.radioProfile !== 'clean' && (
              <span className="badge">
                RX: {audioOpts.radioProfile.replace(/_/g, ' ').toUpperCase()}
              </span>
            )}
          </div>
        </div>

        {dfRemaining !== null && (
          <div className={`df-timer ${dfRemaining <= 20 ? 'urgent' : ''}`}>
            DF TRIANGULATION: {dfRemaining}s
          </div>
        )}
      </div>

      <MissionSceneCard mission={mission} />

      <div className="briefing-box">{mission.briefing}</div>

      <div className="keyer-box" style={{ marginTop: 0, marginBottom: '1rem', padding: '0.75rem 0.9rem' }}>
        <div className="controls-row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
          <span className="sidebar-section-title" style={{ margin: 0 }}>
            Practice Letters ({selectedPool.length} selected) &amp; Procedural Traffic
          </span>
          <div className="controls-row" style={{ marginBottom: 0 }}>
            <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              Char WPM:
              <input
                type="number"
                min={5}
                max={50}
                value={charWpm}
                onChange={(e) => {
                  const next = Math.max(5, Math.min(50, Number(e.target.value) || 5));
                  setCharWpm(next);
                  if (effWpm > next) setEffWpm(next);
                }}
                className="btn"
                style={{ width: '62px', padding: '0.25rem 0.4rem', fontSize: '0.78rem' }}
              />
            </label>
            <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              Eff WPM:
              <input
                type="number"
                min={3}
                max={charWpm}
                value={Math.min(effWpm, charWpm)}
                onChange={(e) => {
                  const next = Math.max(3, Math.min(charWpm, Number(e.target.value) || 3));
                  setEffWpm(next);
                }}
                className="btn"
                style={{ width: '62px', padding: '0.25rem 0.4rem', fontSize: '0.78rem' }}
              />
            </label>
            <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              Lang:
              <select
                className="btn"
                style={{ padding: '0.25rem 0.5rem', fontSize: '0.78rem' }}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option value="english">English</option>
                <option value="german">German</option>
                <option value="french">French</option>
                <option value="russian">Russian</option>
              </select>
            </label>
            <button
              type="button"
              className="btn"
              style={{ padding: '0.25rem 0.6rem', fontSize: '0.78rem' }}
              onClick={() => setShowAllKoch((v) => !v)}
            >
              {showAllKoch ? 'Compact Pool' : 'Customize Letters'}
            </button>
            {onMissionRegenerated && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
                onClick={handleRegenerate}
                disabled={isPlaying || regenerating || selectedPool.length < 2}
                title="Attempts to generate real words and radio abbreviations from your selected characters; falls back to code groups when few letters are selected."
              >
                {regenerating ? 'Generating...' : 'Generate Traffic'}
              </button>
            )}
          </div>
        </div>

        {showAllKoch && (
          <div className="controls-row" style={{ marginBottom: '0.5rem' }}>
            <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1 }}>
              Koch Sequence ({selectedPool.length}):
              <input
                type="range"
                min={2}
                max={KOCH_ORDER.length}
                value={Math.max(2, Math.min(KOCH_ORDER.length, selectedPool.length))}
                onChange={(e) => setSelectedPool(KOCH_ORDER.slice(0, Number(e.target.value)))}
                className="disk-slider"
                style={{ maxWidth: '220px' }}
              />
            </label>
          </div>
        )}

        <div className="koch-pool" style={{ margin: '0.25rem 0 0 0' }}>
          {(showAllKoch ? KOCH_ORDER : selectedPool).map((ch) => {
            const active = selectedPool.includes(ch);
            return (
              <button
                key={ch}
                type="button"
                onClick={() => toggleKochLetter(ch)}
                className="koch-chip"
                title={active ? `Remove ${ch}` : `Add ${ch}`}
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

        {genNotice && (
          <div className="campaign-meta" style={{ marginTop: '0.5rem', color: 'var(--accent-amber)' }}>
            {genNotice}
          </div>
        )}
      </div>

      {(mission.mode === 'receive' || mission.mode === 'qso') && (
        <div className="controls-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handlePlayTraffic}
            disabled={isPlaying}
          >
            {isPlaying ? 'Receiving Signal...' : 'Play CW Intercept'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={handleStopTraffic}
            disabled={!isPlaying}
          >
            Stop Audio
          </button>
          <button
            type="button"
            className="btn"
            aria-expanded={showAdvancedAudio}
            onClick={() => setShowAdvancedAudio((v) => !v)}
          >
            {showAdvancedAudio ? 'Hide Advanced Audio' : 'Advanced Audio'}
          </button>
          <span className={`signal-lamp ${activeCharIndex !== null ? 'lit' : ''}`} />
          {isPlaying && activeCharIndex !== null && (
            <span className="campaign-meta">
              Copying character #{activeCharIndex + 1}
            </span>
          )}
        </div>
      )}

      {(mission.mode === 'receive' || mission.mode === 'qso') && showAdvancedAudio && (
        <div className="keyer-box" style={{ marginTop: 0, marginBottom: '1rem', padding: '0.75rem 0.9rem' }}>
          <div className="controls-row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <span className="sidebar-section-title" style={{ margin: 0 }}>
              Receiver &amp; Radio Audio Settings
            </span>
            <button
              type="button"
              className="btn"
              style={{ padding: '0.25rem 0.6rem', fontSize: '0.78rem' }}
              onClick={() => setAudioOpts(defaultAudioFromMission(mission))}
              disabled={isPlaying}
            >
              Reset Defaults
            </button>
          </div>

          <div className="controls-row" style={{ flexWrap: 'wrap', gap: '0.75rem 1.25rem' }}>
            <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              Radio Profile:
              <select
                className="btn"
                style={{ padding: '0.25rem 0.5rem', fontSize: '0.78rem' }}
                value={audioOpts.radioProfile}
                disabled={isPlaying}
                onChange={(e) =>
                  setAudioOpts((prev) => ({
                    ...prev,
                    radioProfile: e.target.value as RadioProfile,
                  }))
                }
              >
                <option value="clean">Clean Sidetone</option>
                <option value="tube_1940s">1940s Tube Receiver</option>
                <option value="b2_suitcase">B2 Suitcase Transceiver</option>
              </select>
            </label>

            <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <input
                type="checkbox"
                checked={audioOpts.tuningSweep}
                disabled={isPlaying}
                onChange={(e) =>
                  setAudioOpts((prev) => ({ ...prev, tuningSweep: e.target.checked }))
                }
              />
              Tuning Sweep
            </label>

            <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <input
                type="checkbox"
                checked={audioOpts.tubeWarmup}
                disabled={isPlaying}
                onChange={(e) =>
                  setAudioOpts((prev) => ({ ...prev, tubeWarmup: e.target.checked }))
                }
              />
              Tube Warmup
            </label>
          </div>

          <div className="controls-row" style={{ flexWrap: 'wrap', gap: '0.6rem 1.25rem', marginBottom: 0 }}>
            {(
              [
                ['shortwaveStatic', 'Shortwave Static'],
                ['crackle', 'Atmospheric Crackle'],
                ['hum', 'Mains Hum'],
                ['chirp', 'Keying Chirp'],
                ['fistJitter', 'Fist Jitter'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="campaign-meta"
                style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: '220px' }}
              >
                <span style={{ minWidth: '120px' }}>
                  {label} ({Math.round(audioOpts[key] * 100)}%)
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audioOpts[key]}
                  disabled={isPlaying}
                  onChange={(e) =>
                    setAudioOpts((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                  }
                  className="disk-slider"
                  style={{ maxWidth: '120px' }}
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {(mission.mode === 'send' || mission.mode === 'qso') && (
        <div className="briefing-box" style={{ borderLeftColor: 'var(--pass-green)' }}>
          <strong>TRANSMIT TARGET:</strong>{' '}
          <span style={{ letterSpacing: '0.15em', fontSize: '1.05rem' }}>{targetPrompt}</span>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <label htmlFor="logbook" className="sidebar-section-title" style={{ display: 'block' }}>
          {mission.mode === 'receive' ? 'Operator Copy Logbook' : 'Transmitted Logbook'}
        </label>
        <textarea
          ref={logbookRef}
          id="logbook"
          className="logbook-input"
          value={inputText}
          onChange={(e) => setInputText(e.target.value.toUpperCase())}
          placeholder={
            mission.mode === 'receive'
              ? 'TYPE INTERCEPTED CHARACTERS HERE...'
              : 'KEY WITH SPACEBAR OR Z/X PADDLES (OR TYPE TO TEST)...'
          }
          disabled={dfRemaining === 0}
        />

        {(mission.mode === 'send' || mission.mode === 'qso') && (
          <KeyerPad
            characterWpm={charWpm}
            pitchHz={mission.modifiers.pitch_hz || 680}
            value={inputText}
            onChange={setInputText}
            disabled={dfRemaining === 0}
          />
        )}

        {mission.cipher && (
          <>
            <CipherWorkbench
              initialCipher={mission.cipher}
              sourceText={inputText}
              onApplyDecoded={(decoded) => setDecodedText(decoded)}
            />
            <div style={{ marginTop: '0.9rem' }}>
              <label
                htmlFor="decoded-logbook"
                className="sidebar-section-title"
                style={{ display: 'block' }}
              >
                Decoded Plaintext Logbook
              </label>
              <input
                id="decoded-logbook"
                type="text"
                className="logbook-input"
                style={{ minHeight: 'unset', padding: '0.65rem 0.75rem' }}
                value={decodedText}
                onChange={(e) => setDecodedText(e.target.value.toUpperCase())}
                placeholder="DECODE THE INTERCEPTED CIPHERTEXT ABOVE..."
                disabled={dfRemaining === 0}
              />
            </div>
          </>
        )}

        <div className="controls-row" style={{ marginTop: '0.9rem', marginBottom: 0 }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={
              submitting ||
              !inputText.trim() ||
              (Boolean(mission.cipher) && !decodedText.trim()) ||
              dfRemaining === 0
            }
          >
            {submitting ? 'Grading...' : 'Submit Traffic Log'}
          </button>
          {dfRemaining === 0 && (
            <span style={{ color: 'var(--warn-red)', fontSize: '0.85rem' }}>
              DF van triangulated your position! Reset mission to try again.
            </span>
          )}
        </div>
      </form>

      {error && (
        <p style={{ color: 'var(--warn-red)', marginTop: '0.75rem' }}>
          Error: {error}
        </p>
      )}

      {result && (
        <div className={`scorecard ${result.passed ? 'passed' : 'failed'}`}>
          <div className="scorecard-header">
            <strong>
              {result.passed ? 'MISSION PASSED — TRAFFIC VERIFIED' : 'BELOW THRESHOLD — RE-INTERCEPT'}
            </strong>
            <span className={`badge ${result.passed ? 'badge-pass' : ''}`}>
              {Math.round(result.accuracy * 100)}% ({result.correct_chars}/{result.total_chars})
            </span>
          </div>
          <div className="campaign-meta">
            <div>Expected CW: {result.expected}</div>
            <div>Submitted CW: {result.submitted || '—'}</div>
            {result.expected_plaintext && (
              <>
                <div style={{ marginTop: '0.35rem' }}>
                  Cipher Decode:{' '}
                  <strong>
                    {Math.round((result.cipher_accuracy ?? 0) * 100)}% (
                    {result.cipher_passed ? 'DECODED' : 'INCORRECT'})
                  </strong>
                </div>
                <div>Expected Plaintext: {result.expected_plaintext}</div>
                <div>Submitted Plaintext: {result.submitted_plaintext || '—'}</div>
              </>
            )}
          </div>
          {Object.keys(result.missed_chars).length > 0 && (
            <div className="missed-list">
              <span className="campaign-meta">Missed characters:</span>
              {Object.entries(result.missed_chars).map(([ch, count]) => (
                <span key={ch} className="badge">
                  {ch} ×{count}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="attribution">
        <span>
          Mission Author:{' '}
          <a
            href={`https://github.com/${encodeURIComponent(mission.author_github)}`}
            target="_blank"
            rel="noreferrer"
            className="author-link"
          >
            <strong>@{mission.author_github}</strong>
          </a>
          {mission.author_callsign ? ` (${mission.author_callsign})` : ''}
        </span>
        <span>Operation Content: CC BY-SA 4.0</span>
      </div>
    </div>
  );
};
