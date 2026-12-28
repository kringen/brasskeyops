# AGENTS.md — Brass Key Ops (`brasskeyops.org`)

## Project Overview
Brass Key Ops is an open-source, WWII-themed Morse code (CW) trainer and signals intelligence game hosted at `https://brasskeyops.org`. Players complete historically inspired and semi-fictional espionage/wartime radio missions using Koch-method character progression, Farnsworth spacing, and real-time browser-based CW audio.

## Dual Licensing
- **Application code** (`api/`, `web/`, `k8s/`, `scripts/`): **MIT License** (`LICENSE`).
- **Historical campaigns & mission content** (`campaigns/`): **CC BY-SA 4.0** (`campaigns/LICENSE`).
- Never mix campaign content directly into SQL migration files. Always keep Git (`campaigns/`) as the source of truth and sync into PostgreSQL via an idempotent sync job.

## Tech Stack & Architecture
- **Frontend (`web/`):** TypeScript (React + Vite) with **Web Audio API** for zero-latency CW sidetone generation, Farnsworth timing, 1940s shortwave tube radio simulation, and keying input (Spacebar straight key, `Z`/`X` dual-paddle iambic simulation). Uses History API routes (`/`, `/campaigns/<id>`, `/missions/<id>`, `/cipher-lab`) with breadcrumbs and previous/next mission navigation.
- **Backend API (`api/`):** Go 1.25 REST API (`gofmt` / `go vet` clean) using `gopkg.in/yaml.v3`. Serves campaign catalogs, mission metadata, mission images (`/api/campaigns/{id}/images/{file}`), attempt grading, in-memory progress, and dynamic Claude AI traffic generation (`POST /api/generate`).
- **Containers & Local Dev:** `docker-compose.yml` (`podman compose` with SELinux `:ro,Z` mount on `./campaigns`), `api/Dockerfile`, `web/Dockerfile` + `web/nginx.conf`, and root `Makefile` (`make test`, `make build`, `make compose-up`, `make dev-api`, `make dev-web`).
- **Database (Planned / Production):** PostgreSQL (`JSONB` for flexible mission modifiers and missed-character scorecards).
- **Deployment (`k8s/`):** Kubernetes manifests (stateless web/api Deployments, PostgreSQL StatefulSet with PVC, TLS Ingress via `cert-manager` + NGINX Ingress Controller, and an idempotent campaign sync initContainer/Job).
- **CI/CD (`.github/workflows/`):** Validates PR-submitted campaign YAML files against `campaigns/schema.json` and verifies that every character in `traffic_text` belongs to the mission's declared `koch_pool`.

## Visual & UX Aesthetic
- **Theme:** Brushed brass/amber accents on olive drab / charcoal "blackout room" dark mode, with aged-paper/logbook option for light mode.
- **Typography:** Crisp monospace (`Courier Prime` or `IBM Plex Mono`) for traffic logs, callsigns, and cipher groups.
- **Tagline:** *Intercept. Decode. Respond.*
- **Asset Separation:**
  - Site-wide MIT-licensed UI assets (logo, favicon, home hero image) live in `web/public/images/` and are referenced as `/images/...`.
  - Campaign-specific CC BY-SA 4.0 recon photos live in `campaigns/<campaign-id>/missions/images/` and are referenced via `images:` in mission YAML (or auto-discovered by `<mission-id>.*` / `<mission-id>-*.*`).

## Core Gameplay Rules & CW Standards
1. **PARIS Timing Standard:**
   - Dot duration (seconds): $t_{dit} = \frac{1.2}{	ext{WPM}}$
   - Dah: $3 	imes t_{dit}$ | Intra-character gap: $1 	imes t_{dit}$
   - Inter-character gap (Farnsworth): calculated from `effective_wpm` while keeping element durations locked to `character_wpm` (e.g., 25 WPM character speed / 8 WPM effective speed). Users can also override `Char WPM`, `Eff WPM`, and their `OP CALLSIGN` (persisted in `localStorage`) directly in the UI.
   - Clicking **Play CW Intercept** auto-focuses the copy logbook `<textarea>` for immediate typing.
2. **1940s Shortwave Radio Audio (`audio:` in `campaign.yaml` / `modifiers:` in mission YAML):**
   - Configurable fields: `radio_profile` (`clean`, `tube_1940s`, `b2_suitcase`), `shortwave_static` (pink noise + slow LFO + faint distant CW band traffic), `crackle` (bursting/fading atmospheric crashes), `hum` (60/120 Hz mains hum), `tuning_sweep` (initial + mid-transmission heterodyne sweeps), `tube_warmup` (toggle switch click + filament warmup before tuning), `chirp` (key-down voltage sag), and `fist_jitter` (human sending timing variation).
3. **Game Modes:**
   - `receive` (Intercept): Play CW traffic; user copies onto a logbook/pad. Grade character-by-character accuracy (90% default pass threshold).
   - `send` (Transmit): User keys a response using Spacebar (straight key) or `Z`/`X` (iambic paddles).
   - `qso` (Traffic Exchange): Hybrid listen-and-respond mode under an optional Direction-Finder (DF) timer.
4. **Field Ciphers & Tactile Cipher Lab:**
   - Supported `cipher.type` values: `caesar` (Brass Cipher Disk), `vigenere` (26×26 Tabula Recta), `one_time_pad` (SOE Silk Sheet with burn toggle), and `enigma` (Wehrmacht Enigma I 3-rotor `I`–`V`, `UKW-B`/`C`, Steckerbrett plugboard, key format `I-II-III|B|MCK|AB CD`).
   - Cipher missions grade both CW copy accuracy and `decoded_submitted` plaintext accuracy.
5. **Koch Gating & AI Traffic Generation (`POST /api/generate`):**
   - Every mission declares an explicit `koch_pool` array; users can also customize practice letters and language (`english`, `german`, `french`, `russian`) inside any mission.
   - CI validation **must** fail if `traffic_text` contains any character outside `koch_pool` (ignoring spaces).
   - Dynamic traffic generation uses Anthropic Claude (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_MAX_TOKENS` via `.env`, never committed) with campaign `system_prompt` context and falls back to local generation if no key is set. Keep `ANTHROPIC_MAX_TOKENS` $\ge 1024$ so models do not exhaust tokens before emitting a `text` block.
6. **Contributor Attribution:**
   - Every campaign and mission supports `author_github` (linked to `https://github.com/<author>`) and optional `author_callsign` (amateur radio callsign), rendered on the campaign header and mission briefing card.

## Repository Layout
```text
brasskeyops/
├── AGENTS.md
├── LICENSE                    # MIT License (code)
├── Makefile                   # Local dev, test, build, and Podman Compose targets
├── README.md
├── .env.example               # Template for ANTHROPIC_API_KEY / ANTHROPIC_MODEL / ANTHROPIC_MAX_TOKENS
├── docker-compose.yml         # API + Nginx SPA stack (Podman Compose compatible)
├── api/                       # Go REST API, cipher engine, Claude client, campaign loader
├── web/                       # Frontend SPA, Web Audio CW engine, public/images/
├── campaigns/
│   ├── LICENSE                # CC BY-SA 4.0 (content)
│   ├── schema.json            # JSON Schema for PR validation
│   └── soe-france-1944/
│       ├── campaign.yaml
│       └── missions/
│           ├── images/        # Mission recon images
│           └── 01-first-drop.yaml
├── k8s/                       # Kubernetes manifests (Deployment, StatefulSet, Ingress)
└── .github/workflows/         # CI: campaign schema + Koch pool validator
```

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