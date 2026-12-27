import React, { useEffect, useState } from 'react';
import { CipherWorkbench } from './components/CipherWorkbench';
import { MissionConsole } from './components/MissionConsole';
import { PracticeGenerator } from './components/PracticeGenerator';
import { AttemptResult, Campaign, Mission, ProgressEntry } from './types';

export const App: React.FC = () => {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selectedMission, setSelectedMission] = useState<Mission | null>(null);
  const [progress, setProgress] = useState<Record<string, ProgressEntry>>({});
  const [theme, setTheme] = useState<'blackout' | 'paper'>('blackout');
  const [showCipherLab, setShowCipherLab] = useState(false);
  const [showPracticeGen, setShowPracticeGen] = useState(false);
  const [generatedNotice, setGeneratedNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme === 'paper' ? 'paper' : '';
  }, [theme]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [campRes, progRes] = await Promise.all([
          fetch('/api/campaigns'),
          fetch('/api/progress'),
        ]);
        if (!campRes.ok) {
          throw new Error(`Failed to load campaigns (HTTP ${campRes.status})`);
        }
        const campData: Campaign[] = await campRes.json();
        setCampaigns(campData);
        if (campData.length > 0 && campData[0].missions.length > 0) {
          setSelectedMission(campData[0].missions[0]);
        }
        if (progRes.ok) {
          const progData: Record<string, ProgressEntry> = await progRes.json();
          setProgress(progData);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach Brass Key Ops API');
      } finally {
        setLoading(false);
      }
    };
    void loadData();
  }, []);

  const handleAttemptSubmitted = async (_result: AttemptResult) => {
    try {
      const res = await fetch('/api/progress');
      if (res.ok) {
        const progData: Record<string, ProgressEntry> = await res.json();
        setProgress(progData);
      }
    } catch {
      // Non-fatal progress refresh error
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-title">Brass Key Ops</span>
          <span className="brand-tagline">Intercept. Decode. Respond.</span>
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className={`btn ${showPracticeGen ? 'btn-primary' : ''}`}
            onClick={() => setShowPracticeGen((v) => !v)}
          >
            {showPracticeGen ? 'Close AI Practice' : 'AI Practice'}
          </button>
          <button
            type="button"
            className={`btn ${showCipherLab ? 'btn-primary' : ''}`}
            onClick={() => setShowCipherLab((v) => !v)}
          >
            {showCipherLab ? 'Close Cipher Lab' : 'Cipher Lab'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setTheme((t) => (t === 'blackout' ? 'paper' : 'blackout'))}
          >
            {theme === 'blackout' ? 'Switch to Logbook Paper' : 'Switch to Blackout Room'}
          </button>
        </div>
      </header>

      <main className="layout">
        <aside className="panel">
          <h3 className="sidebar-section-title">Historical Campaigns</h3>
          {loading && <p className="campaign-meta">Tuning receiver...</p>}
          {error && <p style={{ color: 'var(--warn-red)' }}>{error}</p>}

          {campaigns.map((camp) => (
            <div key={camp.id} style={{ marginBottom: '1.25rem' }}>
              <div className="campaign-header">
                <h2>{camp.title}</h2>
                <div className="campaign-meta">
                  {camp.era} · {camp.theater}
                </div>
                <p className="campaign-meta" style={{ marginTop: '0.4rem', marginBottom: 0 }}>
                  {camp.description}
                </p>
              </div>

              <div className="mission-list">
                {camp.missions.map((m) => {
                  const prog = progress[m.id];
                  const isActive = selectedMission?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`mission-item ${isActive ? 'active' : ''}`}
                      onClick={() => setSelectedMission(m)}
                    >
                      <div className="mission-item-top">
                        <span>{m.title}</span>
                        {prog?.passed && <span className="badge badge-pass">PASS</span>}
                      </div>
                      <div className="mission-item-sub">
                        <span>
                          {m.mode.toUpperCase()} · {m.character_wpm}/{m.effective_wpm} WPM
                        </span>
                        {prog ? (
                          <span>Best: {Math.round(prog.best_accuracy * 100)}%</span>
                        ) : (
                          <span>Koch: {m.koch_pool.length}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {showPracticeGen && (
            <PracticeGenerator
              activeCampaignId={campaigns[0]?.id}
              defaultSystemPrompt={campaigns[0]?.system_prompt}
              onMissionGenerated={(mission, generatedBy, claudeError) => {
                setSelectedMission(mission);
                if (generatedBy === 'claude') {
                  setGeneratedNotice('Intercept generated by Claude AI.');
                } else if (claudeError) {
                  setGeneratedNotice(`Fallback used — Claude error: ${claudeError}`);
                } else {
                  setGeneratedNotice(
                    'Generated locally (set ANTHROPIC_API_KEY in .env for Claude AI).',
                  );
                }
              }}
            />
          )}
          {generatedNotice && (
            <div className="briefing-box" style={{ marginBottom: 0 }}>
              {generatedNotice}
            </div>
          )}
          {showCipherLab && (
            <div className="panel">
              <CipherWorkbench standalone />
            </div>
          )}
          {selectedMission ? (
            <MissionConsole
              mission={selectedMission}
              onAttemptSubmitted={handleAttemptSubmitted}
              onMissionRegenerated={(mission) => setSelectedMission(mission)}
            />
          ) : (
            <div className="panel">
              <p className="campaign-meta">Select a mission from the campaign roster to begin.</p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
