package main

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
)

func TestVerifiedAPI(t *testing.T) {
	path := filepath.Join(t.TempDir(), "data.json")
	s := &server{path: path, binary: engineBinary()}
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.close)
	handler := s.routes()
	request := func(method, url, token, body string, expected int) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, url, strings.NewReader(body))
		r.Host = "127.0.0.1:8080"
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != expected {
			t.Errorf("%s %s: got %d want %d: %s", method, url, w.Code, expected, w.Body.String())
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
	alice, bob, carol := register(), register(), register()
	request("GET", "/feed", "", "", 401)
	request("PUT", fmt.Sprintf("/follows/%d", bob.ID), bob.Token, "", 409)
	request("PUT", fmt.Sprintf("/follows/%d", alice.ID), bob.Token, "", 200)
	request("PUT", fmt.Sprintf("/follows/%d", alice.ID), bob.Token, "", 200)
	post := func(body string) uint64 {
		var p struct{ ID uint64 }
		if err := json.Unmarshal(request("POST", "/posts", alice.Token, body, 201).Body.Bytes(), &p); err != nil {
			t.Fatal(err)
		}
		return p.ID
	}
	public := post(`{"body":"public"}`)
	private := post(`{"body":"private","privatePost":true}`)
	// Cache is per authenticated viewer and repeated no-op commands preserve it.
	bobFeed := request("GET", "/feed", bob.Token, "", 200).Body.String()
	aliceFeed := request("GET", "/feed", alice.Token, "", 200).Body.String()
	request("GET", "/feed", carol.Token, "", 200)
	if strings.Contains(bobFeed, `"body":"private"`) || !strings.Contains(aliceFeed, `"body":"private"`) {
		t.Fatal("feed cache crossed viewer identities")
	}
	if _, err := s.db.conn.Exec(`CREATE TRIGGER test_duplicate_follow BEFORE INSERT ON follows BEGIN SELECT RAISE(ABORT,'no-op reached DB'); END;`); err != nil {
		t.Fatal(err)
	}
	request("PUT", fmt.Sprintf("/follows/%d", alice.ID), bob.Token, "", 200)
	if len(s.feeds) != 3 {
		t.Fatal("no-op changed the cache")
	}
	if _, err := s.db.conn.Exec("DROP TRIGGER test_duplicate_follow"); err != nil {
		t.Fatal(err)
	}
	request("PUT", fmt.Sprintf("/posts/%d/likes", private), bob.Token, "", 409)
	request("DELETE", fmt.Sprintf("/posts/%d", public), bob.Token, "", 409)
	var wg sync.WaitGroup
	for i := 0; i < 12; i++ {
		wg.Add(2)
		go func() { defer wg.Done(); request("PUT", fmt.Sprintf("/posts/%d/likes", public), bob.Token, "", 200) }()
		go func() {
			defer wg.Done()
			response := request("GET", "/feed", bob.Token, "", 200)
			if strings.Contains(response.Body.String(), `"body":"private"`) {
				t.Error("concurrent feed exposed private post")
			}
		}()
	}
	wg.Wait()
	if _, ok := s.feeds[carol.ID]; !ok {
		t.Fatal("unrelated viewer lost cache after a like")
	}
	var feed []struct {
		ID    uint64
		Likes []uint64
	}
	if err := json.Unmarshal(request("GET", "/feed", bob.Token, "", 200).Body.Bytes(), &feed); err != nil {
		t.Fatal(err)
	}
	if len(feed) != 1 || feed[0].ID != public || len(feed[0].Likes) != 1 || feed[0].Likes[0] != bob.ID {
		t.Fatalf("unexpected feed: %+v", feed)
	}
	if _, err := s.db.conn.Exec(`CREATE TRIGGER test_duplicate_like BEFORE INSERT ON likes BEGIN SELECT RAISE(ABORT,'no-op reached DB'); END;`); err != nil {
		t.Fatal(err)
	}
	request("PUT", fmt.Sprintf("/posts/%d/likes", public), bob.Token, "", 200)
	if _, err := s.db.conn.Exec("DROP TRIGGER test_duplicate_like"); err != nil {
		t.Fatal(err)
	}
	assertDBMatchesLean(t, s)
	request("DELETE", fmt.Sprintf("/posts/%d/likes", public), bob.Token, "", 200)
	request("DELETE", fmt.Sprintf("/follows/%d", alice.ID), bob.Token, "", 200)
	request("PUT", fmt.Sprintf("/follows/%d", alice.ID), bob.Token, "", 200)
	request("PUT", fmt.Sprintf("/posts/%d/likes", public), bob.Token, "", 200)
	assertDBMatchesLean(t, s)
	request("DELETE", fmt.Sprintf("/posts/%d", public), alice.Token, "", 200)
	wantEmpty := request("GET", "/feed", bob.Token, "", 200)
	if strings.TrimSpace(wantEmpty.Body.String()) != "[]" {
		t.Fatal(wantEmpty.Body.String())
	}
	// A private post invalidates only its author, while a public post invalidates followers.
	request("GET", "/feed", alice.Token, "", 200)
	private2 := post(`{"body":"private two","privatePost":true}`)
	if _, ok := s.feeds[bob.ID]; !ok {
		t.Fatal("private post invalidated a foreign viewer")
	}
	request("DELETE", fmt.Sprintf("/posts/%d", private2), alice.Token, "", 200)
	public2 := post(`{"body":"public two"}`)
	if _, ok := s.feeds[bob.ID]; ok {
		t.Fatal("new public post left stale follower cache")
	}
	if _, ok := s.feeds[carol.ID]; !ok {
		t.Fatal("unfollowed viewer lost cache after public post")
	}
	request("DELETE", fmt.Sprintf("/posts/%d", public2), alice.Token, "", 200)
	// SQLite must independently enforce the relational constraints.
	for _, q := range []struct {
		sql  string
		args []any
	}{
		{"INSERT INTO follows(follower,followed) VALUES(?,?)", []any{bob.ID, bob.ID}},
		{"INSERT INTO posts(id,author,body,private) VALUES(?,?,?,?)", []any{1, 0, "orphan", false}},
		{"INSERT INTO likes(post_id,user_id) VALUES(?,?)", []any{private, bob.ID}},
		{"INSERT INTO users(id) VALUES(?)", []any{alice.ID}},
	} {
		if _, err := s.db.conn.Exec(q.sql, q.args...); err == nil {
			t.Fatalf("constraint accepted %s", q.sql)
		}
	}
	// A failed transaction must leave the Lean candidate uncommitted.
	if _, err := s.db.conn.Exec(`CREATE TRIGGER test_fail BEFORE INSERT ON likes BEGIN SELECT RAISE(ABORT,'test'); END;`); err != nil {
		t.Fatal(err)
	}
	request("PUT", fmt.Sprintf("/posts/%d/likes", private), alice.Token, "", 500)
	if _, err := s.db.conn.Exec("DROP TRIGGER test_fail"); err != nil {
		t.Fatal(err)
	}
	var own []struct {
		ID    uint64
		Likes []uint64
	}
	if err := json.Unmarshal(request("GET", "/feed", alice.Token, "", 200).Body.Bytes(), &own); err != nil {
		t.Fatal(err)
	}
	if len(own) != 1 || own[0].ID != private || len(own[0].Likes) != 0 {
		t.Fatalf("failed append changed state: %+v", own)
	}
	// Compare the relational projection to the exact live Lean state.
	assertDBMatchesLean(t, s)
	// A process restart restores the database, including auth tokens.
	s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	if s.data.Tokens[tokenHash(alice.Token)] != alice.ID {
		t.Fatal("token persistence failed")
	}
	if got := request("GET", "/feed", bob.Token, "", 200).Body.String(); strings.TrimSpace(got) != "[]" {
		t.Fatalf("replayed feed differs: %s", got)
	}
	if err := json.Unmarshal(request("GET", "/feed", alice.Token, "", 200).Body.Bytes(), &own); err != nil {
		t.Fatal(err)
	}
	if len(own) != 1 || own[0].ID != private || len(own[0].Likes) != 0 {
		t.Fatalf("replayed private feed differs: %+v", own)
	}
}

