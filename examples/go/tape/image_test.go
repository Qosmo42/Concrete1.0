package tape

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestImageVectors(t *testing.T) {
	for name, crc := range map[string]uint32{
		"minimal": 0xC622F71D, "basic": 0xF92D219D, "binary": 0xB74658AE, "metadata": 0x12DAF201,
		"unicode": 0x129FB990, "maximum": 0xEA5EEC94, "unknown-extension": 0xCA45DE93,
	} {
		b, err := os.ReadFile("../../../testdata/" + name + ".99tape")
		if err != nil || crc32.ChecksumIEEE(b) != crc {
			t.Fatalf("vector %s: %v", name, err)
		}
		im, err := ReadImage(b)
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		out, err := im.MarshalBinary()
		if err != nil || !bytes.Equal(b, out) {
			t.Fatalf("rewrite %s: %v", name, err)
		}
		if name == "maximum" && len(out) != MaxImage {
			t.Fatal("maximum length")
		}
		if name == "metadata" && (!reflect.DeepEqual(im.Metadata.Authors, []string{"Zoë", "Ada"}) || !reflect.DeepEqual(im.Metadata.Languages, []string{"en", "pt-BR"}) || im.Metadata.Fields["part"] != "1" || im.Metadata.Compatibility[0].ID != "rs232/2") {
			t.Fatal(im.Metadata)
		}
		if name == "unknown-extension" {
			im.Title = "Edited"
			out, err := im.MarshalBinary()
			if err != nil || !bytes.Equal(out[64:], b[64:]) {
				t.Fatal("lost unknown records")
			}
		}
	}
	files, err := filepath.Glob("../../../testdata/invalid/*.99tape")
	if err != nil || len(files) < 6 {
		t.Fatal("missing invalid vectors")
	}
	for _, file := range files {
		b, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = ReadImage(b); err == nil {
			t.Errorf("accepted %s", file)
		}
	}
}

func TestImageRoundTrip(t *testing.T) {
	for _, title := range []string{"", "TI-99", strings.Repeat("A", 31) + "Δοκιμή", strings.Repeat("界", 341) + "x"} {
		im := Image{Title: title, Kind: BasicPayload, Setup: Requirements{Runtime: "extended", Uses: []string{"32k", "speech", "joystick"}}, Payload: []byte{1, 0, 0}}
		b, err := im.MarshalBinary()
		if err != nil {
			t.Fatal(err)
		}
		h := int(binary.LittleEndian.Uint16(b[6:]))
		if string(b[:5]) != "99TP\x01" || b[48] != 2 || b[49] != 1 || binary.LittleEndian.Uint16(b[50:]) != 49 || !utf8.Valid(b[16:48]) {
			t.Fatal("wire layout")
		}
		if len(title) > 32 && (h != 68+len(title) || string(b[68:h]) != title) {
			t.Fatal("missing full title")
		}
		got, err := ReadImage(b)
		if err != nil || !reflect.DeepEqual(got, im) {
			t.Fatalf("image mismatch %v", err)
		}
		for i := range b {
			b[i] ^= 1
			if _, err = ReadImage(b); err == nil {
				t.Fatalf("accepted damage at %d", i)
			}
			b[i] ^= 1
			if _, err = ReadImage(b[:i]); err == nil {
				t.Fatalf("accepted truncation at %d", i)
			}
		}
		if _, err = ReadImage(append(b, 0)); err == nil {
			t.Fatal("accepted trailing data")
		}
	}
}

func TestImageBounds(t *testing.T) {
	for _, im := range []Image{{}, {Title: "abc\x00", Payload: []byte{1}}, {Kind: 8, Payload: []byte{1}}, {Title: strings.Repeat("x", 1025), Payload: []byte{1}}, {Payload: make([]byte, 16321)}} {
		if _, err := im.MarshalBinary(); err == nil {
			t.Fatal("invalid image accepted")
		}
	}
}

func TestDetailPrecedence(t *testing.T) {
	im := Image{Payload: []byte{1}, Setup: Requirements{Uses: []string{"speech", "32k", "large"}}, Metadata: ImageMetadata{Compatibility: []Compatibility{
		{"speech", "incompatible", "hardware"}, {"rs232/2", "detected", "scan"}, {"p-code", "optional", "documentation"},
	}}}
	b, err := im.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	if binary.LittleEndian.Uint16(b[50:]) != 0x8041 {
		t.Fatal("wrong mask")
	}
	h := binary.LittleEndian.Uint16(b[6:])
	b[50] |= 16
	binary.LittleEndian.PutUint32(b[60:], headerCRC(b[:h]))
	got, err := ReadImage(b)
	if err != nil || !reflect.DeepEqual(got.Setup.Uses, []string{"32k"}) {
		t.Fatal("details must override mask", err)
	}
	out, err := got.MarshalBinary()
	if err != nil || out[50]&16 != 0 {
		t.Fatal("conflicting bit retained")
	}
}
