package cs1

import (
	"errors"
	"fmt"
	"math"
	"sort"
)

// crossings measures half cycles with a slowly moving DC estimate and
// hysteresis proportional to the recent signal level.
func crossings(samples []int16, rate int, pass filterPass) []int {
	// On a retry, remove low-frequency rumble and attenuate high-frequency
	// noise before looking for edges. Keep the original samples untouched.
	var baseline, low1, low2 float64
	high := 2 * math.Pi * 300 / float64(rate)
	low := min(1.0, 2*math.Pi*2100/float64(rate))
	hp, lp := section(rate, 390, true), section(rate, 1950, false)
	var band []float64
	floor, decay := 6.0, 12.0
	if pass >= bandPass {
		floor, decay = 0.4, 80
	}
	var edges []int
	var dc, peak float64
	sign := 0
	for i, v := range samples {
		x := float64(v)
		if pass == gentlePass {
			baseline += high * (x - baseline)
			low1 += low * (x - baseline - low1)
			low2 += low * (low1 - low2)
			x = low2
		} else if pass == bandPass {
			x = lp.step(hp.step(x))
		} else if pass == zeroPhase {
			if i%rate == 0 {
				band = filterWindow(band, samples, i, rate)
			}
			x = band[i%rate]
		}
		x -= dc
		dc += x * 50 / float64(rate)
		peak = math.Max(peak*(1-decay/float64(rate)), math.Abs(x))
		threshold := math.Max(floor, peak*.10)
		if x > threshold && sign != 1 || x < -threshold && sign != -1 {
			if x > 0 {
				sign = 1
			} else {
				sign = -1
			}
			if len(edges) >= 2000000 {
				return nil
			}
			edges = append(edges, i)
		}
	}
	// Recordings often end exactly on a bit boundary.
	return append(edges, len(samples))
}

type reader struct {
	edges    []int
	period   float64
	index    int
	filtered bool
}

func (r *reader) pulse() float64 { return float64(r.edges[r.index+1] - r.edges[r.index]) }

// sync finds a run of long pulses terminated by the sixteen short pulses
// of the FF marker. Re-estimate the local clock from each leader.
func (r *reader) sync(minRun, limit int) bool {
	run := 0
	for ; r.index+16 < len(r.edges) && r.edges[r.index] < limit; r.index++ {
		length := r.pulse() / r.period
		if (length > .74 || !r.filtered && minRun >= 120 && length > .59) && length < 1.3 {
			run++
			continue
		}
		if run >= minRun {
			period := float64(r.edges[r.index]-r.edges[r.index-run]) / float64(run)
			good := true
			for j := r.index; j < r.index+16; j++ {
				ratio := float64(r.edges[j+1]-r.edges[j]) / period
				if ratio < .24 || ratio > .78 {
					good = false
					break
				}
			}
			if good {
				r.period = period
				r.index += 16
				return true
			}
		}
		run = 0
	}
	return false
}

func (r *reader) read(n int) []byte {
	b := make([]byte, n)
	for i := range b {
		for bit := 0; bit < 8; bit++ {
			if r.index+1 >= len(r.edges) {
				return nil
			}
			b[i] <<= 1
			length := r.pulse()
			r.index++
			if length < r.period*.75 {
				if r.index+1 >= len(r.edges) {
					return nil
				}
				length += r.pulse()
				r.index++
				b[i] |= 1
			}
			if length < r.period*.65 || length > r.period*1.45 {
				return nil
			}
			r.period += (length - r.period) * .03
		}
	}
	return b
}

// Recording reports the measured input clock separately from the data.
// Repaired counts blocks with only one checksum-valid copy.
type Recording struct {
	Payload  []byte
	Repaired int
	LeaderHz float64
	Filtered bool
	Channels uint8 // Contributing channel bit mask (left = 1, right = 2).
}

var errConflict = errors.New("conflicting valid copies")

func newReader(samples []int16, rate int, pass filterPass) reader {
	return reader{edges: crossings(samples, rate, pass), period: float64(rate) * samplesPerBit / Rate, filtered: pass != rawPass}
}

func firstRead(samples []int16, rate int) (Recording, int, error) {
	rec, marker, err := readRecording(samples, rate, rawPass)
	if err == nil || errors.Is(err, errConflict) {
		return rec, marker, err
	}
	// A retry may find an earlier header missed due to noise. Never skip a damaged
	// program in favor of a later leader on the tape.
	retry, next, retryErr := readRecording(samples, rate, gentlePass)
	if next >= 0 && (marker < 0 || next <= marker+rate/200) {
		if retryErr == nil || errors.Is(retryErr, errConflict) {
			return retry, next, retryErr
		}
		if marker < 0 || next < marker {
			marker = next
		}
	}
	return rec, marker, err
}

func readRecording(samples []int16, rate int, pass filterPass) (Recording, int, error) {
	r := newReader(samples, rate, pass)
	if !r.sync(120, len(samples)) {
		return Recording{}, -1, fmt.Errorf("no TI cassette leader found")
	}
	marker := r.edges[r.index]
	leaderHz := float64(rate) / (2 * r.period)
	data, repaired, err := r.blocks()
	return Recording{Payload: data, Repaired: repaired, LeaderHz: leaderHz, Filtered: pass != rawPass}, marker, err
}

func (r *reader) blocks() ([]byte, int, error) {
	pairs, err := r.records()
	if err != nil {
		return nil, 0, err
	}
	if len(pairs) == 0 {
		return nil, 0, fmt.Errorf("invalid tape block count")
	}
	return assemble(pairs)
}

func assemble(pairs []recordPair) ([]byte, int, error) {
	payload := make([]byte, 0, len(pairs)*BlockSize)
	repaired := 0
	for i, p := range pairs {
		if p.copies == 0 {
			return nil, 0, fmt.Errorf("neither copy of block %d of %d passed validation", i+1, len(pairs))
		}
		if p.copies != 3 {
			repaired++
		}
		payload = append(payload, p.data...)
	}
	return payload, repaired, nil
}

// Index slots by their expected sample time. A gap spanning a whole record
// must leave an empty slot instead of shifting all subsequent block numbers.
func (r *reader) records() ([]recordPair, error) {
	header := r.read(2)
	if header == nil || header[0] == 0 || header[0] != header[1] {
		return nil, nil
	}
	pairs := make([]recordPair, int(header[0]))
	start := float64(r.edges[r.index])
	for i := range pairs {
		for copyIndex := 0; copyIndex < 2; copyIndex++ {
			period := r.period
			r.index = sort.SearchInts(r.edges, int(start-period*2))
			if r.sync(32, int(start+90*period)) {
				marker := r.edges[r.index]
				data := r.read(BlockSize + 1)
				if data != nil {
					start = float64(r.edges[r.index])
					var sum byte
					for _, b := range data[:BlockSize] {
						sum += b
					}
					if sum == data[BlockSize] {
						if err := pairs[i].add(data[:BlockSize], 1<<copyIndex); err != nil {
							return nil, fmt.Errorf("block %d has %w", i+1, err)
						}
					}
					continue
				}
				// Marker is at the start of the 65 bytes after the sync.
				start = float64(marker) + (BlockSize+1)*8*period
			} else {
				start += (8 + 1 + BlockSize + 1) * 8 * period
			}
			r.period = period
		}
		if start >= float64(r.edges[len(r.edges)-1]) {
			break
		}
	}
	return pairs, nil
}
