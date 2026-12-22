package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

type command struct {
	Action      string `json:"action"`
	Actor       uint64 `json:"actor"`
	Target      uint64 `json:"target"`
	Body        string `json:"body"`
	PrivatePost bool   `json:"privatePost"`
}

type reply struct {
	OK      bool            `json:"ok"`
	Changed bool            `json:"changed"`
	State   json.RawMessage `json:"state"`
	Posts   json.RawMessage `json:"posts"`
	Error   string          `json:"error"`
}

type engine struct {
	process *exec.Cmd
	input   io.WriteCloser
	output  *json.Decoder
}

func startEngine(binary string) (*engine, error) {
	args := []string{"--run", "LeanSNS.lean"}
	if filepath.Base(binary) == "lean-sns-engine.exe" {
		args = nil
	}
	process := exec.Command(binary, args...)
	process.Stderr = os.Stderr
	input, err := process.StdinPipe()
	if err != nil {
		return nil, err
	}
	output, err := process.StdoutPipe()
	if err != nil {
		input.Close()
		return nil, err
	}
	if err := process.Start(); err != nil {
		input.Close()
		return nil, err
	}
	return &engine{process, input, json.NewDecoder(bufio.NewReader(output))}, nil
}

func (e *engine) call(state json.RawMessage, c command) (reply, error) {
	req := struct {
		State   json.RawMessage `json:"state"`
		Command command         `json:"command"`
	}{state, c}
	if err := json.NewEncoder(e.input).Encode(req); err != nil {
		return reply{}, err
	}
	var r reply
	if err := e.output.Decode(&r); err != nil {
		return r, err
	}
	if r.Error != "" {
		return r, fmt.Errorf("Lean: %s", r.Error)
	}
	return r, nil
}

type snapshot struct {
	State  json.RawMessage   `json:"state"`
	Tokens map[string]uint64 `json:"tokens"`
}

type server struct {
	mu                 sync.RWMutex
	engine             *engine
	data               snapshot
	path               string
	binary             string
	db                 *database
	dbPath             string
	feeds              map[uint64]cachedFeed
	postViewers        map[uint64]map[uint64]struct{}
	feedBytes          int
	listenAddr         string
	tlsAddr            string
	signer             *postSigner
	registrationBudget requestBudget
	failedAuthBudget   requestBudget
	tokenChangeBudget  requestBudget
}

func load(path string) (snapshot, error) {
	data := snapshot{json.RawMessage(`{"users":[],"follows":[],"posts":[]}`), map[string]uint64{}}
	b, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return data, nil
	}
	if err != nil {
		return data, err
	}
	err = json.Unmarshal(b, &data)
	if err != nil {
		return data, err
	}
	if data.Tokens == nil {
		return data, fmt.Errorf("missing token map")
	}
	var stored struct {
		Users []uint64 `json:"users"`
	}
	if err := json.Unmarshal(data.State, &stored); err != nil {
		return data, err
	}
	known := make(map[uint64]bool, len(stored.Users))
	for _, id := range stored.Users {
		known[id] = true
	}
	for _, id := range data.Tokens {
		if !known[id] {
			return data, fmt.Errorf("token refers to nonexistent user")
		}
	}
	return data, nil
}

func tokenHash(token string) string {
	h := sha256.Sum256([]byte(token))
	return hex.EncodeToString(h[:])
}

// bearerHash accepts only the credential format issued by newToken.
func bearerHash(r *http.Request) (string, bool) {
	values := r.Header.Values("Authorization")
	if len(values) != 1 {
		return "", false
	}
	token, found := strings.CutPrefix(values[0], "Bearer ")
	if !found || len(token) != 64 {
		return "", false
	}
	for i := 0; i < len(token); i++ {
		ch := token[i]
		if !(ch >= '0' && ch <= '9' || ch >= 'a' && ch <= 'f') {
			return "", false
		}
	}
	return tokenHash(token), true
}

// parseResourceID restricts URL identifiers to decimal IDs representable by JavaScript.
func parseResourceID(value string) (uint64, error) {
	if len(value) == 0 || len(value) > 16 {
		return 0, fmt.Errorf("invalid id")
	}
	for i := 0; i < len(value); i++ {
		if value[i] < '0' || value[i] > '9' {
			return 0, fmt.Errorf("invalid id")
		}
	}
	id, err := strconv.ParseUint(value, 10, 53)
	if err != nil || id == 0 {
		return 0, fmt.Errorf("invalid id")
	}
	return id, nil
}

func randomID() (uint64, error) {
	var b [8]byte
	if _, err := rand.Read(b[:]); err != nil {
		return 0, err
	}
	return binary.LittleEndian.Uint64(b[:]) & ((1 << 53) - 1), nil
}

func newToken() (string, error) {
	var b [32]byte
	_, err := rand.Read(b[:])
	return hex.EncodeToString(b[:]), err
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Print(err)
	}
}