func assertDBMatchesLean(t *testing.T, s *server) {
	t.Helper()
	disk, err := s.db.snapshot()
	if err != nil {
		t.Fatal(err)
	}
	live, err := s.engine.call(nil, command{Action: "snapshot"})
	if err != nil || !live.OK {
		t.Fatalf("snapshot: %v", err)
	}
	var a, b dbState
	if err := json.Unmarshal(disk.State, &a); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(live.State, &b); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(a, b) {
		t.Fatalf("DB and Lean diverged: %+v != %+v", a, b)
	}
}

func TestLegacyMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "data.json")
	old := snapshot{State: json.RawMessage(`{"users":[1],"follows":[],"posts":[]}`), Tokens: map[string]uint64{tokenHash("old"): 1}}
	contents, err := json.Marshal(old)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, contents, 0600); err != nil {
		t.Fatal(err)
	}
	event, err := json.Marshal(journalEvent{Command: command{Action: "register", Actor: 2}, TokenHash: tokenHash("new")})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path+".journal", append(event, '\n'), 0600); err != nil {
		t.Fatal(err)
	}
	s := &server{path: path, binary: engineBinary()}
	defer s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	if s.data.Tokens[tokenHash("old")] != 1 || s.data.Tokens[tokenHash("new")] != 2 {
		t.Fatal("migration lost users")
	}
	assertDBMatchesLean(t, s)
	s.close()
	if err := s.ensureEngine(); err != nil {
		t.Fatal(err)
	}
	assertDBMatchesLean(t, s)
}
