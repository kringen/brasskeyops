import React from 'react';
import { Mission, Operation, ProgressEntry } from '../types';
import { OperationSection } from './OperationSection';

interface HomePageProps {
  operations: Operation[];
  progress: Record<string, ProgressEntry>;
  loading: boolean;
  error: string | null;
  onSelectMission: (mission: Mission) => void;
  onSelectOperation: (operation: Operation) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  operations,
  progress,
  loading,
  error,
  onSelectMission,
  onSelectOperation,
}) => {
  return (
    <div className="home-container">
      <section className="panel home-hero">
        <div className="home-hero-grid">
          <div className="home-hero-copy">
            <div className="home-hero-badge">SIGNALS INTELLIGENCE // CW TRAINER</div>
            <h1 className="home-hero-title">Brass Key Ops</h1>
            <p className="home-hero-subtitle">
              <strong>Intercept. Decode. Respond.</strong> — Built to make learning Morse code
              exciting while exploring how wartime encryption and ciphers work. Step into a
              1940s signals intelligence post to practice Koch-method CW progression with Farnsworth
              spacing over authentic shortwave tube radio audio, transmit on a straight key or
              iambic paddles, and get hands-on with how Caesar shifts, Vigenère grids, One-Time
              Pads, and Wehrmacht Enigma I protect and reveal secret traffic.
            </p>
          </div>

          <div className="home-hero-media">
            <img
              src="/images/radio-operator-brass-key-home.jpeg"
              alt="WWII Radio Operator at Brass Straight Key"
              className="home-hero-img"
            />
          </div>
        </div>

        <div className="home-pillars">
          <div className="home-pillar">
            <strong>1. Intercept — Learn Morse Code by Ear</strong>
            <span>
              Copy live Morse code missions that start with just two letters and add new characters
              as you improve, with adjustable speed and realistic 1940s shortwave radio audio.
            </span>
          </div>
          <div className="home-pillar">
            <strong>2. Decode — Crack Wartime Ciphers</strong>
            <span>
              Decrypt intercepted traffic using interactive field tools, including a Brass Cipher
              Disk, Vigenère grid, One-Time Pad, and a 3-rotor Enigma machine.
            </span>
          </div>
          <div className="home-pillar">
            <strong>3. Respond — Key &amp; Transmit Back</strong>
            <span>
              Send replies using your Spacebar as a straight telegraph key or Z/X keys as dual
              paddles, racing the German direction-finder timer to complete each mission.
            </span>
          </div>
        </div>
      </section>

      {loading && (
        <div className="panel">
          <p className="campaign-meta">Tuning receiver and loading operations...</p>
        </div>
      )}

      {error && (
        <div className="panel">
          <p style={{ color: 'var(--warn-red)', margin: 0 }}>{error}</p>
        </div>
      )}

      {!loading && !error && operations.length > 0 && (
        <div className="home-section-header">
          <div>
            <div className="home-hero-badge" style={{ marginBottom: '0.15rem' }}>
              OPERATIONAL THEATERS
            </div>
            <h2 className="home-section-title">Operations</h2>
          </div>
          <span className="badge">
            {operations.length} {operations.length === 1 ? 'Operation' : 'Operations'} Available
          </span>
        </div>
      )}

      {operations.map((op) => (
        <OperationSection
          key={op.id}
          operation={op}
          progress={progress}
          onSelectMission={onSelectMission}
          onSelectOperation={onSelectOperation}
        />
      ))}

      <section className="panel contribute-panel">
        <div className="contribute-content">
          <div>
            <div className="home-hero-badge" style={{ marginBottom: '0.25rem' }}>
              OPEN SOURCE // GITHUB REPOSITORY
            </div>
            <h2 style={{ margin: '0 0 0.4rem 0', color: 'var(--accent-amber)', fontSize: '1.15rem' }}>
              Contribute Historical Operations
            </h2>
            <p className="campaign-meta" style={{ margin: 0, maxWidth: '780px' }}>
              Operations and missions are community-contributed YAML files in{' '}
              <code>operations/</code> (licensed under CC BY-SA 4.0). Submit a pull request on GitHub
              to add new theaters, Koch-gated missions, recon photos, and ciphers — with your{' '}
              <code>author_github</code> and amateur radio <code>author_callsign</code> credited on
              every mission briefing.
            </p>
          </div>
          <div className="contribute-actions">
            <a
              href="https://github.com/kringen/brasskeyops"
              target="_blank"
              rel="noreferrer"
              className="btn btn-primary"
            >
              View on GitHub ↗
            </a>
            <a
              href="https://github.com/kringen/brasskeyops/tree/main/operations"
              target="_blank"
              rel="noreferrer"
              className="btn"
            >
              Operation Format &amp; Schema ↗
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};
