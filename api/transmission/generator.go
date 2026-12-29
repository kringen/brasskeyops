package transmission

import (
	"fmt"
	"math/rand"
	"strings"
)

// DefaultKochOrder is the standard 41-character Koch progression order.
var DefaultKochOrder = []string{
	"K", "M", "U", "R", "E", "S", "N", "A", "P", "T",
	"L", "W", "I", ".", "J", "Z", "=", "F", "O", "Y",
	",", "V", "G", "5", "/", "Q", "9", "2", "H", "3",
	"8", "B", "?", "4", "7", "C", "1", "D", "6", "0", "X",
}

const (
	FramingNone       = "none"
	FramingStationHdr = "station_hdr"
	FramingFullNet    = "full_net"

	OutputClearText   = "clear_text"
	OutputCipherInput = "cipher_input"
)

// BucketWeights controls relative sampling weights for token buckets.
type BucketWeights struct {
	Words         int `json:"words,omitempty"`
	Abbreviations int `json:"abbreviations,omitempty"`
	Callsigns     int `json:"callsigns,omitempty"`
	CodeGroups    int `json:"code_groups,omitempty"`
}

// TransmissionConfig configures deterministic CW transmission generation.
type TransmissionConfig struct {
	Seed                   int64         `json:"seed"`
	WordCount              int           `json:"word_count,omitempty"`
	AllowedLetters         []string      `json:"allowed_letters,omitempty"`
	MinWordLen             int           `json:"min_word_len,omitempty"`
	Weights                BucketWeights `json:"weights,omitempty"`
	FramingMode            string        `json:"framing_mode,omitempty"`
	OutputMode             string        `json:"output_mode,omitempty"`
	Language               string        `json:"language,omitempty"`
	Difficulty             int           `json:"difficulty,omitempty"`
	StationCallsign        string        `json:"station_callsign,omitempty"`
	AllowEssentialProsigns bool          `json:"allow_essential_prosigns,omitempty"`
	MaxLetters             int           `json:"max_letters,omitempty"`
}

// GenerateResult contains the generated transmission text and metadata.
type GenerateResult struct {
	Text         string   `json:"text"`
	Tokens       []string `json:"tokens"`
	Seed         int64    `json:"seed"`
	OutputMode   string   `json:"output_mode"`
	FramingMode  string   `json:"framing_mode"`
	UsedFallback bool     `json:"used_fallback"`
}

// TransliterateLatin converts accented Latin characters into plain uppercase A-Z.
func TransliterateLatin(raw string) string {
	replacer := strings.NewReplacer(
		"Ä", "AE", "Ö", "OE", "Ü", "UE", "ß", "SS",
		"É", "E", "È", "E", "Ê", "E", "Ë", "E",
		"À", "A", "Â", "A", "Ç", "C", "Ù", "U",
		"Û", "U", "Î", "I", "Ï", "I", "Ô", "O",
		"Œ", "OE", "Æ", "AE",
	)
	return replacer.Replace(strings.ToUpper(raw))
}

// NormalizeLanguage maps aliases to canonical lowercase pack language names.
func NormalizeLanguage(lang string) string {
	switch strings.ToLower(strings.TrimSpace(lang)) {
	case "german", "de":
		return "german"
	case "french", "fr":
		return "french"
	case "russian", "ru":
		return "russian"
	default:
		return "english"
	}
}

// NormalizeCWText uppercases and collapses runs of whitespace to single spaces.
func NormalizeCWText(s string) string {
	fields := strings.Fields(strings.ToUpper(strings.TrimSpace(s)))
	return strings.Join(fields, " ")
}

// FilterAlphaSpace strips all characters except uppercase A-Z and spaces.
func FilterAlphaSpace(raw string) string {
	var b strings.Builder
	for _, r := range TransliterateLatin(raw) {
		if r == ' ' || r == '\n' || r == '\t' {
			b.WriteRune(' ')
			continue
		}
		if r >= 'A' && r <= 'Z' {
			b.WriteRune(r)
		}
	}
	return NormalizeCWText(b.String())
}

// FilterToKochPool keeps only characters present in pool (plus spaces).
func FilterToKochPool(raw string, pool []string) string {
	allowed := makeAllowedSet(pool)
	var b strings.Builder
	for _, r := range TransliterateLatin(raw) {
		if r == ' ' || r == '\n' || r == '\t' {
			b.WriteRune(' ')
			continue
		}
		if _, ok := allowed[r]; ok {
			b.WriteRune(r)
		}
	}
	return NormalizeCWText(b.String())
}