func fail(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func engineBinary() string {
	if binary := os.Getenv("LEAN_BIN"); binary != "" {
		return binary
	}
	if binary, err := filepath.Abs("lean-sns-engine.exe"); err == nil {
		if _, err := os.Stat(binary); err == nil {
			return binary
		}
	}
	binary := filepath.Join("lean-4.19.0-windows", "bin", "lean.exe")
	if _, err := os.Stat(binary); err != nil {
		return "lean"
	}
	return binary
}

func (s *server) invalidateEngine() {
	s.clearFeeds()
	if s.engine != nil {
		s.engine.input.Close()
		s.engine.process.Process.Kill()
		s.engine.process.Wait()
		s.engine = nil
	}
}

func (s *server) close() {
	s.invalidateEngine()
	if s.db != nil {
		s.db.Close()
		s.db = nil
	}
	s.signer = nil
}

func (s *server) ensureEngine() error {
	if s.engine != nil {
		return nil
	}
	if s.db == nil {
		if s.dbPath == "" {
			s.dbPath = databasePath(s.path)
		}
		db, err := openDatabase(s.dbPath)
		if err != nil {
			return err
		}
		s.db = db
	}
	if s.signer == nil {
		signer, err := loadPostSigner(s.dbPath + ".mldsa.seed")
		if err != nil {
			return err
		}
		s.signer = signer
	}
	e, err := startEngine(s.binary)
	if err != nil {
		return err
	}
	s.engine = e
	if err := s.restoreDatabase(); err != nil {
		s.invalidateEngine()
		return err
	}
	return nil
}

func (s *server) restoreDatabase() error {
	initialized, err := s.db.initialized()
	if err != nil {
		return err
	}
	if !initialized {
		legacy, err := load(s.path)
		if err != nil {
			return err
		}
		r, err := s.engine.call(legacy.State, command{Action: "validate"})
		if err != nil || !r.OK {
			return fmt.Errorf("invalid legacy state: %v", err)
		}
		if err := replayJournal(s.path+".journal", s.engine, legacy.Tokens); err != nil {
			return err
		}
		current, err := s.engine.call(nil, command{Action: "snapshot"})
		if err != nil || !current.OK {
			return fmt.Errorf("migration snapshot failed: %v", err)
		}
		legacy.State = current.State
		if err := s.db.seed(legacy); err != nil {
			return err
		}
	}
	data, err := s.db.snapshot()
	if err != nil {
		return err
	}
	result, err := s.engine.call(data.State, command{Action: "validate"})
	if err != nil || !result.OK {
		return fmt.Errorf("database state rejected by Lean: %v", err)
	}
	data.State = nil
	s.data = data
	return nil
}
func (s *server) apply(w http.ResponseWriter, c command, token string) (reply, bool) {
	if err := s.ensureEngine(); err != nil {
		log.Print(err)
		fail(w, 503, "proof engine unavailable")
		return reply{}, false
	}
	if token != "" {
		if _, exists := s.data.Tokens[tokenHash(token)]; exists {
			fail(w, 409, "token collision, retry registration")
			return reply{}, false
		}
	}
	r, err := s.engine.call(nil, c)
	if err != nil {
		s.invalidateEngine()
		log.Print(err)
		fail(w, 503, "proof engine unavailable")
		return r, false
	}
	if !r.OK {
		fail(w, 409, "operation rejected")
		return r, false
	}
	if c.Action == "feed" {
		return r, true
	}
	if !r.Changed {
		return r, true
	}
	hash := ""
	if token != "" {
		hash = tokenHash(token)
	}
	if err := s.db.persist(c, hash); err != nil {
		// The DB is authoritative, including after a failed or ambiguous commit.
		s.invalidateEngine()
		log.Print(err)
		fail(w, 500, "database transaction failed")
		return r, false
	}
	if token != "" {
		s.data.Tokens[hash] = c.Actor
	}
	s.invalidateMutation(c)
	if committed, commitErr := s.engine.call(nil, command{Action: "commit"}); commitErr != nil || !committed.OK {
		log.Printf("engine commit acknowledgment failed: %v; restoring from saved state on next request", commitErr)
		s.invalidateEngine()
	}
	return r, true
}

func (s *server) register(w http.ResponseWriter, _ *http.Request) {
	if !takeBudget(w, &s.registrationBudget, registrationBurst) {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	id, err := randomID()
	if err != nil {
		fail(w, 500, "random source unavailable")
		return
	}
	token, err := newToken()
	if err != nil {
		fail(w, 500, "random source unavailable")
		return
	}
	if _, ok := s.apply(w, command{Action: "register", Actor: id}, token); ok {
		writeJSON(w, 201, map[string]any{"id": id, "token": token})
	}
}

func (s *server) authenticated(action string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		hash, ok := s.checkCredential(w, r)
		if !ok {
			return
		}
		c := command{Action: action}
		if target := r.PathValue("id"); target != "" {
			n, err := parseResourceID(target)
			if err != nil {
				fail(w, 400, "invalid id")
				return
			}
			c.Target = n
		}
		if action == "post" {
			// Parse the bounded request before acquiring the state lock. Slow clients
			// must not block unrelated authenticated readers or database commits.
			var body struct {
				Body        string `json:"body"`
				PrivatePost bool   `json:"privatePost"`
			}
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384))
			decoder.DisallowUnknownFields()
			if err := decoder.Decode(&body); err != nil || strings.TrimSpace(body.Body) == "" || len(body.Body) > 4096 {
				fail(w, 400, "body must contain 1–4096 bytes")
				return
			}
			var trailing any
			if decoder.Decode(&trailing) != io.EOF {
				fail(w, 400, "expected a single JSON object")
				return
			}
			n, err := randomID()
			if err != nil {
				fail(w, 500, "random source unavailable")
				return
			}
			c.Target, c.Body, c.PrivatePost = n, body.Body, body.PrivatePost
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		if err := s.ensureEngine(); err != nil {
			log.Print(err)
			fail(w, 503, "proof engine unavailable")
			return
		}
		id, exists := s.data.Tokens[hash]
		if !exists {
			s.rejectAuth(w)
			return
		}
		c.Actor = id
		_, ok = s.apply(w, c, "")
		if !ok {
			return
		}
		switch action {
		case "post":
			writeJSON(w, 201, map[string]uint64{"id": c.Target})
		default:
			writeJSON(w, 200, map[string]bool{"ok": true})
		}
	}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	s.webRoutes(mux)
	mux.HandleFunc("POST /users", s.register)
	mux.HandleFunc("PUT /follows/{id}", s.authenticated("follow"))
	mux.HandleFunc("DELETE /follows/{id}", s.authenticated("unfollow"))
	mux.HandleFunc("POST /posts", s.authenticated("post"))
	mux.HandleFunc("DELETE /posts/{id}", s.authenticated("delete"))
	mux.HandleFunc("PUT /posts/{id}/likes", s.authenticated("like"))
	mux.HandleFunc("DELETE /posts/{id}/likes", s.authenticated("unlike"))
	mux.HandleFunc("GET /feed", s.feed)
	mux.HandleFunc("POST /me/token", s.issueToken)
	mux.HandleFunc("DELETE /me/tokens/others", s.revokeOtherTokens)
	mux.HandleFunc("GET /crypto", s.cryptoInfo)
	mux.HandleFunc("GET /posts/{id}/signature", s.postSignature)
	return s.protectRequests(mux)
}

