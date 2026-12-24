// Package cs1 converts between logical TI cassette bytes and WAV recordings.
// The signal renderer and block recovery code are adapted from TapeDeck 99.
package cs1

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
)

// MaxWAV bounds both file reads and conversion work.
const MaxWAV = 64 << 20

// DecodeWAV recovers one CS1 file. The length is a multiple of 64 because
// the cassette header contains only the number of blocks.
func DecodeWAV(wav []byte) (Recording, error) {
	channels, rate, err := readPCM(wav)
	if err != nil {
		return Recording{}, err
	}
	return AnalyzeChannels(channels, rate)
}

// Some older tape tools left stale RIFF lengths. Bound the individual chunks
// against the actual file and skip auxiliary chunks including their pad byte.
func readPCM(wav []byte) ([][]int16, int, error) {
	if len(wav) < 12 || len(wav) > MaxWAV || string(wav[:4]) != "RIFF" || string(wav[8:12]) != "WAVE" {
		return nil, 0, errors.New("expected a RIFF WAV file up to 64 MiB")
	}
	le := binary.LittleEndian
	var format, data []byte
	for pos := 12; pos < len(wav); {
		if len(wav)-pos < 8 {
			return nil, 0, errors.New("truncated WAV chunk header")
		}
		id := string(wav[pos : pos+4])
		n := le.Uint32(wav[pos+4:])
		pos += 8
		if n > uint32(len(wav)-pos) {
			return nil, 0, errors.New("truncated WAV chunk")
		}
		chunk := wav[pos : pos+int(n)]
		switch id {
		case "fmt ":
			if format != nil {
				return nil, 0, errors.New("multiple WAV format chunks")
			}
			format = chunk
		case "data":
			if data != nil {
				return nil, 0, errors.New("multiple WAV data chunks")
			}
			data = chunk
		}
		pos += int(n + n%2)
	}
	if len(format) < 16 || len(data) == 0 {
		return nil, 0, errors.New("missing WAV format or audio data")
	}
	code := le.Uint16(format)
	count, rate, bits := int(le.Uint16(format[2:])), int(le.Uint32(format[4:])), int(le.Uint16(format[14:]))
	if count < 1 || count > 8 || rate < 8000 || rate > 192000 {
		return nil, 0, errors.New("expected 1–8 channels at 8–192 kHz")
	}
	if code == 0xfffe {
		// WAVE_FORMAT_EXTENSIBLE embeds the codec in the standard subtype GUID.
		if len(format) < 40 || le.Uint16(format[16:]) < 22 || !bytes.Equal(format[26:40], []byte{0, 0, 0, 0, 0x10, 0, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71}) {
			return nil, 0, errors.New("invalid or unsupported extensible WAV format")
		}
		code = le.Uint16(format[24:])
	}
	pcm := code == 1 && (bits == 8 || bits == 16 || bits == 24 || bits == 32)
	floating := code == 3 && bits == 32
	if !pcm && !floating {
		return nil, 0, errors.New("expected 8/16/24/32-bit PCM or 32-bit float WAV")
	}
	width := bits / 8
	stride := width * count
	if int(le.Uint16(format[12:])) != stride || len(data)%stride != 0 {
		return nil, 0, errors.New("incomplete or misaligned WAV frames")
	}
	frames := len(data) / stride
	if frames > rate*360 {
		return nil, 0, errors.New("trim the recording to one program of six minutes or less")
	}
	channels := make([][]int16, count)
	for c := range channels {
		samples := make([]int16, frames)
		for i, pos := 0, c*width; i < frames; i, pos = i+1, pos+stride {
			switch {
			case floating:
				x := float64(math.Float32frombits(le.Uint32(data[pos:])))
				if math.IsNaN(x) || math.IsInf(x, 0) {
					return nil, 0, fmt.Errorf("invalid float sample in frame %d", i)
				}
				samples[i] = int16(math.Round(max(-1.0, min(1.0, x)) * 32767))
			case bits == 8:
				samples[i] = (int16(data[pos]) - 128) << 8
			default:
				samples[i] = int16(le.Uint16(data[pos+width-2:]))
			}
		}
		channels[c] = samples
	}
	return channels, rate, nil
}