func makeAllowedSet(pool []string) map[rune]struct{} {
	set := make(map[rune]struct{}, len(pool))
	for _, s := range pool {
		for _, r := range strings.ToUpper(s) {
			if r != ' ' && r != '\t' && r != '\n' {
				set[r] = struct{}{}
			}
		}
	}
	return set
}

func uniqueSortedPool(pool []string) []rune {
	seen := make(map[rune]struct{}, len(pool))
	out := make([]rune, 0, len(pool))
	for _, s := range pool {
		for _, r := range strings.ToUpper(s) {
			if r == ' ' || r == '\t' || r == '\n' {
				continue
			}
			if _, ok := seen[r]; !ok {
				seen[r] = struct{}{}
				out = append(out, r)
			}
		}
	}
	return out
}

func tokenFits(token string, allowed map[rune]struct{}, minLen int) bool {
	if len(token) < minLen {
		return false
	}
	if len(allowed) == 0 {
		return true
	}
	for _, r := range strings.ToUpper(token) {
		if _, ok := allowed[r]; !ok {
			return false
		}
	}
	return true
}

func isAlphaOnly(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if r < 'A' || r > 'Z' {
			return false
		}
	}
	return true
}

type weightedItem struct {
	text   string
	weight int
}

func pickWeighted(rng *rand.Rand, items []weightedItem) (string, bool) {
	if len(items) == 0 {
		return "", false
	}
	total := 0
	for _, it := range items {
		if it.weight > 0 {
			total += it.weight
		}
	}
	if total <= 0 {
		return items[rng.Intn(len(items))].text, true
	}
	n := rng.Intn(total)
	acc := 0
	for _, it := range items {
		if it.weight <= 0 {
			continue
		}
		acc += it.weight
		if n < acc {
			return it.text, true
		}
	}
	return items[len(items)-1].text, true
}

func makeCodeGroup(rng *rand.Rand, pool []rune, length int) string {
	if len(pool) == 0 {
		pool = []rune("KMRU")
	}
	if length <= 0 {
		length = 5
	}
	var b strings.Builder
	b.Grow(length)
	for i := 0; i < length; i++ {
		b.WriteRune(pool[rng.Intn(len(pool))])
	}
	return b.String()
}

func makeDigits(rng *rand.Rand, count int, allowed map[rune]struct{}) (string, bool) {
	var digits []rune
	for d := '0'; d <= '9'; d++ {
		if len(allowed) == 0 {
			digits = append(digits, d)
		} else if _, ok := allowed[d]; ok {
			digits = append(digits, d)
		}
	}
	if len(digits) == 0 {
		return "", false
	}
	var b strings.Builder
	for i := 0; i < count; i++ {
		b.WriteRune(digits[rng.Intn(len(digits))])
	}
	return b.String(), true
}

func makeGrid(rng *rand.Rand, allowed map[rune]struct{}) (string, bool) {
	var letters []rune
	var digits []rune
	for c := 'A'; c <= 'Z'; c++ {
		if len(allowed) == 0 {
			letters = append(letters, c)
		} else if _, ok := allowed[c]; ok {
			letters = append(letters, c)
		}
	}
	for d := '0'; d <= '9'; d++ {
		if len(allowed) == 0 {
			digits = append(digits, d)
		} else if _, ok := allowed[d]; ok {
			digits = append(digits, d)
		}
	}
	if len(letters) < 1 || len(digits) < 1 {
		return "", false
	}
	var b strings.Builder
	b.WriteRune(letters[rng.Intn(len(letters))])
	b.WriteRune(letters[rng.Intn(len(letters))])
	b.WriteRune(digits[rng.Intn(len(digits))])
	b.WriteRune(digits[rng.Intn(len(digits))])
	return b.String(), true
}

func defaultWeights(w BucketWeights, outputMode string) BucketWeights {
	if w.Words == 0 && w.Abbreviations == 0 && w.Callsigns == 0 && w.CodeGroups == 0 {
		if outputMode == OutputCipherInput {
			return BucketWeights{
				Words:         85,
				Abbreviations: 15,
				Callsigns:     0,
				CodeGroups:    0,
			}
		}
		return BucketWeights{
			Words:         50,
			Abbreviations: 25,
			Callsigns:     15,
			CodeGroups:    10,
		}
	}
	return w
}

