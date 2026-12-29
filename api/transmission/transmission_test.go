package transmission

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func assertAllCharsInPool(t *testing.T, text string, pool []string) {
	t.Helper()
	allowed := makeAllowedSet(pool)
	for _, r := range strings.ToUpper(text) {
		if r == ' ' {
			continue
		}
		if _, ok := allowed[r]; !ok {
			t.Fatalf("output %q contains forbidden char %q outside pool %v", text, string(r), pool)
		}
	}
}

func TestEmbeddedPacksLoadAndAttribution(t *testing.T) {
	packs, err := LoadEmbeddedPacks()
	if err != nil {
		t.Fatalf("LoadEmbeddedPacks failed: %v", err)
	}

	metas := []struct {
		name string
		meta PackMetadata
	}{
		{"words.json", packs.Words.PackMetadata},
		{"abbreviations.json", packs.Abbreviations.PackMetadata},
		{"templates.json", packs.Templates.PackMetadata},
	}
	for _, m := range metas {
		if m.meta.PackID == "" || m.meta.Version == "" || m.meta.Author == "" || m.meta.License == "" || m.meta.SourceNotes == "" {
			t.Fatalf("%s missing required attribution/license metadata: %+v", m.name, m.meta)
		}
		if m.meta.License != "CC-BY-SA-4.0" {
			t.Fatalf("%s expected license CC-BY-SA-4.0, got %q", m.name, m.meta.License)
		}
	}

	// Verify embedded JSON schemas are present and valid JSON.
	for _, schemaName := range []string{"words.schema.json", "abbreviations.schema.json", "templates.schema.json"} {
		raw, err := ReadEmbeddedSchema(schemaName)
		if err != nil {
			t.Fatalf("ReadEmbeddedSchema(%s): %v", schemaName, err)
		}
		var doc map[string]any
		if err := json.Unmarshal(raw, &doc); err != nil {
			t.Fatalf("schema %s invalid JSON: %v", schemaName, err)
		}
	}

	// Verify validator rejects packs missing attribution/license fields.
	bad := `{
		"pack_id": "bad-pack",
		"version": "1.0.0",
		"source_notes": "missing author and license",
		"entries": [{"term": "TEST", "difficulty": 1, "language": "english", "category": "ops", "weight": 5}]
	}`
	if err := ValidateRawPackJSON("words", []byte(bad)); err == nil {
		t.Fatal("expected error when author/license are missing")
	}
}

func TestStrictKochSubsetFallbackNeverEmpty(t *testing.T) {
	tightPools := [][]string{
		{"K", "M"},
		{"R", "K", "N", "I"},
		{"Z", "X"},
		{"Q", "J"},
	}

	for _, pool := range tightPools {
		res, err := Generate(TransmissionConfig{
			Seed:           MissionSeed("koch-fallback", "1", strings.Join(pool, "")),
			WordCount:      5,
			AllowedLetters: pool,
			OutputMode:     OutputClearText,
			FramingMode:    FramingFullNet,
		})
		if err != nil {
			t.Fatalf("Generate failed for pool %v: %v", pool, err)
		}
		if strings.TrimSpace(res.Text) == "" {
			t.Fatalf("expected non-empty output for tight pool %v", pool)
		}
		assertAllCharsInPool(t, res.Text, pool)
	}

	// Tight impossible word pool (Z, X) must trigger code-group fallback.
	res, err := Generate(TransmissionConfig{
		Seed:           42,
		WordCount:      4,
		AllowedLetters: []string{"Z", "X"},
		OutputMode:     OutputClearText,
	})
	if err != nil {
		t.Fatalf("Generate failed: %v", err)
	}
	if !res.UsedFallback {
		t.Fatalf("expected UsedFallback=true for pool [Z X], got %+v", res)
	}
	assertAllCharsInPool(t, res.Text, []string{"Z", "X"})
}

func TestAllowEssentialProsignsBypass(t *testing.T) {
	res, err := Generate(TransmissionConfig{
		Seed:                   12345,
		WordCount:              4,
		AllowedLetters:         []string{"R", "K", "N", "I"},
		OutputMode:             OutputClearText,
		FramingMode:            FramingFullNet,
		AllowEssentialProsigns: true,
		StationCallsign:        "G7A",
	})
	if err != nil {
		t.Fatalf("Generate failed: %v", err)
	}
	if !strings.Contains(res.Text, "DE") || !strings.Contains(res.Text, "AR") {
		t.Fatalf("expected essential prosigns DE/AR when bypass enabled, got %q", res.Text)
	}
}

