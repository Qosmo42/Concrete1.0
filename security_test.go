package main

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// This regression guard covers SQL call sites in the application's Go source.
// Every statement must be a compile-time string; request data belongs in bound arguments.
func TestSQLStatementsAreStatic(t *testing.T) {
	fset := token.NewFileSet()
	files, err := filepath.Glob("*.go")
	if err != nil {
		t.Fatal(err)
	}
	checked := 0
	for _, path := range files {
		if strings.HasSuffix(path, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		ast.Inspect(file, func(n ast.Node) bool {
			call, ok := n.(*ast.CallExpr)
			if !ok {
				return true
			}
			method, ok := call.Fun.(*ast.SelectorExpr)
			if !ok {
				return true
			}
			index := 0
			switch method.Sel.Name {
			case "Exec", "Query", "QueryRow", "Prepare":
			case "ExecContext", "QueryContext", "QueryRowContext", "PrepareContext":
				index = 1
			default:
				return true
			}
			// net/url.Query takes no arguments; it is unrelated to SQL.
			if method.Sel.Name == "Query" && len(call.Args) == 0 {
				return true
			}
			checked++
			if len(call.Args) <= index || !isStaticSQL(call.Args[index]) {
				t.Errorf("%s: SQL statement must be a string constant; bind input values separately", fset.Position(call.Pos()))
			}
			return true
		})
	}
	if checked == 0 {
		t.Fatal("no SQL calls checked")
	}
	t.Logf("checked %d SQL call sites", checked)
}

func isStaticSQL(expr ast.Expr) bool {
	switch value := expr.(type) {
	case *ast.BasicLit:
		return value.Kind == token.STRING
	case *ast.ParenExpr:
		return isStaticSQL(value.X)
	case *ast.BinaryExpr:
		return value.Op == token.ADD && isStaticSQL(value.X) && isStaticSQL(value.Y)
	case *ast.Ident:
		if value.Obj == nil || value.Obj.Kind != ast.Con {
			return false
		}
		spec, ok := value.Obj.Decl.(*ast.ValueSpec)
		if !ok {
			return false
		}
		for i, name := range spec.Names {
			if name.Name == value.Name && i < len(spec.Values) {
				return isStaticSQL(spec.Values[i])
			}
		}
	}
	return false
}

func TestSQLInjectionResistance(t *testing.T) {
	path := filepath.Join(t.TempDir(), "data.json")
	s := &server{path: path, binary: engineBinary()}
	defer s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	handler := s.routes()

	request := func(method, path, token string, value any, expected int) *httptest.ResponseRecorder {
		t.Helper()
		var body []byte
		if value != nil {
			var err error
			body, err = json.Marshal(value)
			if err != nil {
				t.Fatal(err)
			}
		}
		r := httptest.NewRequest(method, path, strings.NewReader(string(body)))
		r.Host = "127.0.0.1:8080"
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != expected {
			t.Fatalf("%s %s: got %d want %d: %s", method, path, w.Code, expected, w.Body.String())
		}
		return w
	}
	type account struct {
		ID    uint64
		Token string
	}
	register := func() account {
		var a account
		res := request("POST", "/users", "", nil, 201)
		if res.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("credential response is cacheable")
		}
		if err := json.Unmarshal(res.Body.Bytes(), &a); err != nil {
			t.Fatal(err)
		}
		return a
	}
	alice, bob := register(), register()
	post := func(body string, private bool) uint64 {
		var p struct{ ID uint64 }
		res := request("POST", "/posts", alice.Token, map[string]any{"body": body, "privatePost": private}, 201)
		if err := json.Unmarshal(res.Body.Bytes(), &p); err != nil {
			t.Fatal(err)
		}
		return p.ID
	}
	original := post("원본 게시물", false)
	private := post("비공개 데이터", true)
	// SQL-like values must remain ordinary text in both the relational store and Lean state.
	texts := []string{
		"O'Reilly — 따옴표와 세미콜론; 일반 텍스트",
		"'; SELECT 'probe'; --",
		"x'); DELETE FROM posts; --",
		"' UNION SELECT 'probe' --",
	}
	for _, text := range texts {
		id := post(text, false)
		var saved string
		if err := s.db.conn.QueryRow("SELECT body FROM posts WHERE id=?", id).Scan(&saved); err != nil {
			t.Fatal(err)
		}
		if saved != text {
			t.Fatalf("text altered by persistence: %q", saved)
		}
	}
	request("GET", "/me", "' OR '1'='1", nil, 401)
	request("GET", "/feed", "' OR '1'='1", nil, 401)
	request("POST", "/posts", "' OR '1'='1", map[string]any{"body": "unauthenticated"}, 401)
	request("PUT", "/follows/"+url.PathEscape(fmt.Sprintf("%d OR 1=1", alice.ID)), bob.Token, nil, 400)
	request("DELETE", "/posts/"+url.PathEscape(fmt.Sprintf("%d; DELETE FROM posts", original)), alice.Token, nil, 400)
	request("PUT", "/posts/"+url.PathEscape("1' OR '1'='1")+"/likes", bob.Token, nil, 400)
	request("POST", "/posts", alice.Token, map[string]any{"body": "invalid", "author": bob.ID}, 400)
	request("POST", "/posts", alice.Token, map[string]any{"body": "invalid", "privatePost": "' OR 1=1"}, 400)

	request("PUT", fmt.Sprintf("/follows/%d", alice.ID), bob.Token, nil, 200)
	request("DELETE", fmt.Sprintf("/posts/%d", original), bob.Token, nil, 409)
	request("PUT", fmt.Sprintf("/posts/%d/likes", private), bob.Token, nil, 409)
	var feed []dbPost
	res := request("GET", "/feed", bob.Token, nil, 200)
	if err := json.Unmarshal(res.Body.Bytes(), &feed); err != nil {
		t.Fatal(err)
	}
	if len(feed) != 1+len(texts) {
		t.Fatalf("unexpected feed size: %d", len(feed))
	}
	found := map[string]bool{}
	for _, p := range feed {
		if p.PrivatePost || p.ID == private {
			t.Fatal("private post exposed")
		}
		found[p.Body] = true
	}
	if !found["원본 게시물"] {
		t.Fatal("original post removed")
	}
	for _, text := range texts {
		if !found[text] {
			t.Fatalf("missing literal text: %q", text)
		}
	}
	assertDBMatchesLean(t, s)
	var integrity string
	if err := s.db.conn.QueryRow("PRAGMA integrity_check").Scan(&integrity); err != nil || integrity != "ok" {
		t.Fatalf("database integrity: %s %v", integrity, err)
	}
	rows, err := s.db.conn.Query("PRAGMA foreign_key_check")
	if err != nil {
		t.Fatal(err)
	}
	if rows.Next() {
		t.Error("foreign key violation")
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	rows.Close()
	s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	assertDBMatchesLean(t, s)
	if _, err := os.Stat(databasePath(path)); err != nil {
		t.Fatal(err)
	}
}

func TestLocalRequestBoundary(t *testing.T) {
	s := &server{listenAddr: "127.0.0.1:7777"}
	handler := s.protectRequests(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	cases := []struct {
		name, host, method, path, origin, site string
		status                                 int
	}{
		{"local", "127.0.0.1:7777", "POST", "/users", "http://127.0.0.1:7777", "same-origin", 204},
		{"localhost", "localhost:7777", "GET", "/feed", "", "same-origin", 204},
		{"navigation", "127.0.0.1:7777", "GET", "/", "", "cross-site", 204},
		{"wrong host", "example.test:7777", "GET", "/", "", "", 403},
		{"wrong port", "127.0.0.1:8080", "GET", "/", "", "", 403},
		{"foreign origin", "127.0.0.1:7777", "POST", "/users", "https://example.test", "", 403},
		{"null origin", "127.0.0.1:7777", "POST", "/users", "null", "", 403},
		{"different port", "127.0.0.1:7777", "POST", "/users", "", "same-site", 403},
		{"foreign feed", "127.0.0.1:7777", "GET", "/feed", "", "cross-site", 403},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			r := httptest.NewRequest(c.method, c.path, nil)
			r.Host = c.host
			if c.origin != "" {
				r.Header.Set("Origin", c.origin)
			}
			if c.site != "" {
				r.Header.Set("Sec-Fetch-Site", c.site)
			}
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, r)
			if w.Code != c.status {
				t.Fatalf("got %d want %d", w.Code, c.status)
			}
			if w.Header().Get("X-Frame-Options") != "DENY" || w.Header().Get("Cross-Origin-Resource-Policy") != "same-origin" {
				t.Fatal("security headers missing")
			}
		})
	}
}

