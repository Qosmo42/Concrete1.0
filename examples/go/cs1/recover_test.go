package cs1

import (
	"bytes"
	"math"
	"math/rand"
	"testing"
)

func recoverySamples(t *testing.T) ([]byte, []int16) {
	t.Helper()
	data := make([]byte, BlockSize*8)
	rand.New(rand.NewSource(19)).Read(data)
	wav, err := RenderWave(data, 100, SmoothSine)
	if err != nil {
		t.Fatal(err)
	}
	channels, _, err := readPCM(wav)
	if err != nil {
		t.Fatal(err)
	}
	return data, channels[0]
}

func TestRecoveryWeakAndHum(t *testing.T) {
	data, signal := recoverySamples(t)
	for _, effect := range []string{"weak", "hum", "fade"} {
		t.Run(effect, func(t *testing.T) {
			a := append([]int16(nil), signal...)
			for i, s := range a {
				switch effect {
				case "weak":
					a[i] = int16(math.Round(float64(s) / 5900))
				case "hum":
					a[i] = int16(.32*float64(s) + 12000*math.Sin(2*math.Pi*float64(i)*60/Rate))
				case "fade":
					if i > 771*256 && i < 975*256 {
						a[i] /= 4800
					}
				}
			}
			if _, _, err := firstRead(a, Rate); err == nil {
				t.Fatal("test did not challenge original decoder")
			}
			got, err := AnalyzeChannels([][]int16{a}, Rate)
			if err != nil || !bytes.Equal(got.Payload, data) {
				t.Fatalf("%v, payload match %v", err, bytes.Equal(got.Payload, data))
			}
		})
	}
}

func TestComplementaryDropouts(t *testing.T) {
	data, signal := recoverySamples(t)
	left, right := append([]int16(nil), signal...), append([]int16(nil), signal...)
	for i := range right {
		right[i] = -right[i]
	}
	erase := func(a []int16, block int) {
		start := (771 + block*148) * 256
		clear(a[start : start+148*256])
	}
	erase(left, 1)
	erase(right, 5)
	for _, ch := range [][]int16{left, right} {
		if _, err := AnalyzeChannels([][]int16{ch}, Rate); err == nil {
			t.Fatal("accepted an incomplete file")
		}
	}
	got, err := AnalyzeChannels([][]int16{make([]int16, len(left)), left, right}, Rate)
	if err != nil || got.Channels != 6 || !bytes.Equal(got.Payload, data) {
		t.Fatalf("channel mask %d, err %v", got.Channels, err)
	}
	erase(left, 5)
	if _, err := AnalyzeChannels([][]int16{left, right}, Rate); err == nil {
		t.Fatal("merged two missing records")
	}
}
