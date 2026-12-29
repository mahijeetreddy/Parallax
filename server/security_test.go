package main

import (
	"context"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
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

func TestRejectMalformedBodiesAndExpiredSessions(t *testing.T) {
	a, s := testAPI(t)
	tok := newSession(t, s)
	for _, body := range []string{
		"{", "null", "[]",
		`{"name":"x","lon":0,"lat":0,"extra":true}`,
		`{"name":"x","lon":0,"lat":0} {}`,
		`{"name":"` + strings.Repeat("x", 5000) + `","lon":0,"lat":0}`,
	} {
		r := httptest.NewRequest("POST", "/api/visits", strings.NewReader(body))
		r.Header.Set("Authorization", "Bearer "+tok)
		w := httptest.NewRecorder()
		a.routes().ServeHTTP(w, r)
		if w.Code != 400 {
			t.Fatalf("malformed body accepted: %d", w.Code)
		}
	}
	if _, err := a.db.Exec("UPDATE sessions SET expires=? WHERE token=?", time.Now().Add(-time.Second).Unix(), tok); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{"/api/session", "/api/visits"} {
		code, _ := request(t, s, "GET", path, tok, nil)
		if code != 401 {
			t.Fatalf("expired session accepted: %d", code)
		}
	}
}

func TestWebSocketDatabaseErrorsArePrivate(t *testing.T) {
	a, s := testAPI(t)
	tok := newSession(t, s)
	_, visit := request(t, s, "POST", "/api/visits", tok, map[string]any{"name": "Test", "lon": 0, "lat": 0})
	if _, err := a.db.Exec("UPDATE visits SET updated=?", time.Now().Add(-time.Second).UnixMilli()); err != nil {
		t.Fatal(err)
	}
	// Force a database failure containing details that must never leave the server.
	if _, err := a.db.Exec(`CREATE TRIGGER fail_update BEFORE UPDATE ON visits BEGIN SELECT RAISE(ABORT, 'private database detail'); END;`); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(s.URL, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	if err = wsjson.Write(ctx, c, map[string]string{"type": "auth", "token": tok}); err != nil {
		t.Fatal(err)
	}
	var result map[string]any
	if err = wsjson.Read(ctx, c, &result); err != nil || result["type"] != "ready" {
		t.Fatal(err, result)
	}
	if err = wsjson.Write(ctx, c, map[string]any{"type": "position", "visitId": visit["id"], "lon": 0, "lat": 0}); err != nil {
		t.Fatal(err)
	}
	if err = wsjson.Read(ctx, c, &result); err != nil {
		t.Fatal(err)
	}
	if result["error"] != "Could not save position" {
		t.Fatalf("database detail disclosed: %v", result)
	}
}