func TestRequestBudget(t *testing.T) {
	var budget requestBudget
	now := time.Now()
	for i := 0; i < registrationBurst; i++ {
		if ok, _ := budget.take(now, registrationBurst, budgetWindow); !ok {
			t.Fatal("premature limit")
		}
	}
	if ok, retry := budget.take(now, registrationBurst, budgetWindow); ok || retry != 60 {
		t.Fatalf("limit not enforced: %v %d", ok, retry)
	}
	if ok, _ := budget.take(now.Add(budgetWindow), registrationBurst, budgetWindow); !ok {
		t.Fatal("budget did not replenish")
	}
}

func TestTokenLifecycle(t *testing.T) {
	s := &server{path: filepath.Join(t.TempDir(), "data.json"), binary: engineBinary()}
	defer s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	h := s.routes()
	request := func(method, path, credential string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, nil)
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
	type credential struct {
		ID    uint64
		Token string
	}
	read := func(w *httptest.ResponseRecorder) credential {
		var c credential
		if err := json.Unmarshal(w.Body.Bytes(), &c); err != nil {
			t.Fatal(err)
		}
		return c
	}
	a := read(request("POST", "/users", "", 201))
	b := read(request("POST", "/users", "", 201))
	request("GET", "/feed", a.Token, 200)
	before, err := s.db.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	newToken := read(request("POST", "/me/token", a.Token, 201))
	if newToken.ID != a.ID || newToken.Token == a.Token {
		t.Fatal("incorrect replacement credential")
	}
	request("GET", "/me", newToken.Token, 200)
	request("GET", "/me", a.Token, 200)
	request("DELETE", "/me/tokens/others", newToken.Token, 200)
	request("GET", "/feed", a.Token, 401)
	request("GET", "/me", a.Token, 401)
	request("POST", "/me/token", a.Token, 401)
	request("GET", "/feed", newToken.Token, 200)
	request("GET", "/me", b.Token, 200)
	after, err := s.db.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	if string(before.State) != string(after.State) {
		t.Fatal("credential management changed social state")
	}
	if _, exists := after.Tokens[tokenHash(a.Token)]; exists {
		t.Fatal("revoked token persisted")
	}
	if after.Tokens[tokenHash(newToken.Token)] != a.ID || after.Tokens[tokenHash(b.Token)] != b.ID {
		t.Fatal("active credential missing")
	}
	assertDBMatchesLean(t, s)
	s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	request("GET", "/feed", a.Token, 401)
	request("GET", "/me", newToken.Token, 200)
	for i := 0; i < failedAuthBurst; i++ {
		s.failedAuthBudget.take(time.Now(), failedAuthBurst, budgetWindow)
	}
	w := request("GET", "/feed", "malformed", 429)
	if w.Header().Get("Retry-After") == "" {
		t.Fatal("missing rate limit retry information")
	}
	request("GET", "/me", newToken.Token, 200)
	for i := 0; i < registrationBurst; i++ {
		s.registrationBudget.take(time.Now(), registrationBurst, budgetWindow)
	}
	request("POST", "/users", "", 429)
}
