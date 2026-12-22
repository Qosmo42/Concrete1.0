package providers

import (
	"crypto/aes"
	"crypto/cipher"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"strings"
	"testing"
)

func TestDetectAndParseProviders(t *testing.T) {
	tests := []struct {
		name     string
		input    string
		wantProv ProviderID
		wantErr  error
	}{
		{
			name:     "Google Drive view link",
			input:    "https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/view?usp=sharing",
			wantProv: ProviderGDrive,
		},
		{
			name:     "Google Drive folder rejected",
			input:    "https://drive.google.com/drive/folders/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs",
			wantProv: ProviderGDrive,
			wantErr:  ErrFolderUnsupported,
		},
		{
			name:     "MEGA modern file link",
			input:    "https://mega.nz/file/AbCdEfGh#0123456789abcdef0123456789abcdef0123456789M",
			wantProv: ProviderMega,
		},
		{
			name:     "MEGA legacy file link",
			input:    "https://mega.nz/#!AbCdEfGh!0123456789abcdef0123456789abcdef0123456789M",
			wantProv: ProviderMega,
		},
		{
			name:     "MEGA folder rejected",
			input:    "https://mega.nz/folder/AbCdEfGh#Key12345",
			wantProv: ProviderMega,
			wantErr:  ErrFolderUnsupported,
		},
		{
			name:     "Dropbox scl link",
			input:    "https://www.dropbox.com/scl/fi/xyz123/Lecture_01.zip?rlkey=secret123&dl=0",
			wantProv: ProviderDropbox,
		},
		{
			name:     "GoFile content link",
			input:    "https://gofile.io/d/xYz987",
			wantProv: ProviderGoFile,
		},
		{
			name:     "MediaFire file link",
			input:    "https://www.mediafire.com/file/abc123xyz987/Dataset_v2.tar.gz/file",
			wantProv: ProviderMediaFire,
		},
		{
			name:     "OneDrive link",
			input:    "https://1drv.ms/u/s!Ap9876543210abcdef",
			wantProv: ProviderOneDrive,
		},
		{
			name:     "Direct HTTPS archive",
			input:    "https://releases.example.org/models/weights-7b.safetensors",
			wantProv: ProviderDirect,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			parsed, err := DetectAndParse(tc.input)
			if tc.wantErr != nil {
				if !errors.Is(err, tc.wantErr) {
					t.Fatalf("expected error %v, got %v", tc.wantErr, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if parsed.Provider != tc.wantProv {
				t.Fatalf("got provider %q, want %q", parsed.Provider, tc.wantProv)
			}
		})
	}
}

func TestNormalizeDropboxURL(t *testing.T) {
	u, err := NormalizeDropboxURL("https://www.dropbox.com/scl/fi/abc123/Course.zip?rlkey=mykey&dl=0")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.Contains(u, "dl=1") || !strings.Contains(u, "rlkey=mykey") {
		t.Fatalf("expected dl=1 and preserved rlkey, got %s", u)
	}
}

func TestMegaKeyDerivationAndOffsetDecryption(t *testing.T) {
	// Construct a deterministic 32-byte raw MEGA file key
	rawKey := make([]byte, 32)
	for i := range rawKey {
		rawKey[i] = byte(i + 1)
	}
	keyB64 := base64.RawURLEncoding.EncodeToString(rawKey)

	aesKey, nonce, err := deriveMegaKeyAndNonce(keyB64)
	if err != nil {
		t.Fatalf("deriveMegaKeyAndNonce failed: %v", err)
	}
	if len(aesKey) != 16 || len(nonce) != 8 {
		t.Fatalf("unexpected key/nonce lengths: %d, %d", len(aesKey), len(nonce))
	}

	// Verify attribute decryption round-trip
	block, err := aes.NewCipher(aesKey)
	if err != nil {
		t.Fatalf("aes.NewCipher: %v", err)
	}
	attrPlain := make([]byte, 32)
	copy(attrPlain, []byte(`MEGA{"n":"Algorithms_101.mp4"}`))
	attrEnc := make([]byte, 32)
	cipher.NewCBCEncrypter(block, make([]byte, 16)).CryptBlocks(attrEnc, attrPlain)
	atB64 := base64.RawURLEncoding.EncodeToString(attrEnc)

	if gotName := decryptMegaAttributes(atB64, aesKey); gotName != "Algorithms_101.mp4" {
		t.Fatalf("expected decrypted filename Algorithms_101.mp4, got %q", gotName)
	}

	// Verify AES-128-CTR mid-stream offset resume (e.g. resuming at non-aligned byte offset 37 after HTTP 509)
	fullPlain := []byte("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_QuotaPulse_Resumable_AES_CTR_Stream_Verification!")
	fullCipher := make([]byte, len(fullPlain))
	iv0 := make([]byte, 16)
	copy(iv0[0:8], nonce)
	cipher.NewCTR(block, iv0).XORKeyStream(fullCipher, fullPlain)

	resumeOffset := int64(37)
	ivResume := make([]byte, 16)
	copy(ivResume[0:8], nonce)
	binary.BigEndian.PutUint64(ivResume[8:16], uint64(resumeOffset/16))
	resumeStream := cipher.NewCTR(block, ivResume)
	if rem := resumeOffset % 16; rem > 0 {
		dummy := make([]byte, rem)
		resumeStream.XORKeyStream(dummy, dummy)
	}

	resumedPlain := make([]byte, int64(len(fullCipher))-resumeOffset)
	resumeStream.XORKeyStream(resumedPlain, fullCipher[resumeOffset:])

	if string(resumedPlain) != string(fullPlain[resumeOffset:]) {
		t.Fatalf("resumed plaintext mismatch:\ngot:  %q\nwant: %q", string(resumedPlain), string(fullPlain[resumeOffset:]))
	}
}

func TestQuotaClassifiers(t *testing.T) {
	gdQuota := `<html><body><p class="uc-error-subcaption">Too many users have viewed or downloaded this file recently.</p></body></html>`
	if err := classifyGDriveHTML(200, gdQuota); !errors.Is(err, ErrQuotaExceeded) {
		t.Fatalf("expected Google Drive ErrQuotaExceeded, got %v", err)
	}

	dbxQuota := `<html><body><h1>This link is temporarily disabled</h1><p>The person who shared this link has hit their daily traffic limit.</p></body></html>`
	if err := classifyDropboxHTML(429, dbxQuota); !errors.Is(err, ErrQuotaExceeded) {
		t.Fatalf("expected Dropbox ErrQuotaExceeded, got %v", err)
	}

	if err := classifyMegaErrno(-17); !errors.Is(err, ErrQuotaExceeded) {
		t.Fatalf("expected MEGA -17 EOVERQUOTA to map to ErrQuotaExceeded, got %v", err)
	}
}

func TestMultiDomainCookies(t *testing.T) {
	netscape := strings.Join([]string{
		"# Netscape HTTP Cookie File",
		".google.com\tTRUE\t/\tTRUE\t1890000000\tSID\tg_sid_val",
		".dropbox.com\tTRUE\t/\tTRUE\t1890000000\tt\tdbx_token",
		".gofile.io\tTRUE\t/\tTRUE\t1890000000\taccountToken\tgf_tok",
	}, "\n")

	parsed := ParseCookies(netscape)
	if len(parsed) != 3 {
		t.Fatalf("expected 3 domain cookies, got %d", len(parsed))
	}
	if cnt := CountUniqueCookies(netscape); cnt != 3 {
		t.Fatalf("expected 3 unique cookie names, got %d", cnt)
	}
}
