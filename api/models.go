package main

import (
	"time"

	"github.com/brasskeyops/brasskeyops/api/transmission"
)

type RadioAudioConfig struct {
	RadioProfile    string   `json:"radio_profile,omitempty" yaml:"radio_profile"`
	ShortwaveStatic *float64 `json:"shortwave_static,omitempty" yaml:"shortwave_static"`
	Crackle         *float64 `json:"crackle,omitempty" yaml:"crackle"`
	Hum             *float64 `json:"hum,omitempty" yaml:"hum"`
	TuningSweep     *bool    `json:"tuning_sweep,omitempty" yaml:"tuning_sweep"`
	TubeWarmup      *bool    `json:"tube_warmup,omitempty" yaml:"tube_warmup"`
	Chirp           *float64 `json:"chirp,omitempty" yaml:"chirp"`
	FistJitter      *float64 `json:"fist_jitter,omitempty" yaml:"fist_jitter"`
}

type Modifiers struct {
	QRN             float64  `json:"qrn" yaml:"qrn"`
	QSB             float64  `json:"qsb" yaml:"qsb"`
	QRM             float64  `json:"qrm" yaml:"qrm"`
	PitchHz         int      `json:"pitch_hz" yaml:"pitch_hz"`
	RadioProfile    string   `json:"radio_profile,omitempty" yaml:"radio_profile"`
	ShortwaveStatic *float64 `json:"shortwave_static,omitempty" yaml:"shortwave_static"`
	Crackle         *float64 `json:"crackle,omitempty" yaml:"crackle"`
	Hum             *float64 `json:"hum,omitempty" yaml:"hum"`
	TuningSweep     *bool    `json:"tuning_sweep,omitempty" yaml:"tuning_sweep"`
	TubeWarmup      *bool    `json:"tube_warmup,omitempty" yaml:"tube_warmup"`
	Chirp           *float64 `json:"chirp,omitempty" yaml:"chirp"`
	FistJitter      *float64 `json:"fist_jitter,omitempty" yaml:"fist_jitter"`
}

type CipherConfig struct {
	Type string `json:"type" yaml:"type"`
	Key  string `json:"key" yaml:"key"`
	Hint string `json:"hint,omitempty" yaml:"hint"`
}

type Mission struct {
	ID             string        `json:"id" yaml:"id"`
	OperationID    string        `json:"operation_id" yaml:"-"`
	Order          int           `json:"order" yaml:"order"`
	Title          string        `json:"title" yaml:"title"`
	Mode           string        `json:"mode" yaml:"mode"`
	Callsign       string        `json:"callsign,omitempty" yaml:"callsign"`
	FrequencyMHz   float64       `json:"frequency_mhz,omitempty" yaml:"frequency_mhz"`
	Briefing       string        `json:"briefing" yaml:"briefing"`
	Scene          string        `json:"scene,omitempty" yaml:"scene"`
	Image          string        `json:"image,omitempty" yaml:"image"`
	Images         []string      `json:"images,omitempty" yaml:"images"`
	TrafficText    string        `json:"traffic_text" yaml:"traffic_text"`
	Prompt         string        `json:"prompt,omitempty" yaml:"prompt"`
	SystemPrompt   string        `json:"system_prompt,omitempty" yaml:"system_prompt"`
	Language       string        `json:"language,omitempty" yaml:"language"`
	ResponseText   string        `json:"response_text,omitempty" yaml:"response_text"`
	Plaintext      string        `json:"plaintext,omitempty" yaml:"plaintext"`
	Cipher         *CipherConfig `json:"cipher,omitempty" yaml:"cipher"`
	KochPool       []string      `json:"koch_pool" yaml:"koch_pool"`
	CharacterWPM   int           `json:"character_wpm" yaml:"character_wpm"`
	EffectiveWPM   int           `json:"effective_wpm" yaml:"effective_wpm"`
	PassThreshold  float64       `json:"pass_threshold" yaml:"pass_threshold"`
	DFTimerSeconds int           `json:"df_timer_seconds,omitempty" yaml:"df_timer_seconds"`
	Modifiers      Modifiers     `json:"modifiers" yaml:"modifiers"`
	AuthorGitHub   string        `json:"author_github" yaml:"author_github"`
	AuthorCallsign string        `json:"author_callsign,omitempty" yaml:"author_callsign"`
}

