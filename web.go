package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
)

//go:embed web/index.html web/dist/*.css web/dist/*.js
var webFiles embed.FS

func (s *server) webRoutes(mux *http.ServeMux) {
	assets, err := fs.Sub(webFiles, "web/dist")
	if err != nil {
		panic(err)
	}
	mux.Handle("GET /assets/", http.StripPrefix("/assets/", http.FileServerFS(assets)))
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		http.ServeFileFS(w, r, webFiles, "web/index.html")
	})
	mux.HandleFunc("GET /me", s.me)
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		s.mu.RLock()
		ready := s.engine != nil && s.db != nil
		s.mu.RUnlock()
		status := http.StatusOK
		if !ready {
			status = http.StatusServiceUnavailable
		}
		writeJSON(w, status, map[string]bool{"ready": ready})
	})
}

func (s *server) me(w http.ResponseWriter, r *http.Request) {
	hash, found := s.checkCredential(w, r)
	if !found {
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
	following, err := s.db.following(id)
	if err != nil {
		log.Print(err)
		fail(w, 500, "failed to read connections")
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, 200, struct {
		ID        uint64   `json:"id"`
		Following []uint64 `json:"following"`
	}{id, following})
}
