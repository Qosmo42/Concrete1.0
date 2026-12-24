package tape

import (
	"bytes"
	"encoding/hex"
	"fmt"
	"hash/crc32"
	"strconv"
	"strings"
	"unicode/utf8"
)

const (
	textHeader = "99tape metadata v1"
	MaxText    = 1 << 20
)

var typeNames = [...]string{"unknown", "basic", "machine-code", "binary", "text", "graphics", "audio", "loader"}

// ExportText writes the metadata and payload identity of a decoded v1 image.
func ExportText(im Image) []byte {
	var b strings.Builder
	b.WriteString(textHeader + "\n")
	line := func(key, value string) {
		if value != "" {
			fmt.Fprintf(&b, "%s: %s\n", key, strings.ReplaceAll(value, "\n", "\n "))
		}
	}
	line("Title", im.Title)
	line("ShortTitle", im.Metadata.ShortTitle)
	kind := strconv.Itoa(int(im.Kind))
	if int(im.Kind) < len(typeNames) {
		kind = typeNames[im.Kind]
	}
	line("Type", kind)
	line("Runtime", im.Setup.Runtime)
	for _, name := range im.Metadata.Authors {
		line("Author", name)
	}
	for _, lang := range im.Metadata.Languages {
		line("Language", lang)
	}
	for _, f := range fields {
		line(upperFirst(f.key), im.Metadata.Fields[f.key])
	}
	for _, id := range im.Setup.Uses {
		line("Hardware", id)
	}
	for _, c := range im.Metadata.Compatibility {
		line("Compatibility", c.ID+" "+c.State+" "+c.Evidence)
	}
	for _, x := range im.Metadata.Unknown {
		v := fmt.Sprintf("%04X", x.Type)
		if len(x.Data) != 0 {
			v += fmt.Sprintf(" %X", x.Data)
		}
		line("Extension", v)
	}
	line("PayloadBytes", strconv.Itoa(len(im.Payload)))
	line("PayloadCRC32", fmt.Sprintf("%08X", crc32.ChecksumIEEE(im.Payload)))
	return []byte(b.String())
}

func upperFirst(s string) string { return strings.ToUpper(s[:1]) + s[1:] }

// ImportText applies a TXT companion to the recovered bytes. Never infer the
// last byte from a run of zeros. Only a checked length can remove WAV padding.
func ImportText(data, payload []byte) (Image, error) {
	im := Image{Payload: payload, Setup: Requirements{Runtime: "unknown"}}
	if len(data) > MaxText || !utf8.Valid(data) {
		return Image{}, fmt.Errorf("expected UTF-8 metadata up to 1 MiB")
	}
	s := strings.ReplaceAll(strings.TrimPrefix(string(data), "\ufeff"), "\r\n", "\n")
	header, body, _ := strings.Cut(s, "\n")
	if header != textHeader || strings.ContainsRune(body, '\r') {
		return Image{}, fmt.Errorf("expected %q and LF or CRLF line endings", textHeader)
	}

	if strings.ContainsRune(s, '\x00') {
		return Image{}, fmt.Errorf("invalid NUL in metadata")
	}
	seen := make(map[string]bool)
	var size, crc string
	for body != "" {
		line, rest, _ := strings.Cut(body, "\n")
		body = rest
		if line == "" {
			continue
		}
		if line[0] == ' ' {
			return Image{}, fmt.Errorf("unexpected continuation line")
		}
		key, value, ok := strings.Cut(line, ": ")
		if !ok {
			return Image{}, fmt.Errorf("expected a metadata field and value")
		}
		if strings.HasPrefix(body, " ") {
			var v strings.Builder
			v.WriteString(value)
			for strings.HasPrefix(body, " ") {
				part, rest, _ := strings.Cut(body[1:], "\n")
				body = rest
				v.WriteString("\n" + part)
			}
			value = v.String()
		}
		if value == "" {
			return Image{}, fmt.Errorf("empty value for %q", key)
		}
		switch key {
		case "Author", "Language", "Hardware", "Compatibility", "Extension":
		default:
			if seen[key] {
				return Image{}, fmt.Errorf("duplicate metadata field %q", key)
			}
			seen[key] = true
		}
		switch key {
		case "PayloadBytes":
			size = value
		case "PayloadCRC32":
			crc = value
		default:
			if err := im.setTextField(key, value); err != nil {
				return Image{}, err
			}
		}
	}
	if size != "" || crc != "" {
		n, err := strconv.Atoi(size)
		if err != nil || n < 1 || n > MaxPayload || strconv.Itoa(n) != size || !checksum.MatchString(crc) {
			return Image{}, fmt.Errorf("provide both PayloadBytes and PayloadCRC32 in the expected format")
		}
		if (len(payload) != n && len(payload) != (n+63)/64*64) ||
			len(bytes.Trim(payload[n:], "\x00")) != 0 ||
			!strings.EqualFold(crc, fmt.Sprintf("%08X", crc32.ChecksumIEEE(payload[:n]))) {
			return Image{}, fmt.Errorf("the metadata does not match the recovered payload")
		}
		im.Payload = payload[:n]
	}
	if _, err := im.MarshalBinary(); err != nil {
		return Image{}, err
	}
	return im, nil
}

func (im *Image) setTextField(key, value string) error {
	m := &im.Metadata
	switch key {
	case "Title":
		im.Title = value
	case "ShortTitle":
		m.ShortTitle = value
	case "Type":
		for kind, name := range typeNames {
			if value == name {
				im.Kind = byte(kind)
				return nil
			}
		}
		n, err := strconv.ParseUint(value, 10, 8)
		if err != nil || n < 128 || strconv.Itoa(int(n)) != value {
			return fmt.Errorf("invalid payload type %q", value)
		}
		im.Kind = byte(n)
	case "Runtime":
		im.Setup.Runtime = value
	case "Author":
		m.Authors = append(m.Authors, value)
	case "Language":
		m.Languages = append(m.Languages, value)
	case "Hardware":
		for _, group := range summaryGroups {
			if value == group[0] {
				im.Setup.Uses = append(im.Setup.Uses, value)
				return nil
			}
		}
		return fmt.Errorf("invalid hardware summary %q", value)
	case "Compatibility":
		parts := strings.Split(value, " ")
		if len(parts) != 3 {
			return fmt.Errorf("expected compatibility ID, state and evidence")
		}
		m.Compatibility = append(m.Compatibility, Compatibility{ID: parts[0], State: parts[1], Evidence: parts[2]})
	case "Extension":
		tag, data, sep := strings.Cut(value, " ")
		t, err := hex.DecodeString(tag)
		raw, dataErr := hex.DecodeString(data)
		if len(t) != 2 || err != nil || dataErr != nil || (sep && data == "") {
			return fmt.Errorf("invalid extension hex")
		}
		m.Unknown = append(m.Unknown, Extension{Type: uint16(t[0])<<8 | uint16(t[1]), Data: raw})
	default:
		for _, f := range fields {
			if key == upperFirst(f.key) {
				if m.Fields == nil {
					m.Fields = make(map[string]string)
				}
				m.Fields[f.key] = value
				return nil
			}
		}
		return fmt.Errorf("unknown metadata field %q", key)
	}
	return nil
}