func TestSeedReproducibilityAndMissionSeed(t *testing.T) {
	day1 := DailySalt(time.Date(2026, 6, 6, 12, 0, 0, 0, time.UTC))
	day2 := DailySalt(time.Date(2026, 6, 7, 12, 0, 0, 0, time.UTC))

	s1a := MissionSeed("first-drop", "v1", day1)
	s1b := MissionSeed("first-drop", "v1", day1)
	s2 := MissionSeed("first-drop", "v1", day2)
	sVer := MissionSeed("first-drop", "v2", day1)

	if s1a != s1b {
		t.Fatalf("MissionSeed not deterministic: %d != %d", s1a, s1b)
	}
	if s1a < 0 || s2 < 0 || sVer < 0 {
		t.Fatal("MissionSeed must be non-negative")
	}
	if s1a == s2 {
		t.Fatalf("expected different seed for different day salt")
	}
	if s1a == sVer {
		t.Fatalf("expected different seed for different version")
	}

	cfg := TransmissionConfig{
		Seed:           s1a,
		WordCount:      6,
		AllowedLetters: DefaultKochOrder,
		Language:       "english",
		FramingMode:    FramingStationHdr,
		OutputMode:     OutputClearText,
	}
	r1, err := Generate(cfg)
	if err != nil {
		t.Fatal(err)
	}
	r2, err := Generate(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if r1.Text != r2.Text {
		t.Fatalf("same seed produced different output: %q vs %q", r1.Text, r2.Text)
	}

	cfg.Seed = s2
	r3, err := Generate(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if r1.Text == r3.Text {
		t.Fatalf("different seeds unexpectedly produced identical output: %q", r1.Text)
	}
}

func TestFramingModes(t *testing.T) {
	base := TransmissionConfig{
		Seed:            99,
		WordCount:       3,
		AllowedLetters:  DefaultKochOrder,
		StationCallsign: "G7A",
		OutputMode:      OutputClearText,
	}

	base.FramingMode = FramingStationHdr
	hdr, err := Generate(base)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hdr.Text, "DE G7A ") || !strings.HasSuffix(hdr.Text, " K") {
		t.Fatalf("unexpected station_hdr framing: %q", hdr.Text)
	}

	base.FramingMode = FramingFullNet
	full, err := Generate(base)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(full.Text, "CQ DE G7A ") || !strings.HasSuffix(full.Text, " AR SK") {
		t.Fatalf("unexpected full_net framing: %q", full.Text)
	}
}

func TestCipherInputModeAndMaxLetters(t *testing.T) {
	res, err := Generate(TransmissionConfig{
		Seed:           777,
		WordCount:      4,
		AllowedLetters: []string{"K", "M"}, // ignored in cipher_input mode
		OutputMode:     OutputCipherInput,
		Language:       "german",
		MaxLetters:     12,
	})
	if err != nil {
		t.Fatal(err)
	}
	if res.Text == "" {
		t.Fatal("expected non-empty cipher plaintext")
	}
	compact := strings.ReplaceAll(res.Text, " ", "")
	if len(compact) > 12 {
		t.Fatalf("expected <= 12 letters for OTP, got %d (%q)", len(compact), res.Text)
	}
	for _, r := range compact {
		if r < 'A' || r > 'Z' {
			t.Fatalf("cipher_input must be pure A-Z, got %q in %q", string(r), res.Text)
		}
	}
}

func TestMultiLanguageSupport(t *testing.T) {
	for _, lang := range []string{"english", "german", "french", "russian"} {
		res, err := Generate(TransmissionConfig{
			Seed:       2026,
			WordCount:  4,
			Language:   lang,
			OutputMode: OutputCipherInput,
			Weights:    BucketWeights{Words: 100},
		})
		if err != nil {
			t.Fatalf("lang %s failed: %v", lang, err)
		}
		if res.Text == "" || res.UsedFallback {
			t.Fatalf("lang %s unexpectedly fell back or empty: %+v", lang, res)
		}
	}
}
