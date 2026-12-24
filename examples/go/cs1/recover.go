package cs1

import (
	"bytes"
	"errors"
	"fmt"
	"math"
)

// The final pass uses a pair of second-order Butterworth sections. A steeper
// response rejects hum and hiss that survive the inexpensive first retry.
type biquad struct{ b0, b1, b2, a1, a2, z1, z2 float64 }

func section(rate int, cutoff float64, high bool) biquad {
	k := math.Tan(math.Pi * cutoff / float64(rate))
	norm := 1 / (1 + math.Sqrt2*k + k*k)
	b0 := k * k * norm
	b1 := 2 * b0
	if high {
		b0 = norm
		b1 = -2 * norm
	}
	return biquad{b0: b0, b1: b1, b2: b0, a1: 2 * (k*k - 1) * norm, a2: (1 - math.Sqrt2*k + k*k) * norm}
}
func (q *biquad) step(x float64) float64 {
	y := q.b0*x + q.z1
	q.z1 = q.b1*x - q.a1*y + q.z2
	q.z2 = q.b2*x - q.a2*y
	return y
}

// Forward and reverse filtering avoids shifting the crossings that encode
// bits. Work in one-second windows with 20 ms of context on both sides.
func filterWindow(buf []float64, samples []int16, start, rate int) []float64 {
	pad := rate / 50
	first, last := max(0, start-pad), min(len(samples), start+rate+pad)
	if cap(buf) < rate+2*pad {
		buf = make([]float64, rate+2*pad)
	}
	buf = buf[:last-first]
	hp, lp := section(rate, 310, true), section(rate, 2300, false)
	for i, s := range samples[first:last] {
		buf[i] = lp.step(hp.step(float64(s)))
	}
	hp, lp = section(rate, 310, true), section(rate, 2300, false)
	for i := len(buf) - 1; i >= 0; i-- {
		buf[i] = lp.step(hp.step(buf[i]))
	}
	n := copy(buf, buf[start-first:])
	return buf[:n]
}

type filterPass int

const (
	rawPass filterPass = iota
	gentlePass
	bandPass
	zeroPhase
)

// Each bit represents one physical copy on the tape. Hearing the same copy
// on two channels (or with two different filters) is not a second copy.
type recordPair struct {
	data   []byte
	copies uint8
}

func (p *recordPair) add(data []byte, copies uint8) error {
	if data == nil {
		return nil
	}
	if p.data != nil && !bytes.Equal(p.data, data) {
		return errConflict
	}
	p.data = data
	p.copies |= copies
	return nil
}

// AnalyzeChannels decodes one file from aligned PCM channels. It never
// averages samples (the second channel may have reversed polarity).
func AnalyzeChannels(channels [][]int16, rate int) (Recording, error) {
	if len(channels) < 1 || len(channels) > 8 {
		return Recording{}, fmt.Errorf("expected 1–8 channels")
	}
	if rate < 8000 || rate > 192000 {
		return Recording{}, fmt.Errorf("use an 8–192 kHz recording")
	}
	// Preserve successful single-channel reads. A partial decode from a noisy
	// channel can contain false positives even when an 8-bit checksum matches.
	for _, samples := range channels {
		if len(samples) != len(channels[0]) {
			return Recording{}, fmt.Errorf("misaligned channels")
		}
	}
	var conflict error
	first := -1
	var live uint8
	for ch, samples := range channels {
		// Ignore flat channels without setting an amplitude cutoff for quiet tapes.
		for _, v := range samples {
			if v != samples[0] {
				live |= 1 << ch
				break
			}
		}
		if live&(1<<ch) == 0 {
			continue
		}
		rec, marker, err := firstRead(samples, rate)
		if marker >= 0 && (first < 0 || marker < first) {
			first = marker
		}
		if err == nil {
			rec.Channels = 1 << ch
			return rec, nil
		}
		if errors.Is(err, errConflict) {
			conflict = err
		}
	}
	if conflict != nil {
		return Recording{}, conflict
	}
	return salvage(channels, rate, first, live)
}

func salvage(channels [][]int16, rate, first int, live uint8) (Recording, error) {
	var merged []recordPair
	var out Recording
	var incomplete error
	for pass := bandPass; pass <= zeroPhase; pass++ {
		for ch, samples := range channels {
			if live&(1<<ch) == 0 {
				continue
			}
			r := newReader(samples, rate, pass)
			if !r.sync(120, len(samples)) {
				continue
			}
			marker := r.edges[r.index]
			// A quieter channel or a filter can miss the first file entirely. Never
			// patch from a later program, even if its record count happens to match.
			if first >= 0 && marker > first+rate/200 {
				continue
			}
			if first < 0 || marker < first-rate/200 {
				first = marker
				merged = nil
				out = Recording{}
			}
			hz := float64(rate) / (2 * r.period)
			pairs, err := r.records()
			if err != nil {
				return Recording{}, err
			}
			if len(pairs) == 0 {
				continue
			}
			if merged == nil {
				out.LeaderHz = hz
				out.Filtered = true
				merged = make([]recordPair, len(pairs))
			}
			if len(pairs) != len(merged) {
				return Recording{}, fmt.Errorf("conflicting tape block counts")
			}
			// Don't splice unrelated files with the same length and leader time.
			// A second channel must corroborate at least one complete block.
			if out.Channels != 0 && out.Channels&(1<<ch) == 0 {
				shared := false
				for i, p := range pairs {
					if p.data != nil && merged[i].data != nil {
						shared = true
						break
					}
				}
				if !shared {
					continue
				}
			}
			for i, p := range pairs {
				if p.copies&^merged[i].copies != 0 {
					out.Channels |= 1 << ch
				}
				if err := merged[i].add(p.data, p.copies); err != nil {
					return Recording{}, fmt.Errorf("block %d has %w", i+1, err)
				}
			}
		}
		if len(merged) == 0 {
			continue
		}
		out.Payload, out.Repaired, incomplete = assemble(merged)
		if incomplete == nil {
			return out, nil
		}
	}
	if first < 0 {
		return Recording{}, fmt.Errorf("no TI cassette leader found")
	}
	if len(merged) == 0 {
		return Recording{}, fmt.Errorf("invalid tape block count")
	}
	return Recording{}, incomplete
}
