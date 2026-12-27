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

func LoadCampaigns(campaignsDir string) ([]Campaign, error) {
	entries, err := os.ReadDir(campaignsDir)
	if err != nil {
		return nil, fmt.Errorf("read campaigns dir %q: %w", campaignsDir, err)
	}

	var campaigns []Campaign
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		campDir := filepath.Join(campaignsDir, entry.Name())
		campFile := filepath.Join(campDir, "campaign.yaml")
		data, err := os.ReadFile(campFile)
		if err != nil {
			if os.IsNotExist(err) {
				continue
			}
			return nil, fmt.Errorf("read %s: %w", campFile, err)
		}

		var c Campaign
		if err := yaml.Unmarshal(data, &c); err != nil {
			return nil, fmt.Errorf("parse %s: %w", campFile, err)
		}

		missionPattern := filepath.Join(campDir, "missions", "*.yaml")
		missionFiles, err := filepath.Glob(missionPattern)
		if err != nil {
			return nil, fmt.Errorf("glob missions in %s: %w", campDir, err)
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
			m.CampaignID = c.ID
			if m.PassThreshold == 0 {
				m.PassThreshold = 0.90
			}
			if m.Modifiers.PitchHz == 0 {
				m.Modifiers.PitchHz = 680
			}
			if m.Language == "" && c.Language != "" {
				m.Language = c.Language
			}
			if m.SystemPrompt == "" && c.SystemPrompt != "" {
				m.SystemPrompt = c.SystemPrompt
			}
			if c.Audio != nil {
				if m.Modifiers.RadioProfile == "" {
					m.Modifiers.RadioProfile = c.Audio.RadioProfile
				}
				if m.Modifiers.ShortwaveStatic == nil {
					m.Modifiers.ShortwaveStatic = c.Audio.ShortwaveStatic
				}
				if m.Modifiers.Crackle == nil {
					m.Modifiers.Crackle = c.Audio.Crackle
				}
				if m.Modifiers.Hum == nil {
					m.Modifiers.Hum = c.Audio.Hum
				}
				if m.Modifiers.TuningSweep == nil {
					m.Modifiers.TuningSweep = c.Audio.TuningSweep
				}
			}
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
			c.Missions = append(c.Missions, m)
		}

		sort.Slice(c.Missions, func(i, j int) bool {
			return c.Missions[i].Order < c.Missions[j].Order
		})
		campaigns = append(campaigns, c)
	}

	sort.Slice(campaigns, func(i, j int) bool {
		return campaigns[i].ID < campaigns[j].ID
	})
	return campaigns, nil
}