// Generate builds a deterministic CW transmission using the default embedded packs.
func Generate(cfg TransmissionConfig) (GenerateResult, error) {
	packs, err := DefaultPacks()
	if err != nil {
		return GenerateResult{}, err
	}
	return GenerateWithPacks(packs, cfg)
}

// GenerateWithPacks builds a deterministic CW transmission from supplied packs.
func GenerateWithPacks(packs *Packs, cfg TransmissionConfig) (GenerateResult, error) {
	if packs == nil {
		return GenerateResult{}, fmt.Errorf("packs cannot be nil")
	}

	rng := rand.New(rand.NewSource(cfg.Seed))

	outputMode := strings.ToLower(strings.TrimSpace(cfg.OutputMode))
	if outputMode == "" {
		outputMode = OutputClearText
	}
	if outputMode != OutputClearText && outputMode != OutputCipherInput {
		return GenerateResult{}, fmt.Errorf("invalid output_mode %q (want clear_text or cipher_input)", cfg.OutputMode)
	}

	framingMode := strings.ToLower(strings.TrimSpace(cfg.FramingMode))
	if framingMode == "" {
		if outputMode == OutputCipherInput {
			framingMode = FramingNone
		} else {
			framingMode = FramingNone
		}
	}
	if framingMode != FramingNone && framingMode != FramingStationHdr && framingMode != FramingFullNet {
		return GenerateResult{}, fmt.Errorf("invalid framing_mode %q (want none, station_hdr, or full_net)", cfg.FramingMode)
	}

	wordCount := cfg.WordCount
	if wordCount <= 0 {
		if outputMode == OutputCipherInput {
			wordCount = 3
		} else {
			wordCount = 5
		}
	}

	minWordLen := cfg.MinWordLen
	if minWordLen <= 0 {
		minWordLen = 2
	}

	lang := NormalizeLanguage(cfg.Language)
	weights := defaultWeights(cfg.Weights, outputMode)

	// In cipher_input mode, plaintext is always pure A-Z regardless of Koch pool
	// (the resulting ciphertext exercises the transmission).
	var allowed map[rune]struct{}
	var poolRunes []rune
	if outputMode == OutputClearText && len(cfg.AllowedLetters) > 0 {
		allowed = makeAllowedSet(cfg.AllowedLetters)
		poolRunes = uniqueSortedPool(cfg.AllowedLetters)
	}

	// Build filtered candidate buckets.
	var wordItems []weightedItem
	var statusItems []weightedItem
	for _, e := range packs.Words.Entries {
		if e.Language != lang {
			continue
		}
		if cfg.Difficulty > 0 && e.Difficulty > cfg.Difficulty {
			continue
		}
		term := strings.ToUpper(e.Term)
		if outputMode == OutputCipherInput && !isAlphaOnly(term) {
			continue
		}
		if tokenFits(term, allowed, minWordLen) {
			wordItems = append(wordItems, weightedItem{text: term, weight: e.Weight})
			if e.Category == "status" || e.Category == "priority" {
				statusItems = append(statusItems, weightedItem{text: term, weight: e.Weight})
			}
		}
	}

	filterAbbr := func(src []AbbrToken, allowEssentialBypass bool, enforceMinLen bool) []weightedItem {
		var out []weightedItem
		minL := 1
		if enforceMinLen {
			minL = minWordLen
		}
		for _, t := range src {
			code := strings.ToUpper(t.Code)
			if outputMode == OutputCipherInput && !isAlphaOnly(code) {
				continue
			}
			if tokenFits(code, allowed, minL) {
				out = append(out, weightedItem{text: code, weight: t.Weight})
			} else if allowEssentialBypass && t.Essential && outputMode == OutputClearText {
				out = append(out, weightedItem{text: code, weight: t.Weight})
			}
		}
		return out
	}

	prosignItems := filterAbbr(packs.Abbreviations.Prosigns, cfg.AllowEssentialProsigns, false)
	qcodeItems := filterAbbr(packs.Abbreviations.QCodes, cfg.AllowEssentialProsigns, false)
	brevityItems := filterAbbr(packs.Abbreviations.Brevity, false, false)
	callsignItems := filterAbbr(packs.Abbreviations.Callsigns, false, false)

	abbrItems := make([]weightedItem, 0, len(qcodeItems)+len(brevityItems)+len(prosignItems))
	abbrItems = append(abbrItems, qcodeItems...)
	abbrItems = append(abbrItems, brevityItems...)
	if outputMode == OutputClearText {
		abbrItems = append(abbrItems, prosignItems...)
	}

	// Build eligible templates matching output mode.
	var tmplItems []weightedItem
	for _, t := range packs.Templates.Templates {
		if t.Mode == "both" || t.Mode == outputMode {
			tmplItems = append(tmplItems, weightedItem{text: t.Pattern, weight: t.Weight})
		}
	}

	usedFallback := false
	var tokens []string

	// Determine whether we have enough corpus vocabulary to expand templates.
	hasLexicon := len(wordItems) > 0 || len(qcodeItems) > 0 || len(brevityItems) > 0 || len(callsignItems) > 0

	if hasLexicon && len(tmplItems) > 0 {
		// Decide if we use a structured template or weighted bucket sampling.
		// Templates are used whenever we have real words/abbreviations and the
		// caller hasn't zeroed out words+abbreviations.
		if weights.Words > 0 || weights.Abbreviations > 0 {
			if pattern, ok := pickWeighted(rng, tmplItems); ok {
				slots := strings.Fields(pattern)
				for _, slot := range slots {
					tok, ok := resolveSlot(rng, slot, wordItems, statusItems, prosignItems, qcodeItems, brevityItems, callsignItems, allowed, poolRunes, cfg.AllowEssentialProsigns)
					if ok && tok != "" {
						tokens = append(tokens, tok)
					}
				}
			}
		}
	}

	// If template produced fewer tokens than requested, fill with weighted bucket draws.
	for len(tokens) < wordCount {
		tok, fb := drawBucketToken(rng, weights, wordItems, abbrItems, callsignItems, poolRunes, outputMode)
		if fb {
			usedFallback = true
		}
		if tok != "" {
			tokens = append(tokens, tok)
		} else {
			usedFallback = true
			tokens = append(tokens, makeCodeGroup(rng, poolRunes, 5))
		}
	}

	// Trim to requested wordCount when framing is none and we have no explicit template overage needed.
	if len(tokens) > wordCount && framingMode == FramingNone {
		tokens = tokens[:wordCount]
	}

	// Apply radio net framing in clear_text mode only.
	if outputMode == OutputClearText && framingMode != FramingNone {
		tokens = applyFraming(rng, tokens, framingMode, cfg.StationCallsign, callsignItems, prosignItems, allowed, cfg.AllowEssentialProsigns)
	}

	// Guarantee non-empty output even for degenerate configurations.
	if len(tokens) == 0 {
		usedFallback = true
		group := makeCodeGroup(rng, poolRunes, 5)
		tokens = []string{group}
	}

	// Optional MaxLetters trimming (for One-Time Pad plaintexts).
	if cfg.MaxLetters > 0 {
		tokens = trimTokensToLetters(tokens, cfg.MaxLetters)
		if len(tokens) == 0 {
			usedFallback = true
			raw := makeCodeGroup(rng, poolRunes, min(cfg.MaxLetters, 5))
			if outputMode == OutputCipherInput {
				raw = FilterAlphaSpace(raw)
			}
			tokens = []string{raw}
		}
	}

	text := NormalizeCWText(strings.Join(tokens, " "))
	return GenerateResult{
		Text:         text,
		Tokens:       strings.Fields(text),
		Seed:         cfg.Seed,
		OutputMode:   outputMode,
		FramingMode:  framingMode,
		UsedFallback: usedFallback,
	}, nil
}

