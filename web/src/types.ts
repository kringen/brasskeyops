export type RadioProfile = 'clean' | 'tube_1940s' | 'b2_suitcase';

export interface Modifiers {
  qrn: number;
  qsb: number;
  qrm: number;
  pitch_hz: number;
  radio_profile?: RadioProfile;
  shortwave_static?: number;
  crackle?: number;
  hum?: number;
  tuning_sweep?: boolean;
  tube_warmup?: boolean;
  chirp?: number;
  fist_jitter?: number;
}

export type CipherType = 'caesar' | 'vigenere' | 'one_time_pad' | 'enigma';

export interface CipherConfig {
  type: CipherType;
  key: string;
  hint?: string;
}

export interface Mission {
  id: string;
  operation_id: string;
  order: number;
  title: string;
  mode: 'receive' | 'send' | 'qso';
  callsign?: string;
  frequency_mhz?: number;
  briefing: string;
  scene?: string;
  image?: string;
  images?: string[];
  traffic_text: string;
  prompt?: string;
  system_prompt?: string;
  language?: string;
  response_text?: string;
  plaintext?: string;
  cipher?: CipherConfig;
  koch_pool: string[];
  character_wpm: number;
  effective_wpm: number;
  pass_threshold: number;
  df_timer_seconds?: number;
  modifiers: Modifiers;
  author_github: string;
  author_callsign?: string;
}

export interface Operation {
  id: string;
  title: string;
  era: string;
  theater: string;
  description: string;
  language?: string;
  system_prompt?: string;
  author_github: string;
  author_callsign?: string;
  missions: Mission[];
}

export interface AttemptResult {
  mission_id: string;
  expected: string;
  submitted: string;
  accuracy: number;
  pass_threshold: number;
  passed: boolean;
  correct_chars: number;
  total_chars: number;
  missed_chars: Record<string, number>;
  expected_plaintext?: string;
  submitted_plaintext?: string;
  cipher_accuracy?: number;
  cipher_passed?: boolean;
  completed_at: string;
}

export interface ProgressEntry {
  mission_id: string;
  best_accuracy: number;
  passed: boolean;
  attempts: number;
  last_played_at: string;
}

export interface GenerateResponse {
  mission: Mission;
  generated_by: 'engine' | 'fallback';
  seed?: number;
  framing_mode?: string;
  output_mode?: string;
  used_fallback?: boolean;
}
