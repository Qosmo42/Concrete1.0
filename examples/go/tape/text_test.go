package tape

import (
	"bytes"
	"fmt"
	"hash/crc32"
	"os"
	"strings"
	"testing"
)

func TestTextVectors(t *testing.T) {
	for _, name := range []string{"basic", "metadata"} {
		b, err := os.ReadFile("../../../testdata/" + name + ".99tape")
		if err != nil {
			t.Fatal(err)
		}
		im, err := ReadImage(b)
		if err != nil {
			t.Fatal(err)
		}
		text, err := os.ReadFile("../../../testdata/" + name + ".txt")
		if err != nil || !bytes.Equal(text, ExportText(im)) {
			t.Fatal("text vector mismatch", name, err)
		}
	}
}

func TestTextFields(t *testing.T) {
	im := Image{Title: "Ελληνικά", Kind: 195, Payload: []byte{1, 0, 0}, Setup: Requirements{Runtime: "extended", Uses: []string{"joystick", "speech"}},
		Metadata: ImageMetadata{
			ShortTitle: "EL", Authors: []string{"Zoe", "A: B"},
			Fields:        map[string]string{"notes": "\n  indented: line\n\nTitle: another line\n", "load": "OLD CS1\nRUN", "source": "C:\\Tapes\\HELLO.wav"},
			Compatibility: []Compatibility{{"ti99-4a", "works", "hardware"}, {"32k", "optional", "user"}},
			Unknown:       []Extension{{0x8000, nil}, {0x8000, []byte{0, 255, 100}}},
		},
	}
	want, err := im.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	text := "\ufeff" + strings.ReplaceAll(string(ExportText(im)), "\n", "\r\n")
	padded := make([]byte, 64)
	copy(padded, im.Payload)
	got, err := ImportText([]byte(text), padded)
	if err != nil {
		t.Fatal(err)
	}
	b, err := got.MarshalBinary()
	if err != nil || !bytes.Equal(b, want) {
		t.Fatalf("round trip failed: %v, %s", err, text)
	}
	got, err = ImportText([]byte(textHeader+"\nTitle: Manual"), padded)
	if err != nil || len(got.Payload) != 64 || got.Title != "Manual" {
		t.Fatal("manual metadata must keep all recovered bytes", err)
	}
}

func TestBadText(t *testing.T) {
	p := make([]byte, 64)
	p[0] = 1
	p[1] = 2
	for _, line := range []string{
		"Author: ", "Author: x\x00", "Title: A\nTitle: B", "A: B", " Author: a", "Title: a\n b",
		"Year: 88", "Type: 8", "Type: 127", "Runtime: xb", "Extension: 0001 00", "Extension: FF00 D",
		"Hardware: missing", "Compatibility: speech required", "Language: ++", "ShortTitle: A",
		"PayloadBytes: 2", "PayloadCRC32: 00000000", "PayloadBytes: 2\nPayloadCRC32: 00000000",
		fmt.Sprintf("PayloadBytes: 1\nPayloadCRC32: %08X", crc32.ChecksumIEEE(p[:1])),
		"PayloadBytes: 65\nPayloadCRC32: 00000000",
	} {
		if _, err := ImportText([]byte(textHeader+"\n"+line), p); err == nil {
			t.Errorf("accepted %q", line)
		}
	}
	for _, s := range []string{"", "99tape metadata v2", textHeader + "\n\xff", textHeader + "\n" + strings.Repeat("x", MaxText)} {
		if _, err := ImportText([]byte(s), p); err == nil {
			t.Error("accepted invalid text document")
		}
	}
}
