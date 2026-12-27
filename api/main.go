package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
)

type Mission struct {
	ID            string   `json:"id"`
	Title         string   `json:"title"`
	TrafficText   string   `json:"traffic_text"`
	KochPool      []string `json:"koch_pool"`
	CharacterWPM  int      `json:"character_wpm"`
	EffectiveWPM  int      `json:"effective_wpm"`
	AuthorGitHub  string   `json:"author_github"`
}

func handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/missions", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode([]Mission{{
			ID: "first-contact", Title: "First Contact", TrafficText: "KM MK KMM KMK",
			KochPool: []string{"K", "M"}, CharacterWPM: 20, EffectiveWPM: 10,
			AuthorGitHub: "brasskeyops",
		}})
	})
	return mux
}

func main() {
	address := os.Getenv("LISTEN_ADDR")
	if address == "" {
		address = ":8080"
	}
	log.Printf("listening on %s", address)
	log.Fatal(http.ListenAndServe(address, handler()))
}