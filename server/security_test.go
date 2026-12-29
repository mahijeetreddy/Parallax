package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCrossOriginSessionCreation(t *testing.T) {
	a, _ := testAPI(t)
	for _, tc := range []struct {
		origin, site string
		want         int
	}{
		{"https://attacker.example", "", 403},
		{"null", "", 403},
		{"", "cross-site", 403},
		{"http://example.com", "same-origin", 201},
		{"", "", 201},
	} {
		r := httptest.NewRequest("POST", "http://example.com/api/sessions", nil)
		r.Header.Set("Origin", tc.origin)
		r.Header.Set("Sec-Fetch-Site", tc.site)
		w := httptest.NewRecorder()
		a.routes().ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Fatalf("origin %q, site %q: got %d", tc.origin, tc.site, w.Code)
		}
		if w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("response may be cached")
		}
	}
	var sessions int
	if err := a.db.QueryRow("SELECT count(*) FROM sessions").Scan(&sessions); err != nil || sessions != 2 {
		t.Fatalf("cross-origin writes allocated sessions: %d, %v", sessions, err)
	}
}

func TestWebsocketCapacityIncludesUnauthenticatedClients(t *testing.T) {
	a, _ := testAPI(t)
	a.openSockets = 64
	w := httptest.NewRecorder()
	a.socket(w, httptest.NewRequest("GET", "/ws", nil))
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d", w.Code)
	}
	if a.openSockets != 64 {
		t.Fatal("rejected request changed capacity")
	}
	a.openSockets = 0
	// An invalid upgrade must release the reserved slot too.
	a.socket(httptest.NewRecorder(), httptest.NewRequest("GET", "/ws", nil))
	if a.openSockets != 0 {
		t.Fatal("failed upgrade leaked capacity")
	}
}