func main() {
	path := os.Getenv("SNS_DATA")
	if path == "" {
		path = "data.json"
	}
	port := os.Getenv("SNS_PORT")
	if port == "" {
		port = "8080"
	}
	if _, err := strconv.ParseUint(port, 10, 16); err != nil {
		log.Fatal("invalid SNS_PORT")
	}
	listener, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", port))
	if err != nil {
		log.Fatal(err)
	}
	defer listener.Close()
	tlsPort := os.Getenv("SNS_TLS_PORT")
	if tlsPort == "" {
		tlsPort = "8443"
	}
	if _, err := strconv.ParseUint(tlsPort, 10, 16); err != nil {
		log.Fatal("invalid SNS_TLS_PORT")
	}
	tlsListener, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", tlsPort))
	if err != nil {
		log.Fatal(err)
	}
	defer tlsListener.Close()
	s := &server{path: path, dbPath: os.Getenv("SNS_DB"), binary: engineBinary(), listenAddr: listener.Addr().String(), tlsAddr: tlsListener.Addr().String()}
	if err := s.ensureEngine(); err != nil {
		log.Fatal(err)
	}
	defer s.close()
	tlsConfig, err := localTLSConfig(s.dbPath)
	if err != nil {
		log.Fatal(err)
	}
	handler := s.routes()
	httpServer := &http.Server{
		Addr: listener.Addr().String(), Handler: handler,
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second,
		WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
		MaxHeaderBytes: 32 << 10,
	}
	httpsServer := &http.Server{Addr: tlsListener.Addr().String(), Handler: handler, TLSConfig: tlsConfig,
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32 << 10}
	errors := make(chan error, 2)
	go func() { errors <- httpServer.Serve(listener) }()
	go func() { errors <- httpsServer.ServeTLS(tlsListener, "", "") }()
	log.Printf("SNS listening on http://%s", listener.Addr())
	log.Printf("SNS hybrid TLS listening on https://%s", tlsListener.Addr())
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	select {
	case err := <-errors:
		if err != http.ErrServerClosed {
			log.Print(err)
		}
	case <-ctx.Done():
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := httpServer.Shutdown(shutdown); err != nil {
		log.Print(err)
	}
	if err := httpsServer.Shutdown(shutdown); err != nil {
		log.Print(err)
	}
}
