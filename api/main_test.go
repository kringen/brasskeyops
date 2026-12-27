package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestMissions(t *testing.T) {
	response := httptest.NewRecorder()
	handler().ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/missions", nil))
	if response.Code != http.StatusOK {
		t.Fatalf("got status %d", response.Code)
	}
	var missions []Mission
	if err := json.Unmarshal(response.Body.Bytes(), &missions); err != nil {
		t.Fatal(err)
	}
	if len(missions) != 1 || missions[0].TrafficText == "" || len(missions[0].KochPool) == 0 {
		t.Fatalf("expected a playable mission, got %+v", missions)
	}
}