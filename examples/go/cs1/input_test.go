package cs1

import (
	"bytes"
	"encoding/binary"
	"errors"
	"math"
	"testing"
)

func TestCopies(t *testing.T) {
	a, _ := RenderWave(make([]byte, 64), 100, RoundedSquare)
	b, _ := RenderWave(bytes.Repeat([]byte{3}, 64), 100, RoundedSquare)
	// Replace one complete physical record while retaining its valid checksum.
	pos := 44 + (768+3+74)*512
	copy(a[pos:], b[pos:])
	if _, err := DecodeWAV(a); !errors.Is(err, errConflict) {
		t.Fatalf("accepted conflict: %v", err)
	}
	clear(a[pos:])
	got, err := DecodeWAV(a)
	if err != nil || got.Repaired != 1 || !bytes.Equal(got.Payload, make([]byte, 64)) {
		t.Fatalf("single copy: %v", err)
	}
	clear(a[44:])
	if _, err := DecodeWAV(a); err == nil {
		t.Fatal("accepted silence")
	}
}

func TestWAVFormats(t *testing.T) {
	le := binary.LittleEndian
	for _, tc := range []struct {
		code, bits int
		sample     []byte
		expected   int16
	}{
		{1, 8, []byte{192}, 16384}, {1, 16, []byte{0, 64}, 16384}, {1, 24, []byte{0, 0, 64}, 16384},
		{1, 32, []byte{0, 0, 0, 64}, 16384}, {3, 32, le.AppendUint32(nil, math.Float32bits(.5)), 16384},
	} {
		for _, extensible := range []bool{false, true} {
			width := tc.bits / 8
			f := make([]byte, 16)
			le.PutUint16(f, uint16(tc.code))
			le.PutUint16(f[2:], 2)
			le.PutUint32(f[4:], 48000)
			le.PutUint32(f[8:], uint32(48000*2*width))
			le.PutUint16(f[12:], uint16(2*width))
			le.PutUint16(f[14:], uint16(tc.bits))
			if extensible {
				le.PutUint16(f, 0xfffe)
				f = append(f, 22, 0, byte(tc.bits), 0, 3, 0, 0, 0, byte(tc.code), 0, 0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113)
			}
			// Stale RIFF length and padded odd-sized auxiliary chunk.
			b := []byte("RIFF\x00\x00\x00\x00WAVEJUNK\x01\x00\x00\x00x\x00fmt ")
			b = append(le.AppendUint32(b, uint32(len(f))), f...)
			b = append(b, "data"...)
			b = le.AppendUint32(b, uint32(2*width))
			b = append(b, make([]byte, width)...)
			b = append(b, tc.sample...)
			pcm, rate, err := readPCM(b)
			if err != nil || rate != 48000 || len(pcm) != 2 || len(pcm[1]) != 1 || pcm[1][0] != tc.expected {
				t.Fatalf("code %d bits %d extensible %v: %v %v", tc.code, tc.bits, extensible, err, pcm)
			}
			for i := range b {
				if _, _, err := readPCM(b[:i]); err == nil {
					t.Fatalf("accepted truncation at %d", i)
				}
			}
		}
	}
}

func TestBoost(t *testing.T) {
	data := bytes.Repeat([]byte{0x80, 1, 0x55, 0}, 32)
	for _, wave := range []Waveform{RoundedSquare, SmoothSine} {
		for speed := 100; speed <= 150; speed++ {
			wav, err := RenderWave(data, speed, wave)
			if err != nil {
				t.Fatal(err)
			}
			got, err := DecodeWAV(wav)
			if err != nil || got.Repaired != 0 || !bytes.Equal(got.Payload, data) {
				t.Fatalf("%s at %d: %v", wave, speed, err)
			}
		}
	}
}
