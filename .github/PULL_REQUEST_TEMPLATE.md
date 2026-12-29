## Summary

<!-- Describe the new operation, mission pack, corpus pack, or code change. -->

## Submission Type
- [ ] Historical Operation / Mission Pack (`operations/`) — **CC BY-SA 4.0**
- [ ] Corpus Pack Update (`api/transmission/packs/*.json`) — **CC BY-SA 4.0**
- [ ] Application / Engine / Docs Change — **MIT**

## Operation & Mission Pack Checklist (CC BY-SA 4.0)
- [ ] I confirm my submitted mission YAML, text, and images are original, public domain, or compatible with **CC BY-SA 4.0** (`operations/LICENSE`).
- [ ] `author_github` (and optional `author_callsign`) is set on the operation and each mission.
- [ ] Every character in `traffic_text` and `response_text` (excluding spaces) is included in `koch_pool`.
- [ ] If using `cipher` + `plaintext`, `traffic_text` decrypts cleanly to `plaintext`.
- [ ] Verified locally with `make validate-operations`, `make validate-packs`, and `make test`.

> **Note:** Pull requests touching `operations/**` or `api/transmission/**` automatically run `.github/workflows/validate-operations.yml` to check JSON Schemas and Koch pool rules.
