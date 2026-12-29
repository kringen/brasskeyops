# Brass Key Ops (`brasskeyops.org`)

*Intercept. Decode. Respond.*

An open-source WWII-era Morse code (CW) trainer and signals intelligence game with Koch-method character progression, Farnsworth spacing, 1940s shortwave radio simulation, straight-key/iambic paddle support, field ciphers, and GitOps-style historical operations.

---

## How Generated Traffic Is Determined

All dynamic practice and mission traffic (`POST /api/generate`) is produced by a **deterministic Go transmission engine** (`api/transmission`) with **zero live LLM or external API calls** during gameplay.

### 1. Deterministic Seeding
- When a `seed` is provided, the engine uses it directly.
- When a `salt` (such as a UTC date `YYYY-MM-DD` or custom club/challenge code) is provided, `MissionSeed(missionID, version, salt)` computes a SHA-256 hash into a non-negative `int64` seed.
- Identical inputs (`seed`, `koch_pool`, `language`, `framing_mode`, `output_mode`, `cipher`) always produce byte-for-byte identical traffic, making drills replayable and shareable.
- If neither `seed` nor `salt` is supplied, the API derives a fresh seed from the current timestamp and returns it in the response so the generated intercept can still be replayed.

### 2. Embedded Corpus Packs (`//go:embed`)
The engine embeds three JSON corpus packs validated against JSON Schemas (`api/transmission/schemas/*.schema.json`), each carrying `pack_id`, `version`, `author`, `license` (`CC-BY-SA-4.0`), and `source_notes` metadata (`GET /api/packs/meta`):
- **`words.json`** — WWII & counterintelligence lexicon across `english`, `german`, `french`, and `russian` (romanized), tagged with `difficulty` (1–3), `category`, and sampling `weight`.
- **`abbreviations.json`** — weighted buckets for CW `prosigns` (`CQ`, `DE`, `K`, `KN`, `AR`, `AS`, `BT`, `SK`, `R`, `BK`), `q_codes` (`QTH`, `QSL`, `QRV`, `QRM`, `QRN`, `QSB`, `QRT`, etc.), `brevity` tokens (`DZ`, `LZ`, `SAFE`, `OTP`, `KEY`, `MSG`, `RPT`, `GRID`, etc.), and `callsigns` (`G7A`, `F9X`, `M2R`, etc.).
- **`templates.json`** — weighted radio grammar slot patterns (e.g., `DE [CALL] [QCODE] [PROSIGN]`, `[BREVITY] [WORD] [WORD] [STATUS]`, `MSG [NUM] RPT [COUNT] [PROSIGN]`).

### 3. Generation Pipeline (`clear_text` vs. `cipher_input`)
1. **Candidate Filtering:**
   - In **`clear_text`** mode, every word, abbreviation, callsign, and slot literal is filtered by `language`, optional `difficulty`, `min_word_len`, and strictly against `allowed_letters` (`koch_pool`).
   - In **`cipher_input`** mode (used whenever a `cipher` is configured), plaintext is built from pure `A–Z` words/abbreviations regardless of `koch_pool`, then encrypted by the Go cipher engine (`caesar`, `vigenere`, `one_time_pad`, or `enigma`). For `one_time_pad`, `max_letters` trims the plaintext so it never exceeds the pad key length.
2. **Template Expansion & Weighted Bucket Fill:**
   - If eligible lexicon/abbreviation tokens exist, a weighted template from `templates.json` is selected and its slots (`[WORD]`, `[STATUS]`, `[CALL]`, `[QCODE]`, `[PROSIGN]`, `[BREVITY]`, `[NUM]`, `[GRID]`) are filled.
   - Any remaining tokens up to `word_count` are drawn from weighted buckets (`words`, `abbreviations`, `callsigns`, `code_groups`).
3. **Radio Net Framing (`clear_text` only):**
   - `none`: body tokens only.
   - `station_hdr`: prefixes `DE <CALLSIGN>` and appends `K` (when allowed by `koch_pool` or `allow_essential_prosigns`).
   - `full_net`: prefixes `CQ DE <CALLSIGN>` and appends `AR SK`.
4. **Strict Koch-Subset Fallback:**
   - When `allowed_letters` is too tight to match any real words or abbreviations (e.g., `KM` or `ZX`), the engine optionally admits `essential` prosigns if `allow_essential_prosigns` is enabled, or falls back to 5-character code groups drawn strictly from `allowed_letters` (`used_fallback: true`). Output is guaranteed non-empty and never leaks characters outside `koch_pool`.

### 4. Offline CLI Authoring (`api/cmd/author`)
LLM-assisted operation drafting is isolated in a standalone CLI tool (`api/cmd/author/main.go`) that is never imported by the live API server or web application.

---

## Development & Validation

```bash
make test                # Run go vet and unit tests (api + api/transmission)
make build               # Build Go API binary and Vite production bundle
make validate-operations  # Validate operation YAMLs against operations/schema.json & Koch pools
make validate-packs      # Validate embedded corpus JSON packs against JSON Schemas
make dev-api             # Run Go API locally on :8080
make dev-web             # Run Vite dev server locally on :5173
```

## Licensing
- **Application code** (`api/`, `web/`, `k8s/`): **MIT License** ([LICENSE](file:///home/erik/source/brasskeyops/LICENSE)).
- **Operation & corpus content** (`operations/`, `api/transmission/packs/`): **CC BY-SA 4.0** ([operations/LICENSE](file:///home/erik/source/brasskeyops/operations/LICENSE)).
