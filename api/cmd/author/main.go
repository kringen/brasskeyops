// Command author is a CLI-only, offline operation authoring helper that drafts
// historical mission briefings or flavor text using the Anthropic Messages API.
//
// It is intentionally isolated from the live Brass Key Ops web/API server so
// routine gameplay and CW drill generation incur zero LLM calls or costs.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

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

func main() {
	promptFlag := flag.String("prompt", "", "Authoring prompt (e.g., draft a briefing or YAML mission)")
	systemFlag := flag.String("system", "You are a WWII historical radio operation author for Brass Key Ops. Output concise, historically plausible drafts suitable for CC BY-SA 4.0 mission packs.", "System prompt")
	outFlag := flag.String("out", "", "Optional output file path (defaults to stdout)")
	modelFlag := flag.String("model", "", "Anthropic model override (defaults to ANTHROPIC_MODEL or claude-sonnet-4-20250514)")
	maxTokensFlag := flag.Int("max-tokens", 0, "Max tokens override (defaults to ANTHROPIC_MAX_TOKENS or 1024)")
	flag.Parse()

	if strings.TrimSpace(*promptFlag) == "" {
		fmt.Fprintln(os.Stderr, "usage: go run ./cmd/author -prompt \"Draft a mission briefing...\" [-out draft.yaml]")
		os.Exit(2)
	}

	apiKey := strings.TrimSpace(os.Getenv("ANTHROPIC_API_KEY"))
	if apiKey == "" {
		fmt.Fprintln(os.Stderr, "error: ANTHROPIC_API_KEY is not set")
		os.Exit(1)
	}

	model := strings.TrimSpace(*modelFlag)
	if model == "" {
		model = strings.TrimSpace(os.Getenv("ANTHROPIC_MODEL"))
	}
	if model == "" {
		model = "claude-sonnet-4-20250514"
	}

	maxTokens := *maxTokensFlag
	if maxTokens <= 0 {
		if raw := strings.TrimSpace(os.Getenv("ANTHROPIC_MAX_TOKENS")); raw != "" {
			if parsed, err := strconv.Atoi(raw); err == nil && parsed > 0 {
				maxTokens = parsed
			}
		}
	}
	if maxTokens < 1024 {
		maxTokens = 1024
	}

	payload := anthropicRequest{
		Model:     model,
		MaxTokens: maxTokens,
		System:    *systemFlag,
		Messages:  []anthropicMessage{{Role: "user", Content: *promptFlag}},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		fmt.Fprintf(os.Stderr, "marshal request: %v\n", err)
		os.Exit(1)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.anthropic.com/v1/messages", bytes.NewReader(body))
	if err != nil {
		fmt.Fprintf(os.Stderr, "build request: %v\n", err)
		os.Exit(1)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-key", apiKey)
	req.Header.Set("anthropic-version", "2023-06-01")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		fmt.Fprintf(os.Stderr, "request failed: %v\n", err)
		os.Exit(1)
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		fmt.Fprintf(os.Stderr, "read response: %v\n", err)
		os.Exit(1)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		fmt.Fprintf(os.Stderr, "anthropic API error (%d): %s\n", resp.StatusCode, string(respBytes))
		os.Exit(1)
	}

	var parsed anthropicResponse
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		fmt.Fprintf(os.Stderr, "parse response: %v\n", err)
		os.Exit(1)
	}

	var text string
	for _, block := range parsed.Content {
		if block.Type == "text" && strings.TrimSpace(block.Text) != "" {
			text = strings.TrimSpace(block.Text)
			break
		}
	}
	if text == "" {
		fmt.Fprintf(os.Stderr, "empty text response (model=%s, stop_reason=%s)\n", model, parsed.StopReason)
		os.Exit(1)
	}

	if *outFlag != "" {
		if err := os.WriteFile(*outFlag, []byte(text+"\n"), 0644); err != nil {
			fmt.Fprintf(os.Stderr, "write %s: %v\n", *outFlag, err)
			os.Exit(1)
		}
		fmt.Fprintf(os.Stderr, "wrote draft to %s\n", *outFlag)
		return
	}

	fmt.Println(text)
}
