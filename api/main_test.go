package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func newTestServer(t *testing.T) *Server {
	t.Helper()
	campaigns, err := LoadCampaigns("../campaigns")
	if err != nil {
		t.Fatalf("LoadCampaigns failed: %v", err)
	}
	if len(campaigns) == 0 {
		t.Fatal("expected at least one campaign")
	}
	return NewServer(campaigns)
}

func TestHealthAndCampaigns(t *testing.T) {
	srv := newTestServer(t)
	h := srv.handler()

	res := httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/health", nil))
	if res.Code != http.StatusOK {
		t.Fatalf("health status %d", res.Code)
	}

	res = httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/campaigns", nil))
	if res.Code != http.StatusOK {
		t.Fatalf("campaigns status %d", res.Code)
	}
	var campaigns []Campaign
	if err := json.Unmarshal(res.Body.Bytes(), &campaigns); err != nil {
		t.Fatal(err)
	}
	if len(campaigns) == 0 || len(campaigns[0].Missions) < 4 {
		t.Fatalf("expected campaign with missions, got %+v", campaigns)
	}
}

func TestMissions(t *testing.T) {
	srv := newTestServer(t)
	response := httptest.NewRecorder()
	srv.handler().ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/missions", nil))
	if response.Code != http.StatusOK {
		t.Fatalf("got status %d", response.Code)
	}
	var missions []Mission
	if err := json.Unmarshal(response.Body.Bytes(), &missions); err != nil {
		t.Fatal(err)
	}
	if len(missions) == 0 || missions[0].TrafficText == "" || len(missions[0].KochPool) == 0 {
		t.Fatalf("expected playable missions, got %+v", missions)
	}
}

func TestAttemptScoringAndProgress(t *testing.T) {
	srv := newTestServer(t)
	h := srv.handler()

	body, _ := json.Marshal(AttemptRequest{
		MissionID: "first-drop",
		Submitted: "km mk kmm kmk mmk kmkm",
	})
	res := httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/api/attempts", bytes.NewReader(body)))
	if res.Code != http.StatusOK {
		t.Fatalf("got status %d", res.Code)
	}

	var result AttemptResult
	if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if !result.Passed || result.Accuracy != 1.0 {
		t.Fatalf("expected 100%% pass, got %+v", result)
	}

	progRes := httptest.NewRecorder()
	h.ServeHTTP(progRes, httptest.NewRequest(http.MethodGet, "/api/progress", nil))
	if progRes.Code != http.StatusOK {
		t.Fatalf("progress status %d", progRes.Code)
	}
	var prog map[string]ProgressEntry
	if err := json.Unmarshal(progRes.Body.Bytes(), &prog); err != nil {
		t.Fatal(err)
	}
	if entry, ok := prog["first-drop"]; !ok || !entry.Passed || entry.Attempts != 1 {
		t.Fatalf("unexpected progress entry: %+v", prog)
	}
}

func TestValidateKochPoolRejectsInvalidChar(t *testing.T) {
	err := ValidateKochPool(Mission{
		ID:          "bad-mission",
		TrafficText: "KMZ",
		KochPool:    []string{"K", "M"},
	})
	if err == nil {
		t.Fatal("expected error for character outside koch_pool")
	}
}

func TestCiphersAndCipherGrading(t *testing.T) {
	cases := []struct {
		cfg   CipherConfig
		plain string
		ct    string
	}{
		{CipherConfig{Type: "caesar", Key: "4"}, "SIGNAL HELP", "WMKREP LIPT"},
		{CipherConfig{Type: "vigenere", Key: "CAEN"}, "SANE", "UARR"},
		{CipherConfig{Type: "one_time_pad", Key: "HVDF FEAW"}, "DROP ZONE", "KMRU ESNA"},
		{CipherConfig{Type: "enigma", Key: "I-II-III|B|AAA"}, "AAAAA", "BDZGO"},
		{CipherConfig{Type: "enigma", Key: "I-II-III|B|MCK|AB CD"}, "PANZER WEST", "USDXHU TZRA"},
	}

	for _, tc := range cases {
		enc, err := EncryptText(tc.plain, tc.cfg)
		if err != nil {
			t.Fatalf("EncryptText(%s): %v", tc.cfg.Type, err)
		}
		if enc != tc.ct {
			t.Fatalf("%s encrypt: got %q, want %q", tc.cfg.Type, enc, tc.ct)
		}
		dec, err := DecryptText(tc.ct, tc.cfg)
		if err != nil {
			t.Fatalf("DecryptText(%s): %v", tc.cfg.Type, err)
		}
		if dec != tc.plain {
			t.Fatalf("%s decrypt: got %q, want %q", tc.cfg.Type, dec, tc.plain)
		}
	}

	m := Mission{
		ID:            "cipher-test",
		Mode:          "receive",
		TrafficText:   "WMKREP LIPT",
		Plaintext:     "SIGNAL HELP",
		Cipher:        &CipherConfig{Type: "caesar", Key: "4"},
		PassThreshold: 0.90,
	}

	failRes := GradeAttempt(m, "WMKREP LIPT", "WRONG TEXT")
	if failRes.Passed || failRes.CipherPassed == nil || *failRes.CipherPassed {
		t.Fatalf("expected cipher failure, got %+v", failRes)
	}

	passRes := GradeAttempt(m, "WMKREP LIPT", "SIGNAL HELP")
	if !passRes.Passed || passRes.CipherPassed == nil || !*passRes.CipherPassed || passRes.CipherAccuracy != 1.0 {
		t.Fatalf("expected cipher pass, got %+v", passRes)
	}
}