func resolveSlot(
	rng *rand.Rand,
	slot string,
	words, statuses, prosigns, qcodes, brevity, callsigns []weightedItem,
	allowed map[rune]struct{},
	poolRunes []rune,
	allowEssential bool,
) (string, bool) {
	switch slot {
	case "[WORD]":
		if t, ok := pickWeighted(rng, words); ok {
			return t, true
		}
		return "", false
	case "[STATUS]":
		if t, ok := pickWeighted(rng, statuses); ok {
			return t, true
		}
		if t, ok := pickWeighted(rng, words); ok {
			return t, true
		}
		return "", false
	case "[CALL]":
		if t, ok := pickWeighted(rng, callsigns); ok {
			return t, true
		}
		return "", false
	case "[QCODE]":
		if t, ok := pickWeighted(rng, qcodes); ok {
			return t, true
		}
		return "", false
	case "[PROSIGN]":
		if t, ok := pickWeighted(rng, prosigns); ok {
			return t, true
		}
		return "", false
	case "[BREVITY]":
		if t, ok := pickWeighted(rng, brevity); ok {
			return t, true
		}
		if t, ok := pickWeighted(rng, words); ok {
			return t, true
		}
		return "", false
	case "[NUM]", "[COUNT]":
		if d, ok := makeDigits(rng, 2, allowed); ok {
			return d, true
		}
		return "", false
	case "[GRID]":
		if g, ok := makeGrid(rng, allowed); ok {
			return g, true
		}
		return "", false
	default:
		// Literal keyword inside template (e.g., DE, MSG, RPT)
		lit := strings.ToUpper(slot)
		if tokenFits(lit, allowed, 1) || allowEssential {
			return lit, true
		}
		return "", false
	}
}

