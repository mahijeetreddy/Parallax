package main

import (
	"bytes"
	"context"
	"encoding/json"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func testAPI(t *testing.T) (*API, *httptest.Server) {
	t.Helper()
	a, err := openAPI(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	s := httptest.NewServer(a.routes())
	t.Cleanup(func() { a.close(); s.Close() })
	return a, s
}
func request(t *testing.T, s *httptest.Server, method, path, token string, body any) (int, map[string]any) {
	t.Helper()
	data, _ := json.Marshal(body)
	r, _ := http.NewRequest(method, s.URL+path, bytes.NewReader(data))
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	r.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}
func newSession(t *testing.T, s *httptest.Server) string {
	t.Helper()
	code, result := request(t, s, "POST", "/api/sessions", "", nil)
	if code != 201 {
		t.Fatalf("session: %d %v", code, result)
	}
	return result["token"].(string)
}
func TestVisitIsolationAndValidation(t *testing.T) {
	_, s := testAPI(t)
	one := newSession(t, s)
	two := newSession(t, s)
	code, _ := request(t, s, "POST", "/api/visits", one, map[string]any{"name": "Paris", "lon": 2.3, "lat": 91})
	if code != 400 {
		t.Fatal(code)
	}
	code, _ = request(t, s, "POST", "/api/visits", one, map[string]any{"name": "Missing coordinates"})
	if code != 400 {
		t.Fatal(code)
	}
	code, v := request(t, s, "POST", "/api/visits", one, map[string]any{"name": "Paris", "lon": 2.3, "lat": 48.8})
	if code != 201 {
		t.Fatal(code, v)
	}
	code, _ = request(t, s, "POST", "/api/visits/"+v["id"].(string)+"/finish", two, nil)
	if code != 404 {
		t.Fatal(code)
	}
	code, _ = request(t, s, "GET", "/api/visits", "", nil)
	if code != 401 {
		t.Fatal(code)
	}
	code, _ = request(t, s, "POST", "/api/visits/"+v["id"].(string)+"/finish", one, nil)
	if code != 200 {
		t.Fatal(code)
	}
}
func TestChallengeScoreReplayAndOwnership(t *testing.T) {
	_, s := testAPI(t)
	one := newSession(t, s)
	two := newSession(t, s)
	code, c := request(t, s, "POST", "/api/challenges", one, nil)
	if code != 201 {
		t.Fatal(code, c)
	}
	path := "/api/challenges/" + c["id"].(string) + "/guess"
	guess := map[string]any{"lon": c["lon"], "lat": c["lat"], "player": "Test"}
	code, _ = request(t, s, "POST", path, two, guess)
	if code != 404 {
		t.Fatal(code)
	}
	code, result := request(t, s, "POST", path, one, guess)
	if code != 200 || result["score"] != float64(5000) {
		t.Fatal(code, result)
	}
	code, _ = request(t, s, "POST", path, one, guess)
	if code != 409 {
		t.Fatal(code)
	}
	response, err := http.Get(s.URL + "/api/leaderboard")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	var scores []struct {
		Player string `json:"player"`
		Score  int    `json:"score"`
	}
	if json.NewDecoder(response.Body).Decode(&scores) != nil || len(scores) != 1 || scores[0].Score != 5000 || scores[0].Player != "Test" {
		t.Fatalf("unexpected leaderboard: %+v", scores)
	}
}
func TestPositionStream(t *testing.T) {
	a, s := testAPI(t)
	token := newSession(t, s)
	_, v := request(t, s, "POST", "/api/visits", token, map[string]any{"name": "Test", "lon": 0, "lat": 0})
	id := v["id"].(string)
	_, err := a.db.Exec("UPDATE visits SET updated=? WHERE id=?", time.Now().Add(-time.Second).UnixMilli(), id)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(s.URL, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	if err = wsjson.Write(ctx, c, map[string]string{"type": "auth", "token": token}); err != nil {
		t.Fatal(err)
	}
	var result map[string]any
	if err = wsjson.Read(ctx, c, &result); err != nil || result["type"] != "ready" {
		t.Fatal(err, result)
	}
	if err = wsjson.Write(ctx, c, map[string]any{"type": "position", "visitId": id, "lon": .00001, "lat": 0}); err != nil {
		t.Fatal(err)
	}
	if err = wsjson.Read(ctx, c, &result); err != nil || result["type"] != "position" || result["distance"].(float64) < 1 {
		t.Fatal(err, result)
	}
	if _, err = a.position(ctx, token, id, 100, 50); err == nil {
		t.Fatal("accepted teleport or rapid update")
	}
}
func TestSQLitePersistence(t *testing.T) {
	path := filepath.Join(t.TempDir(), "save.db")
	a, err := openAPI(path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = a.db.Exec("INSERT INTO sessions VALUES(?,?)", "persistent", time.Now().Add(time.Hour).Unix())
	if err != nil {
		t.Fatal(err)
	}
	a.close()
	b, err := openAPI(path)
	if err != nil {
		t.Fatal(err)
	}
	defer b.close()
	var count int
	if err = b.db.QueryRow("SELECT COUNT(*) FROM sessions WHERE token='persistent'").Scan(&count); err != nil || count != 1 {
		t.Fatal(err, count)
	}
}
func TestRateLimitAndDistance(t *testing.T) {
	a, _ := testAPI(t)
	if !a.allow("test", 1, time.Minute) || a.allow("test", 1, time.Minute) {
		t.Fatal("rate limit failed")
	}
	if distance(0, 0, 0, 0) != 0 || distance(0, 0, 1, 0) < 111000 || distance(179.99, 0, -179.99, 0) > 2300 {
		t.Fatal("distance calculation failed")
	}
}
func TestWebSocketOriginAndAuthentication(t *testing.T) {
	_, s := testAPI(t)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	c, resp, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(s.URL, "http")+"/ws", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": []string{"https://untrusted.example"}}})
	if err == nil {
		c.CloseNow()
		t.Fatal("accepted foreign origin")
	}
	if resp != nil {
		resp.Body.Close()
	}
	c, _, err = websocket.Dial(ctx, "ws"+strings.TrimPrefix(s.URL, "http")+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	defer c.CloseNow()
	_ = wsjson.Write(ctx, c, map[string]string{"type": "auth", "token": "invalid"})
	var result any
	if wsjson.Read(ctx, c, &result) == nil {
		t.Fatal("accepted invalid auth")
	}
}

func TestUnicodeNamesAndExpiredChallenges(t *testing.T) {
	a, s := testAPI(t)
	tok := newSession(t, s)
	code, _ := request(t, s, "POST", "/api/visits", tok, map[string]any{"name": strings.Repeat("東", 80), "lon": 0, "lat": 0})
	if code != 201 {
		t.Fatalf("valid Unicode visit rejected: %d", code)
	}
	code, _ = request(t, s, "POST", "/api/visits", tok, map[string]any{"name": strings.Repeat("東", 81), "lon": 0, "lat": 0})
	if code != 400 {
		t.Fatalf("overlong visit accepted: %d", code)
	}
	_, c := request(t, s, "POST", "/api/challenges", tok, nil)
	path := "/api/challenges/" + c["id"].(string) + "/guess"
	guess := map[string]any{"player": strings.Repeat("界", 33), "lon": c["lon"], "lat": c["lat"]}
	code, _ = request(t, s, "POST", path, tok, guess)
	if code != 400 {
		t.Fatalf("overlong name accepted: %d", code)
	}
	guess["player"] = strings.Repeat("界", 32)
	code, _ = request(t, s, "POST", path, tok, guess)
	if code != 200 {
		t.Fatalf("valid Unicode player rejected: %d", code)
	}
	_, c = request(t, s, "POST", "/api/challenges", tok, nil)
	if _, err := a.db.Exec("UPDATE challenges SET started=? WHERE id=?", time.Now().Add(-31*time.Minute).Unix(), c["id"]); err != nil {
		t.Fatal(err)
	}
	code, _ = request(t, s, "POST", "/api/challenges/"+c["id"].(string)+"/guess", tok, guess)
	if code != 410 {
		t.Fatalf("expired challenge accepted: %d", code)
	}
}
