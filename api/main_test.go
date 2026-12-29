package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/brasskeyops/brasskeyops/api/transmission"
)

func newTestServer(t *testing.T) *Server {
	t.Helper()
	operations, err := LoadOperations("../operations")
	if err != nil {
		t.Fatalf("LoadOperations failed: %v", err)
	}
	if len(operations) == 0 {
		t.Fatal("expected at least one operation")
	}
	return NewServer(operations)
}

func TestHealthAndOperations(t *testing.T) {
	srv := newTestServer(t)
	h := srv.handler()

	res := httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/health", nil))
	if res.Code != http.StatusOK {
		t.Fatalf("health status %d", res.Code)
	}
	var health map[string]any
	if err := json.Unmarshal(res.Body.Bytes(), &health); err != nil {
		t.Fatal(err)
	}
	if health["deterministic"] != true {
		t.Fatalf("expected deterministic=true in health response, got %+v", health)
	}

	res = httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/packs/meta", nil))
	if res.Code != http.StatusOK {
		t.Fatalf("packs meta status %d", res.Code)
	}
	var metas []transmission.PackMetadata
	if err := json.Unmarshal(res.Body.Bytes(), &metas); err != nil {
		t.Fatal(err)
	}
	if len(metas) != 3 {
		t.Fatalf("expected 3 pack metadata entries, got %d", len(metas))
	}

	res = httptest.NewRecorder()
	h.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/operations", nil))
	if res.Code != http.StatusOK {
		t.Fatalf("operations status %d", res.Code)
	}
	var operations []Operation
	if err := json.Unmarshal(res.Body.Bytes(), &operations); err != nil {
		t.Fatal(err)
	}
	if len(operations) == 0 || len(operations[0].Missions) < 4 {
		t.Fatalf("expected operation with missions, got %+v", operations)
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

func TestGenerateDeterministicKochAndCipherMission(t *testing.T) {
	srv := newTestServer(t)
	h := srv.handler()

	// 1. Plaintext Koch-gated generation with explicit salt (reproducible)
	body, _ := json.Marshal(GenerateRequest{
		KochPool:     []string{"K", "M", "U"},
		Salt:         "2026-06-06",
		CharacterWPM: 20,
		EffectiveWPM: 10,
	})
	res1 := httptest.NewRecorder()
	h.ServeHTTP(res1, httptest.NewRequest(http.MethodPost, "/api/generate", bytes.NewReader(body)))
	if res1.Code != http.StatusOK {
		t.Fatalf("generate status %d: %s", res1.Code, res1.Body.String())
	}
	res2 := httptest.NewRecorder()
	h.ServeHTTP(res2, httptest.NewRequest(http.MethodPost, "/api/generate", bytes.NewReader(body)))
	if res2.Code != http.StatusOK {
		t.Fatalf("generate status %d: %s", res2.Code, res2.Body.String())
	}
	var gen1, gen2 GenerateResponse
	if err := json.Unmarshal(res1.Body.Bytes(), &gen1); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(res2.Body.Bytes(), &gen2); err != nil {
		t.Fatal(err)
	}
	if gen1.Seed != gen2.Seed || gen1.Mission.TrafficText != gen2.Mission.TrafficText {
		t.Fatalf("expected identical seeded output: %+v vs %+v", gen1, gen2)
	}
	if err := ValidateKochPool(gen1.Mission); err != nil {
		t.Fatalf("generated mission violated koch_pool: %v", err)
	}

	// 2. Deterministic Enigma cipher mission + attempt grading
	seed := int64(19440606)
	encBody, _ := json.Marshal(GenerateRequest{
		KochPool: []string{"K", "M", "U", "R"},
		Language: "english",
		Seed:     &seed,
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
	if encGen.Seed != seed {
		t.Fatalf("expected seed %d, got %d", seed, encGen.Seed)
	}
	if encGen.Mission.Plaintext == "" || encGen.Mission.TrafficText == "" {
		t.Fatalf("expected plaintext and ciphertext, got %+v", encGen.Mission)
	}
	decoded, err := DecryptText(encGen.Mission.TrafficText, *encGen.Mission.Cipher)
	if err != nil {
		t.Fatalf("DecryptText failed: %v", err)
	}
	if decoded != encGen.Mission.Plaintext {
		t.Fatalf("roundtrip mismatch: decoded %q != plaintext %q", decoded, encGen.Mission.Plaintext)
	}

	// Verify generated mission can be graded via /api/attempts
	attBody, _ := json.Marshal(AttemptRequest{
		MissionID:        encGen.Mission.ID,
		Submitted:        encGen.Mission.TrafficText,
		DecodedSubmitted: encGen.Mission.Plaintext,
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
