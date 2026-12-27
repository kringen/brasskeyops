package main

import (
	"fmt"
	"strconv"
	"strings"
)

func shiftRune(r rune, shift int) rune {
	if r < 'A' || r > 'Z' {
		return r
	}
	offset := (int(r-'A') + shift) % 26
	if offset < 0 {
		offset += 26
	}
	return rune('A' + offset)
}

func normalizeAlphaKey(key string) string {
	var b strings.Builder
	for _, r := range strings.ToUpper(key) {
		if r >= 'A' && r <= 'Z' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func EncryptText(plaintext string, cfg CipherConfig) (string, error) {
	return transformText(plaintext, cfg, true)
}

func DecryptText(ciphertext string, cfg CipherConfig) (string, error) {
	return transformText(ciphertext, cfg, false)
}

func transformText(input string, cfg CipherConfig, encrypt bool) (string, error) {
	upper := strings.ToUpper(input)
	dir := 1
	if !encrypt {
		dir = -1
	}

	switch strings.ToLower(cfg.Type) {
	case "caesar":
		shift, err := strconv.Atoi(strings.TrimSpace(cfg.Key))
		if err != nil {
			return "", fmt.Errorf("caesar key must be an integer, got %q", cfg.Key)
		}
		var out strings.Builder
		for _, r := range upper {
			out.WriteRune(shiftRune(r, dir*shift))
		}
		return out.String(), nil

	case "vigenere":
		alphaKey := normalizeAlphaKey(cfg.Key)
		if len(alphaKey) == 0 {
			return "", fmt.Errorf("vigenere key must contain at least one letter A-Z")
		}
		var out strings.Builder
		keyIdx := 0
		for _, r := range upper {
			if r >= 'A' && r <= 'Z' {
				shift := int(alphaKey[keyIdx%len(alphaKey)] - 'A')
				out.WriteRune(shiftRune(r, dir*shift))
				keyIdx++
			} else {
				out.WriteRune(r)
			}
		}
		return out.String(), nil

	case "one_time_pad":
		pad := normalizeAlphaKey(cfg.Key)
		if len(pad) == 0 {
			return "", fmt.Errorf("one_time_pad key must contain letters A-Z")
		}
		var out strings.Builder
		keyIdx := 0
		for _, r := range upper {
			if r >= 'A' && r <= 'Z' {
				if keyIdx >= len(pad) {
					return "", fmt.Errorf("one_time_pad key length (%d) is shorter than message letters", len(pad))
				}
				shift := int(pad[keyIdx] - 'A')
				out.WriteRune(shiftRune(r, dir*shift))
				keyIdx++
			} else {
				out.WriteRune(r)
			}
		}
		return out.String(), nil

	case "enigma":
		return transformEnigma(upper, cfg.Key)

	default:
		return "", fmt.Errorf("unsupported cipher type %q", cfg.Type)
	}
}

type enigmaRotorSpec struct {
	wiring string
	notch  int
}

var enigmaRotors = map[string]enigmaRotorSpec{
	"I":   {wiring: "EKMFLGDQVZNTOWYHXUSPAIBRCJ", notch: int('Q' - 'A')},
	"II":  {wiring: "AJDKSIRUXBLHWTMCQGZNPYFVOE", notch: int('E' - 'A')},
	"III": {wiring: "BDFHJLCPRTXVZNYEIWGAKMUSQO", notch: int('V' - 'A')},
	"IV":  {wiring: "ESOVPZJAYQUIRHXLNFTGKDCMWB", notch: int('J' - 'A')},
	"V":   {wiring: "VZBRGITYUPSDNHLXAWMJQOFECK", notch: int('Z' - 'A')},
}

var enigmaReflectors = map[string]string{
	"B": "YRUHQSLDPXNGOKMIEBFZCWVJAT",
	"C": "FVPJIAOYEDRZXWGCTKUQSBNMHL",
}

func rotorPassForward(c int, wiring string, pos int) int {
	entered := (c + pos) % 26
	mapped := int(wiring[entered] - 'A')
	return (mapped - pos + 26) % 26
}

func rotorPassBackward(c int, wiring string, pos int) int {
	entered := (c + pos) % 26
	target := byte('A' + entered)
	idx := strings.IndexByte(wiring, target)
	return (idx - pos + 26) % 26
}

// transformEnigma expects key format: "I-II-III|B|AAA" or "I-II-III|B|AAA|AB CD"
func transformEnigma(upper string, rawKey string) (string, error) {
	parts := strings.Split(strings.TrimSpace(strings.ToUpper(rawKey)), "|")
	if len(parts) < 3 {
		return "", fmt.Errorf("enigma key must be ROTORS|REFLECTOR|POSITIONS[|PLUGBOARD], got %q", rawKey)
	}

	rotorNames := strings.Split(strings.TrimSpace(parts[0]), "-")
	if len(rotorNames) != 3 {
		return "", fmt.Errorf("enigma requires 3 rotors (e.g. I-II-III), got %q", parts[0])
	}
	var specs [3]enigmaRotorSpec
	for i, name := range rotorNames {
		spec, ok := enigmaRotors[strings.TrimSpace(name)]
		if !ok {
			return "", fmt.Errorf("unknown enigma rotor %q", name)
		}
		specs[i] = spec
	}

	reflName := strings.TrimSpace(parts[1])
	refl, ok := enigmaReflectors[reflName]
	if !ok {
		return "", fmt.Errorf("unknown enigma reflector %q (use B or C)", reflName)
	}

	posStr := normalizeAlphaKey(parts[2])
	if len(posStr) != 3 {
		return "", fmt.Errorf("enigma positions must be 3 letters A-Z, got %q", parts[2])
	}
	pos := [3]int{
		int(posStr[0] - 'A'),
		int(posStr[1] - 'A'),
		int(posStr[2] - 'A'),
	}

	var plug [26]int
	for i := 0; i < 26; i++ {
		plug[i] = i
	}
	if len(parts) >= 4 && strings.TrimSpace(parts[3]) != "" {
		pairs := strings.Fields(parts[3])
		for _, pair := range pairs {
			if len(pair) != 2 || pair[0] < 'A' || pair[0] > 'Z' || pair[1] < 'A' || pair[1] > 'Z' || pair[0] == pair[1] {
				return "", fmt.Errorf("invalid enigma plugboard pair %q", pair)
			}
			a, b := int(pair[0]-'A'), int(pair[1]-'A')
			if plug[a] != a || plug[b] != b {
				return "", fmt.Errorf("duplicate plugboard letter in pair %q", pair)
			}
			plug[a], plug[b] = b, a
		}
	}

	var out strings.Builder
	for _, r := range upper {
		if r < 'A' || r > 'Z' {
			out.WriteRune(r)
			continue
		}

		// Enigma I double-stepping
		midAtNotch := pos[1] == specs[1].notch
		rightAtNotch := pos[2] == specs[2].notch
		if midAtNotch {
			pos[0] = (pos[0] + 1) % 26
			pos[1] = (pos[1] + 1) % 26
		} else if rightAtNotch {
			pos[1] = (pos[1] + 1) % 26
		}
		pos[2] = (pos[2] + 1) % 26

		c := plug[int(r-'A')]
		c = rotorPassForward(c, specs[2].wiring, pos[2])
		c = rotorPassForward(c, specs[1].wiring, pos[1])
		c = rotorPassForward(c, specs[0].wiring, pos[0])
		c = int(refl[c] - 'A')
		c = rotorPassBackward(c, specs[0].wiring, pos[0])
		c = rotorPassBackward(c, specs[1].wiring, pos[1])
		c = rotorPassBackward(c, specs[2].wiring, pos[2])
		c = plug[c]
		out.WriteByte(byte('A' + c))
	}

	return out.String(), nil
}
