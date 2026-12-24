package cli

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/M45-Software/99tape/examples/go/cs1"
	"github.com/M45-Software/99tape/examples/go/tape"
)

func TestConvert(t *testing.T) {
	for _, name := range []string{"minimal", "basic", "binary", "maximum", "unicode", "metadata", "unknown-extension"} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			in := filepath.Join("../../../testdata", name+".99tape")
			audio := filepath.Join(dir, "Δοκιμή.WAV")
			out := filepath.Join(dir, "out.99TAPE")
			if err := run([]string{"convert", in, audio}); err != nil {
				t.Fatal(err)
			}
			if err := run([]string{"convert", "-runtime", "basic", "-type", "1", audio, out}); err != nil {
				t.Fatal(err)
			}
			image := func(path string) tape.Image {
				b, err := os.ReadFile(path)
				if err != nil {
					t.Fatal(err)
				}
				im, err := tape.ReadImage(b)
				if err != nil {
					t.Fatal(err)
				}
				return im
			}
			before, after := image(in), image(out)
			expected := make([]byte, ((len(before.Payload)+63)/64)*64)
			copy(expected, before.Payload)
			if !bytes.Equal(after.Payload, expected) || after.Title != "Δοκιμή" || after.Setup.Runtime != "basic" || after.Kind != 1 || after.Metadata.Fields["recovery"] == "" {
				t.Fatal("payload, padding or metadata mismatch")
			}
			rendered, err := cs1.RenderWave(before.Payload, 100, cs1.RoundedSquare)
			actual, readErr := os.ReadFile(audio)
			if err != nil || readErr != nil || !bytes.Equal(actual, rendered) {
				t.Fatal("unexpected default waveform")
			}
			if err := run([]string{"convert", audio, out}); !os.IsExist(err) {
				t.Fatalf("expected overwrite refusal, got %v", err)
			}
		})
	}
}

