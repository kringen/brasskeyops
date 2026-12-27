import React, { useEffect, useRef, useState } from 'react';
import { cwEngine } from '../audio/cwEngine';
import { KeyerMode, MorseKeyer } from '../audio/keyer';

interface KeyerPadProps {
  characterWpm: number;
  pitchHz: number;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}

export const KeyerPad: React.FC<KeyerPadProps> = ({
  characterWpm,
  pitchHz,
  value,
  onChange,
  disabled = false,
}) => {
  const [mode, setMode] = useState<KeyerMode>('straight');
  const [pattern, setPattern] = useState('');
  const [keyDown, setKeyDown] = useState(false);

  const valueRef = useRef(value);
  valueRef.current = value;

  const keyerRef = useRef<MorseKeyer | null>(null);

  useEffect(() => {
    const keyer = new MorseKeyer(cwEngine, {
      onPatternChange: (pat) => setPattern(pat),
      onDecodedChar: (ch) => {
        if (ch) {
          onChange(valueRef.current + ch);
        }
      },
      onWordSpace: () => {
        if (valueRef.current.length > 0 && !valueRef.current.endsWith(' ')) {
          onChange(valueRef.current + ' ');
        }
      },
      onKeyStateChange: (down) => setKeyDown(down),
    });
    keyerRef.current = keyer;
    return () => keyer.reset();
  }, [onChange]);

  useEffect(() => {
    keyerRef.current?.configure(characterWpm, pitchHz, mode);
  }, [characterWpm, pitchHz, mode]);

  useEffect(() => {
    if (disabled) return;

    const isTextInput = (el: EventTarget | null) =>
      el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTextInput(e.target) || e.repeat) return;
      if (mode === 'straight' && e.code === 'Space') {
        e.preventDefault();
        keyerRef.current?.straightKeyDown();
      } else if (mode === 'iambic' && e.code === 'KeyZ') {
        e.preventDefault();
        keyerRef.current?.paddleDown('dit');
      } else if (mode === 'iambic' && e.code === 'KeyX') {
        e.preventDefault();
        keyerRef.current?.paddleDown('dah');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (isTextInput(e.target)) return;
      if (mode === 'straight' && e.code === 'Space') {
        e.preventDefault();
        keyerRef.current?.straightKeyUp();
      } else if (mode === 'iambic' && e.code === 'KeyZ') {
        e.preventDefault();
        keyerRef.current?.paddleUp('dit');
      } else if (mode === 'iambic' && e.code === 'KeyX') {
        e.preventDefault();
        keyerRef.current?.paddleUp('dah');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [mode, disabled]);

  return (
    <div className="keyer-box">
      <div className="controls-row" style={{ justifyContent: 'space-between', marginBottom: '0.5rem' }}>
        <div className="controls-row" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className={`btn ${mode === 'straight' ? 'btn-primary' : ''}`}
            onClick={() => {
              keyerRef.current?.reset();
              setMode('straight');
            }}
          >
            Straight Key (Space)
          </button>
          <button
            type="button"
            className={`btn ${mode === 'iambic' ? 'btn-primary' : ''}`}
            onClick={() => {
              keyerRef.current?.reset();
              setMode('iambic');
            }}
          >
            Iambic Paddles (Z / X)
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span className={`signal-lamp ${keyDown ? 'lit' : ''}`} title="Keyer sidetone active" />
          <span className="campaign-meta">
            Pattern: <strong>{pattern || '—'}</strong>
          </span>
        </div>
      </div>

      {mode === 'straight' ? (
        <div className="keyer-paddles">
          <button
            type="button"
            disabled={disabled}
            className={`brass-key-btn ${keyDown ? 'pressed' : ''}`}
            onMouseDown={() => keyerRef.current?.straightKeyDown()}
            onMouseUp={() => keyerRef.current?.straightKeyUp()}
            onMouseLeave={() => keyerRef.current?.straightKeyUp()}
            onTouchStart={(e) => {
              e.preventDefault();
              keyerRef.current?.straightKeyDown();
            }}
            onTouchEnd={() => keyerRef.current?.straightKeyUp()}
          >
            BRASS STRAIGHT KEY — Hold [SPACE] or Click
          </button>
        </div>
      ) : (
        <div className="keyer-paddles">
          <button
            type="button"
            disabled={disabled}
            className={`brass-key-btn ${keyDown ? 'pressed' : ''}`}
            onMouseDown={() => keyerRef.current?.paddleDown('dit')}
            onMouseUp={() => keyerRef.current?.paddleUp('dit')}
            onMouseLeave={() => keyerRef.current?.paddleUp('dit')}
            onTouchStart={(e) => {
              e.preventDefault();
              keyerRef.current?.paddleDown('dit');
            }}
            onTouchEnd={() => keyerRef.current?.paddleUp('dit')}
          >
            DIT PADDLE (.) — [Z]
          </button>
          <button
            type="button"
            disabled={disabled}
            className={`brass-key-btn ${keyDown ? 'pressed' : ''}`}
            onMouseDown={() => keyerRef.current?.paddleDown('dah')}
            onMouseUp={() => keyerRef.current?.paddleUp('dah')}
            onMouseLeave={() => keyerRef.current?.paddleUp('dah')}
            onTouchStart={(e) => {
              e.preventDefault();
              keyerRef.current?.paddleDown('dah');
            }}
            onTouchEnd={() => keyerRef.current?.paddleUp('dah')}
          >
            DAH PADDLE (-) — [X]
          </button>
        </div>
      )}

      <div className="controls-row" style={{ marginBottom: 0 }}>
        <button
          type="button"
          className="btn"
          onClick={() => onChange(value.slice(0, -1))}
          disabled={disabled || value.length === 0}
        >
          Backspace
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            keyerRef.current?.reset();
            onChange('');
          }}
          disabled={disabled || value.length === 0}
        >
          Clear Log
        </button>
      </div>
    </div>
  );
};
