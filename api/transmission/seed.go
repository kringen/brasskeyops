package transmission

import (
	"crypto/sha256"
	"encoding/binary"
	"strings"
	"time"
)

// MissionSeed deterministically hashes missionID, version, and salt into a
// non-negative int64 seed suitable for math/rand replayable drills.
func MissionSeed(missionID, version, salt string) int64 {
	h := sha256.New()
	h.Write([]byte(strings.TrimSpace(missionID)))
	h.Write([]byte{0})
	h.Write([]byte(strings.TrimSpace(version)))
	h.Write([]byte{0})
	h.Write([]byte(strings.TrimSpace(salt)))
	sum := h.Sum(nil)
	// Mask off sign bit so seed is always >= 0.
	return int64(binary.BigEndian.Uint64(sum[:8]) & 0x7fffffffffffffff)
}

// DailySalt formats a UTC date string for reproducible daily challenge drills.
func DailySalt(t time.Time) string {
	return t.UTC().Format("2006-01-02")
}
