package tape

import (
	"encoding/binary"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// JSON tags serve the browser bridge. Each on-disk field has its own TLV.
type ImageMetadata struct {
	ShortTitle    string            `json:"shortTitle,omitempty"`
	Fields        map[string]string `json:"fields,omitempty"`
	Authors       []string          `json:"authors,omitempty"`
	Languages     []string          `json:"languages,omitempty"`
	Compatibility []Compatibility   `json:"compatibility,omitempty"`
	Unknown       []Extension       `json:"unknown,omitempty"`
}

type Compatibility struct {
	ID       string `json:"id"`
	State    string `json:"state"`
	Evidence string `json:"evidence"`
}

type Extension struct {
	Type uint16 `json:"type"`
	Data []byte `json:"data"`
}

const (
	compatibilityType = 0x100
	maxCompatibility  = 128
)

var states = []string{"", "detected", "optional", "required", "incompatible", "works"}
var evidence = []string{"", "scan", "catalog", "documentation", "emulator", "hardware", "user"}
var capabilityID = regexp.MustCompile(`^[a-z0-9][a-z0-9./-]{0,62}$`)
var year = regexp.MustCompile(`^[0-9]{4}$`)
var checksum = regexp.MustCompile(`^[0-9a-fA-F]{8}$`)

// BCP 47 syntax only. Registry membership is deliberately independent.
var languageTag = regexp.MustCompile(`(?i)^(([a-z]{2,3}(-[a-z]{3}){0,3}|[a-z]{4,8})(-[a-z]{4})?(-([a-z]{2}|[0-9]{3}))?(-([a-z0-9]{5,8}|[0-9][a-z0-9]{3}))*(-[0-9a-wy-z](-[a-z0-9]{2,8})+)*(-x(-[a-z0-9]{1,8})+)?|x(-[a-z0-9]{1,8})+|en-gb-oed|i-(ami|bnn|default|enochian|hak|klingon|lux|mingo|navajo|pwn|tao|tay|tsu)|sgn-(be-fr|be-nl|ch-de))$`)

func validLanguage(s string) bool {
	if !languageTag.MatchString(s) || strings.IndexFunc(s, func(r rune) bool { return r > 127 }) >= 0 {
		return false
	}
	seen := map[string]bool{}
	extension := false
	parts := strings.Split(strings.ToLower(s), "-")
	if parts[0] == "x" {
		return true
	}
	for _, part := range parts[1:] {
		if part == "x" {
			break
		}
		if len(part) == 1 {
			extension = true
		} else if extension || len(part) < 5 && !(len(part) == 4 && part[0] <= '9') {
			continue
		}
		if seen[part] {
			return false
		}
		seen[part] = true
	}
	return true
}

func validText(v string) bool {
	return v != "" && utf8.ValidString(v) && strings.IndexFunc(v, func(r rune) bool { return unicode.IsControl(r) && r != '\n' }) < 0
}

// Singletons. Authors (4), languages (9) and compatibility are repeatable.
var fields = []struct {
	tag uint16
	key string
}{
	{2, "originalTitle"}, {3, "translation"}, {5, "publisher"}, {6, "year"}, {7, "copyright"}, {8, "license"},
	{10, "category"}, {11, "description"}, {12, "load"}, {13, "controls"}, {14, "players"}, {15, "date"}, {16, "credit"}, {17, "host"}, {18, "notes"},
	{0x200, "source"}, {0x201, "recovery"}, {0x202, "repairs"}, {0x203, "verification"},
	{0x300, "collection"}, {0x301, "part"}, {0x302, "total"}, {0x303, "partTitle"}, {0x304, "parent"}, {0x305, "relatedCRC"},
}

func fieldName(t uint16) string {
	for _, f := range fields {
		if f.tag == t {
			return f.key
		}
	}
	return ""
}

func validateFields(m map[string]string) error {
	for key, v := range m {
		if !validText(v) {
			return fmt.Errorf("invalid %s text", key)
		}
		switch key {
		case "year":
			if !year.MatchString(v) {
				return fmt.Errorf("enter a four-digit year")
			}
		case "date":
			if _, err := time.Parse("2006-01-02", v); err != nil {
				return fmt.Errorf("enter a date as YYYY-MM-DD")
			}
		case "players":
			lo, hi, ok := strings.Cut(v, "-")
			a, err1 := strconv.ParseUint(lo, 10, 8)
			b, err2 := strconv.ParseUint(hi, 10, 8)
			if !ok || err1 != nil || err2 != nil || a == 0 || a > b || v != fmt.Sprintf("%d-%d", a, b) {
				return fmt.Errorf("enter a player range such as 1-2 or 1-1 (1 to 255)")
			}
		case "part", "total":
			n, err := strconv.ParseUint(v, 10, 16)
			if err != nil || n == 0 || strconv.FormatUint(n, 10) != v {
				return fmt.Errorf("%s must be 1 to 65535", key)
			}
		case "relatedCRC":
			if !checksum.MatchString(v) {
				return fmt.Errorf("enter the related CRC as eight hex digits")
			}
		}
	}
	if m["date"] != "" && m["year"] != "" && !strings.HasPrefix(m["date"], m["year"]) {
		return fmt.Errorf("publication date and year disagree")
	}
	part, _ := strconv.Atoi(m["part"])
	total, _ := strconv.Atoi(m["total"])
	if total != 0 && part > total {
		return fmt.Errorf("part exceeds total")
	}
	return nil
}

func (m ImageMetadata) encode(full string) ([]byte, error) {
	var buf []byte
	add := func(t uint16, v []byte) error {
		if len(buf)+4+len(v) > 65535-imageHeader {
			return fmt.Errorf("tape metadata exceeds 65,471 bytes")
		}
		buf = binary.LittleEndian.AppendUint16(buf, t)
		buf = binary.LittleEndian.AppendUint16(buf, uint16(len(v)))
		buf = append(buf, v...)
		return nil
	}
	if full != "" {
		if err := add(1, []byte(full)); err != nil {
			return nil, err
		}
	}
	if err := validateFields(m.Fields); err != nil {
		return nil, err
	}
	count := 0
	for _, f := range fields {
		v, ok := m.Fields[f.key]
		if !ok {
			continue
		}
		if err := add(f.tag, []byte(v)); err != nil {
			return nil, err
		}
		count++
	}
	if count != len(m.Fields) {
		return nil, fmt.Errorf("unknown tape field")
	}
	for _, v := range m.Authors {
		if !validText(v) || strings.Contains(v, "\n") {
			return nil, fmt.Errorf("invalid author")
		}
		if err := add(4, []byte(v)); err != nil {
			return nil, err
		}
	}
	for _, v := range m.Languages {
		if !validLanguage(v) {
			return nil, fmt.Errorf("invalid language tag %q", v)
		}
		if err := add(9, []byte(v)); err != nil {
			return nil, err
		}
	}
	if len(m.Compatibility) > maxCompatibility {
		return nil, fmt.Errorf("too many compatibility entries")
	}
	for _, c := range m.Compatibility {
		s, e := slices.Index(states, c.State), slices.Index(evidence, c.Evidence)
		if s < 1 || e < 1 || !capabilityID.MatchString(c.ID) {
			return nil, fmt.Errorf("invalid compatibility entry")
		}
		if err := add(compatibilityType, append([]byte{byte(s), byte(e)}, c.ID...)); err != nil {
			return nil, err
		}
	}
	for _, x := range m.Unknown {
		if x.Type < 2 || x.Type == 0xffff || x.Type == 4 || x.Type == 9 || x.Type == compatibilityType || fieldName(x.Type) != "" {
			return nil, fmt.Errorf("reserved or assigned extension type")
		}
		if err := add(x.Type, x.Data); err != nil {
			return nil, err
		}
	}
	return buf, nil
}

func (m *ImageMetadata) decode(buf []byte) (string, error) {
	invalid := fmt.Errorf("invalid .99tape metadata")
	var full string
	for len(buf) > 0 {
		if len(buf) < 4 {
			return "", invalid
		}
		t, n := binary.LittleEndian.Uint16(buf), int(binary.LittleEndian.Uint16(buf[2:]))
		buf = buf[4:]
		if n > len(buf) || t == 0 || t == 0xffff {
			return "", invalid
		}
		v := buf[:n:n]
		buf = buf[n:]
		switch t {
		case 1:
			if full != "" || n == 0 {
				return "", invalid
			}
			full = string(v)
		case 4:
			if !validText(string(v)) || strings.Contains(string(v), "\n") {
				return "", invalid
			}
			m.Authors = append(m.Authors, string(v))
		case 9:
			if !validLanguage(string(v)) {
				return "", invalid
			}
			m.Languages = append(m.Languages, string(v))
		case compatibilityType:
			if n < 3 || v[0] == 0 || int(v[0]) >= len(states) || v[1] == 0 || int(v[1]) >= len(evidence) || !capabilityID.Match(v[2:]) || len(m.Compatibility) >= maxCompatibility {
				return "", invalid
			}
			m.Compatibility = append(m.Compatibility, Compatibility{string(v[2:]), states[v[0]], evidence[v[1]]})
		default:
			key := fieldName(t)
			if key == "" {
				m.Unknown = append(m.Unknown, Extension{t, v})
				continue
			}
			if m.Fields == nil {
				m.Fields = map[string]string{}
			}
			if _, exists := m.Fields[key]; exists {
				return "", invalid
			}
			m.Fields[key] = string(v)
		}
	}
	return full, validateFields(m.Fields)
}
