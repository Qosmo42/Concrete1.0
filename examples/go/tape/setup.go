// Package tape reads and writes .99tape v1 images.
package tape

// Requirements holds the runtime and any hints without detailed records.
// Read Image.Metadata.Compatibility for per-device observations.
type Requirements struct {
	Runtime string
	Uses    []string
}
