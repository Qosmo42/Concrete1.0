package cli

import (
	"bufio"
	"fmt"
	"io"
	"maps"
	"os"
	"strings"

	"github.com/M45-Software/99tape/examples/go/tape"
)

func confirm(input *bufio.Reader, out io.Writer, question string) (bool, error) {
	for {
		fmt.Fprintf(out, "%s [y/N] ", question)
		line, err := input.ReadString('\n')
		if err != nil && err != io.EOF {
			return false, err
		}
		switch strings.ToLower(strings.TrimSpace(line)) {
		case "y", "yes":
			return true, nil
		case "", "n", "no", "skip", "/done":
			return false, nil
		}
		fmt.Fprintln(out, "Type y for yes or press Enter to skip.")
	}
}

func promptMetadata(input *bufio.Reader, out io.Writer, companion string, im *tape.Image) (string, error) {
	if stat, err := os.Stat(companion); err == nil && stat.Mode().IsRegular() {
		for {
			fmt.Fprintf(out, "Import %q? [y] import, [m] enter manually, [Enter] skip ", companion)
			line, err := input.ReadString('\n')
			if err != nil && err != io.EOF {
				return "", err
			}
			switch strings.ToLower(strings.TrimSpace(line)) {
			case "y", "yes":
				return companion, nil
			case "m", "manual":
				return "", enterMetadata(input, out, im)
			case "", "n", "no", "skip", "/done":
				return "", nil
			}
		}
	}
	ok, err := confirm(input, out, "Add metadata? Press Enter to skip.")
	if err != nil || !ok {
		return "", err
	}
	return "", enterMetadata(input, out, im)
}

func enterMetadata(input *bufio.Reader, out io.Writer, im *tape.Image) error {
	fmt.Fprintln(out, "Enter skips a field. Type /done to save now.")
	for _, field := range []struct{ key, label string }{
		{"title", "Title [" + im.Title + "]"},
		{"authors", "Authors (separate names with semicolons)"},
		{"year", "Publication year (YYYY)"},
		{"program", "1 TI BASIC    2 Extended BASIC    3 BASIC (dialect unknown)\n4 Machine code    5 Binary    6 Text    7 Graphics    8 Audio    9 Loader\nContents"},
		{"description", "Description"},
		{"publisher", "Publisher"},
		{"copyright", "Copyright"},
		{"license", "License"},
		{"source", "Source or URL"},
		{"hardware", "Required hardware (e.g. 32k, speech, joystick, disk-controller)"},
		{"notes", "Notes"},
	} {
		for {
			fmt.Fprintf(out, "%s: ", field.label)
			line, err := input.ReadString('\n')
			if err != nil && err != io.EOF {
				return err
			}
			value := strings.TrimSpace(line)
			if strings.EqualFold(value, "/done") || (value == "" && err == io.EOF) {
				return nil
			}
			if value == "" {
				break
			}
			if err := setAnswer(im, field.key, value); err != nil {
				fmt.Fprintln(out, err)
				continue
			}
			break
		}
	}
	return nil
}

// Commit an answer only after the image passes the normal v1 validation.
func setAnswer(im *tape.Image, key, value string) error {
	next := *im
	switch key {
	case "title":
		next.Title = value
	case "authors":
		next.Metadata.Authors = nil
		for _, author := range strings.Split(value, ";") {
			next.Metadata.Authors = append(next.Metadata.Authors, strings.TrimSpace(author))
		}
	case "program":
		switch value {
		case "1", "2", "3":
			next.Kind = tape.BasicPayload
			next.Setup.Runtime = map[string]string{"1": "basic", "2": "extended", "3": "basic-family"}[value]
		case "4", "5", "6", "7", "8", "9":
			next.Kind = []byte{tape.MachineCodePayload, tape.BinaryPayload, tape.TextPayload, tape.GraphicsPayload, tape.SpeechPayload, tape.LoaderPayload}[value[0]-'4']
			next.Setup.Runtime = "unknown"
		default:
			return fmt.Errorf("choose a number from 1 to 9 or press Enter")
		}
	case "hardware":
		next.Metadata.Compatibility = nil
		for _, id := range strings.Split(value, ",") {
			next.Metadata.Compatibility = append(next.Metadata.Compatibility, tape.Compatibility{
				ID: strings.ToLower(strings.TrimSpace(id)), State: "required", Evidence: "user",
			})
		}
	default:
		next.Metadata.Fields = maps.Clone(im.Metadata.Fields)
		next.Metadata.Fields[key] = value
	}
	if _, err := next.MarshalBinary(); err != nil {
		return err
	}
	*im = next
	return nil
}
