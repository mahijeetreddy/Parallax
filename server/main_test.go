package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealth(t *testing.T) {
	response := httptest.NewRecorder()
	routes().ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/health", nil))
	var body map[string]string
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if response.Code != http.StatusOK || body["status"] != "ok" {
		t.Fatalf("unexpected response: %d %v", response.Code, body)
	}
}

func TestHealthRejectsWrite(t *testing.T) {
	response := httptest.NewRecorder()
	routes().ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/health", nil))
	if response.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d", response.Code)
	}
}

func TestListenAddress(t *testing.T) {
	for _, tc := range []struct{ host, want string }{
		{"", "127.0.0.1:8080"}, {"0.0.0.0", "0.0.0.0:8080"}, {"::1", "[::1]:8080"},
	} {
		if got := listenAddress(tc.host, "8080"); got != tc.want {
			t.Fatalf("listenAddress(%q) = %q, want %q", tc.host, got, tc.want)
		}
	}
}
