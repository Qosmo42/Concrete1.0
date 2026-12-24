// Package cli implements the 99tape command for both entry points.
package cli

import (
	"bufio"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/M45-Software/99tape/examples/go/tape"
)

const browser = "Free browser conversion: https://m45software.com/TapeDeck99/"

const usage = `Convert a TI-99 cassette file
  99tape                          Prompt for a file and optional metadata
  99tape recording.wav            Save recording.99tape
  99tape -i recording.wav         Ask for metadata (Enter skips)
  99tape -txt program.wav         Import program.txt with program.wav
  99tape -meta notes.txt IN.wav   Import a specific metadata file
  99tape program.99tape           Save program.wav
  99tape -txt program.99tape      Save program.wav and program.txt

Automatic names use -2, -3 and so on if needed. Existing files are never replaced.

Options and other commands
  99tape [-title TITLE] [-type NUMBER] [-runtime NAME] IN.wav [OUT.99tape]
  99tape [-wave rounded|sine] [-speed 1.00] IN.99tape [OUT.wav]
  99tape inspect FILE.99tape
  99tape extract FILE.99tape PAYLOAD
  99tape pack [-title TITLE] [-type NUMBER] [-runtime NAME] PAYLOAD FILE.99tape

` + browser

func prompt(input io.Reader, output io.Writer) error {
	fmt.Fprintln(output, "99tape · TI-99 cassette converter")
	fmt.Fprintln(output, browser)
	fmt.Fprintln(output, "Paste or drop a .wav or .99tape path here and press Enter. Leave blank to quit.")
	fmt.Fprint(output, "File: ")
	reader := bufio.NewReader(input)
	line, err := reader.ReadString('\n')
	if err != nil && err != io.EOF {
		return err
	}
	path := strings.TrimSpace(line)
	if len(path) >= 2 && (path[0] == '"' || path[0] == '\'') && path[len(path)-1] == path[0] {
		path = path[1 : len(path)-1]
	} else if os.PathSeparator == '/' {
		path = strings.ReplaceAll(path, `\ `, " ")
	}
	if path == "" {
		return nil
	}
	return convertFile([]string{"-i", "--", path}, reader, output)
}

func read(path string, limit int) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, int64(limit)+1))
	if err == nil && len(b) > limit {
		return nil, fmt.Errorf("input exceeds %d bytes", limit)
	}
	return b, err
}

func write(path string, data []byte) error {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0644)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(path)
	}
	return err
}

func run(args []string) error {
	if len(args) == 0 {
		return prompt(os.Stdin, os.Stderr)
	}
	switch args[0] {
	case "help", "-h", "--help":
		fmt.Println(usage)
		return nil
	case "convert":
		return convert(args[1:])
	case "inspect", "extract":
		if args[0] == "inspect" && len(args) != 2 || args[0] == "extract" && len(args) != 3 {
			return errors.New(usage)
		}
		data, err := read(args[1], tape.MaxImage)
		if err != nil {
			return err
		}
		im, err := tape.ReadImage(data)
		if err != nil {
			return err
		}
		if args[0] == "extract" {
			return write(args[2], im.Payload)
		}
		enc := json.NewEncoder(os.Stdout)
		enc.SetIndent("", "  ")
		return enc.Encode(map[string]any{"version": data[4], "title": im.Title, "type": im.Kind, "runtime": im.Setup.Runtime, "summaryOnly": im.Setup.Uses, "bytes": len(im.Payload), "metadata": im.Metadata})
	case "pack":
		fs := flag.NewFlagSet("pack", flag.ContinueOnError)
		title := fs.String("title", "", "complete title")
		kind := fs.Uint("type", 0, "payload type")
		runtime := fs.String("runtime", "unknown", "unknown, basic, extended or basic-family")
		if err := fs.Parse(args[1:]); err != nil {
			return err
		}
		if fs.NArg() != 2 || *kind > 255 {
			return errors.New(usage)
		}
		payload, err := read(fs.Arg(0), tape.MaxPayload)
		if err != nil {
			return err
		}
		im := tape.Image{Title: *title, Kind: byte(*kind), Payload: payload, Setup: tape.Requirements{Runtime: *runtime}}
		b, err := im.MarshalBinary()
		if err != nil {
			return err
		}
		return write(fs.Arg(1), b)
	default:
		return convert(args)
	}
}

// Main runs the converter and exits with a nonzero status on failure.
func Main() {
	if err := run(os.Args[1:]); err != nil && !errors.Is(err, flag.ErrHelp) {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
