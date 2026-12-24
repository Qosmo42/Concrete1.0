package tape

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"hash/crc32"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	ImageMagic  = "99TP"
	imageHeader = 64
	MaxPayload  = 16320
	MaxImage    = 65535 + MaxPayload
)

// Image contains one logical data file. Title is the full title, when supplied.
type Image struct {
	Title    string
	Payload  []byte
	Kind     byte
	Setup    Requirements
	Metadata ImageMetadata
}

const (
	UnknownPayload byte = iota
	BasicPayload
	MachineCodePayload
	BinaryPayload
	TextPayload
	GraphicsPayload
	SpeechPayload
	LoaderPayload
)

var runtimes = [...]string{"unknown", "basic", "extended", "basic-family"}

// The first ID of each group represents a summary without detailed records.
var summaryGroups = [][]string{
	{"32k"}, {"assembly"}, {"disk"}, {"cassette", "cs2"}, {"speech"},
	{"joystick", "joystick/1", "joystick/2"}, {"rs232", "rs232/1", "rs232/2", "rs232/3", "rs232/4"},
	{"pio", "pio/1", "pio/2"}, {"printer", "tp"}, {"modem", "coupler"}, {"sams"},
	{"disk-controller", "ti-fdc", "corcomp-fdc", "myarc-fdc"}, {"diskette"}, {"tipi"}, {"mbx"}, {"p-code"},
}

func summaryBit(id string) uint16 {
	for i, group := range summaryGroups {
		if slices.Contains(group, id) {
			return 1 << i
		}
	}
	return 0
}

// A detailed observation overrides a generic hint for the same group.
// A negative observation about one device doesn't cancel a positive one about another.
func summary(rows []Compatibility, fallback uint16) (mask, covered uint16) {
	for _, r := range rows {
		bit := summaryBit(r.ID)
		covered |= bit
		if r.State != "incompatible" {
			mask |= bit
		}
	}
	return mask | (fallback &^ covered), covered
}

func shortTitle(full string) string {
	n := min(len(full), 32)
	for n > 0 && !utf8.ValidString(full[:n]) {
		n--
	}
	return full[:n]
}

func validTitle(s string) bool {
	return len(s) <= 1024 && utf8.ValidString(s) && strings.IndexFunc(s, unicode.IsControl) < 0
}

// MarshalBinary serializes a v1 file. Detailed records outrank summary bits.
func (im Image) MarshalBinary() ([]byte, error) {
	if len(im.Payload) == 0 || len(im.Payload) > MaxPayload {
		return nil, fmt.Errorf("invalid tape payload size")
	}
	if im.Kind > 7 && im.Kind < 128 {
		return nil, fmt.Errorf("reserved payload type")
	}
	if !validTitle(im.Title) {
		return nil, fmt.Errorf("title must be valid UTF-8 of at most 1,024 bytes without control characters")
	}
	short := im.Metadata.ShortTitle
	if short == "" {
		short = shortTitle(im.Title)
	}
	if len(short) > 32 || !validTitle(short) || im.Title == "" && short != "" {
		return nil, fmt.Errorf("short title must fit in 32 UTF-8 bytes and have a title")
	}
	var full string
	if short != im.Title {
		full = im.Title
	}
	rt := slices.Index(runtimes[:], im.Setup.Runtime)
	if im.Setup.Runtime == "" {
		rt = 0
	}
	if rt < 0 {
		return nil, fmt.Errorf("invalid tape runtime")
	}
	var fallback uint16
	// Keep specific device IDs that the summary alone cannot represent.
	seen := make(map[string]bool)
	for _, r := range im.Metadata.Compatibility {
		seen[r.ID] = true
	}
	for _, id := range im.Setup.Uses {
		if id == "large" {
			continue
		} // Local size warning, never serialized.
		bit := summaryBit(id)
		fallback |= bit
		if seen[id] {
			continue
		}
		generic := false
		for _, group := range summaryGroups {
			if group[0] == id {
				generic = true
				break
			}
		}
		if !generic {
			rows := im.Metadata.Compatibility
			im.Metadata.Compatibility = append(rows[:len(rows):len(rows)], Compatibility{id, "detected", "scan"})
			seen[id] = true
		}
	}
	mask, _ := summary(im.Metadata.Compatibility, fallback)
	ext, err := im.Metadata.encode(full)
	if err != nil {
		return nil, err
	}
	h := imageHeader + len(ext)
	b := make([]byte, h+len(im.Payload))
	le := binary.LittleEndian
	copy(b, ImageMagic)
	b[4] = 1
	le.PutUint16(b[6:], uint16(h))
	le.PutUint32(b[8:], uint32(len(im.Payload)))
	le.PutUint32(b[12:], crc32.ChecksumIEEE(im.Payload))
	copy(b[16:48], short)
	b[48], b[49] = byte(rt), im.Kind
	le.PutUint16(b[50:], mask)
	copy(b[imageHeader:h], ext)
	le.PutUint32(b[60:], headerCRC(b[:h]))
	copy(b[h:], im.Payload)
	return b, nil
}

func headerCRC(h []byte) uint32 {
	return crc32.Update(crc32.ChecksumIEEE(h[:60]), crc32.IEEETable, h[imageHeader:])
}

// ReadImage validates the complete file. Payload and unknown values reference b.
func ReadImage(b []byte) (Image, error) {
	le := binary.LittleEndian
	if len(b) < imageHeader || string(b[:4]) != ImageMagic {
		return Image{}, fmt.Errorf("invalid .99tape header")
	}
	if b[4] != 1 {
		return Image{}, fmt.Errorf("unsupported .99tape version %d", b[4])
	}
	h := int(le.Uint16(b[6:]))
	n := le.Uint32(b[8:])
	if h < imageHeader || n == 0 || n > MaxPayload || len(b) != h+int(n) {
		return Image{}, fmt.Errorf("invalid .99tape length")
	}
	if headerCRC(b[:h]) != le.Uint32(b[60:]) || crc32.ChecksumIEEE(b[h:]) != le.Uint32(b[12:]) {
		return Image{}, fmt.Errorf(".99tape checksum mismatch")
	}
	if b[5] != 0 || int(b[48]) >= len(runtimes) || b[49] > 7 && b[49] < 128 || !bytes.Equal(b[52:60], make([]byte, 8)) {
		return Image{}, fmt.Errorf("invalid .99tape header fields")
	}
	short := strings.TrimRight(string(b[16:48]), "\x00")
	if !validTitle(short) {
		return Image{}, fmt.Errorf("invalid .99tape short title")
	}
	var metadata ImageMetadata
	title, err := metadata.decode(b[imageHeader:h])
	if err != nil {
		return Image{}, err
	}
	if title == "" {
		title = short
	} else if short == "" || !validTitle(title) {
		return Image{}, fmt.Errorf("invalid .99tape title")
	} else if short != shortTitle(title) {
		metadata.ShortTitle = short
	}
	setup := Requirements{Runtime: runtimes[b[48]]}
	mask, covered := summary(metadata.Compatibility, le.Uint16(b[50:]))
	for i, group := range summaryGroups {
		if (mask&^covered)&(1<<i) != 0 {
			setup.Uses = append(setup.Uses, group[0])
		}
	}
	return Image{Title: title, Payload: b[h:], Kind: b[49], Setup: setup, Metadata: metadata}, nil
}
