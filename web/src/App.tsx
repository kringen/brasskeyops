import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CampaignSection } from './components/CampaignSection';
import { CipherWorkbench } from './components/CipherWorkbench';
import { HomePage } from './components/HomePage';
import { MissionConsole } from './components/MissionConsole';
import { AttemptResult, Campaign, CipherType, Mission, ProgressEntry } from './types';

const CIPHER_HISTORY: Record<CipherType, { label: string; context: string }> = {
  caesar: {
    label: 'Caesar Shift (Brass Cipher Disk)',
    context:
      'Originating in Roman military dispatches, monoalphabetic shift disks were still carried in WWII for hasty tactical field alerts, patrol brevity codes, and training operators in basic frequency analysis.',
  },
  vigenere: {
    label: 'Vigenère Keyword (Tabula Recta)',
    context:
      'Once dubbed "le chiffre indéchiffrable," polyalphabetic substitution using a repeating keyword and a 26×26 Tabula Recta grid was widely used by field agents and resistance cells when mechanical cipher machines were unavailable.',
  },
  one_time_pad: {
    label: 'SOE Silk One-Time Pad',
    context:
      'Issued to Special Operations Executive (SOE) agents in Occupied France printed on concealed silk or flash paper. With a truly random, single-use key burned after decoding, the One-Time Pad is mathematically unbreakable.',
  },
  enigma: {
    label: 'Wehrmacht Enigma I (3-Rotor + Steckerbrett)',
    context:
      'The standard German Army and Luftwaffe electro-mechanical cipher machine. Daily key sheets specified rotor order (I–V), reflector (UKW-B/C), start positions, and Steckerbrett plugboard jumpers—cracked by Polish and Bletchley Park cryptanalysts.',
  },
};

function parseRoute(pathname: string): {
  page: 'home' | 'campaign' | 'mission' | 'cipher-lab';
  campaignId?: string;
  missionId?: string;
} {
  if (pathname === '/cipher-lab') {
    return { page: 'cipher-lab' };
  }
  const campMatch = pathname.match(/^\/campaigns\/([^/]+)$/);
  if (campMatch) {
    return { page: 'campaign', campaignId: decodeURIComponent(campMatch[1]) };
  }
  const missionMatch = pathname.match(/^\/missions\/([^/]+)$/);
  if (missionMatch) {
    return { page: 'mission', missionId: decodeURIComponent(missionMatch[1]) };
  }
  return { page: 'home' };
}

