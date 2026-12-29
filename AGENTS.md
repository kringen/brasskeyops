# AGENTS.md — Brass Key Ops (`brasskeyops.org`)

## Project Overview
Brass Key Ops is an open-source, WWII-themed Morse code (CW) trainer and signals intelligence game hosted at `https://brasskeyops.org`. Players complete historically inspired and semi-fictional espionage/wartime radio missions using Koch-method character progression, Farnsworth spacing, and real-time browser-based CW audio.

## Dual Licensing
- **Application code** (`api/`, `web/`, `k8s/`, `scripts/`): **MIT License** (`LICENSE`).
- **Historical operations & mission content** (`operations/`, `api/transmission/packs/`): **CC BY-SA 4.0** (`operations/LICENSE`).
- Never mix operation content directly into SQL migration files. Always keep Git (`operations/`) as the source of truth and sync into PostgreSQL via an idempotent sync job.

## Tech Stack & Architecture
- **Frontend (`web/`):** TypeScript (React + Vite) with **Web Audio API** for zero-latency CW sidetone generation, Farnsworth timing, 1940s shortwave tube radio simulation, and keying input (Spacebar straight key, `Z`/`X` dual-paddle iambic simulation). Uses History API routes (`/`, `/operations/<id>`, `/missions/<id>`, `/cipher-lab`) with breadcrumbs, an **Operations** dropdown landing on `/operations/<id>`, and previous/next mission navigation.
- **Backend API (`api/`):** Go 1.25 REST API (`gofmt` / `go vet` clean) using `gopkg.in/yaml.v3`. Serves operation catalogs (`/api/operations`), mission metadata, mission images (`/api/operations/{id}/images/{file}`), pack attribution metadata (`/api/packs/meta`), attempt grading, in-memory progress, and deterministic procedural CW traffic generation (`POST /api/generate` via `api/transmission`).
- **Containers & Local Dev:** `docker-compose.yml` (`podman compose` with SELinux `:ro,Z` mount on `./operations`), `api/Dockerfile`, `web/Dockerfile` + `web/nginx.conf`, and root `Makefile` (`make test`, `make build`, `make validate-operations`, `make validate-packs`, `make compose-up`, `make dev-api`, `make dev-web`).
- **Database (Planned / Production):** PostgreSQL (`JSONB` for flexible mission modifiers and missed-character scorecards).
- **Deployment (`k8s/`):** Kustomize-ready Kubernetes manifests in `brasskeyops-prod` (`namespace.yaml`, `api-deployment.yaml`, `web-deployment.yaml`, `ingress.yaml` with NGINX Ingress + `cert-manager` `letsencrypt-prod-http01` TLS, `kustomization.yaml`).
- **CI/CD (`.github/workflows/`):**
  - `validate-operations.yml`: Validates PR-submitted operation YAML files against `operations/schema.json` (plus `koch_pool` membership and cipher decryption) and validates embedded corpus packs (`api/transmission/packs/*.json`) against `api/transmission/schemas/*.schema.json`.
  - `publish-images.yml`: Builds and pushes `ghcr.io/<owner>/brasskeyops-api` and `ghcr.io/<owner>/brasskeyops-web` on pushes to `main`.

## Visual & UX Aesthetic
- **Theme:** Brushed brass/amber accents on olive drab / charcoal "blackout room" dark mode, with aged-paper/logbook option for light mode.
- **Typography:** Crisp monospace (`Courier Prime` or `IBM Plex Mono`) for traffic logs, callsigns, and cipher groups.
- **Tagline:** *Intercept. Decode. Respond.*
- **Asset Separation:**
  - Site-wide MIT-licensed UI assets (logo, favicon, home hero image) live in `web/public/images/` and are referenced as `/images/...`.
  - Operation-specific CC BY-SA 4.0 recon photos live in `operations/<operation-id>/missions/images/` and are referenced via `images:` in mission YAML (or auto-discovered by `<mission-id>.*` / `<mission-id>-*.*`).

## Core Gameplay Rules & CW Standards
1. **PARIS Timing Standard:**
   - Dot duration (seconds): $t_{dit} = \frac{1.2}{\text{WPM}}$
   - Dah: $3 \times t_{dit}$ | Intra-character gap: $1 \times t_{dit}$
   - Inter-character gap (Farnsworth): calculated from `effective_wpm` while keeping element durations locked to `character_wpm` (e.g., 25 WPM character speed / 8 WPM effective speed). Users can also override `Char WPM`, `Eff WPM`, and their `OP CALLSIGN` (persisted in `localStorage`) directly in the UI.
   - Clicking **Play CW Intercept** auto-focuses the copy logbook `<textarea>` for immediate typing.
