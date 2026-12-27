# AGENTS.md — Brass Key Ops (`brasskeyops.org`)

## Project Overview
Brass Key Ops is an open-source, WWII-themed Morse code (CW) trainer and signals intelligence game hosted at `https://brasskeyops.org`. Players complete historically inspired and semi-fictional espionage/wartime radio missions using Koch-method character progression, Farnsworth spacing, and real-time browser-based CW audio.

## Dual Licensing
- **Application code** (`api/`, `web/`, `k8s/`, `scripts/`): **MIT License** (`LICENSE`).
- **Historical campaigns & mission content** (`campaigns/`): **CC BY-SA 4.0** (`campaigns/LICENSE`).
- Never mix campaign content directly into SQL migration files. Always keep Git (`campaigns/`) as the source of truth and sync into PostgreSQL via an idempotent sync job.

## Tech Stack & Architecture
- **Frontend (`web/`):** TypeScript (React + Vite) with **Web Audio API** for zero-latency CW sidetone generation, Farnsworth timing, atmospheric noise layers (QRN static, QSB fading, QRM off-pitch CW interference), and keying input (Spacebar straight key, `Z`/`X` dual-paddle iambic simulation).
- **Backend API (`api/`):** Go (lightweight REST API, `gofmt` / `go vet` clean) or Node.js/Express. Serves campaign catalogs, mission metadata, and user progress/leaderboards.
- **Database:** PostgreSQL (`JSONB` for flexible mission modifiers and missed-character scorecards).
- **Deployment (`k8s/`):** Kubernetes manifests (stateless web/api Deployments, PostgreSQL StatefulSet with PVC, TLS Ingress via `cert-manager` + NGINX Ingress Controller, and an idempotent campaign sync initContainer/Job).
- **CI/CD (`.github/workflows/`):** Validates PR-submitted campaign YAML files against `campaigns/schema.json` and verifies that every character in `traffic_text` belongs to the mission's declared `koch_pool`.

## Visual & UX Aesthetic
- **Theme:** Brushed brass/amber accents on olive drab / charcoal "blackout room" dark mode, with aged-paper/logbook option for light mode.
- **Typography:** Crisp monospace (`Courier Prime` or `IBM Plex Mono`) for traffic logs, callsigns, and cipher groups.
- **Tagline:** *Intercept. Decode. Respond.*

## Core Gameplay Rules & CW Standards
1. **PARIS Timing Standard:**
   - Dot duration (seconds): $t_{dit} = \frac{1.2}{\text{WPM}}$
   - Dah: $3 \times t_{dit}$ | Intra-character gap: $1 \times t_{dit}$
   - Inter-character gap (Farnsworth): calculated from `effective_wpm` while keeping element durations locked to `character_wpm` (e.g., 25 WPM character speed / 8 WPM effective speed).
2. **Game Modes:**
   - `receive` (Intercept): Play CW traffic; user copies onto a logbook/pad. Grade character-by-character accuracy (90% default pass threshold).
   - `send` (Transmit): User keys a response using Spacebar (straight key) or `Z`/`X` (iambic paddles).
   - `qso` (Traffic Exchange): Hybrid listen-and-respond mode under an optional Direction-Finder (DF) timer.
3. **Koch Gating:**
   - Every mission declares an explicit `koch_pool` array.
   - CI validation **must** fail if `traffic_text` contains any character outside `koch_pool` (ignoring spaces).
4. **Contributor Attribution:**
   - Every campaign and mission supports `author_github` and optional `author_callsign` (amateur radio callsign), rendered on the mission briefing card.

## Repository Layout
```text
brasskeyops/
├── AGENTS.md
├── LICENSE                    # MIT License (code)
├── README.md
├── api/                       # Backend API & campaign sync CLI
├── web/                       # Frontend SPA + Web Audio CW engine
├── campaigns/
│   ├── LICENSE                # CC BY-SA 4.0 (content)
│   ├── schema.json            # JSON Schema for PR validation
│   └── soe-france-1944/
│       ├── campaign.yaml
│       └── missions/
│           └── 01-first-drop.yaml
├── k8s/                       # Kubernetes manifests (Deployment, StatefulSet, Ingress)
└── .github/workflows/         # CI: campaign schema + Koch pool validator