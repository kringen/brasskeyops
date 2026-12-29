package transmission

import (
	"embed"
	"encoding/json"
	"fmt"
	"sync"
)

//go:embed packs/*.json schemas/*.json
var embeddedFS embed.FS

// PackMetadata holds required attribution and licensing metadata for a corpus pack.
type PackMetadata struct {
	PackID      string `json:"pack_id"`
	Version     string `json:"version"`
	Author      string `json:"author"`
	License     string `json:"license"`
	SourceNotes string `json:"source_notes"`
}

// WordEntry is a single lexicon entry in words.json.
type WordEntry struct {
	Term       string `json:"term"`
	Difficulty int    `json:"difficulty"`
	Language   string `json:"language"`
	Category   string `json:"category"`
	Weight     int    `json:"weight"`
}

// WordsPack holds the embedded WWII / counterintelligence lexicon.
type WordsPack struct {
	PackMetadata
	Entries []WordEntry `json:"entries"`
}

// AbbrToken is a prosign, Q-code, brevity token, or callsign entry.
type AbbrToken struct {
	Code      string `json:"code"`
	Meaning   string `json:"meaning"`
	Weight    int    `json:"weight"`
	Essential bool   `json:"essential"`
}

// AbbreviationsPack holds categorized radio abbreviations and callsigns.
type AbbreviationsPack struct {
	PackMetadata
	Prosigns  []AbbrToken `json:"prosigns"`
	QCodes    []AbbrToken `json:"q_codes"`
	Brevity   []AbbrToken `json:"brevity"`
	Callsigns []AbbrToken `json:"callsigns"`
}

// TemplateEntry is a weighted radio grammar template.
type TemplateEntry struct {
	ID      string `json:"id"`
	Pattern string `json:"pattern"`
	Weight  int    `json:"weight"`
	Mode    string `json:"mode"`
}

// TemplatesPack holds weighted phrase slot patterns.
type TemplatesPack struct {
	PackMetadata
	Templates []TemplateEntry `json:"templates"`
}

// Packs bundles all embedded corpus packs together.
type Packs struct {
	Words         WordsPack
	Abbreviations AbbreviationsPack
	Templates     TemplatesPack
}

var (
	defaultPacksOnce sync.Once
	defaultPacks     *Packs
	defaultPacksErr  error
)

// LoadEmbeddedPacks parses and validates all //go:embed corpus packs.
func LoadEmbeddedPacks() (*Packs, error) {
	var p Packs

	if err := readEmbeddedJSON("packs/words.json", &p.Words); err != nil {
		return nil, fmt.Errorf("load words.json: %w", err)
	}
	if err := readEmbeddedJSON("packs/abbreviations.json", &p.Abbreviations); err != nil {
		return nil, fmt.Errorf("load abbreviations.json: %w", err)
	}
	if err := readEmbeddedJSON("packs/templates.json", &p.Templates); err != nil {
		return nil, fmt.Errorf("load templates.json: %w", err)
	}

	if err := ValidatePacks(&p); err != nil {
		return nil, err
	}
	return &p, nil
}

// DefaultPacks returns the lazily loaded singleton embedded corpus packs.
func DefaultPacks() (*Packs, error) {
	defaultPacksOnce.Do(func() {
		defaultPacks, defaultPacksErr = LoadEmbeddedPacks()
	})
	return defaultPacks, defaultPacksErr
}

// ReadEmbeddedSchema returns the raw JSON Schema bytes for a given schema filename
// (e.g. "words.schema.json").
func ReadEmbeddedSchema(name string) ([]byte, error) {
	return embeddedFS.ReadFile("schemas/" + name)
}

// ReadEmbeddedPack returns the raw JSON pack bytes for a given pack filename
// (e.g. "words.json").
func ReadEmbeddedPack(name string) ([]byte, error) {
	return embeddedFS.ReadFile("packs/" + name)
}

func readEmbeddedJSON(path string, target any) error {
	raw, err := embeddedFS.ReadFile(path)
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, target)
}
