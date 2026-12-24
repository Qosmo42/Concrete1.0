package cli

import (
	"bufio"
	"errors"
	"flag"
	"fmt"
	"io"
	"math"
	"math/bits"
	"os"
	"path/filepath"
	"strings"

	"github.com/M45-Software/99tape/examples/go/cs1"
	"github.com/M45-Software/99tape/examples/go/tape"
)

// The input determines which flags apply. Never treat malformed audio or
// a damaged cassette image as raw program data.
func convert(args []string) error {
	return convertFile(args, bufio.NewReader(os.Stdin), os.Stderr)
}

func convertFile(args []string, input *bufio.Reader, output io.Writer) error {
	fs := flag.NewFlagSet("convert", flag.ContinueOnError)
	interactive := fs.Bool("i", false, "ask about metadata before saving")
	txt := fs.Bool("txt", false, "export or import the matching .txt metadata file")
	meta := fs.String("meta", "", "WAV input: import a specific .txt metadata file")
	title := fs.String("title", "", "WAV input: tape title (defaults to the filename stem)")
	kind := fs.Uint("type", 0, "WAV input: numeric payload type")
	runtime := fs.String("runtime", "unknown", "WAV input: unknown, basic, extended or basic-family")
	wave := fs.String("wave", string(cs1.RoundedSquare), "WAV output: rounded or sine")
	speed := fs.Float64("speed", 1, "WAV output: 1.00 to 1.50 in 0.01 increments (boost is experimental)")
	fs.Usage = func() { fmt.Fprintln(fs.Output(), usage); fs.PrintDefaults() }
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() < 1 || fs.NArg() > 2 {
		return errors.New(usage)
	}
	in, out := fs.Arg(0), fs.Arg(1)
	from := strings.ToLower(filepath.Ext(in))
	var to string
	switch from {
	case ".wav":
		to = ".99tape"
	case ".99tape":
		to = ".wav"
	default:
		return fmt.Errorf("choose a .wav or .99tape file, got %q", in)
	}
	auto := fs.NArg() == 1
	if auto {
		out = strings.TrimSuffix(in, filepath.Ext(in)) + to
	} else if !strings.EqualFold(filepath.Ext(out), to) {
		return fmt.Errorf("the output filename must end in %s", to)
	}
	if from == ".wav" {
		if anyFlagSet(fs, "speed", "wave") {
			return errors.New("-speed and -wave apply only to WAV output")
		}
		if *txt && *meta != "" {
			return errors.New("choose either -txt or -meta")
		}
		labels := anyFlagSet(fs, "title", "type", "runtime")
		if (*txt || *meta != "") && labels {
			return errors.New("metadata import supplies the title, type and runtime")
		}
		if *kind > 255 {
			return errors.New("payload type must fit in one byte")
		}
		if !anyFlagSet(fs, "title") {
			*title = strings.TrimSuffix(filepath.Base(in), filepath.Ext(in))
		}
		wav, err := read(in, cs1.MaxWAV)
		if err != nil {
			return err
		}
		rec, err := cs1.DecodeWAV(wav)
		if err != nil {
			return err
		}
		note := fmt.Sprintf("Verified %d blocks.", len(rec.Payload)/cs1.BlockSize)
		if len(rec.Payload) == cs1.BlockSize {
			note = "Verified 1 block."
		}
		switch rec.Repaired {
		case 0:
			note += " Both copies matched."
		case 1:
			note += " Only one copy passed for 1 block."
		default:
			note += fmt.Sprintf(" Only one copy passed for %d blocks.", rec.Repaired)
		}
		if rec.Filtered {
			note += " Noise filtering applied."
		}
		if bits.OnesCount8(rec.Channels) > 1 {
			note += " Combined verified blocks from multiple channels."
		}
		im := tape.Image{
			Title: *title, Kind: byte(*kind), Payload: rec.Payload,
			Setup:    tape.Requirements{Runtime: *runtime},
			Metadata: tape.ImageMetadata{Fields: map[string]string{"recovery": note}},
		}
		fmt.Fprintln(output, note)
		companion := strings.TrimSuffix(in, filepath.Ext(in)) + ".txt"
		if *txt {
			*meta = companion
		} else if *interactive && *meta == "" {
			if labels {
				companion = ""
			}
			*meta, err = promptMetadata(input, output, companion, &im)
			if err != nil {
				return err
			}
		}
		if *meta != "" {
			text, err := read(*meta, tape.MaxText)
			if err != nil {
				return err
			}
			im, err = tape.ImportText(text, rec.Payload)
			if err != nil {
				return fmt.Errorf("%s: %w", *meta, err)
			}
			fmt.Fprintf(output, "Imported %s\n", *meta)
		}
		data, err := im.MarshalBinary()
		if err != nil {
			return err
		}
		if err := saveConversion(output, out, data, auto, nil); err != nil {
			return err
		}
		fmt.Fprintf(output, "%d payload bytes.\n", len(im.Payload))
		return nil
	}
	if anyFlagSet(fs, "title", "runtime", "type", "meta") {
		return errors.New("-title, -runtime, -type and -meta apply only to .99tape output")
	}
	percent := math.Round(*speed * 100)
	if math.IsNaN(*speed) || *speed < 1 || *speed > 1.5 || math.Abs(*speed*100-percent) > 1e-8 {
		return errors.New("use -speed 1.00 to 1.50 in 0.01 increments")
	}
	data, err := read(in, tape.MaxImage)
	if err != nil {
		return err
	}
	im, err := tape.ReadImage(data)
	if err != nil {
		return err
	}
	wav, err := cs1.RenderWave(im.Payload, int(percent), cs1.Waveform(*wave))
	if err != nil {
		return err
	}
	if *interactive && !anyFlagSet(fs, "txt") {
		*txt, err = confirm(input, output, "Save metadata in a matching .txt file?")
		if err != nil {
			return err
		}
	}
	var notes []byte
	if *txt {
		notes = tape.ExportText(im)
	}
	return saveConversion(output, out, wav, auto, notes)
}

func saveConversion(output io.Writer, path string, data []byte, auto bool, notes []byte) error {
	ext := filepath.Ext(path)
	stem := strings.TrimSuffix(path, ext)
	for n := 2; ; n++ {
		// Reserve the small companion file first. Both writes are exclusive.
		txt := strings.TrimSuffix(path, ext) + ".txt"
		var err error
		if notes != nil {
			err = write(txt, notes)
		}
		if err == nil {
			err = write(path, data)
			if err != nil && notes != nil {
				if removeErr := os.Remove(txt); removeErr != nil {
					return errors.Join(err, removeErr)
				}
			}
		}
		if err == nil {
			fmt.Fprintf(output, "Saved %s (%d bytes)\n", path, len(data))
			if notes != nil {
				fmt.Fprintf(output, "Saved %s\n", txt)
			}
			return nil
		}
		if !auto || !os.IsExist(err) {
			return err
		}
		path = fmt.Sprintf("%s-%d%s", stem, n, ext)
	}
}

func anyFlagSet(fs *flag.FlagSet, names ...string) bool {
	var found bool
	fs.Visit(func(f *flag.Flag) {
		for _, name := range names {
			if name == f.Name {
				found = true
			}
		}
	})
	return found
}
