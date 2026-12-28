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
)

type Server struct {
	campaigns    []Campaign
	campaignsDir string
	missions     map[string]Mission
	claude       *ClaudeClient
	mu           sync.RWMutex
	progress     map[string]ProgressEntry
}

func NewServer(campaigns []Campaign) *Server {
	missions := make(map[string]Mission)
	for _, c := range campaigns {
		for _, m := range c.Missions {
			missions[m.ID] = m
		}
	}
	return &Server{
		campaigns:    campaigns,
		campaignsDir: resolveCampaignsDir(),
		missions:     missions,
		claude:       NewClaudeClientFromEnv(),
		progress:     make(map[string]ProgressEntry),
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
			"status":            "ok",
			"campaigns":         len(s.campaigns),
			"missions":          len(s.missions),
			"claude_configured": s.claude != nil && s.claude.APIKey != "",
		})
	})

	mux.HandleFunc("GET /api/campaigns", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, s.campaigns)
	})

	mux.HandleFunc("GET /api/campaigns/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := r.PathValue("id")
		for _, c := range s.campaigns {
			if c.ID == id {
				writeJSON(w, http.StatusOK, c)
				return
			}
		}
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "campaign not found"})
	})

	mux.HandleFunc("GET /api/campaigns/{id}/images/{file}", func(w http.ResponseWriter, r *http.Request) {
		campID := filepath.Base(r.PathValue("id"))
		file := filepath.Base(r.PathValue("file"))
		if campID == "." || campID == ".." || file == "." || file == ".." {
			http.NotFound(w, r)
			return
		}
		imgPath := filepath.Join(s.campaignsDir, campID, "missions", "images", file)
		http.ServeFile(w, r, imgPath)
	})

	mux.HandleFunc("GET /api/missions", func(w http.ResponseWriter, r *http.Request) {
		var list []Mission
		for _, c := range s.campaigns {
			list = append(list, c.Missions...)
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
			pool := req.KochPool
			if len(pool) < 2 {
				pool = DefaultKochOrder[:6]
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
				ID:            fmt.Sprintf("ai-practice-%d", time.Now().UnixNano()),
				CampaignID:    "ai-practice",
				Order:         99,
				Title:         "AI Field Intercept",
				Mode:          "receive",
				Callsign:      "G7A",
				Briefing:      "Dynamic CW intercept generated for your selected Koch character pool.",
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
				AuthorGitHub: "claude-ai",
			}
		}

		if len(req.KochPool) >= 2 {
			m.KochPool = req.KochPool
		}
		if req.Prompt != "" {
			m.Prompt = req.Prompt
		}
		if m.Prompt == "" {
			m.Prompt = "Generate a WWII European theater radio intercept."
		}
		if req.Language != "" {
			m.Language = req.Language
		}
		if req.SystemPrompt != "" {
			m.SystemPrompt = req.SystemPrompt
		}
		if m.SystemPrompt == "" && req.CampaignID != "" {
			for _, c := range s.campaigns {
				if c.ID == req.CampaignID {
					m.SystemPrompt = c.SystemPrompt
					if m.Language == "" {
						m.Language = c.Language
					}
					break
				}
			}
		}
		if m.SystemPrompt == "" && len(s.campaigns) > 0 {
			m.SystemPrompt = s.campaigns[0].SystemPrompt
		}
		if req.Cipher != nil {
			m.Cipher = req.Cipher
		}

		traffic, plain, source, claudeErr, err := s.claude.GenerateMissionTraffic(
			r.Context(),
			m.KochPool,
			m.Prompt,
			m.SystemPrompt,
			m.Language,
			m.Cipher,
		)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		m.TrafficText = traffic
		m.Plaintext = plain

		s.mu.Lock()
		s.missions[m.ID] = m
		s.mu.Unlock()

		writeJSON(w, http.StatusOK, GenerateResponse{
			Mission:     m,
			GeneratedBy: source,
			ClaudeError: claudeErr,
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

func resolveCampaignsDir() string {
	if env := os.Getenv("CAMPAIGNS_DIR"); env != "" {
		return env
	}
	candidates := []string{
		"campaigns",
		filepath.Join("..", "campaigns"),
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && info.IsDir() {
			return c
		}
	}
	return "../campaigns"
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
	campaignsDir := resolveCampaignsDir()
	campaigns, err := LoadCampaigns(campaignsDir)
	if err != nil {
		log.Fatalf("failed to load campaigns from %s: %v", campaignsDir, err)
	}
	log.Printf("loaded %d campaign(s) from %s", len(campaigns), campaignsDir)

	srv := NewServer(campaigns)
	address := os.Getenv("LISTEN_ADDR")
	if address == "" {
		address = ":8080"
	}
	log.Printf("listening on %s", address)
	log.Fatal(http.ListenAndServe(address, srv.handler()))
}
