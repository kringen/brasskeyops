package transmission

import (
	"encoding/json"
	"fmt"
	"regexp"
)

var (
	reSlug  = regexp.MustCompile(`^[a-z0-9-]+$`)
	reTerm  = regexp.MustCompile(`^[A-Z0-9]+$`)
	reToken = regexp.MustCompile(`^[A-Z0-9/]+$`)
)

func validateMetadata(packName string, m PackMetadata) error {
	if !reSlug.MatchString(m.PackID) {
		return fmt.Errorf("%s: invalid pack_id %q (must match ^[a-z0-9-]+$)", packName, m.PackID)
	}
	if m.Version == "" {
		return fmt.Errorf("%s: missing required version", packName)
	}
	if m.Author == "" {
		return fmt.Errorf("%s: missing required author attribution", packName)
	}
	if m.License == "" {
		return fmt.Errorf("%s: missing required license field", packName)
	}
	if m.SourceNotes == "" {
		return fmt.Errorf("%s: missing required source_notes field", packName)
	}
	return nil
}

// ValidatePacks checks structural, enum, weight, difficulty, and attribution/license
// invariants matching api/transmission/schemas/*.schema.json.
func ValidatePacks(p *Packs) error {
	if p == nil {
		return fmt.Errorf("packs cannot be nil")
	}

	if err := validateMetadata("words.json", p.Words.PackMetadata); err != nil {
		return err
	}
	if len(p.Words.Entries) == 0 {
		return fmt.Errorf("words.json: entries must be non-empty")
	}
	validLangs := map[string]bool{
		"english": true,
		"german":  true,
		"french":  true,
		"russian": true,
	}
	for i, e := range p.Words.Entries {
		if !reTerm.MatchString(e.Term) {
			return fmt.Errorf("words.json[%d]: invalid term %q", i, e.Term)
		}
		if e.Difficulty < 1 || e.Difficulty > 3 {
			return fmt.Errorf("words.json[%d] (%s): difficulty %d out of range [1,3]", i, e.Term, e.Difficulty)
		}
		if !validLangs[e.Language] {
			return fmt.Errorf("words.json[%d] (%s): unsupported language %q", i, e.Term, e.Language)
		}
		if e.Category == "" {
			return fmt.Errorf("words.json[%d] (%s): missing category", i, e.Term)
		}
		if e.Weight < 1 || e.Weight > 100 {
			return fmt.Errorf("words.json[%d] (%s): weight %d out of range [1,100]", i, e.Term, e.Weight)
		}
	}

	if err := validateMetadata("abbreviations.json", p.Abbreviations.PackMetadata); err != nil {
		return err
	}
	checkTokens := func(group string, tokens []AbbrToken) error {
		if len(tokens) == 0 {
			return fmt.Errorf("abbreviations.json.%s: must be non-empty", group)
		}
		for i, t := range tokens {
			if !reToken.MatchString(t.Code) {
				return fmt.Errorf("abbreviations.json.%s[%d]: invalid code %q", group, i, t.Code)
			}
			if t.Meaning == "" {
				return fmt.Errorf("abbreviations.json.%s[%d] (%s): missing meaning", group, i, t.Code)
			}
			if t.Weight < 1 || t.Weight > 100 {
				return fmt.Errorf("abbreviations.json.%s[%d] (%s): weight %d out of range [1,100]", group, i, t.Code, t.Weight)
			}
		}
		return nil
	}
	for _, grp := range []struct {
		name   string
		tokens []AbbrToken
	}{
		{"prosigns", p.Abbreviations.Prosigns},
		{"q_codes", p.Abbreviations.QCodes},
		{"brevity", p.Abbreviations.Brevity},
		{"callsigns", p.Abbreviations.Callsigns},
	} {
		if err := checkTokens(grp.name, grp.tokens); err != nil {
			return err
		}
	}

	if err := validateMetadata("templates.json", p.Templates.PackMetadata); err != nil {
		return err
	}
	if len(p.Templates.Templates) == 0 {
		return fmt.Errorf("templates.json: templates must be non-empty")
	}
	validModes := map[string]bool{
		"clear_text":   true,
		"cipher_input": true,
		"both":         true,
	}
	for i, t := range p.Templates.Templates {
		if !reSlug.MatchString(t.ID) {
			return fmt.Errorf("templates.json[%d]: invalid id %q", i, t.ID)
		}
		if t.Pattern == "" {
			return fmt.Errorf("templates.json[%d] (%s): missing pattern", i, t.ID)
		}
		if t.Weight < 1 || t.Weight > 100 {
			return fmt.Errorf("templates.json[%d] (%s): weight %d out of range [1,100]", i, t.ID, t.Weight)
		}
		if !validModes[t.Mode] {
			return fmt.Errorf("templates.json[%d] (%s): invalid mode %q", i, t.ID, t.Mode)
		}
	}

	return nil
}

// ValidateRawPackJSON validates arbitrary pack JSON bytes against both JSON
// syntax and required schema fields (including attribution/license metadata).
func ValidateRawPackJSON(kind string, raw []byte) error {
	switch kind {
	case "words":
		var w WordsPack
		if err := json.Unmarshal(raw, &w); err != nil {
			return err
		}
		if err := validateMetadata("words", w.PackMetadata); err != nil {
			return err
		}
		if len(w.Entries) == 0 {
			return fmt.Errorf("words: entries must be non-empty")
		}
		for i, e := range w.Entries {
			if !reTerm.MatchString(e.Term) {
				return fmt.Errorf("words[%d]: invalid term %q", i, e.Term)
			}
			if e.Difficulty < 1 || e.Difficulty > 3 {
				return fmt.Errorf("words[%d]: difficulty %d out of range", i, e.Difficulty)
			}
			if e.Weight < 1 || e.Weight > 100 {
				return fmt.Errorf("words[%d]: weight %d out of range", i, e.Weight)
			}
		}
		return nil

	case "abbreviations":
		var a AbbreviationsPack
		if err := json.Unmarshal(raw, &a); err != nil {
			return err
		}
		if err := validateMetadata("abbreviations", a.PackMetadata); err != nil {
			return err
		}
		if len(a.Prosigns) == 0 || len(a.QCodes) == 0 || len(a.Brevity) == 0 || len(a.Callsigns) == 0 {
			return fmt.Errorf("abbreviations: all token buckets must be non-empty")
		}
		return nil

	case "templates":
		var t TemplatesPack
		if err := json.Unmarshal(raw, &t); err != nil {
			return err
		}
		if err := validateMetadata("templates", t.PackMetadata); err != nil {
			return err
		}
		if len(t.Templates) == 0 {
			return fmt.Errorf("templates: templates must be non-empty")
		}
		return nil

	default:
		return fmt.Errorf("unknown pack kind %q", kind)
	}
}
