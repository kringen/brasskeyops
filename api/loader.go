package main

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"gopkg.in/yaml.v3"
)

func ValidateKochPool(m Mission) error {
	pool := make(map[rune]struct{}, len(m.KochPool))
	for _, s := range m.KochPool {
		for _, r := range strings.ToUpper(s) {
			pool[r] = struct{}{}
		}
	}
	check := func(field, text string) error {
		for _, r := range strings.ToUpper(text) {
			if r == ' ' {
				continue
			}
			if _, ok := pool[r]; !ok {
				return fmt.Errorf("mission %q: character %q in %s is outside koch_pool", m.ID, string(r), field)
			}
		}
		return nil
	}
	if m.TrafficText != "" {
		if err := check("traffic_text", m.TrafficText); err != nil {
			return err
		}
	}
	if m.ResponseText != "" {
		if err := check("response_text", m.ResponseText); err != nil {
			return err
		}
	}
	return nil
}

func LoadOperations(operationsDir string) ([]Operation, error) {
	entries, err := os.ReadDir(operationsDir)
	if err != nil {
		return nil, fmt.Errorf("read operations dir %q: %w", operationsDir, err)
	}

	var operations []Operation
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		opDir := filepath.Join(operationsDir, entry.Name())
		opFile := filepath.Join(opDir, "operation.yaml")
		data, err := os.ReadFile(opFile)
		if err != nil {
			if os.IsNotExist(err) {
				continue
			}
			return nil, fmt.Errorf("read %s: %w", opFile, err)
		}

		var op Operation
		if err := yaml.Unmarshal(data, &op); err != nil {
			return nil, fmt.Errorf("parse %s: %w", opFile, err)
		}

		missionPattern := filepath.Join(opDir, "missions", "*.yaml")
		missionFiles, err := filepath.Glob(missionPattern)
		if err != nil {
			return nil, fmt.Errorf("glob missions in %s: %w", opDir, err)
		}

		for _, mf := range missionFiles {
			mData, err := os.ReadFile(mf)
			if err != nil {
				return nil, fmt.Errorf("read %s: %w", mf, err)
			}
			var m Mission
			if err := yaml.Unmarshal(mData, &m); err != nil {
				return nil, fmt.Errorf("parse %s: %w", mf, err)
			}
			m.OperationID = op.ID
			if m.PassThreshold == 0 {
				m.PassThreshold = 0.90
			}
			if m.Modifiers.PitchHz == 0 {
				m.Modifiers.PitchHz = 680
			}
			if m.Language == "" && op.Language != "" {
				m.Language = op.Language
			}
			if m.SystemPrompt == "" && op.SystemPrompt != "" {
				m.SystemPrompt = op.SystemPrompt
			}
			if op.Audio != nil {
				if m.Modifiers.RadioProfile == "" {
					m.Modifiers.RadioProfile = op.Audio.RadioProfile
				}
				if m.Modifiers.ShortwaveStatic == nil {
					m.Modifiers.ShortwaveStatic = op.Audio.ShortwaveStatic
				}
				if m.Modifiers.Crackle == nil {
					m.Modifiers.Crackle = op.Audio.Crackle
				}
				if m.Modifiers.Hum == nil {
					m.Modifiers.Hum = op.Audio.Hum
				}
				if m.Modifiers.TuningSweep == nil {
					m.Modifiers.TuningSweep = op.Audio.TuningSweep
				}
				if m.Modifiers.TubeWarmup == nil {
					m.Modifiers.TubeWarmup = op.Audio.TubeWarmup
				}
				if m.Modifiers.Chirp == nil {
					m.Modifiers.Chirp = op.Audio.Chirp
				}
				if m.Modifiers.FistJitter == nil {
					m.Modifiers.FistJitter = op.Audio.FistJitter
				}
			}
			m.Images = resolveMissionImages(opDir, op.ID, m)
			if err := ValidateKochPool(m); err != nil {
				return nil, err
			}
			if m.Cipher != nil && m.Plaintext != "" {
				decoded, err := DecryptText(m.TrafficText, *m.Cipher)
				if err != nil {
					return nil, fmt.Errorf("mission %q: cipher error: %w", m.ID, err)
				}
				if normalizeCWText(decoded) != normalizeCWText(m.Plaintext) {
					return nil, fmt.Errorf("mission %q: decrypted traffic_text %q does not match plaintext %q", m.ID, decoded, m.Plaintext)
				}
			}
			op.Missions = append(op.Missions, m)
		}

		sort.Slice(op.Missions, func(i, j int) bool {
			return op.Missions[i].Order < op.Missions[j].Order
		})
		operations = append(operations, op)
	}

	sort.Slice(operations, func(i, j int) bool {
		return operations[i].ID < operations[j].ID
	})
	return operations, nil
}

func resolveMissionImages(opDir, operationID string, m Mission) []string {
	var resolved []string
	add := func(img string) {
		img = strings.TrimSpace(img)
		if img == "" {
			return
		}
		if strings.HasPrefix(img, "http://") || strings.HasPrefix(img, "https://") || strings.HasPrefix(img, "/") {
			resolved = append(resolved, img)
			return
		}
		resolved = append(resolved, fmt.Sprintf("/api/operations/%s/images/%s", operationID, filepath.Base(img)))
	}

	if len(m.Images) > 0 {
		for _, img := range m.Images {
			add(img)
		}
		return resolved
	}
	if m.Image != "" {
		add(m.Image)
		return resolved
	}

	// Auto-discover images in missions/images/ matching <mission-id>.* or <mission-id>-*.*
	imgDir := filepath.Join(opDir, "missions", "images")
	entries, err := os.ReadDir(imgDir)
	if err != nil {
		return nil
	}
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		name := e.Name()
		if strings.HasPrefix(name, m.ID+".") || strings.HasPrefix(name, m.ID+"-") {
			add(name)
		}
	}
	sort.Strings(resolved)
	return resolved
}