func drawBucketToken(
	rng *rand.Rand,
	w BucketWeights,
	words, abbrs, callsigns []weightedItem,
	poolRunes []rune,
	outputMode string,
) (string, bool) {
	var buckets []weightedItem
	if w.Words > 0 && len(words) > 0 {
		buckets = append(buckets, weightedItem{text: "words", weight: w.Words})
	}
	if w.Abbreviations > 0 && len(abbrs) > 0 {
		buckets = append(buckets, weightedItem{text: "abbrs", weight: w.Abbreviations})
	}
	if w.Callsigns > 0 && len(callsigns) > 0 {
		buckets = append(buckets, weightedItem{text: "callsigns", weight: w.Callsigns})
	}
	if w.CodeGroups > 0 && outputMode == OutputClearText {
		buckets = append(buckets, weightedItem{text: "codegroups", weight: w.CodeGroups})
	}

	choice, ok := pickWeighted(rng, buckets)
	if !ok {
		if outputMode == OutputCipherInput {
			return makeCodeGroup(rng, []rune("ABCDEFGHIJKLMNOPQRSTUVWXYZ"), 5), true
		}
		return makeCodeGroup(rng, poolRunes, 5), true
	}

	switch choice {
	case "words":
		tok, _ := pickWeighted(rng, words)
		return tok, false
	case "abbrs":
		tok, _ := pickWeighted(rng, abbrs)
		return tok, false
	case "callsigns":
		tok, _ := pickWeighted(rng, callsigns)
		return tok, false
	case "codegroups":
		// Mark as fallback when no lexicon/abbreviation/callsign bucket had any eligible tokens.
		noMatches := len(words) == 0 && len(abbrs) == 0 && len(callsigns) == 0
		return makeCodeGroup(rng, poolRunes, 5), noMatches
	default:
		return makeCodeGroup(rng, poolRunes, 5), true
	}
}

func applyFraming(
	rng *rand.Rand,
	body []string,
	framingMode string,
	stationCallsign string,
	callsigns []weightedItem,
	prosigns []weightedItem,
	allowed map[rune]struct{},
	allowEssential bool,
) []string {
	canUse := func(tok string) bool {
		return tokenFits(tok, allowed, 1) || allowEssential
	}

	call := strings.ToUpper(strings.TrimSpace(stationCallsign))
	if call == "" || !canUse(call) {
		if picked, ok := pickWeighted(rng, callsigns); ok {
			call = picked
		} else {
			call = ""
		}
	}

	var prefix []string
	var suffix []string

	switch framingMode {
	case FramingStationHdr:
		if call != "" {
			if canUse("DE") {
				prefix = append(prefix, "DE")
			}
			prefix = append(prefix, call)
		}
		if canUse("K") {
			suffix = append(suffix, "K")
		}
	case FramingFullNet:
		if call != "" {
			if canUse("CQ") {
				prefix = append(prefix, "CQ")
			}
			if canUse("DE") {
				prefix = append(prefix, "DE")
			}
			prefix = append(prefix, call)
		}
		if canUse("AR") {
			suffix = append(suffix, "AR")
		}
		if canUse("SK") {
			suffix = append(suffix, "SK")
		} else if p, ok := pickWeighted(rng, prosigns); ok && p == "K" {
			suffix = append(suffix, p)
		}
	}

	out := make([]string, 0, len(prefix)+len(body)+len(suffix))
	out = append(out, prefix...)
	out = append(out, body...)
	out = append(out, suffix...)
	return out
}

func trimTokensToLetters(tokens []string, maxLetters int) []string {
	var out []string
	count := 0
	for _, tok := range tokens {
		if count >= maxLetters {
			break
		}
		remaining := maxLetters - count
		if len(tok) <= remaining {
			out = append(out, tok)
			count += len(tok)
		} else if len(out) == 0 {
			// Ensure at least a single trimmed token if first word exceeds limit.
			out = append(out, tok[:remaining])
			count += remaining
		} else {
			break
		}
	}
	return out
}
