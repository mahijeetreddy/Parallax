package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	_ "modernc.org/sqlite"
)

type Place struct {
	Name    string  `json:"name"`
	Detail  string  `json:"detail"`
	Lon     float64 `json:"lon"`
	Lat     float64 `json:"lat"`
	Heading float64 `json:"heading"`
}

var featured = []Place{
	{"San Francisco", "Embarcadero waterfront", -122.3933, 37.7955, 315},
	{"Paris", "Champ de Mars", 2.2985, 48.8556, 325},
	{"Grand Canyon", "Mather Point", -112.1078, 36.0617, 0},
	{"London", "South Bank", -.1195, 51.5047, 0},
	{"Sydney", "Circular Quay", 151.211, -33.8608, 0},
}

type Visit struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Lon      float64 `json:"lon"`
	Lat      float64 `json:"lat"`
	Started  int64   `json:"started"`
	Seconds  float64 `json:"seconds"`
	Distance float64 `json:"distance"`
	Finished bool    `json:"finished"`
}
type bucket struct {
	count int
	until time.Time
}
type API struct {
	db          *sql.DB
	mu          sync.Mutex
	rates       map[string]bucket
	connections map[string]*websocket.Conn
	openSockets int
	ctx         context.Context
	cancel      context.CancelFunc
}