func TestGenerateDynamicKochAndCipherMission(t *testing.T) {
	srv := newTestServer(t)
	h := srv.handler()

	// 1. Plaintext Koch-gated generation (fallback when no API key)
	body, _ := json.Marshal(GenerateRequest{
		KochPool:     []string{"K", "M", "U"},
		Prompt:       "Normandy calibration",
		CharacterWPM: 20,
		EffectiveWPM: 10,
	})
	res := httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/api/generate", bytes.NewReader(body)))
	if res.Code != http.StatusOK {
		t.Fatalf("generate status %d: %s", res.Code, res.Body.String())
	}
	var genRes GenerateResponse
	if err := json.Unmarshal(res.Body.Bytes(), &genRes); err != nil {
		t.Fatal(err)
	}
	if err := ValidateKochPool(genRes.Mission); err != nil {
		t.Fatalf("generated mission violated koch_pool: %v", err)
	}

	// 2. Mock Claude HTTP server + Enigma encryption + attempt grading
	mockClaude := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != "test-key" {
			t.Fatalf("missing x-api-key header")
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"content":[{"type":"text","text":"PANZER WEST"}]}`))
	}))
	defer mockClaude.Close()

	srv.claude = &ClaudeClient{
		APIKey:     "test-key",
		Model:      "claude-sonnet-4-20250514",
		BaseURL:    mockClaude.URL,
		HTTPClient: mockClaude.Client(),
	}

	encBody, _ := json.Marshal(GenerateRequest{
		KochPool: []string{"K", "M", "U", "R"},
		Prompt:   "Enemy armor movement",
		Cipher:   &CipherConfig{Type: "enigma", Key: "I-II-III|B|MCK|AB CD"},
	})
	encRes := httptest.NewRecorder()
	h.ServeHTTP(encRes, httptest.NewRequest(http.MethodPost, "/api/generate", bytes.NewReader(encBody)))
	if encRes.Code != http.StatusOK {
		t.Fatalf("enigma generate status %d: %s", encRes.Code, encRes.Body.String())
	}
	var encGen GenerateResponse
	if err := json.Unmarshal(encRes.Body.Bytes(), &encGen); err != nil {
		t.Fatal(err)
	}
	if encGen.GeneratedBy != "claude" {
		t.Fatalf("expected claude source, got %q", encGen.GeneratedBy)
	}
	if encGen.Mission.TrafficText != "USDXHU TZRA" || encGen.Mission.Plaintext != "PANZER WEST" {
		t.Fatalf("unexpected encrypted mission: %+v", encGen.Mission)
	}

	// Verify generated mission can be graded via /api/attempts
	attBody, _ := json.Marshal(AttemptRequest{
		MissionID:        encGen.Mission.ID,
		Submitted:        "USDXHU TZRA",
		DecodedSubmitted: "PANZER WEST",
	})
	attRes := httptest.NewRecorder()
	h.ServeHTTP(attRes, httptest.NewRequest(http.MethodPost, "/api/attempts", bytes.NewReader(attBody)))
	if attRes.Code != http.StatusOK {
		t.Fatalf("attempt status %d", attRes.Code)
	}
	var att AttemptResult
	if err := json.Unmarshal(attRes.Body.Bytes(), &att); err != nil {
		t.Fatal(err)
	}
	if !att.Passed {
		t.Fatalf("expected generated mission attempt to pass, got %+v", att)
	}
}
