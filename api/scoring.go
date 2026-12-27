package main

import (
	"strings"
	"time"
)

func normalizeCWText(s string) string {
	fields := strings.Fields(strings.ToUpper(strings.TrimSpace(s)))
	return strings.Join(fields, " ")
}

func scoreStrings(expected, submitted string) (expNorm, subNorm string, correct, total int, accuracy float64, missed map[string]int) {
	expNorm = normalizeCWText(expected)
	subNorm = normalizeCWText(submitted)

	expCompact := strings.ReplaceAll(expNorm, " ", "")
	subCompact := strings.ReplaceAll(subNorm, " ", "")

	expRunes := []rune(expCompact)
	subRunes := []rune(subCompact)

	missed = make(map[string]int)
	for i, expChar := range expRunes {
		if i < len(subRunes) && subRunes[i] == expChar {
			correct++
		} else {
			missed[string(expChar)]++
		}
	}

	total = len(expRunes)
	if total > 0 {
		accuracy = float64(correct) / float64(total)
		if len(subRunes) > total {
			extra := len(subRunes) - total
			accuracy = float64(correct) / float64(total+extra)
		}
	}
	return
}

func GradeAttempt(m Mission, submitted, decodedSubmitted string) AttemptResult {
	target := m.TrafficText
	if m.Mode == "qso" && m.ResponseText != "" {
		target = m.ResponseText
	}

	expNorm, subNorm, correct, total, accuracy, missed := scoreStrings(target, submitted)

	threshold := m.PassThreshold
	if threshold == 0 {
		threshold = 0.90
	}

	passed := accuracy >= threshold

	res := AttemptResult{
		MissionID:     m.ID,
		Expected:      expNorm,
		Submitted:     subNorm,
		Accuracy:      accuracy,
		PassThreshold: threshold,
		Passed:        passed,
		CorrectChars:  correct,
		TotalChars:    total,
		MissedChars:   missed,
		CompletedAt:   time.Now().UTC(),
	}

	if m.Cipher != nil && m.Plaintext != "" {
		expPlain, subPlain, _, _, cipherAcc, _ := scoreStrings(m.Plaintext, decodedSubmitted)
		cipherOk := cipherAcc >= threshold
		res.ExpectedPlaintext = expPlain
		res.SubmittedPlaintext = subPlain
		res.CipherAccuracy = cipherAcc
		res.CipherPassed = &cipherOk
		res.Passed = passed && cipherOk
	}

	return res
}
