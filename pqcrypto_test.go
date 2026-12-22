package main

import (
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/cloudflare/circl/sign/mldsa/mldsa65"
)

func TestHybridTLS(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test")
	config, err := localTLSConfig(path)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.TLS == nil || r.TLS.Version != tls.VersionTLS13 || r.TLS.CurveID != tls.X25519MLKEM768 {
			t.Error("unexpected negotiated TLS")
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	server.TLS = config
	server.StartTLS()
	defer server.Close()
	cert, err := os.ReadFile(path + ".tls.crt")
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(cert) {
		t.Fatal("invalid trust anchor")
	}
	transport := &http.Transport{TLSClientConfig: &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS13, CurvePreferences: []tls.CurveID{tls.X25519MLKEM768}}}
	defer transport.CloseIdleConnections()
	res, err := (&http.Client{Transport: transport}).Get(server.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 204 || res.TLS.CurveID != tls.X25519MLKEM768 {
		t.Fatal("hybrid TLS not negotiated")
	}
	classical := &http.Transport{TLSClientConfig: &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS13, CurvePreferences: []tls.CurveID{tls.X25519}}}
	defer classical.CloseIdleConnections()
	if response, err := (&http.Client{Transport: classical}).Get(server.URL); err == nil {
		response.Body.Close()
		t.Fatal("classical key exchange was unexpectedly accepted")
	}
	t.Log("TLS 1.3 X25519MLKEM768 negotiated and classical-only peer rejected")
}

func TestPostSignature(t *testing.T) {
	s := &server{path: filepath.Join(t.TempDir(), "data.json"), binary: engineBinary()}
	defer s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	h := s.routes()
	request := func(method, path, credential, body string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Host = "127.0.0.1:8080"
		if credential != "" {
			r.Header.Set("Authorization", "Bearer "+credential)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s got %d want %d: %s", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	type account struct {
		ID    uint64
		Token string
	}
	register := func() account {
		var a account
		if err := json.Unmarshal(request("POST", "/users", "", "", 201).Body.Bytes(), &a); err != nil {
			t.Fatal(err)
		}
		return a
	}
	a, b := register(), register()
	var p struct{ ID uint64 }
	if err := json.Unmarshal(request("POST", "/posts", a.Token, `{"body":"양자내성 서명 테스트","privatePost":true}`, 201).Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/posts/%d/signature", p.ID)
	request("GET", path, b.Token, "", 404)
	var meta cryptoInfo
	if err := json.Unmarshal(request("GET", "/crypto", "", "", 200).Body.Bytes(), &meta); err != nil {
		t.Fatal(err)
	}
	var receipt struct {
		Algorithm string
		KeyID     string
		Signature []byte
	}
	if err := json.Unmarshal(request("GET", path, a.Token, "", 200).Body.Bytes(), &receipt); err != nil {
		t.Fatal(err)
	}
	var pk mldsa65.PublicKey
	if err := pk.UnmarshalBinary(meta.PublicKey); err != nil {
		t.Fatal(err)
	}
	post := dbPost{ID: p.ID, Author: a.ID, Body: "양자내성 서명 테스트", PrivatePost: true}
	if receipt.Algorithm != signatureAlgorithm || receipt.KeyID != meta.KeyID || !mldsa65.Verify(&pk, postSigningBytes(post), []byte(signatureContext), receipt.Signature) {
		t.Fatal("valid signature rejected")
	}
	post.Body = "altered"
	if mldsa65.Verify(&pk, postSigningBytes(post), []byte(signatureContext), receipt.Signature) {
		t.Fatal("tampered post verified")
	}
	keyID := meta.KeyID
	s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	if s.signer.keyID != keyID {
		t.Fatal("signing identity did not persist")
	}
	request("GET", path, a.Token, "", 200)
}
