import React from 'react';
import { Campaign, Mission, ProgressEntry } from '../types';
import { CampaignSection } from './CampaignSection';

interface HomePageProps {
  campaigns: Campaign[];
  progress: Record<string, ProgressEntry>;
  loading: boolean;
  error: string | null;
  onSelectMission: (mission: Mission) => void;
  onSelectCampaign: (campaign: Campaign) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  campaigns,
  progress,
  loading,
  error,
  onSelectMission,
  onSelectCampaign,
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
            <strong>Koch &amp; Farnsworth CW</strong>
            <span>
              PARIS-standard Web Audio sidetone with customizable letter pools and character/effective
              WPM.
            </span>
          </div>
          <div className="home-pillar">
            <strong>1940s Shortwave Audio</strong>
            <span>
              B2 suitcase tube saturation, switch-on warmup, tuning sweeps, QRN crackle, QSB fading,
              and faint band traffic.
            </span>
          </div>
          <div className="home-pillar">
            <strong>Keying &amp; Field Ciphers</strong>
            <span>
              Copy intercepts, key replies with Spacebar or Z/X paddles, and decode Caesar, Vigenère,
              OTP, and Enigma traffic.
            </span>
          </div>
        </div>
      </section>

      {loading && (
        <div className="panel">
          <p className="campaign-meta">Tuning receiver and loading campaigns...</p>
        </div>
      )}

      {error && (
        <div className="panel">
          <p style={{ color: 'var(--warn-red)', margin: 0 }}>{error}</p>
        </div>
      )}

      {!loading && !error && campaigns.length > 0 && (
        <div className="home-section-header">
          <div>
            <div className="home-hero-badge" style={{ marginBottom: '0.15rem' }}>
              OPERATIONAL THEATERS
            </div>
            <h2 className="home-section-title">Campaigns</h2>
          </div>
          <span className="badge">
            {campaigns.length} {campaigns.length === 1 ? 'Campaign' : 'Campaigns'} Available
          </span>
        </div>
      )}

      {campaigns.map((camp) => (
        <CampaignSection
          key={camp.id}
          campaign={camp}
          progress={progress}
          onSelectMission={onSelectMission}
          onSelectCampaign={onSelectCampaign}
        />
      ))}

      <section className="panel contribute-panel">
        <div className="contribute-content">
          <div>
            <div className="home-hero-badge" style={{ marginBottom: '0.25rem' }}>
              OPEN SOURCE // GITHUB REPOSITORY
            </div>
            <h2 style={{ margin: '0 0 0.4rem 0', color: 'var(--accent-amber)', fontSize: '1.15rem' }}>
              Contribute Historical Campaigns
            </h2>
            <p className="campaign-meta" style={{ margin: 0, maxWidth: '780px' }}>
              Campaigns and missions are community-contributed YAML files in{' '}
              <code>campaigns/</code> (licensed under CC BY-SA 4.0). Submit a pull request on GitHub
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
              href="https://github.com/kringen/brasskeyops/tree/main/campaigns"
              target="_blank"
              rel="noreferrer"
              className="btn"
            >
              Campaign Format &amp; Schema ↗
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};
