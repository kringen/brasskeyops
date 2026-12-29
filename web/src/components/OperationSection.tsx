import React from 'react';
import { Mission, Operation, ProgressEntry } from '../types';

interface OperationSectionProps {
  operation: Operation;
  progress: Record<string, ProgressEntry>;
  onSelectMission: (mission: Mission) => void;
  onSelectOperation?: (operation: Operation) => void;
}

export const OperationSection: React.FC<OperationSectionProps> = ({
  operation,
  progress,
  onSelectMission,
  onSelectOperation,
}) => {
  return (
    <section className="panel">
      <div className="home-campaign-header">
        <div>
          <div className="sidebar-section-title" style={{ marginBottom: '0.25rem' }}>
            {operation.era} · {operation.theater}
          </div>
          <h2 style={{ margin: '0 0 0.35rem 0', color: 'var(--accent-amber)' }}>
            {onSelectOperation ? (
              <a
                href={`/operations/${encodeURIComponent(operation.id)}`}
                className="author-link"
                onClick={(e) => {
                  e.preventDefault();
                  onSelectOperation(operation);
                }}
              >
                {operation.title}
              </a>
            ) : (
              operation.title
            )}
          </h2>
          <p className="campaign-meta" style={{ margin: 0 }}>
            {operation.description}
          </p>
        </div>
        <div className="campaign-meta" style={{ textAlign: 'right' }}>
          <div>{operation.missions.length} Missions</div>
          <div>
            By{' '}
            <a
              href={`https://github.com/${encodeURIComponent(operation.author_github)}`}
              target="_blank"
              rel="noreferrer"
              className="author-link"
            >
              @{operation.author_github}
            </a>
            {operation.author_callsign ? ` (${operation.author_callsign})` : ''}
          </div>
        </div>
      </div>

      <div className="mission-grid">
        {operation.missions.map((m) => {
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
