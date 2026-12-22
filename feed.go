package main

import (
	"encoding/json"
	"log"
	"net/http"
)

const (
	maxFeedEntries    = 4096
	maxFeedBytes      = 16 << 20
	maxFeedEntryBytes = 1 << 20
)

type cachedFeed struct {
	posts json.RawMessage
	ids   []uint64
}

// Cache bytes are immutable Lean responses keyed by the authenticated viewer.
// The server lock protects both the token map and the cache's current state.
func (s *server) clearFeeds() {
	clear(s.feeds)
	clear(s.postViewers)
	s.feedBytes = 0
}

func (s *server) rememberFeed(viewer uint64, posts json.RawMessage) {
	if len(posts) > maxFeedEntryBytes {
		return
	}
	var entries []struct {
		ID uint64 `json:"id"`
	}
	if err := json.Unmarshal(posts, &entries); err != nil {
		return
	}
	ids := make([]uint64, len(entries))
	for i, entry := range entries {
		ids[i] = entry.ID
	}
	if len(s.feeds) >= maxFeedEntries || s.feedBytes+len(posts) > maxFeedBytes {
		s.clearFeeds()
	}
	if s.feeds == nil {
		s.feeds = make(map[uint64]cachedFeed)
		s.postViewers = make(map[uint64]map[uint64]struct{})
	}
	s.feeds[viewer] = cachedFeed{posts: posts, ids: ids}
	for _, id := range ids {
		viewers := s.postViewers[id]
		if viewers == nil {
			viewers = make(map[uint64]struct{})
			s.postViewers[id] = viewers
		}
		viewers[viewer] = struct{}{}
	}
	s.feedBytes += len(posts)
}

func (s *server) invalidateFeed(viewer uint64) {
	entry, exists := s.feeds[viewer]
	if !exists {
		return
	}
	delete(s.feeds, viewer)
	s.feedBytes -= len(entry.posts)
	for _, id := range entry.ids {
		viewers := s.postViewers[id]
		delete(viewers, viewer)
		if len(viewers) == 0 {
			delete(s.postViewers, id)
		}
	}
}

// Mutations are committed under the exclusive server lock. Only viewers whose
// feed can change lose their cached, verified response.
func (s *server) invalidateMutation(c command) {
	if len(s.feeds) == 0 {
		return
	}
	switch c.Action {
	case "register":
		// Existing users' feeds do not change when a new user is added.
	case "follow", "unfollow":
		s.invalidateFeed(c.Actor)
	case "like", "unlike", "delete":
		for viewer := range s.postViewers[c.Target] {
			s.invalidateFeed(viewer)
		}
	case "post":
		s.invalidateFeed(c.Actor)
		if !c.PrivatePost && len(s.feeds) != 0 {
			if err := s.db.visitFollowers(c.Actor, s.invalidateFeed); err != nil {
				log.Print(err)
				s.clearFeeds()
			}
		}
	default:
		s.clearFeeds()
	}
}

func writeFeed(w http.ResponseWriter, posts json.RawMessage) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if _, err := w.Write(posts); err != nil {
		log.Print(err)
	}
}

func (s *server) feed(w http.ResponseWriter, r *http.Request) {
	hash, found := bearerHash(r)
	if !found {
		s.rejectAuth(w)
		return
	}

	// Warm reads share the lock and never contact the Lean process or SQLite.
	s.mu.RLock()
	if s.engine != nil {
		viewer, exists := s.data.Tokens[hash]
		entry, cached := s.feeds[viewer]
		s.mu.RUnlock()
		if !exists {
			s.rejectAuth(w)
			return
		}
		if cached {
			writeFeed(w, entry.posts)
			return
		}
	} else {
		s.mu.RUnlock()
	}

	// The exclusive miss path also performs recovery and coalesces concurrent misses.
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
	entry, cached := s.feeds[viewer]
	posts := entry.posts
	if !cached {
		result, ok := s.apply(w, command{Action: "feed", Actor: viewer}, "")
		if !ok {
			s.mu.Unlock()
			return
		}
		posts = result.Posts
		s.rememberFeed(viewer, posts)
	}
	s.mu.Unlock()
	writeFeed(w, posts)
}