2. **1940s Shortwave Radio Audio (`audio:` in `operation.yaml` / `modifiers:` in mission YAML + UI Advanced Audio):**
   - Configurable fields: `radio_profile` (`clean`, `tube_1940s`, `b2_suitcase`), `shortwave_static` (pink noise + slow LFO + faint distant CW band traffic), `crackle` (bursting/fading atmospheric crashes), `hum` (60/120 Hz mains hum), `tuning_sweep` (initial + mid-transmission heterodyne sweeps), `tube_warmup` (toggle switch click + filament warmup before tuning), `chirp` (key-down voltage sag), and `fist_jitter` (human sending timing variation).
   - Missions also support `frequency_mhz` (`1.8`–`30.0` MHz) displayed in the telemetry strip and recon scene overlay, plus an **Advanced Audio** panel in `MissionConsole` for live per-session overrides.
3. **Game Modes:**
   - `receive` (Intercept): Play CW traffic; user copies onto a logbook/pad. Grade character-by-character accuracy (90% default pass threshold).
   - `send` (Transmit): User keys a response using Spacebar (straight key) or `Z`/`X` (iambic paddles).
   - `qso` (Traffic Exchange): Hybrid listen-and-respond mode under an optional Direction-Finder (DF) timer.
4. **Field Ciphers & Tactile Cipher Lab:**
   - Supported `cipher.type` values: `caesar` (Brass Cipher Disk), `vigenere` (26×26 Tabula Recta), `one_time_pad` (SOE Silk Sheet with burn toggle), and `enigma` (Wehrmacht Enigma I 3-rotor `I`–`V`, `UKW-B`/`C`, Steckerbrett plugboard, key format `I-II-III|B|MCK|AB CD`).
   - Cipher missions grade both CW copy accuracy and `decoded_submitted` plaintext accuracy.
5. **Koch Gating & Deterministic Traffic Generation (`POST /api/generate`):**
   - Every mission declares an explicit `koch_pool` array; users can also customize practice letters and language (`english`, `german`, `french`, `russian`) inside any mission.
   - CI validation **must** fail if `traffic_text` contains any character outside `koch_pool` (ignoring spaces).
   - Dynamic traffic generation runs deterministically in Go (`api/transmission`) using `//go:embed` corpus packs (`words.json`, `abbreviations.json`, `templates.json`), SHA-256 `MissionSeed(missionID, version, salt)` seeding, weighted buckets, framing modes (`none`, `station_hdr`, `full_net`), and strict Koch-subset code-group fallback (`used_fallback: true`) with zero live LLM calls.
   - Optional Claude-assisted operation authoring is isolated in a standalone CLI tool (`api/cmd/author/main.go`, using `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_MAX_TOKENS >= 1024` via `.env`) and is never imported by the live API server.
6. **Contributor Attribution & Submissions:**
   - Every operation and mission supports `author_github` (linked to `https://github.com/<author>`) and optional `author_callsign` (amateur radio callsign), rendered on the operation header and mission briefing card.
   - Contributor guidelines live in `operations/README.md`, with `.github/PULL_REQUEST_TEMPLATE.md` providing the CC BY-SA 4.0 submission checklist.

## Repository Layout
```text
brasskeyops/
├── AGENTS.md
├── LICENSE                    # MIT License (code)
├── Makefile                   # Local dev, test, build, schema validation, and Compose targets
├── README.md
├── .env.example               # Template for LISTEN_ADDR and CLI-only ANTHROPIC_* vars
├── docker-compose.yml         # API + Nginx SPA stack (Podman Compose compatible)
├── api/                       # Go REST API, cipher engine, transmission engine, cmd/author CLI
├── web/                       # Frontend SPA, Web Audio CW engine, public/images/
├── operations/
│   ├── LICENSE                # CC BY-SA 4.0 (content)
│   ├── README.md              # Contributor guide & YAML templates
│   ├── schema.json            # JSON Schema for PR validation
│   └── soe-france-1944/
│       ├── operation.yaml
│       └── missions/
│           ├── images/        # Mission recon images
│           └── 01-first-drop.yaml
├── k8s/                       # Kustomize manifests (Namespace, Deployments, Services, TLS Ingress)
└── .github/
    ├── PULL_REQUEST_TEMPLATE.md
    └── workflows/             # CI: operation/pack validation & GHCR image publishing
```