func TestConvertOptions(t *testing.T) {
	dir := t.TempDir()
	wav := filepath.Join(dir, "test.wav")
	out := filepath.Join(dir, "out.99tape")
	in := "../../../testdata/basic.99tape"
	if err := run([]string{"convert", "-speed", "1.15", "-wave", "sine", in, wav}); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(wav)
	if err != nil {
		t.Fatal(err)
	}
	rec, err := cs1.DecodeWAV(b)
	if err != nil || rec.LeaderHz < 792 || rec.LeaderHz > 793 {
		t.Fatalf("unexpected speed %.1f, %v", rec.LeaderHz, err)
	}
	for _, args := range [][]string{
		{"-speed", "1.155", in, wav}, {"-speed", "NaN", in, wav}, {"-speed", "0", in, wav},
		{"-wave", "bogus", in, wav}, {"-runtime", "basic", in, wav}, {"-wave", "sine", wav, out},
		{"-type", "300", wav, out}, {in, out}, {"../../../testdata/invalid/checksum.99tape", filepath.Join(dir, "bad.wav")},
	} {
		if err := convert(args); err == nil || os.IsExist(err) {
			t.Errorf("invalid arguments %v accepted", args)
		}
	}
	if err := os.WriteFile(wav, []byte("bad audio"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := convert([]string{wav, out}); err == nil || !strings.Contains(err.Error(), "WAV") {
		t.Fatalf("invalid WAV: %v", err)
	}
	if _, err := os.Stat(out); !os.IsNotExist(err) {
		t.Fatal("unexpected output file")
	}
}

func TestPromptAndShortcuts(t *testing.T) {
	dir := t.TempDir()
	base := filepath.Join(dir, "My tape")
	src := base + ".99tape"
	data, err := os.ReadFile("../../../testdata/basic.99tape")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(src, data, 0600); err != nil {
		t.Fatal(err)
	}
	var output bytes.Buffer
	for _, line := range []string{"", "\r\n", "'" + src + "'\r\n", "\"" + src + "\"", src + "\n"} {
		if err := prompt(strings.NewReader(line), &output); err != nil {
			t.Fatal(err)
		}
	}
	if !strings.Contains(output.String(), browser) {
		t.Error("no free browser link")
	}
	for _, suffix := range []string{".wav", "-2.wav", "-3.wav"} {
		if _, err := os.Stat(base + suffix); err != nil {
			t.Error(err)
		}
	}
	if err := run([]string{base + ".wav"}); err != nil {
		t.Fatal(err)
	}
	if b, err := os.ReadFile(src); err != nil || !bytes.Equal(b, data) {
		t.Fatal("original changed")
	}
	if err := run([]string{"-speed", "1.15", base + "-2.99tape", base + "-fast.wav"}); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{src, base + ".wav"}); !os.IsExist(err) {
		t.Fatalf("explicit destination should be protected, got %v", err)
	}
	if err := run([]string{base + ".mp3"}); err == nil {
		t.Fatal("unexpected input format accepted")
	}
}

func TestTextCompanions(t *testing.T) {
	for _, name := range []string{"minimal", "basic", "binary", "maximum", "unicode", "metadata", "unknown-extension"} {
		t.Run(name, func(t *testing.T) {
			base := filepath.Join(t.TempDir(), name)
			src := "../../../testdata/" + name + ".99tape"
			if err := run([]string{"-txt", src, base + ".wav"}); err != nil {
				t.Fatal(err)
			}
			if err := run([]string{"-txt", base + ".wav"}); err != nil {
				t.Fatal(err)
			}
			before, err := os.ReadFile(src)
			if err != nil {
				t.Fatal(err)
			}
			after, err := os.ReadFile(base + ".99tape")
			if err != nil || !bytes.Equal(before, after) {
				t.Fatal("pair changed image", err)
			}
		})
	}
}

func TestInteractiveMetadata(t *testing.T) {
	base := filepath.Join(t.TempDir(), "Tape")
	src := "../../../testdata/basic.99tape"
	if err := run([]string{src, base + ".wav"}); err != nil {
		t.Fatal(err)
	}
	var output bytes.Buffer
	try := func(path, answers string) {
		t.Helper()
		output.Reset()
		if err := prompt(strings.NewReader(path+"\r\n"+answers), &output); err != nil {
			t.Fatal(err)
		}
	}
	image := func(path string) tape.Image {
		b, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		im, err := tape.ReadImage(b)
		if err != nil {
			t.Fatal(err)
		}
		return im
	}
	try(base+".wav", "\n")
	defaults := image(base + ".99tape")
	if defaults.Title != "Tape" || defaults.Kind != 0 || defaults.Metadata.Fields["recovery"] == "" || strings.Contains(output.String(), "Authors") {
		t.Fatal("skip changed defaults")
	}
	try(base+".wav", "y\nGame\nAda; Zoë\n84\n1984\n2\n\nExample Press\n\n\n\n32k, speech\n/done\n")
	got := image(base + "-2.99tape")
	if got.Title != "Game" || got.Kind != 1 || got.Setup.Runtime != "extended" || len(got.Metadata.Authors) != 2 || got.Metadata.Fields["publisher"] != "Example Press" || got.Metadata.Fields["year"] != "1984" || len(got.Metadata.Compatibility) != 2 || !strings.Contains(output.String(), "four-digit") {
		t.Fatalf("answers lost: %+v", got)
	}
	try(base+".wav", "yes\nOnly a title\n/done\n")
	if im := image(base + "-3.99tape"); im.Title != "Only a title" || strings.Contains(output.String(), "Publication year") {
		t.Fatal("early save failed")
	}
	try(base+"-2.99tape", "y\n")
	try(base+"-2.wav", "y\n")
	if im := image(base + "-2-2.99tape"); im.Title != "Game" || len(im.Metadata.Authors) != 2 {
		t.Fatal("interactive re-import failed")
	}
	try(base+"-2.wav", "\n")
	if im := image(base + "-2-3.99tape"); im.Title != "Tape-2" || strings.Contains(output.String(), "Add metadata?") {
		t.Fatal("Enter should skip import and manual prompts")
	}
	try(base+"-2.wav", "m\nManual\n/done\n")
	if im := image(base + "-2-4.99tape"); im.Title != "Manual" || len(im.Metadata.Authors) != 0 {
		t.Fatal("manual entry should ignore the companion")
	}
}

func TestCompanionProtection(t *testing.T) {
	base := filepath.Join(t.TempDir(), "pair")
	src := "../../../testdata/basic.99tape"
	if err := run([]string{src, base + ".wav"}); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"-txt", src, base + ".wav"}); !os.IsExist(err) {
		t.Fatal("WAV collision", err)
	}
	if _, err := os.Stat(base + ".txt"); !os.IsNotExist(err) {
		t.Fatal("stray companion")
	}
	if err := os.WriteFile(base+".txt", []byte("existing"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"-meta", "../../../testdata/metadata.txt", base + ".wav"}); err == nil {
		t.Fatal("accepted mismatched TXT")
	}
	if _, err := os.Stat(base + ".99tape"); !os.IsNotExist(err) {
		t.Fatal("saved mismatched image")
	}
	if err := run([]string{"-meta", "../../../testdata/basic.txt", base + ".wav"}); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(base + ".wav"); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"-txt", base + ".99tape", base + ".wav"}); !os.IsExist(err) {
		t.Fatal("TXT collision", err)
	}
	if err := run([]string{"-txt", base + ".99tape"}); err != nil {
		t.Fatal(err)
	}
	if b, err := os.ReadFile(base + ".txt"); err != nil || string(b) != "existing" {
		t.Fatal("replaced existing TXT")
	}
	for _, suffix := range []string{"-2.wav", "-2.txt"} {
		if _, err := os.Stat(base + suffix); err != nil {
			t.Fatal(err)
		}
	}
}
