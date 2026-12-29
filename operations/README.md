# Contributing Historical Operations (`CC BY-SA 4.0`)

All historical operations, missions, and recon images in `operations/` are licensed under **CC BY-SA 4.0** ([LICENSE](LICENSE)).

## Directory Structure

```text
operations/
└── <operation-id>/                  # lowercase-kebab-case (e.g. soe-france-1944)
    ├── operation.yaml               # Operation metadata & optional radio audio defaults
    └── missions/
        ├── images/                  # Optional recon photos (<mission-id>-0.jpg, etc.)
        ├── 01-first-mission.yaml
        └── 02-second-mission.yaml
```

## `operation.yaml` Template

```yaml
id: my-operation-1944
title: "My Operation: Theater Name"
era: "June 1944"
theater: "Western Europe"
description: "Short 1–2 sentence historical context for the mission briefings."
language: english # english | german | french | russian
audio:
  radio_profile: b2_suitcase # clean | tube_1940s | b2_suitcase
  shortwave_static: 0.70
  crackle: 0.45
  hum: 0.12
  tuning_sweep: true
  tube_warmup: true
  chirp: 0.30
  fist_jitter: 0.20
author_github: your-github-handle
author_callsign: "W0XYZ" # optional amateur radio callsign
```

## Mission YAML Template (`missions/01-*.yaml`)

Every mission is validated against [schema.json](schema.json).

```yaml
id: my-first-mission
order: 1
title: "01: First Intercept"
mode: receive # receive | send | qso
callsign: "G7A"
frequency_mhz: 5.415 # optional plausible HF frequency (1.8–30.0 MHz)
scene: barn_radio # barn_radio | normandy_coast | lysander_drop | railway_sabotage | cipher_bunker | otp_safehouse
images:
  - my-first-mission-0.jpg
briefing: "Concise operator briefing."
traffic_text: "KM MK KMM KMK"
koch_pool:
  - K
  - M
character_wpm: 20
effective_wpm: 8
pass_threshold: 0.90
modifiers:
  qrn: 0.15
  qsb: 0.05
  qrm: 0.0
  pitch_hz: 680
author_github: your-github-handle
author_callsign: "W0XYZ" # optional
```

### Rules & Automated Checks
- **Koch Gating:** Every character in `traffic_text` and `response_text` (ignoring spaces) **must** appear in `koch_pool`.
- **Ciphers (optional):** Supported `cipher.type` values are `caesar`, `vigenere`, `one_time_pad`, and `enigma`. If `plaintext` is set, `DecryptText(traffic_text, cipher)` must match `plaintext`.
- **Image Licensing:** Recon photos in `missions/images/` must be public domain, CC BY-SA 4.0, or original artwork you have rights to license under CC BY-SA 4.0.
- **Local Validation:** Run these before opening your PR:
  ```bash
  make validate-operations
  make validate-packs
  make test
  ```
