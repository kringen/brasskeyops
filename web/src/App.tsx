import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OperationSection } from './components/OperationSection';
import { CipherWorkbench } from './components/CipherWorkbench';
import { HomePage } from './components/HomePage';
import { MissionConsole } from './components/MissionConsole';
import { AttemptResult, CipherType, Mission, Operation, ProgressEntry } from './types';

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
  page: 'home' | 'operation' | 'mission' | 'cipher-lab';
  operationId?: string;
  missionId?: string;
} {
  if (pathname === '/cipher-lab') {
    return { page: 'cipher-lab' };
  }
  const opMatch = pathname.match(/^\/operations\/([^/]+)$/);
  if (opMatch) {
    return { page: 'operation', operationId: decodeURIComponent(opMatch[1]) };
  }
  const missionMatch = pathname.match(/^\/missions\/([^/]+)$/);
  if (missionMatch) {
    return { page: 'mission', missionId: decodeURIComponent(missionMatch[1]) };
  }
  return { page: 'home' };
}

export const App: React.FC = () => {
  const [operations, setOperations] = useState<Operation[]>([]);
  const [routePath, setRoutePath] = useState<string>(() => window.location.pathname);
  const [overrideMission, setOverrideMission] = useState<Mission | null>(null);
  const [progress, setProgress] = useState<Record<string, ProgressEntry>>({});
  const [theme, setTheme] = useState<'blackout' | 'paper'>('blackout');
  const [operationsOpen, setOperationsOpen] = useState(false);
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
    setOperationsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOperationsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOperationsOpen(false);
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
        const [opRes, progRes] = await Promise.all([
          fetch('/api/operations'),
          fetch('/api/progress'),
        ]);
        if (!opRes.ok) {
          throw new Error(`Failed to load operations (HTTP ${opRes.status})`);
        }
        const opData: Operation[] = await opRes.json();
        setOperations(opData);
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

  const activeOperation = useMemo(() => {
    if (route.page === 'operation' && route.operationId) {
      return operations.find((op) => op.id === route.operationId) ?? null;
    }
    if (route.page === 'mission' && route.missionId) {
      return operations.find((op) => op.missions.some((m) => m.id === route.missionId)) ?? null;
    }
    return null;
  }, [operations, route]);

  const selectedMission = useMemo(() => {
    if (route.page !== 'mission' || !route.missionId) return null;
    if (overrideMission && overrideMission.id.startsWith(route.missionId)) {
      return overrideMission;
    }
    for (const op of operations) {
      const found = op.missions.find((m) => m.id === route.missionId);
      if (found) return found;
    }
    return null;
  }, [operations, overrideMission, route]);

  const { prevMission, nextMission, missionIdx, missionTotal } = useMemo(() => {
    if (!activeOperation || !route.missionId) {
      return { prevMission: null, nextMission: null, missionIdx: -1, missionTotal: 0 };
    }
    const idx = activeOperation.missions.findIndex((m) => m.id === route.missionId);
    return {
      prevMission: idx > 0 ? activeOperation.missions[idx - 1] : null,
      nextMission:
        idx >= 0 && idx < activeOperation.missions.length - 1
          ? activeOperation.missions[idx + 1]
          : null,
      missionIdx: idx,
      missionTotal: activeOperation.missions.length,
    };
  }, [activeOperation, route.missionId]);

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
                route.page === 'mission' || route.page === 'operation' ? 'btn-primary' : ''
              }`}
              aria-expanded={operationsOpen}
              aria-haspopup="menu"
              onClick={() => setOperationsOpen((o) => !o)}
            >
              Operations ▾
            </button>
            {operationsOpen && (
              <div className="nav-dropdown-menu" role="menu">
                {operations.length === 0 ? (
                  <div className="nav-dropdown-empty">No operations loaded</div>
                ) : (
                  operations.map((op) => {
                    const isCurrent = activeOperation?.id === op.id;
                    return (
                      <button
                        key={op.id}
                        type="button"
                        role="menuitem"
                        className={`nav-dropdown-item ${isCurrent ? 'active' : ''}`}
                        onClick={() => {
                          navigate(`/operations/${encodeURIComponent(op.id)}`);
                        }}
                      >
                        <span className="nav-dropdown-title">{op.title}</span>
                        <span className="nav-dropdown-meta">
                          {op.era} · {op.theater} · {op.missions.length} missions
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

      {route.page === 'operation' ? (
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
              {activeOperation ? activeOperation.title : route.operationId}
            </span>
          </nav>

          {activeOperation ? (
            <OperationSection
              operation={activeOperation}
              progress={progress}
              onSelectMission={(mission) =>
                navigate(`/missions/${encodeURIComponent(mission.id)}`)
              }
            />
          ) : (
            <div className="panel">
              <p className="campaign-meta">
                {loading ? 'Loading operation...' : 'Operation not found.'}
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
            {activeOperation && (
              <>
                <a
                  href={`/operations/${encodeURIComponent(activeOperation.id)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(`/operations/${encodeURIComponent(activeOperation.id)}`);
                  }}
                >
                  {activeOperation.title}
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

              {activeOperation && (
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
                    href={`/operations/${encodeURIComponent(activeOperation.id)}`}
                    className="btn"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(`/operations/${encodeURIComponent(activeOperation.id)}`);
                    }}
                  >
                    Operation Roster ({missionIdx + 1} / {missionTotal})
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
            operations={operations}
            progress={progress}
            loading={loading}
            error={error}
            onSelectMission={(mission) => navigate(`/missions/${encodeURIComponent(mission.id)}`)}
            onSelectOperation={(op) => navigate(`/operations/${encodeURIComponent(op.id)}`)}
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
            href="https://github.com/kringen/brasskeyops/tree/main/operations"
            target="_blank"
            rel="noreferrer"
          >
            Contribute Operations
          </a>
          <span>·</span>
          <span>Code: MIT · Operations: CC BY-SA 4.0</span>
        </span>
      </footer>
    </div>
  );
};
