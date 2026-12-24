package tape

import (
	"encoding/binary"
	"reflect"
	"strings"
	"testing"
)

func TestMetadata(t *testing.T) {
	im := Image{Title: "A longer title", Payload: []byte{1}, Setup: Requirements{Runtime: "unknown"}}
	im.Metadata = ImageMetadata{ShortTitle: "Short", Authors: []string{"Ada", "Zoë"}, Languages: []string{"en", "zh-Hant-TW", "pt-BR", "i-klingon", "x-home"}, Fields: map[string]string{}}
	for _, f := range fields {
		im.Metadata.Fields[f.key] = "Ω\nline 2"
	}
	for k, v := range map[string]string{"date": "1984-02-29", "year": "1984", "players": "1-2", "part": "1", "total": "3", "relatedCRC": "ABCDEF01"} {
		im.Metadata.Fields[k] = v
	}
	for _, s := range states[1:] {
		for _, e := range evidence[1:] {
			im.Metadata.Compatibility = append(im.Metadata.Compatibility, Compatibility{"x-device/3", s, e})
		}
	}
	b, err := im.MarshalBinary()
	if err != nil {
		t.Fatal(err)
	}
	got, err := ReadImage(b)
	if err != nil || !reflect.DeepEqual(got, im) {
		t.Fatalf("round trip %v", err)
	}
	for _, bad := range []ImageMetadata{
		{Fields: map[string]string{"publisher": strings.Repeat("x", 65468)}},
		{Fields: map[string]string{"copyright": "a\x00"}},
		{Fields: map[string]string{"mistyped": "abc"}},
		{Fields: map[string]string{"date": "1983-02-29"}},
		{Fields: map[string]string{"players": "2-1"}},
		{Fields: map[string]string{"part": "3", "total": "2"}},
		{Fields: map[string]string{"year": "84"}},
		{Fields: map[string]string{"relatedCRC": "ABCDE"}},
		{Languages: []string{"en_US"}}, {Languages: []string{"de-1901-1901"}}, {Authors: []string{""}},
		{ShortTitle: strings.Repeat("a", 33)},
		{Compatibility: []Compatibility{{"ID?", "required", "user"}}},
		{Compatibility: make([]Compatibility, 129)},
		{Unknown: []Extension{{4, []byte{65}}}},
	} {
		if _, err = (Image{Title: "Demo", Payload: []byte{1}, Metadata: bad}).MarshalBinary(); err == nil {
			t.Error("accepted invalid metadata")
		}
	}
}

func TestMalformedMetadata(t *testing.T) {
	for _, ext := range [][]byte{
		{4}, {0, 0, 0, 0}, {1, 0, 0, 0}, {2, 0, 2, 0, 'x'}, {4, 0, 1, 0, 0xff},
		{2, 0, 1, 0, 'A', 2, 0, 1, 0, 'B'}, {0, 1, 2, 0, 1, 1}, {0, 1, 3, 0, 99, 1, 'a'},
		{0, 1, 3, 0, 1, 1, '?'}, {0, 1, 3, 0, 2, 0, 'a'}, {1, 0, 1, 0, 'z'},
	} {
		b, err := (Image{Payload: []byte{1}}).MarshalBinary()
		if err != nil {
			t.Fatal(err)
		}
		b = append(b[:imageHeader], ext...)
		binary.LittleEndian.PutUint16(b[6:], uint16(len(b)))
		binary.LittleEndian.PutUint32(b[60:], headerCRC(b))
		if _, err = ReadImage(append(b, 1)); err == nil {
			t.Fatalf("accepted invalid metadata %x", ext)
		}
	}
}
