package main

import (
	"fmt"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	registrationBurst = 20
	failedAuthBurst   = 60
	tokenChangeBurst  = 20
	budgetWindow      = time.Minute
)

// A loopback-only server has one local request budget for each sensitive action.
// Successful authentication and ordinary feed reads do not consume these budgets.
type requestBudget struct {
	mu    sync.Mutex
	start time.Time
	count int
}

func (b *requestBudget) take(now time.Time, limit int, window time.Duration) (bool, int) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.start.IsZero() || now.Sub(b.start) >= window {
		b.start = now
		b.count = 0
	}
	if b.count >= limit {
		remaining := window - now.Sub(b.start)
		return false, int((remaining + time.Second - 1) / time.Second)
	}
	b.count++
	return true, 0
}

func takeBudget(w http.ResponseWriter, budget *requestBudget, limit int) bool {
	ok, retry := budget.take(time.Now(), limit, budgetWindow)
	if !ok {
		w.Header().Set("Retry-After", fmt.Sprint(retry))
		fail(w, http.StatusTooManyRequests, "rate limit exceeded")
	}
	return ok
}

func (s *server) rejectAuth(w http.ResponseWriter) {
	if takeBudget(w, &s.failedAuthBudget, failedAuthBurst) {
		fail(w, http.StatusUnauthorized, "invalid bearer token")
	}
}

// checkCredential consults the live token map when available. The caller must
// recheck under the state lock before using the identity for a mutation.
func (s *server) checkCredential(w http.ResponseWriter, r *http.Request) (string, bool) {
	hash, ok := bearerHash(r)
	if !ok {
		s.rejectAuth(w)
		return "", false
	}
	s.mu.RLock()
	ready := s.engine != nil
	_, known := s.data.Tokens[hash]
	s.mu.RUnlock()
	if ready && !known {
		s.rejectAuth(w)
		return "", false
	}
	return hash, true
}

func localHostAllowed(host, addr string) bool {
	_, port, err := net.SplitHostPort(addr)
	if err != nil {
		return false
	}
	if strings.EqualFold(host, net.JoinHostPort("localhost", port)) || host == net.JoinHostPort("127.0.0.1", port) {
		return true
	}
	return port == "80" && (strings.EqualFold(host, "localhost") || host == "127.0.0.1")
}

// protectRequests restricts the loopback service to its intended web origin.
// Direct clients without browser Fetch Metadata remain compatible.
func (s *server) protectRequests(next http.Handler) http.Handler {
	addr := s.listenAddr
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestAddr := addr
		scheme := "http"
		if r.TLS != nil {
			requestAddr = s.tlsAddr
			scheme = "https"
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		if !localHostAllowed(r.Host, requestAddr) {
			fail(w, http.StatusForbidden, "untrusted host")
			return
		}
		origins := r.Header.Values("Origin")
		if len(origins) > 1 || (len(origins) == 1 && !strings.EqualFold(origins[0], scheme+"://"+r.Host)) {
			fail(w, http.StatusForbidden, "untrusted origin")
			return
		}
		// A normal link to the home page must work from another website. JSON API
		// reads and all mutations require same-origin browser requests.
		safePage := (r.Method == http.MethodGet || r.Method == http.MethodHead) &&
			(r.URL.Path == "/" || strings.HasPrefix(r.URL.Path, "/assets/"))
		if !safePage {
			site := r.Header.Get("Sec-Fetch-Site")
			if site != "" && site != "same-origin" && site != "none" {
				fail(w, http.StatusForbidden, "cross-origin request denied")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
