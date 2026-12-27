package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math/rand"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

var DefaultKochOrder = []string{
	"K", "M", "U", "R", "E", "S", "N", "A", "P", "T",
	"L", "W", "I", ".", "J", "Z", "=", "F", "O", "Y",
	",", "V", "G", "5", "/", "Q", "9", "2", "H", "3",
	"8", "B", "?", "4", "7", "C", "1", "D", "6", "0", "X",
}

type ClaudeClient struct {
	APIKey     string
	Model      string
	MaxTokens  int
	BaseURL    string
	HTTPClient *http.Client
}

func NewClaudeClientFromEnv() *ClaudeClient {
	model := os.Getenv("ANTHROPIC_MODEL")
	if model == "" {
		model = "claude-sonnet-4-20250514"
	}
	maxTokens := 1024
	if raw := strings.TrimSpace(os.Getenv("ANTHROPIC_MAX_TOKENS")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
			maxTokens = parsed
		}
	}
	return &ClaudeClient{
		APIKey:     os.Getenv("ANTHROPIC_API_KEY"),
		Model:      model,
		MaxTokens:  maxTokens,
		BaseURL:    "https://api.anthropic.com/v1/messages",
		HTTPClient: &http.Client{Timeout: 20 * time.Second},
	}
}

type anthropicRequest struct {
	Model     string             `json:"model"`
	MaxTokens int                `json:"max_tokens"`
	System    string             `json:"system,omitempty"`
	Messages  []anthropicMessage `json:"messages"`
}

type anthropicMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type anthropicResponse struct {
	StopReason string `json:"stop_reason"`
	Content    []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"content"`
}

func (c *ClaudeClient) callMessages(ctx context.Context, systemPrompt, userPrompt string) (string, error) {
	if c.APIKey == "" {
		return "", fmt.Errorf("ANTHROPIC_API_KEY not set")
	}

	maxTokens := c.MaxTokens
	if maxTokens <= 0 {
		maxTokens = 1024
	}

	payload := anthropicRequest{
		Model:     c.Model,
		MaxTokens: maxTokens,
		System:    systemPrompt,
		Messages: []anthropicMessage{
			{Role: "user", Content: userPrompt},
		},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-key", c.APIKey)
	req.Header.Set("anthropic-version", "2023-06-01")

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("anthropic API error (%d): %s", resp.StatusCode, string(respBytes))
	}

	var parsed anthropicResponse
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return "", err
	}
	for _, block := range parsed.Content {
		if block.Type == "text" && strings.TrimSpace(block.Text) != "" {
			return strings.TrimSpace(block.Text), nil
		}
	}
	return "", fmt.Errorf("empty text response from anthropic (model=%s, stop_reason=%s, body=%s)", c.Model, parsed.StopReason, string(respBytes))
}

func transliterateLatin(raw string) string {
	replacer := strings.NewReplacer(
		"Ä", "AE", "Ö", "OE", "Ü", "UE", "ß", "SS",
		"É", "E", "È", "E", "Ê", "E", "Ë", "E",
		"À", "A", "Â", "A", "Ç", "C", "Ù", "U",
		"Û", "U", "Î", "I", "Ï", "I", "Ô", "O",
		"Œ", "OE", "Æ", "AE",
	)
	return replacer.Replace(strings.ToUpper(raw))
}

func filterToKochPool(raw string, pool []string) string {
	allowed := make(map[rune]struct{}, len(pool))
	for _, s := range pool {
		for _, r := range strings.ToUpper(s) {
			allowed[r] = struct{}{}
		}
	}
	var b strings.Builder
	for _, r := range transliterateLatin(raw) {
		if r == ' ' || r == '\n' || r == '\t' {
			b.WriteRune(' ')
			continue
		}
		if _, ok := allowed[r]; ok {
			b.WriteRune(r)
		}
	}
	return normalizeCWText(b.String())
}

func filterAlphaSpace(raw string) string {
	var b strings.Builder
	for _, r := range transliterateLatin(raw) {
		if r == ' ' || r == '\n' || r == '\t' {
			b.WriteRune(' ')
			continue
		}
		if r >= 'A' && r <= 'Z' {
			b.WriteRune(r)
		}
	}
	return normalizeCWText(b.String())
}

func normalizeLanguage(lang string) string {
	switch strings.ToLower(strings.TrimSpace(lang)) {
	case "german", "de":
		return "German"
	case "french", "fr":
		return "French"
	case "russian", "ru":
		return "Russian"
	default:
		return "English"
	}
}

func languageInstruction(lang string) string {
	norm := normalizeLanguage(lang)
	if norm == "Russian" {
		return "Write real Russian words transliterated into standard Latin A-Z letters (e.g., MOST SVOBODEN, TANKI NA ZAPAD)."
	}
	if norm == "German" {
		return "Write real German words using uppercase A-Z (transliterate umlauts as AE, OE, UE, SS)."
	}
	if norm == "French" {
		return "Write real French words using uppercase A-Z without accents."
	}
	return "Write real English words using uppercase A-Z."
}

func generateFallbackKochTraffic(pool []string, groups int) string {
	if len(pool) == 0 {
		pool = DefaultKochOrder[:4]
	}
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	var out []string
	for g := 0; g < groups; g++ {
		var grp strings.Builder
		length := 4 + rng.Intn(2)
		for i := 0; i < length; i++ {
			grp.WriteString(strings.ToUpper(pool[rng.Intn(len(pool))]))
		}
		out = append(out, grp.String())
	}
	return strings.Join(out, " ")
}

func generateFallbackPlaintext(lang string) string {
	byLang := map[string][]string{
		"English": {
			"DROP ZONE CLEAR",
			"CONVOY MOVING WEST",
			"BRIDGE SECURED TONIGHT",
			"SIGNAL LONDON NOW",
		},
		"German": {
			"PANZER NACH WESTEN",
			"BRUECKE FREI HEUTE",
			"KONVOI IM NORDEN",
			"FUNKSPRUCH AN BERLIN",
		},
		"French": {
			"PONT LIBRE CE SOIR",
			"CONVOI VERS OUEST",
			"SIGNAL LONDRES MAINTENANT",
			"ZONE PARACHUTAGE PRETE",
		},
		"Russian": {
			"MOST SVOBODEN",
			"TANKI NA ZAPAD",
			"SIGNAL V MOSKVU",
			"KONVOI NA SEVER",
		},
	}
	samples := byLang[normalizeLanguage(lang)]
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	return samples[rng.Intn(len(samples))]
}

func (c *ClaudeClient) GenerateMissionTraffic(
	ctx context.Context,
	kochPool []string,
	prompt string,
	systemPrompt string,
	language string,
	cipher *CipherConfig,
) (trafficText string, plaintext string, generatedBy string, claudeError string, err error) {
	if len(kochPool) == 0 {
		kochPool = DefaultKochOrder[:6]
	}

	lang := normalizeLanguage(language)
	langRule := languageInstruction(lang)
	campaignContext := strings.TrimSpace(systemPrompt)
	if campaignContext == "" {
		campaignContext = "You are a WWII signals intelligence radio operator generating authentic wartime CW transmissions."
	}

	if cipher == nil {
		sys := fmt.Sprintf(
			"%s\n%s\nOutput ONLY the uppercase CW transmission words separated by single spaces—no quotes, no explanation, no random gibberish.",
			campaignContext,
			langRule,
		)
		user := fmt.Sprintf(
			"Create a short realistic wartime radio transmission (3 to 6 real %s words, or realistic wartime abbreviations/callsigns if needed) using STRICTLY ONLY these allowed characters: %s.\nScenario: %s",
			lang,
			strings.Join(kochPool, " "),
			prompt,
		)
		if c.APIKey != "" {
			raw, apiErr := c.callMessages(ctx, sys, user)
			if apiErr != nil {
				log.Printf("claude api error (plaintext): %v", apiErr)
				claudeError = apiErr.Error()
			} else {
				filtered := filterToKochPool(raw, kochPool)
				if len(strings.ReplaceAll(filtered, " ", "")) >= 6 {
					return filtered, "", "claude", "", nil
				}
				claudeError = fmt.Sprintf("claude output %q had too few characters matching koch_pool", raw)
				log.Printf("claude filter warning: %s", claudeError)
			}
		}
		return generateFallbackKochTraffic(kochPool, 5), "", "fallback", claudeError, nil
	}

	// Cipher mission: generate real WWII plaintext in the chosen language, then encrypt with our cipher engine
	sys := fmt.Sprintf(
		"%s\n%s\nOutput ONLY a short 2 to 5 word uppercase %s military plaintext message using ONLY letters A-Z and spaces. No punctuation, no numbers, no quotes.",
		campaignContext,
		langRule,
		lang,
	)
	user := fmt.Sprintf("Create a short realistic %s radio transmission for this scenario: %s", lang, prompt)
	if cipher.Type == "one_time_pad" {
		padLen := len(normalizeAlphaKey(cipher.Key))
		if padLen > 0 {
			user += fmt.Sprintf(" Keep total letters <= %d.", padLen)
		}
	}

	plain := ""
	source := "fallback"
	if c.APIKey != "" {
		raw, apiErr := c.callMessages(ctx, sys, user)
		if apiErr != nil {
			log.Printf("claude api error (cipher): %v", apiErr)
			claudeError = apiErr.Error()
		} else {
			candidate := filterAlphaSpace(raw)
			if len(strings.ReplaceAll(candidate, " ", "")) >= 4 {
				plain = candidate
				source = "claude"
			} else {
				claudeError = fmt.Sprintf("claude output %q was empty after A-Z filtering", raw)
			}
		}
	}
	if plain == "" {
		plain = generateFallbackPlaintext(lang)
	}

	if cipher.Type == "one_time_pad" {
		padLen := len(normalizeAlphaKey(cipher.Key))
		if padLen > 0 {
			var trimmed strings.Builder
			count := 0
			for _, r := range plain {
				if r == ' ' {
					if count < padLen {
						trimmed.WriteRune(r)
					}
					continue
				}
				if count < padLen {
					trimmed.WriteRune(r)
					count++
				}
			}
			plain = strings.TrimSpace(trimmed.String())
		}
	}

	encrypted, encErr := EncryptText(plain, *cipher)
	if encErr != nil {
		return "", "", source, claudeError, encErr
	}
	return encrypted, plain, source, claudeError, nil
}