type Operation struct {
	ID             string            `json:"id" yaml:"id"`
	Title          string            `json:"title" yaml:"title"`
	Era            string            `json:"era" yaml:"era"`
	Theater        string            `json:"theater" yaml:"theater"`
	Description    string            `json:"description" yaml:"description"`
	Language       string            `json:"language,omitempty" yaml:"language"`
	SystemPrompt   string            `json:"system_prompt,omitempty" yaml:"system_prompt"`
	Audio          *RadioAudioConfig `json:"audio,omitempty" yaml:"audio"`
	AuthorGitHub   string            `json:"author_github" yaml:"author_github"`
	AuthorCallsign string            `json:"author_callsign,omitempty" yaml:"author_callsign"`
	Missions       []Mission         `json:"missions" yaml:"-"`
}

type AttemptRequest struct {
	MissionID        string `json:"mission_id"`
	OperatorID       string `json:"operator_id,omitempty"`
	Submitted        string `json:"submitted"`
	DecodedSubmitted string `json:"decoded_submitted,omitempty"`
	ElapsedSecs      int    `json:"elapsed_secs,omitempty"`
}

type AttemptResult struct {
	MissionID          string         `json:"mission_id"`
	Expected           string         `json:"expected"`
	Submitted          string         `json:"submitted"`
	Accuracy           float64        `json:"accuracy"`
	PassThreshold      float64        `json:"pass_threshold"`
	Passed             bool           `json:"passed"`
	CorrectChars       int            `json:"correct_chars"`
	TotalChars         int            `json:"total_chars"`
	MissedChars        map[string]int `json:"missed_chars"`
	ExpectedPlaintext  string         `json:"expected_plaintext,omitempty"`
	SubmittedPlaintext string         `json:"submitted_plaintext,omitempty"`
	CipherAccuracy     float64        `json:"cipher_accuracy,omitempty"`
	CipherPassed       *bool          `json:"cipher_passed,omitempty"`
	CompletedAt        time.Time      `json:"completed_at"`
}

type ProgressEntry struct {
	MissionID    string    `json:"mission_id"`
	BestAccuracy float64   `json:"best_accuracy"`
	Passed       bool      `json:"passed"`
	Attempts     int       `json:"attempts"`
	LastPlayedAt time.Time `json:"last_played_at"`
}

type GenerateRequest struct {
	MissionID              string                      `json:"mission_id,omitempty"`
	OperationID            string                      `json:"operation_id,omitempty"`
	KochPool               []string                    `json:"koch_pool,omitempty"`
	Prompt                 string                      `json:"prompt,omitempty"`
	SystemPrompt           string                      `json:"system_prompt,omitempty"`
	Language               string                      `json:"language,omitempty"`
	Cipher                 *CipherConfig               `json:"cipher,omitempty"`
	CharacterWPM           int                         `json:"character_wpm,omitempty"`
	EffectiveWPM           int                         `json:"effective_wpm,omitempty"`
	Seed                   *int64                      `json:"seed,omitempty"`
	MissionVersion         string                      `json:"mission_version,omitempty"`
	Salt                   string                      `json:"salt,omitempty"`
	WordCount              int                         `json:"word_count,omitempty"`
	MinWordLen             int                         `json:"min_word_len,omitempty"`
	FramingMode            string                      `json:"framing_mode,omitempty"`
	OutputMode             string                      `json:"output_mode,omitempty"`
	Weights                *transmission.BucketWeights `json:"weights,omitempty"`
	AllowEssentialProsigns bool                        `json:"allow_essential_prosigns,omitempty"`
}

type GenerateResponse struct {
	Mission      Mission `json:"mission"`
	GeneratedBy  string  `json:"generated_by"`
	Seed         int64   `json:"seed"`
	FramingMode  string  `json:"framing_mode"`
	OutputMode   string  `json:"output_mode"`
	UsedFallback bool    `json:"used_fallback"`
}