export const App: React.FC = () => {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [routePath, setRoutePath] = useState<string>(() => window.location.pathname);
  const [overrideMission, setOverrideMission] = useState<Mission | null>(null);
  const [progress, setProgress] = useState<Record<string, ProgressEntry>>({});
  const [theme, setTheme] = useState<'blackout' | 'paper'>('blackout');
  const [campaignsOpen, setCampaignsOpen] = useState(false);
  const [labCipherType, setLabCipherType] = useState<CipherType>('caesar');
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const [operatorCallsign, setOperatorCallsign] = useState<string>(
    () => window.localStorage.getItem('bko_callsign') || '',
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const route = useMemo(() => parseRoute(routePath), [routePath]);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoutePath(path);
    setOverrideMission(null);
    setCampaignsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCampaignsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCampaignsOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoutePath(window.location.pathname);
      setOverrideMission(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme === 'paper' ? 'paper' : '';
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem('bko_callsign', operatorCallsign);
  }, [operatorCallsign]);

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

  const activeCampaign = useMemo(() => {
    if (route.page === 'campaign' && route.campaignId) {
      return campaigns.find((c) => c.id === route.campaignId) ?? null;
    }
    if (route.page === 'mission' && route.missionId) {
      return campaigns.find((c) => c.missions.some((m) => m.id === route.missionId)) ?? null;
    }
    return null;
  }, [campaigns, route]);

  const selectedMission = useMemo(() => {
    if (route.page !== 'mission' || !route.missionId) return null;
    if (overrideMission && overrideMission.id.startsWith(route.missionId)) {
      return overrideMission;
    }
    for (const c of campaigns) {
      const found = c.missions.find((m) => m.id === route.missionId);
      if (found) return found;
    }
    return null;
  }, [campaigns, overrideMission, route]);

  const { prevMission, nextMission, missionIdx, missionTotal } = useMemo(() => {
    if (!activeCampaign || !route.missionId) {
      return { prevMission: null, nextMission: null, missionIdx: -1, missionTotal: 0 };
    }
    const idx = activeCampaign.missions.findIndex((m) => m.id === route.missionId);
    return {
      prevMission: idx > 0 ? activeCampaign.missions[idx - 1] : null,
      nextMission:
        idx >= 0 && idx < activeCampaign.missions.length - 1
          ? activeCampaign.missions[idx + 1]
          : null,
      missionIdx: idx,
      missionTotal: activeCampaign.missions.length,
    };
  }, [activeCampaign, route.missionId]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <a
          href="/"
          className="brand brand-btn"
          onClick={(e) => {
            e.preventDefault();
            navigate('/');
          }}
          title="Return to Home & Mission Grid"
        >
          <img
            src="/images/brass-key-ops-logo.png"
            alt="Brass Key Ops Logo"
            className="brand-logo"
          />
          <span className="brand-text">
            <span className="brand-title">Brass Key Ops</span>
            <span className="brand-tagline">Intercept. Decode. Respond.</span>
          </span>
        </a>

        <nav className="topnav" aria-label="Main navigation">
          <a
            href="/"
            className={`btn ${route.page === 'home' ? 'btn-primary' : ''}`}
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
          >
            Home
          </a>

          <div className="nav-dropdown" ref={dropdownRef}>
            <button
              type="button"
              className={`btn ${
                route.page === 'mission' || route.page === 'campaign' ? 'btn-primary' : ''
              }`}
              aria-expanded={campaignsOpen}
              aria-haspopup="menu"
              onClick={() => setCampaignsOpen((o) => !o)}
            >
              Campaigns ▾
            </button>
            {campaignsOpen && (
              <div className="nav-dropdown-menu" role="menu">
                {campaigns.length === 0 ? (
                  <div className="nav-dropdown-empty">No campaigns loaded</div>
                ) : (
                  campaigns.map((camp) => {
                    const firstMission = camp.missions[0];
                    const isCurrent = activeCampaign?.id === camp.id;
                    return (
                      <button
                        key={camp.id}
                        type="button"
                        role="menuitem"
                        disabled={!firstMission}
                        className={`nav-dropdown-item ${isCurrent ? 'active' : ''}`}
                        onClick={() => {
                          if (firstMission) {
                            navigate(`/missions/${encodeURIComponent(firstMission.id)}`);
                          }
                        }}
                      >
                        <span className="nav-dropdown-title">{camp.title}</span>
                        <span className="nav-dropdown-meta">
                          {camp.era} · {camp.theater} · {camp.missions.length} missions
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <a
            href="/cipher-lab"
            className={`btn ${route.page === 'cipher-lab' ? 'btn-primary' : ''}`}
            onClick={(e) => {
              e.preventDefault();
              navigate('/cipher-lab');
            }}
          >
            Cipher Lab
          </a>
        </nav>

        <div className="topbar-actions">
          <label className="campaign-meta" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            OP CALLSIGN:
            <input
              type="text"
              className="logbook-input"
              style={{
                minHeight: 'unset',
                width: '120px',
                padding: '0.32rem 0.55rem',
                fontSize: '0.85rem',
                letterSpacing: '0.1em',
              }}
              maxLength={12}
              value={operatorCallsign}
              onChange={(e) => setOperatorCallsign(e.target.value.toUpperCase().replace(/[^A-Z0-9/]/g, ''))}
              placeholder="W0BKO"
            />
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => setTheme((t) => (t === 'blackout' ? 'paper' : 'blackout'))}
          >
            {theme === 'blackout' ? 'Switch to Logbook Paper' : 'Switch to Blackout Room'}
          </button>
        </div>
      </header>

      {route.page === 'campaign' ? (
        <main className="home-main">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
            >
              Home
            </a>
            <span className="breadcrumb-sep">/</span>
            <span className="breadcrumb-current">
              {activeCampaign ? activeCampaign.title : route.campaignId}
            </span>
          </nav>

          {activeCampaign ? (
            <CampaignSection
              campaign={activeCampaign}
              progress={progress}
              onSelectMission={(mission) =>
                navigate(`/missions/${encodeURIComponent(mission.id)}`)
              }
            />
          ) : (
            <div className="panel">
              <p className="campaign-meta">
                {loading ? 'Loading campaign...' : 'Campaign not found.'}
              </p>
            </div>
          )}
        </main>
      ) : route.page === 'mission' ? (
        <main className="home-main">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
            >
              Home
            </a>
            <span className="breadcrumb-sep">/</span>
            {activeCampaign && (
              <>
                <a
                  href={`/campaigns/${encodeURIComponent(activeCampaign.id)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/campaigns/${encodeURIComponent(activeCampaign.id)}`);
                  }}
                >
                  {activeCampaign.title}
                </a>
                <span className="breadcrumb-sep">/</span>
              </>
            )}
            <span className="breadcrumb-current">
              {selectedMission ? selectedMission.title : route.missionId}
            </span>
          </nav>

          {selectedMission ? (
            <>
              <MissionConsole
                mission={selectedMission}
                operatorCallsign={operatorCallsign}
                onAttemptSubmitted={handleAttemptSubmitted}
                onMissionRegenerated={(mission) => setOverrideMission(mission)}
              />

              {activeCampaign && (
                <div className="mission-pager panel">
                  <button
                    type="button"
                    className="btn"
                    disabled={!prevMission}
                    onClick={() =>
                      prevMission &&
                      navigate(`/missions/${encodeURIComponent(prevMission.id)}`)
                    }
                  >
                    ← {prevMission ? prevMission.title : 'First Mission'}
                  </button>

                  <a
                    href={`/campaigns/${encodeURIComponent(activeCampaign.id)}`}
                    className="btn"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(`/campaigns/${encodeURIComponent(activeCampaign.id)}`);
                    }}
                  >
                    Campaign Roster ({missionIdx + 1} / {missionTotal})
                  </a>

                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!nextMission}
                    onClick={() =>
                      nextMission &&
                      navigate(`/missions/${encodeURIComponent(nextMission.id)}`)
                    }
                  >
                    {nextMission ? `${nextMission.title} →` : 'Final Mission'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="panel">
              <p className="campaign-meta">
                {loading ? 'Loading mission...' : 'Mission not found.'}
              </p>
            </div>
          )}
        </main>
      ) : route.page === 'cipher-lab' ? (
        <main className="home-main">
          <nav className="breadcrumb" aria-label="Breadcrumb">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
            >
              Home
            </a>
            <span className="breadcrumb-sep">/</span>
            <span className="breadcrumb-current">Field Cipher Lab</span>
          </nav>

          <div className="panel" style={{ marginBottom: '1.25rem' }}>
            <div className="console-header" style={{ marginBottom: '0.75rem' }}>
              <div>
                <h1>Field Cipher Lab — {CIPHER_HISTORY[labCipherType].label}</h1>
                <p className="campaign-meta" style={{ margin: '0.35rem 0 0 0', maxWidth: '880px' }}>
                  {CIPHER_HISTORY[labCipherType].context}
                </p>
              </div>
            </div>
            <CipherWorkbench
              standalone
              onCipherTypeChange={(next) => setLabCipherType(next)}
            />
          </div>
        </main>
      ) : (
        <main className="home-main">
          <HomePage
            campaigns={campaigns}
            progress={progress}
            loading={loading}
            error={error}
            onSelectMission={(mission) => navigate(`/missions/${encodeURIComponent(mission.id)}`)}
            onSelectCampaign={(camp) => navigate(`/campaigns/${encodeURIComponent(camp.id)}`)}
          />
        </main>
      )}

      <footer className="site-footer">
        <span>
          <strong>Brass Key Ops</strong> · Intercept. Decode. Respond.
        </span>
        <span className="site-footer-links">
          <a
            href="https://github.com/kringen/brasskeyops"
            target="_blank"
            rel="noreferrer"
          >
            GitHub (kringen/brasskeyops)
          </a>
          <span>·</span>
          <a
            href="https://github.com/kringen/brasskeyops/tree/main/campaigns"
            target="_blank"
            rel="noreferrer"
          >
            Contribute Campaigns
          </a>
          <span>·</span>
          <span>Code: MIT · Campaigns: CC BY-SA 4.0</span>
        </span>
      </footer>
    </div>
  );
};
