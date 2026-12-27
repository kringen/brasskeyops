import React, { useEffect, useState } from 'react';
import { cwEngine } from '../audio/cwEngine';
import { AttemptResult, GenerateResponse, Mission } from '../types';
import { CipherWorkbench } from './CipherWorkbench';
import { KeyerPad } from './KeyerPad';

interface MissionConsoleProps {
  mission: Mission;
  onAttemptSubmitted: (result: AttemptResult) => void;
  onMissionRegenerated?: (mission: Mission) => void;
}

export const MissionConsole: React.FC<MissionConsoleProps> = ({
  mission,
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
  const [dfRemaining, setDfRemaining] = useState<number | null>(null);

  useEffect(() => {
    cwEngine.stopPlayback();
    setInputText('');
    setDecodedText('');
    setIsPlaying(false);
    setActiveCharIndex(null);
    setResult(null);
    setError(null);
    setDfRemaining(mission.df_timer_seconds ?? null);
  }, [mission.id, mission.df_timer_seconds]);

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
    cwEngine.play({
      text: mission.traffic_text,
      characterWpm: mission.character_wpm,
      effectiveWpm: mission.effective_wpm,
      pitchHz: mission.modifiers.pitch_hz || 680,
      qrn: mission.modifiers.qrn,
      qsb: mission.modifiers.qsb,
      qrm: mission.modifiers.qrm,
      radioProfile: mission.modifiers.radio_profile,
      shortwaveStatic: mission.modifiers.shortwave_static,
      crackle: mission.modifiers.crackle,
      hum: mission.modifiers.hum,
      tuningSweep: mission.modifiers.tuning_sweep,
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

  const handleRegenerate = async () => {
    if (!onMissionRegenerated || regenerating) return;
    setRegenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mission_id: mission.id,
          koch_pool: mission.koch_pool,
          prompt: mission.prompt,
          cipher: mission.cipher,
          character_wpm: mission.character_wpm,
          effective_wpm: mission.effective_wpm,
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data: GenerateResponse = await res.json();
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
            {mission.callsign && <span className="badge">CALLSIGN: {mission.callsign}</span>}
            <span className="badge">
              SPEED: {mission.character_wpm} WPM (EFF {mission.effective_wpm})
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
            {mission.modifiers.radio_profile && mission.modifiers.radio_profile !== 'clean' && (
              <span className="badge">
                RX: {mission.modifiers.radio_profile.replace(/_/g, ' ').toUpperCase()}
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

      <div className="briefing-box">{mission.briefing}</div>

      <div className="koch-pool">
        <span className="campaign-meta" style={{ marginRight: '0.35rem' }}>
          KOCH POOL:
        </span>
        {mission.koch_pool.map((ch) => (
          <span key={ch} className="koch-chip">
            {ch}
          </span>
        ))}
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
          {mission.prompt && onMissionRegenerated && (
            <button
              type="button"
              className="btn"
              onClick={handleRegenerate}
              disabled={isPlaying || regenerating}
            >
              {regenerating ? 'Generating...' : 'Regenerate AI Traffic'}
            </button>
          )}
          <span className={`signal-lamp ${activeCharIndex !== null ? 'lit' : ''}`} />
          {isPlaying && activeCharIndex !== null && (
            <span className="campaign-meta">
              Copying character #{activeCharIndex + 1}
            </span>
          )}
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
            characterWpm={mission.character_wpm}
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
          Mission Author: <strong>@{mission.author_github}</strong>
          {mission.author_callsign ? ` (${mission.author_callsign})` : ''}
        </span>
        <span>Campaign Content: CC BY-SA 4.0</span>
      </div>
    </div>
  );
};
