import React from 'react';
import { Campaign, Mission, ProgressEntry } from '../types';

interface CampaignSectionProps {
  campaign: Campaign;
  progress: Record<string, ProgressEntry>;
  onSelectMission: (mission: Mission) => void;
  onSelectCampaign?: (campaign: Campaign) => void;
}

export const CampaignSection: React.FC<CampaignSectionProps> = ({
  campaign,
  progress,
  onSelectMission,
  onSelectCampaign,
}) => {
  return (
    <section className="panel">
      <div className="home-campaign-header">
        <div>
          <div className="sidebar-section-title" style={{ marginBottom: '0.25rem' }}>
            {campaign.era} · {campaign.theater}
          </div>
          <h2 style={{ margin: '0 0 0.35rem 0', color: 'var(--accent-amber)' }}>
            {onSelectCampaign ? (
              <a
                href={`/campaigns/${encodeURIComponent(campaign.id)}`}
                className="author-link"
                onClick={(e) => {
                  e.preventDefault();
                  onSelectCampaign(campaign);
                }}
              >
                {campaign.title}
              </a>
            ) : (
              campaign.title
            )}
          </h2>
          <p className="campaign-meta" style={{ margin: 0 }}>
            {campaign.description}
          </p>
        </div>
        <div className="campaign-meta" style={{ textAlign: 'right' }}>
          <div>{campaign.missions.length} Missions</div>
          <div>
            By{' '}
            <a
              href={`https://github.com/${encodeURIComponent(campaign.author_github)}`}
              target="_blank"
              rel="noreferrer"
              className="author-link"
            >
              @{campaign.author_github}
            </a>
            {campaign.author_callsign ? ` (${campaign.author_callsign})` : ''}
          </div>
        </div>
      </div>

      <div className="mission-grid">
        {campaign.missions.map((m) => {
          const prog = progress[m.id];
          const thumb = m.images && m.images.length > 0 ? m.images[0] : m.image;
          return (
            <button
              key={m.id}
              type="button"
              className="mission-card"
              onClick={() => onSelectMission(m)}
            >
              <div className="mission-card-media">
                {thumb ? (
                  <img src={thumb} alt={m.title} className="mission-card-img" />
                ) : (
                  <div className="mission-card-placeholder">NO RECON PHOTO</div>
                )}
                <div className="mission-card-badges">
                  <span className="badge badge-mode">{m.mode.toUpperCase()}</span>
                  {m.cipher && (
                    <span className="badge">
                      {m.cipher.type.replace(/_/g, ' ').toUpperCase()}
                    </span>
                  )}
                  {prog?.passed && <span className="badge badge-pass">PASS</span>}
                </div>
              </div>

              <div className="mission-card-body">
                <div className="mission-card-title">{m.title}</div>
                <p className="mission-card-briefing">{m.briefing}</p>
                <div className="mission-card-footer">
                  <span>
                    {m.character_wpm}/{m.effective_wpm} WPM · Koch {m.koch_pool.length}
                  </span>
                  <span>
                    {prog ? `Best: ${Math.round(prog.best_accuracy * 100)}%` : 'Deploy →'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
