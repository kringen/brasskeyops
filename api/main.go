package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/brasskeyops/brasskeyops/api/transmission"
)

type Server struct {
	operations    []Operation
	operationsDir string
	missions      map[string]Mission
	packs         *transmission.Packs
	mu            sync.RWMutex
	progress      map[string]ProgressEntry
}

func NewServer(operations []Operation) *Server {
	missions := make(map[string]Mission)
	for _, op := range operations {
		for _, m := range op.Missions {
			missions[m.ID] = m
		}
	}
	packs, err := transmission.DefaultPacks()
	if err != nil {
		log.Fatalf("failed to load embedded corpus packs: %v", err)
	}
	return &Server{
		operations:    operations,
		operationsDir: resolveOperationsDir(),
		missions:      missions,
		packs:         packs,
		progress:      make(map[string]ProgressEntry),
	}
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *Server) handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"status":        "ok",
			"operations":    len(s.operations),
			"missions":      len(s.missions),
			"deterministic": true,
			"engine":        "brasskeyops-go",
		})
	})

	mux.HandleFunc("GET /api/packs/meta", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, []transmission.PackMetadata{
			s.packs.Words.PackMetadata,
			s.packs.Abbreviations.PackMetadata,
			s.packs.Templates.PackMetadata,
		})
	})

	mux.HandleFunc("GET /api/operations", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, s.operations)
	})

	mux.HandleFunc("GET /api/operations/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		for _, op := range s.operations {
			if op.ID == id {
				writeJSON(w, http.StatusOK, op)
				return
			}
		}
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "operation not found"})
	})

	mux.HandleFunc("GET /api/operations/{id}/images/{file}", func(w http.ResponseWriter, r *http.Request) {
		opID := filepath.Base(r.PathValue("id"))
		file := filepath.Base(r.PathValue("file"))
		if opID == "." || opID == ".." || file == "." || file == ".." {
			http.NotFound(w, r)
			return
		}
		imgPath := filepath.Join(s.operationsDir, opID, "missions", "images", file)
		http.ServeFile(w, r, imgPath)
	})

	mux.HandleFunc("GET /api/missions", func(w http.ResponseWriter, r *http.Request) {
		var list []Mission
		for _, op := range s.operations {
			list = append(list, op.Missions...)
		}
		writeJSON(w, http.StatusOK, list)
	})

	mux.HandleFunc("GET /api/missions/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		s.mu.RLock()
		m, ok := s.missions[id]
		s.mu.RUnlock()
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "mission not found"})
			return
		}
		writeJSON(w, http.StatusOK, m)
	})

	mux.HandleFunc("POST /api/generate", func(w http.ResponseWriter, r *http.Request) {
		var req GenerateRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
			return
		}

		baseMissionID := req.MissionID
		var m Mission
		if req.MissionID != "" {
			s.mu.RLock()
			existing, ok := s.missions[req.MissionID]
			s.mu.RUnlock()
			if !ok {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "mission not found"})
				return
			}
			m = existing
			m.ID = fmt.Sprintf("%s-gen-%d", existing.ID, time.Now().UnixNano())
		} else {
			baseMissionID = "practice"
			pool := req.KochPool
			if len(pool) < 2 {
				pool = transmission.DefaultKochOrder[:6]
			}
			charWPM := req.CharacterWPM
			if charWPM < 5 {
				charWPM = 20
			}
			effWPM := req.EffectiveWPM
			if effWPM < 3 {
				effWPM = 10
			}
			m = Mission{
				ID:            fmt.Sprintf("practice-%d", time.Now().UnixNano()),
				OperationID:   "practice",
				Order:         99,
				Title:         "Procedural Field Intercept",
				Mode:          "receive",
				Callsign:      "G7A",
				FrequencyMHz:  5.415,
				Briefing:      "Deterministic CW intercept generated from embedded WWII corpus packs for your selected Koch pool.",
				KochPool:      pool,
				CharacterWPM:  charWPM,
				EffectiveWPM:  effWPM,
				PassThreshold: 0.90,
				Cipher:        req.Cipher,
				Modifiers: Modifiers{
					QRN:          0.18,
					QSB:          0.10,
					PitchHz:      680,
					RadioProfile: "b2_suitcase",
				},
				AuthorGitHub: "brasskeyops",
			}
		}

		if len(req.KochPool) >= 2 {
			m.KochPool = req.KochPool
		}
		if req.Language != "" {
			m.Language = req.Language
		}
		if m.Language == "" && req.OperationID != "" {
			for _, op := range s.operations {
				if op.ID == req.OperationID && op.Language != "" {
					m.Language = op.Language
					break
				}
			}
		}
		if req.Cipher != nil {
			m.Cipher = req.Cipher
		}

		version := req.MissionVersion
		if version == "" {
			version = "v1"
		}
		var seed int64
		if req.Seed != nil {
			seed = *req.Seed
		} else if strings.TrimSpace(req.Salt) != "" {
			seed = transmission.MissionSeed(baseMissionID, version, req.Salt)
		} else {
			salt := fmt.Sprintf("%s-%d", transmission.DailySalt(time.Now()), time.Now().UnixNano())
			seed = transmission.MissionSeed(baseMissionID, version, salt)
		}

		outputMode := req.OutputMode
		if m.Cipher != nil {
			outputMode = transmission.OutputCipherInput
		} else if outputMode == "" {
			outputMode = transmission.OutputClearText
		}

		cfg := transmission.TransmissionConfig{
			Seed:                   seed,
			WordCount:              req.WordCount,
			AllowedLetters:         m.KochPool,
			MinWordLen:             req.MinWordLen,
			FramingMode:            req.FramingMode,
			OutputMode:             outputMode,
			Language:               m.Language,
			StationCallsign:        m.Callsign,
			AllowEssentialProsigns: req.AllowEssentialProsigns,
		}
		if req.Weights != nil {
			cfg.Weights = *req.Weights
		}
		if m.Cipher != nil && m.Cipher.Type == "one_time_pad" {
			cfg.MaxLetters = len(normalizeAlphaKey(m.Cipher.Key))
		}

		genRes, err := transmission.GenerateWithPacks(s.packs, cfg)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}

		if m.Cipher != nil {
			plain := genRes.Text
			encrypted, encErr := EncryptText(plain, *m.Cipher)
			if encErr != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": encErr.Error()})
				return
			}
			m.Plaintext = plain
			m.TrafficText = encrypted
		} else {
			m.Plaintext = ""
			m.TrafficText = genRes.Text
		}

		s.mu.Lock()
		s.missions[m.ID] = m
		s.mu.Unlock()

		source := "engine"
		if genRes.UsedFallback {
			source = "fallback"
		}
		writeJSON(w, http.StatusOK, GenerateResponse{
			Mission:      m,
			GeneratedBy:  source,
			Seed:         genRes.Seed,
			FramingMode:  genRes.FramingMode,
			OutputMode:   genRes.OutputMode,
			UsedFallback: genRes.UsedFallback,
		})
	})

	mux.HandleFunc("POST /api/attempts", func(w http.ResponseWriter, r *http.Request) {
		var req AttemptRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
			return
		}
		s.mu.RLock()
		m, ok := s.missions[req.MissionID]
		s.mu.RUnlock()
		if !ok {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "mission not found"})
			return
		}

		res := GradeAttempt(m, req.Submitted, req.DecodedSubmitted)

		s.mu.Lock()
		entry := s.progress[m.ID]
		entry.MissionID = m.ID
		entry.Attempts++
		if res.Accuracy > entry.BestAccuracy {
			entry.BestAccuracy = res.Accuracy
		}
		if res.Passed {
			entry.Passed = true
		}
		entry.LastPlayedAt = res.CompletedAt
		s.progress[m.ID] = entry
		s.mu.Unlock()

		writeJSON(w, http.StatusOK, res)
	})

	mux.HandleFunc("GET /api/progress", func(w http.ResponseWriter, r *http.Request) {
		s.mu.RLock()
		defer s.mu.RUnlock()
		writeJSON(w, http.StatusOK, s.progress)
	})

	return withCORS(mux)
}

func resolveOperationsDir() string {
	if env := os.Getenv("OPERATIONS_DIR"); env != "" {
		return env
	}
	candidates := []string{
		"operations",
		filepath.Join("..", "operations"),
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && info.IsDir() {
			return c
		}
	}
	return "../operations"
}

func loadDotEnv(paths ...string) {
	for _, p := range paths {
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			k, v, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			k = strings.TrimSpace(k)
			v = strings.Trim(strings.TrimSpace(v), `"'`)
			if k != "" && os.Getenv(k) == "" {
				_ = os.Setenv(k, v)
			}
		}
		_ = f.Close()
		return
	}
}

func main() {
	loadDotEnv(".env", filepath.Join("..", ".env"))
	operationsDir := resolveOperationsDir()
	operations, err := LoadOperations(operationsDir)
	if err != nil {
		log.Fatalf("failed to load operations from %s: %v", operationsDir, err)
	}
	log.Printf("loaded %d operation(s) from %s", len(operations), operationsDir)

	srv := NewServer(operations)
	address := os.Getenv("LISTEN_ADDR")
	if address == "" {
		address = ":8080"
	}
	log.Printf("listening on %s", address)
	log.Fatal(http.ListenAndServe(address, srv.handler()))
}
