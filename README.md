# .99tape

[Binary specification](SPEC.md) · [TXT specification](TXT.md) · [Field registry](REGISTRY.md) · [Test vectors](testdata/) · [MIT license](LICENSE)

Version 1 stores one logical TI-99 cassette file with a 64-byte base header, optional metadata and an uncompressed payload.

**[Convert WAV ↔ .99tape for free in TapeDeck 99](https://m45software.com/TapeDeck99/)**

Open **File**, choose a WAV or `.99tape` file, then select the other format beside **Download**. Conversion runs in your browser. No installation or command line is required.

## Download the converter

Download the archive for your computer from the [latest release](https://github.com/M45-Software/99tape/releases/latest) and extract it. Each archive includes the converter, documentation, license and sample tapes. The release also includes `SHA256SUMS` for verifying downloads.

| Computer | Choose | Run from the extracted folder |
| --- | --- | --- |
| Mac | `macos-arm64` for Apple silicon or `macos-amd64` for Intel | `./99tape` |
| Linux | `linux-amd64` for x86-64 or `linux-arm64` for 64-bit ARM | `./99tape` |
| Windows | `windows-amd64` for Intel or AMD, or `windows-arm64` for ARM | `.\99tape.exe` in PowerShell |

The executable runs without installing Go. In the examples below, replace `go run .` with the command for your computer.

For development builds, sign in to GitHub and open a successful [Build 99tape](https://github.com/M45-Software/99tape/actions/workflows/build.yml) run on `main`. Download the matching archive under **Artifacts**.

## Run the Go converter

Already have Go 1.24 or newer? Open a terminal in the folder containing `go.mod` and run this command.

```sh
go run .
```

Paste a file path or drag a file into the terminal and press **Enter**. Press **Enter** again to skip metadata, or type **y** to include it. The converter saves the result next to the original and prints its path. It needs only Go and its standard library.

### First time using Go?

1. [Download Go](https://go.dev/dl/) for your computer. The [official installation guide](https://go.dev/doc/install) covers all three platforms.
   - **Windows** — Run the `.msi` installer, accept the defaults and open a new PowerShell window.
   - **macOS** — Run the `.pkg` installer for Apple silicon or Intel, then reopen Terminal.
   - **Linux** — Install Go 1.24 or newer with your package manager, or follow the [Linux archive instructions](https://go.dev/doc/install) to install under `/usr/local/go` and add `/usr/local/go/bin` to your `PATH`.
2. Type `go version` in the new terminal. Look for `go1.24` or newer. If the command isn't found, check the installation guide and reopen your terminal.
3. On GitHub, choose **Code → Download ZIP** and extract it. Open the extracted folder containing `go.mod` in your terminal. On Windows you can right-click inside the folder and choose **Open in Terminal**. On macOS or Linux, type `cd ` with a trailing space, drag the folder into the terminal and press **Enter**.

### Try the included sample

Run these two commands from that folder. The first turns a tiny TI BASIC program into `hello.wav`. The second reads the WAV back and saves `hello.99tape`. Look for **Verified 1 block. Both copies matched.**

```sh
go run . testdata/basic.99tape hello.wav
go run . hello.wav
```

### Convert your own files

You can also supply the path directly. Use quotes around paths with spaces.

```sh
go run . "My recording.wav"
go run . program.99tape
```

These create `My recording.99tape` and `program.wav`. If the name is taken, the converter adds `-2`, `-3` and so on. Supply a second path to choose the output name yourself. An existing file is never overwritten.

### Add metadata or skip it

Run `go run .` or `go run . -i recording.wav`. After verifying the recording, the converter offers to add a title, authors, publication year, program type, requirements and other details.

- Press **Enter** to skip everything and keep the filename as the title.
- Type **y** to fill in details. Press **Enter** to skip any field or type **/done** to save immediately.
- If a matching TXT file exists, type **y** to import it, **m** to enter details manually or press **Enter** to skip both.

### Keep metadata with a WAV

A WAV stores whole 64-byte cassette blocks. Audio alone loses the image metadata and can add up to 63 trailing zeros. Keep the original image or save a matching [TXT companion](TXT.md) when exporting. The companion stores the metadata, original payload length and checksum. You can edit the descriptive fields in a text editor.

These commands export `sample.wav` and `sample.txt`, then restore `sample.99tape` from the pair.

```sh
go run . -txt testdata/basic.99tape sample.wav
go run . -txt sample.wav
```

Use `go run . -meta notes.txt recording.wav` for a different TXT filename. The converter rejects a mismatched length, checksum or padding. Manually written TXT files without a length and checksum keep every recovered byte and cannot verify the pairing. Direct commands without `-i` never prompt. Plain WAV imports ignore nearby text files unless you request them.

### Conversion options

The converter reads the first cassette file in a recording. The example uses TapeDeck 99's recovery and playback code. For WAV input, it verifies block checksums, filters weak or noisy signals when needed and can combine verified blocks from aligned channels. It saves a recovery summary in the image unless you import TXT metadata, which supplies the original fields. Supported WAV files have 1–8 channels, 8–192 kHz sample rates, 8/16/24/32-bit PCM or 32-bit float, up to 64 MiB and six minutes.

The title defaults to the filename without its extension. Type and runtime default to unknown. To label a known tokenized TI BASIC recording, put the options before the filenames.

```sh
go run . -title "Hello" -type 1 -runtime basic hello.wav labeled.99tape
```

WAV output defaults to 44.1 kHz, 16-bit mono, rounded square at 1.00×. Use `-wave sine` for a sine wave or `-speed 1.15` for experimental faster playback. Speed accepts 1.00–1.50 in 0.01 steps.

```sh
go run . -speed 1.15 -wave rounded program.99tape boosted.wav
```

### Inspect, extract and pack

```sh
go run . inspect testdata/metadata.99tape
go run . extract testdata/basic.99tape hello.bin
go run . pack -title Hello -type 1 -runtime basic hello.bin packed.99tape
```

Inspect verifies both checksums and prints a JSON report. Extract writes only the payload. Pack takes logical payload bytes and writes a new image.

### Build once for repeated use

Run `go build .` to create `99tape` or `99tape.exe`. Launch it with `./99tape` on macOS or Linux, or `.\99tape.exe` in PowerShell. The original `99tape convert IN.wav OUT.99tape` syntax also works. Run `go run . --help` for commands or `go test ./...` for the test suite.

For metadata-aware edits, read the complete image with [ReadImage](examples/go/tape/image.go), update its fields and call MarshalBinary. This preserves unknown records. The [metadata implementation](examples/go/tape/metadata.go) includes the record validation rules.

The MIT license covers both specifications, the registry, example code and included test vectors.
