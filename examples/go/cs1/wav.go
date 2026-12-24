package cs1

import (
	"encoding/binary"
	"fmt"
	"math"
)

const (
	Rate          = 44100
	samplesPerBit = 32
	// Two ticks per 1/100 sample lets us sample exactly at each frame center.
	bitTicks  = samplesPerBit * 200
	BlockSize = 64
	maxBlocks = 255
)

func frame(payload []byte) ([]byte, error) {
	blocks := (len(payload) + BlockSize - 1) / BlockSize
	if blocks < 1 || blocks > maxBlocks {
		return nil, fmt.Errorf("a tape holds 1–16,320 bytes")
	}
	stream := make([]byte, 768)
	stream = append(stream, 0xff, byte(blocks), byte(blocks))
	for len(payload) > 0 {
		var record [8 + 1 + BlockSize + 1]byte
		record[8] = 0xff
		n := copy(record[9:73], payload)
		for _, v := range payload[:n] {
			record[73] += v
		}
		payload = payload[n:]
		stream = append(stream, record[:]...)
		stream = append(stream, record[:]...)
	}
	// An extra transition closes the final checksum bit.
	return append(stream, 0), nil
}

type Waveform string

const (
	SmoothSine    Waveform = "sine"
	RoundedSquare Waveform = "rounded"
)

// RenderWave returns 44.1 kHz mono 16-bit PCM in a WAV container. Speed is
// a percentage of the stock clock, including the leader (100 to 150).
func RenderWave(payload []byte, speed int, wave Waveform) ([]byte, error) {
	if wave != SmoothSine && wave != RoundedSquare {
		return nil, fmt.Errorf("unknown waveform")
	}
	if speed < 100 || speed > 150 {
		return nil, fmt.Errorf("invalid cassette timing")
	}
	stream, err := frame(payload)
	if err != nil {
		return nil, err
	}
	step := 2 * speed
	frames := len(stream) * 8 * bitTicks / step
	size := frames * 2
	out := make([]byte, 44+size)
	put := func(i, n int) { binary.LittleEndian.PutUint32(out[i:], uint32(n)) }
	copy(out, "RIFF")
	put(4, size+36)
	copy(out[8:], "WAVEfmt ")
	put(16, 16)
	out[20] = 1
	out[22] = 1
	put(24, Rate)
	put(28, Rate*2)
	out[32] = 2
	out[34] = 16
	copy(out[36:], "data")
	put(40, size)
	// The table index is elapsed time within a bit. Carry the fractional
	// remainder into the next bit instead of stretching individual pulses.
	phase := speed
	pos, sign := 44, int16(1)
	prev, bit := 0, 0 // The file starts and ends with zeros.
	for i := 1; i <= len(stream)*8; i++ {
		next := 0
		if i < len(stream)*8 {
			next = int(stream[i/8] >> (7 - i%8) & 1)
		}
		shape := &sinePulses[prev][bit][next]
		if wave == RoundedSquare {
			shape = &roundedPulses[bit]
		}
		for phase < bitTicks && pos < len(out) {
			binary.LittleEndian.PutUint16(out[pos:], uint16(sign*shape[phase]))
			pos += 2
			phase += step
		}
		phase -= bitTicks
		if bit == 0 {
			sign = -sign
		}
		prev, bit = bit, next
	}
	// Fade only the first and last four zero bits, well clear of the
	// header and final checksum. Both ends meet silence at zero amplitude.
	n := 4 * bitTicks / step
	for i := 0; i < n; i++ {
		gain := .5 - .5*math.Cos(math.Pi*float64(i)/float64(n-1))
		for _, offset := range [...]int{44 + 2*i, len(out) - 2 - 2*i} {
			v := int16(binary.LittleEndian.Uint16(out[offset:]))
			binary.LittleEndian.PutUint16(out[offset:], uint16(math.Round(float64(v)*gain)))
		}
	}
	return out, nil
}

// At a change of bit value, two pure sines would meet with different
// slopes. Blend their magnitudes within a quarter bit either side of
// the crossing. Both vanish at the same instant and have the same sign
// on each side, so the blend cannot introduce extra transitions.
var sinePulses = func() [2][2][2][bitTicks]int16 {
	var table [2][2][2][bitTicks]int16
	for i := range bitTicks {
		x := float64(min(i, bitTicks-i)) / bitTicks
		tones := [2]float64{math.Sin(math.Pi * x), math.Sin(2 * math.Pi * x)}
		// Quintic smoothstep across the join, from 50% at x=0 to
		// 100% current tone at x=1/4. Beyond that keep the pure sine.
		t := max(0, .5-2*x)
		mix := t * t * t * (10 + t*(-15+6*t))
		for prev := range 2 {
			for bit := range 2 {
				for next := range 2 {
					neighbor := prev
					if i >= bitTicks/2 {
						neighbor = next
					}
					y := tones[bit] + mix*(tones[neighbor]-tones[bit])
					if bit == 1 && i >= bitTicks/2 {
						y = -y
					}
					table[prev][bit][next][i] = int16(math.Round(26000 * y))
				}
			}
		}
	}
	return table
}()

// All edges have the same rise time at a given speed. Measure distance
// from the nearest transition and smoothly reach the plateau a quarter
// bit away. The quintic has zero first and second derivatives there.
var roundedPulses = func() [2][bitTicks]int16 {
	var table [2][bitTicks]int16
	for bit := range 2 {
		interval := bitTicks / (bit + 1)
		for i := range bitTicks {
			d := i % interval
			x := min(1.0, 4*float64(min(d, interval-d))/bitTicks)
			y := x * (15 + x*x*(-10+3*x*x)) / 8
			if i >= interval {
				y = -y
			}
			table[bit][i] = int16(math.Round(26000 * y))
		}
	}
	return table
}()