func openAPI(path string) (*API, error) {
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, session TEXT NOT NULL, name TEXT NOT NULL, lon REAL NOT NULL, lat REAL NOT NULL, started INTEGER NOT NULL, updated INTEGER NOT NULL, seconds REAL NOT NULL DEFAULT 0, distance REAL NOT NULL DEFAULT 0, finished INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS visits_session ON visits(session, started);
 CREATE TABLE IF NOT EXISTS challenges(id TEXT PRIMARY KEY, session TEXT NOT NULL, place INTEGER NOT NULL, started INTEGER NOT NULL, answered INTEGER NOT NULL DEFAULT 0, score INTEGER, distance REAL, player TEXT);
 CREATE INDEX IF NOT EXISTS challenge_scores ON challenges(score DESC);
 `)
	if err != nil {
		db.Close()
		return nil, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &API{db: db, rates: map[string]bucket{}, connections: map[string]*websocket.Conn{}, ctx: ctx, cancel: cancel}, nil
}
func (a *API) close() {
	a.cancel()
	a.mu.Lock()
	for _, c := range a.connections {
		c.CloseNow()
	}
	a.mu.Unlock()
	a.db.Close()
}
func token() string {
	var data [24]byte
	if _, err := rand.Read(data[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(data[:])
}
func send(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func problem(w http.ResponseWriter, status int, message string) {
	send(w, status, map[string]string{"error": message})
}
func readBody(w http.ResponseWriter, r *http.Request, value any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(value); err != nil {
		problem(w, 400, "Invalid JSON request")
		return false
	}
	if err := dec.Decode(new(any)); !errors.Is(err, io.EOF) {
		problem(w, 400, "Expected one JSON object")
		return false
	}
	return true
}
func coords(lon, lat float64) bool {
	return !math.IsNaN(lon) && !math.IsNaN(lat) && !math.IsInf(lon, 0) && !math.IsInf(lat, 0) && math.Abs(lon) <= 180 && math.Abs(lat) <= 90
}
func distance(lon1, lat1, lon2, lat2 float64) float64 {
	const radians = math.Pi / 180
	dlat := (lat2 - lat1) * radians
	dlon := (lon2 - lon1) * radians
	h := math.Pow(math.Sin(dlat/2), 2) + math.Cos(lat1*radians)*math.Cos(lat2*radians)*math.Pow(math.Sin(dlon/2), 2)
	return 6371000 * 2 * math.Asin(math.Sqrt(math.Min(1, math.Max(0, h))))
}
func (a *API) allow(key string, limit int, period time.Duration) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := time.Now()
	for k, b := range a.rates {
		if now.After(b.until) {
			delete(a.rates, k)
		}
	}
	b, exists := a.rates[key]
	if !exists {
		if len(a.rates) >= 4096 {
			return false
		}
		b.until = now.Add(period)
	}
	if b.count >= limit {
		return false
	}
	b.count++
	a.rates[key] = b
	return true
}
func (a *API) validSession(ctx context.Context, t string) bool {
	if len(t) != 48 {
		return false
	}
	var n int
	return a.db.QueryRowContext(ctx, "SELECT 1 FROM sessions WHERE token=? AND expires>?", t, time.Now().Unix()).Scan(&n) == nil
}
func (a *API) session(w http.ResponseWriter, r *http.Request) string {
	t := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !a.validSession(r.Context(), t) {
		problem(w, 401, "Session expired; reconnect to the backend")
		return ""
	}
	return t
}
func (a *API) routes() http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/health", routes())
	mux.HandleFunc("GET /api/places", func(w http.ResponseWriter, r *http.Request) { send(w, 200, featured) })
	mux.HandleFunc("POST /api/sessions", func(w http.ResponseWriter, r *http.Request) {
		host, _, _ := net.SplitHostPort(r.RemoteAddr)
		if !a.allow("sessions:"+host, 20, time.Hour) {
			problem(w, 429, "Too many new sessions")
			return
		}
		t := token()
		_, err := a.db.ExecContext(r.Context(), "INSERT INTO sessions VALUES(?,?)", t, time.Now().Add(30*24*time.Hour).Unix())
		if err != nil {
			problem(w, 500, "Could not create session")
			return
		}
		send(w, 201, map[string]string{"token": t})
	})
	mux.HandleFunc("GET /api/session", func(w http.ResponseWriter, r *http.Request) {
		if a.session(w, r) != "" {
			send(w, 200, map[string]bool{"ok": true})
		}
	})
	mux.HandleFunc("POST /api/visits", a.createVisit)
	mux.HandleFunc("GET /api/visits", a.listVisits)
	mux.HandleFunc("POST /api/visits/{id}/finish", a.finishVisit)
	mux.HandleFunc("POST /api/challenges", a.challenge)
	mux.HandleFunc("POST /api/challenges/{id}/guess", a.guess)
	mux.HandleFunc("GET /api/leaderboard", a.leaderboard)
	mux.HandleFunc("GET /ws", a.socket)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		// CORS alone does not prevent cross-site writes. Reject browser-origin
		// mutations before allocating sessions or touching stored data.
		if r.Method != http.MethodGet && r.Method != http.MethodHead && !sameOrigin(r) {
			problem(w, http.StatusForbidden, "Cross-origin writes are not allowed")
			return
		}
		if r.URL.Path != "/health" {
			host, _, _ := net.SplitHostPort(r.RemoteAddr)
			if !a.allow("http:"+host, 180, time.Minute) {
				w.Header().Set("Retry-After", "60")
				problem(w, 429, "Too many requests; try again in a minute")
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}

func sameOrigin(r *http.Request) bool {
	if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		return false
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true // Non-browser clients still require session authentication.
	}
	u, err := url.Parse(origin)
	return err == nil && (u.Scheme == "http" || u.Scheme == "https") &&
		u.User == nil && u.Path == "" && u.RawQuery == "" && u.Fragment == "" &&
		strings.EqualFold(u.Host, r.Host)
}
func (a *API) createVisit(w http.ResponseWriter, r *http.Request) {
	t := a.session(w, r)
	if t == "" {
		return
	}
	var in struct {
		Name string   `json:"name"`
		Lon  *float64 `json:"lon"`
		Lat  *float64 `json:"lat"`
	}
	if !readBody(w, r, &in) {
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || utf8.RuneCountInString(in.Name) > 80 || in.Lon == nil || in.Lat == nil || !coords(*in.Lon, *in.Lat) {
		problem(w, 400, "A name and valid coordinates are required")
		return
	}
	v := Visit{ID: token(), Name: in.Name, Lon: *in.Lon, Lat: *in.Lat, Started: time.Now().UnixMilli()}
	_, err := a.db.ExecContext(r.Context(), "INSERT INTO visits(id,session,name,lon,lat,started,updated) VALUES(?,?,?,?,?,?,?)", v.ID, t, v.Name, v.Lon, v.Lat, v.Started, v.Started)
	if err != nil {
		problem(w, 500, "Could not save visit")
		return
	}
	send(w, 201, v)
}
func (a *API) listVisits(w http.ResponseWriter, r *http.Request) {
	t := a.session(w, r)
	if t == "" {
		return
	}
	rows, err := a.db.QueryContext(r.Context(), "SELECT id,name,lon,lat,started,seconds,distance,finished FROM visits WHERE session=? ORDER BY started DESC LIMIT 50", t)
	if err != nil {
		problem(w, 500, "Could not load visits")
		return
	}
	defer rows.Close()
	visits := []Visit{}
	for rows.Next() {
		var v Visit
		if err = rows.Scan(&v.ID, &v.Name, &v.Lon, &v.Lat, &v.Started, &v.Seconds, &v.Distance, &v.Finished); err != nil {
			problem(w, 500, "Could not load visits")
			return
		}
		visits = append(visits, v)
	}
	if rows.Err() != nil {
		problem(w, 500, "Could not load visits")
		return
	}
	send(w, 200, visits)
}
func (a *API) finishVisit(w http.ResponseWriter, r *http.Request) {
	t := a.session(w, r)
	if t == "" {
		return
	}
	result, err := a.db.ExecContext(r.Context(), "UPDATE visits SET finished=1 WHERE id=? AND session=?", r.PathValue("id"), t)
	if err != nil {
		problem(w, 500, "Could not finish visit")
		return
	}
	n, _ := result.RowsAffected()
	if n == 0 {
		problem(w, 404, "Visit not found")
		return
	}
	send(w, 200, map[string]bool{"ok": true})
}
func (a *API) challenge(w http.ResponseWriter, r *http.Request) {
	t := a.session(w, r)
	if t == "" {
		return
	}
	if !a.allow("challenge:"+t, 10, time.Hour) {
		problem(w, 429, "Challenge limit reached; try again later")
		return
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(len(featured))))
	if err != nil {
		problem(w, 500, "Could not choose location")
		return
	}
	index := int(n.Int64())
	p := featured[index]
	id := token()
	_, err = a.db.ExecContext(r.Context(), "INSERT INTO challenges(id,session,place,started) VALUES(?,?,?,?)", id, t, index, time.Now().Unix())
	if err != nil {
		problem(w, 500, "Could not create challenge")
		return
	}
	send(w, 201, map[string]any{"id": id, "lon": p.Lon, "lat": p.Lat, "heading": p.Heading, "expiresIn": 1800})
}
func (a *API) guess(w http.ResponseWriter, r *http.Request) {
	t := a.session(w, r)
	if t == "" {
		return
	}
	var in struct {
		Lon    *float64 `json:"lon"`
		Lat    *float64 `json:"lat"`
		Player string   `json:"player"`
	}
	if !readBody(w, r, &in) {
		return
	}
	in.Player = strings.TrimSpace(in.Player)
	if in.Lon == nil || in.Lat == nil || !coords(*in.Lon, *in.Lat) || utf8.RuneCountInString(in.Player) > 32 {
		problem(w, 400, "Valid guess coordinates and a name up to 32 characters are required")
		return
	}
	if in.Player == "" {
		in.Player = "Explorer"
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		problem(w, 500, "Could not score guess")
		return
	}
	defer tx.Rollback()
	var index, answered int
	var started int64
	err = tx.QueryRowContext(r.Context(), "SELECT place,started,answered FROM challenges WHERE id=? AND session=?", r.PathValue("id"), t).Scan(&index, &started, &answered)
	if err != nil {
		problem(w, 404, "Challenge not found")
		return
	}
	if answered != 0 {
		problem(w, 409, "This challenge has already been answered")
		return
	}
	if time.Now().Unix()-started > 1800 {
		problem(w, 410, "Challenge expired")
		return
	}
	p := featured[index]
	meters := distance(p.Lon, p.Lat, *in.Lon, *in.Lat)
	score := int(math.Round(5000 * math.Exp(-meters/1500000)))
	_, err = tx.ExecContext(r.Context(), "UPDATE challenges SET answered=1,score=?,distance=?,player=? WHERE id=?", score, meters, in.Player, r.PathValue("id"))
	if err != nil {
		problem(w, 500, "Could not save score")
		return
	}
	if tx.Commit() != nil {
		problem(w, 500, "Could not save score")
		return
	}
	send(w, 200, map[string]any{"score": score, "distanceKm": meters / 1000, "place": p.Name, "lon": p.Lon, "lat": p.Lat})
}
func (a *API) leaderboard(w http.ResponseWriter, r *http.Request) {
	rows, err := a.db.QueryContext(r.Context(), "SELECT player,score,distance,started FROM challenges WHERE answered=1 ORDER BY score DESC,distance ASC,started ASC LIMIT 10")
	if err != nil {
		problem(w, 500, "Could not load leaderboard")
		return
	}
	defer rows.Close()
	type entry struct {
		Player   string  `json:"player"`
		Score    int     `json:"score"`
		Distance float64 `json:"distanceKm"`
		Date     int64   `json:"date"`
	}
	out := []entry{}
	for rows.Next() {
		var e entry
		if rows.Scan(&e.Player, &e.Score, &e.Distance, &e.Date) != nil {
			problem(w, 500, "Could not load leaderboard")
			return
		}
		e.Distance /= 1000
		out = append(out, e)
	}
	if rows.Err() != nil {
		problem(w, 500, "Could not load leaderboard")
		return
	}
	send(w, 200, out)
}

// Only these validation messages are safe to return to WebSocket clients.
type positionError string

func (e positionError) Error() string { return string(e) }

func positionMessage(err error) string {
	var validation positionError
	if errors.As(err, &validation) {
		return validation.Error()
	}
	return "Could not save position"
}

func (a *API) position(ctx context.Context, t, id string, lon, lat float64) (float64, error) {
	if !coords(lon, lat) {
		return 0, positionError("Invalid position")
	}
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	var oldLon, oldLat, total float64
	var updated int64
	var finished bool
	err = tx.QueryRowContext(ctx, "SELECT lon,lat,updated,distance,finished FROM visits WHERE id=? AND session=?", id, t).Scan(&oldLon, &oldLat, &updated, &total, &finished)
	if err != nil || finished {
		return 0, positionError("Visit is not active")
	}
	now := time.Now().UnixMilli()
	elapsed := float64(now-updated) / 1000
	if elapsed < .75 {
		return total, positionError("Position updates are too frequent")
	}
	step := distance(oldLon, oldLat, lon, lat)
	if step > math.Min(elapsed, 5)*10+5 {
		return total, positionError("Position jump rejected; start a new visit after teleporting")
	}
	// Only connected, observed time is credited, never an entire offline gap.
	total += step
	_, err = tx.ExecContext(ctx, "UPDATE visits SET lon=?,lat=?,updated=?,distance=?,seconds=seconds+? WHERE id=?", lon, lat, now, total, math.Min(elapsed, 5), id)
	if err != nil {
		return 0, err
	}
	return total, tx.Commit()
}
func (a *API) socket(w http.ResponseWriter, r *http.Request) {
	// Reserve capacity before upgrading, including clients that never authenticate.
	a.mu.Lock()
	if a.openSockets >= 64 {
		a.mu.Unlock()
		problem(w, http.StatusServiceUnavailable, "Connection limit reached")
		return
	}
	a.openSockets++
	a.mu.Unlock()
	defer func() { a.mu.Lock(); a.openSockets--; a.mu.Unlock() }()
	// Same-origin only. Vite preserves the browser Host when proxying /ws.
	c, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(2048)
	authCtx, cancel := context.WithTimeout(a.ctx, 5*time.Second)
	var auth struct {
		Type  string `json:"type"`
		Token string `json:"token"`
	}
	err = wsjson.Read(authCtx, c, &auth)
	cancel()
	if err != nil || auth.Type != "auth" || !a.validSession(a.ctx, auth.Token) {
		c.Close(websocket.StatusPolicyViolation, "Authentication required")
		return
	}
	a.mu.Lock()
	if len(a.connections) >= 64 || a.connections[auth.Token] != nil {
		a.mu.Unlock()
		c.Close(websocket.StatusTryAgainLater, "Connection limit reached")
		return
	}
	a.connections[auth.Token] = c
	a.mu.Unlock()
	defer func() { a.mu.Lock(); delete(a.connections, auth.Token); a.mu.Unlock() }()
	write := func(value any) error {
		ctx, cancel := context.WithTimeout(a.ctx, 5*time.Second)
		defer cancel()
		return wsjson.Write(ctx, c, value)
	}
	if write(map[string]string{"type": "ready"}) != nil {
		return
	}
	for {
		ctx, cancel := context.WithTimeout(a.ctx, 45*time.Second)
		var message struct {
			Type    string   `json:"type"`
			VisitID string   `json:"visitId"`
			Lon     *float64 `json:"lon"`
			Lat     *float64 `json:"lat"`
		}
		err := wsjson.Read(ctx, c, &message)
		cancel()
		if err != nil {
			return
		}
		if !a.allow("ws:"+auth.Token, 90, time.Minute) {
			c.Close(websocket.StatusPolicyViolation, "Too many updates")
			return
		}
		if !a.validSession(a.ctx, auth.Token) {
			c.Close(websocket.StatusPolicyViolation, "Session expired")
			return
		}
		if message.Type == "ping" {
			if write(map[string]string{"type": "pong"}) != nil {
				return
			}
			continue
		}
		if message.Type != "position" || message.Lon == nil || message.Lat == nil {
			if write(map[string]string{"type": "error", "error": "Invalid position message"}) != nil {
				return
			}
			continue
		}
		total, err := a.position(a.ctx, auth.Token, message.VisitID, *message.Lon, *message.Lat)
		if err != nil {
			if write(map[string]string{"type": "error", "error": positionMessage(err)}) != nil {
				return
			}
			continue
		}
		if write(map[string]any{"type": "position", "distance": total}) != nil {
			return
		}
	}
}
