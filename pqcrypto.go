package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"encoding/pem"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/cloudflare/circl/sign/mldsa/mldsa65"
)

const signatureAlgorithm = "ML-DSA-65"
const signatureContext = "gyeol-post-v1"

// loadOrCreateKey never silently replaces a persistent key.
func loadOrCreateKey(path string, generate func() ([]byte, error)) ([]byte, error) {
	data, err := os.ReadFile(path)
	if err == nil {
		return data, nil
	}
	if !os.IsNotExist(err) {
		return nil, err
	}
	data, err = generate()
	if err != nil {
		return nil, err
	}
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if os.IsExist(err) {
		return os.ReadFile(path)
	}
	if err != nil {
		return nil, err
	}
	n, err := file.Write(data)
	if err == nil && n != len(data) {
		err = fmt.Errorf("short key write")
	}
	if err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		os.Remove(path)
		return nil, err
	}
	return data, nil
}

type postSigner struct {
	private *mldsa65.PrivateKey
	public  []byte
	keyID   string
}

func loadPostSigner(path string) (*postSigner, error) {
	raw, err := loadOrCreateKey(path, func() ([]byte, error) {
		b := make([]byte, mldsa65.SeedSize)
		_, err := rand.Read(b)
		return b, err
	})
	if err != nil {
		return nil, err
	}
	if len(raw) != mldsa65.SeedSize {
		return nil, fmt.Errorf("invalid ML-DSA seed length")
	}
	var seed [mldsa65.SeedSize]byte
	copy(seed[:], raw)
	clear(raw)
	pk, sk := mldsa65.NewKeyFromSeed(&seed)
	clear(seed[:])
	public, err := pk.MarshalBinary()
	if err != nil {
		return nil, err
	}
	id := sha256.Sum256(public)
	return &postSigner{private: sk, public: public, keyID: hex.EncodeToString(id[:])}, nil
}

// Canonical signing bytes exclude the mutable like count and include the immutable
// post identity, author, visibility and UTF-8 body in an unambiguous encoding.
func postSigningBytes(p dbPost) []byte {
	return []byte(signatureContext + "\n" + strconv.FormatUint(p.ID, 10) + "\n" +
		strconv.FormatUint(p.Author, 10) + "\n" + strconv.FormatBool(p.PrivatePost) + "\n" +
		base64.StdEncoding.EncodeToString([]byte(p.Body)))
}

func (p *postSigner) sign(post dbPost) ([]byte, error) {
	sig := make([]byte, mldsa65.SignatureSize)
	err := mldsa65.SignTo(p.private, postSigningBytes(post), []byte(signatureContext), true, sig)
	return sig, err
}

func localTLSConfig(path string) (*tls.Config, error) {
	bundle, err := loadOrCreateKey(path+".tls.pem", func() ([]byte, error) {
		key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			return nil, err
		}
		serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
		if err != nil {
			return nil, err
		}
		now := time.Now()
		template := &x509.Certificate{SerialNumber: serial, Subject: pkix.Name{CommonName: "Gyeol local HTTPS"},
			NotBefore: now.Add(-time.Minute), NotAfter: now.AddDate(1, 0, 0), BasicConstraintsValid: true,
			KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
			DNSNames: []string{"localhost"}, IPAddresses: []net.IP{net.ParseIP("127.0.0.1")}}
		der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
		if err != nil {
			return nil, err
		}
		private, err := x509.MarshalPKCS8PrivateKey(key)
		if err != nil {
			return nil, err
		}
		return append(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: private})...), nil
	})
	if err != nil {
		return nil, err
	}
	cert, err := tls.X509KeyPair(bundle, bundle)
	clear(bundle)
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(path+".tls.crt", pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: cert.Certificate[0]}), 0644); err != nil {
		return nil, err
	}
	return &tls.Config{MinVersion: tls.VersionTLS13, MaxVersion: tls.VersionTLS13,
		CurvePreferences: []tls.CurveID{tls.X25519MLKEM768}, Certificates: []tls.Certificate{cert},
		SessionTicketsDisabled: true}, nil
}

type cryptoInfo struct {
	Algorithm   string `json:"algorithm"`
	KeyID       string `json:"keyId"`
	PublicKey   []byte `json:"publicKey"`
	HTTPSURL    string `json:"httpsUrl"`
	TLS         bool   `json:"tls"`
	Hybrid      bool   `json:"hybrid"`
	KeyExchange string `json:"keyExchange"`
}

func (s *server) cryptoInfo(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	signer := s.signer
	s.mu.RUnlock()
	if signer == nil {
		fail(w, 503, "signing key unavailable")
		return
	}
	meta := cryptoInfo{Algorithm: signatureAlgorithm, KeyID: signer.keyID, PublicKey: signer.public, KeyExchange: "none"}
	if s.tlsAddr != "" {
		meta.HTTPSURL = "https://" + s.tlsAddr
	}
	if r.TLS != nil {
		meta.TLS = true
		meta.Hybrid = r.TLS.Version == tls.VersionTLS13 && r.TLS.CurveID == tls.X25519MLKEM768
		meta.KeyExchange = r.TLS.CurveID.String()
	}
	writeJSON(w, 200, meta)
}

func (s *server) postSignature(w http.ResponseWriter, r *http.Request) {
	hash, ok := s.checkCredential(w, r)
	if !ok {
		return
	}
	id, err := parseResourceID(r.PathValue("id"))
	if err != nil {
		fail(w, 400, "invalid id")
		return
	}
	s.mu.Lock()
	if err := s.ensureEngine(); err != nil {
		s.mu.Unlock()
		log.Print(err)
		fail(w, 503, "proof engine unavailable")
		return
	}
	viewer, exists := s.data.Tokens[hash]
	if !exists {
		s.mu.Unlock()
		s.rejectAuth(w)
		return
	}
	post, found, err := s.db.postForViewer(viewer, id)
	signer := s.signer
	s.mu.Unlock()
	if err != nil {
		log.Print(err)
		fail(w, 500, "failed to read post")
		return
	}
	if !found {
		fail(w, 404, "post unavailable")
		return
	}
	sig, err := signer.sign(post)
	if err != nil {
		log.Print(err)
		fail(w, 500, "signature failed")
		return
	}
	writeJSON(w, 200, struct {
		Algorithm string `json:"algorithm"`
		KeyID     string `json:"keyId"`
		Signature []byte `json:"signature"`
	}{signatureAlgorithm, signer.keyID, sig})
}
