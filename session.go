package main

import (
	"log"
	"net/http"
)

// issueToken creates a new random credential without invalidating the current one.
// The client saves it first, then uses it to revoke the previous credentials.
func (s *server) issueToken(w http.ResponseWriter, r *http.Request) {
	hash, ok := s.checkCredential(w, r)
	if !ok {
		return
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
	if !takeBudget(w, &s.tokenChangeBudget, tokenChangeBurst) {
		return
	}
	token, err := newToken()
	if err != nil {
		fail(w, 500, "random source unavailable")
		return
	}
	newHash := tokenHash(token)
	if _, exists := s.data.Tokens[newHash]; exists {
		fail(w, 409, "token collision")
		return
	}
	issued, err := s.db.issueToken(id, newHash)
	if err != nil {
		s.invalidateEngine()
		log.Print(err)
		fail(w, 500, "token transaction failed")
		return
	}
	if !issued {
		fail(w, 409, "too many active tokens")
		return
	}
	s.data.Tokens[newHash] = id
	writeJSON(w, 201, struct {
		ID    uint64 `json:"id"`
		Token string `json:"token"`
	}{id, token})
}

func (s *server) revokeOtherTokens(w http.ResponseWriter, r *http.Request) {
	hash, ok := s.checkCredential(w, r)
	if !ok {
		return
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
	if !takeBudget(w, &s.tokenChangeBudget, tokenChangeBurst) {
		return
	}
	if err := s.db.revokeOtherTokens(id, hash); err != nil {
		s.invalidateEngine()
		log.Print(err)
		fail(w, 500, "token transaction failed")
		return
	}
	for key, owner := range s.data.Tokens {
		if owner == id && key != hash {
			delete(s.data.Tokens, key)
		}
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}
