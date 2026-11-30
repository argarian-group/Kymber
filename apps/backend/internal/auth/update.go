package auth

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"kymber/backend/internal/logger"
)

// Version is set at build time with -ldflags "-X kymber/backend/internal/auth.Version=v1.2.3".
var Version = "dev"

const tagsURL = "https://api.github.com/repos/argarian-group/Kymber/tags?per_page=100"

var (
	updateClient  = &http.Client{Timeout: 10 * time.Second}
	updateMu      sync.Mutex
	latestTag     string
	latestChecked time.Time
)

func parseVersion(tag string) ([3]int, bool) {
	var parsed [3]int
	parts := strings.Split(strings.TrimPrefix(tag, "v"), ".")
	if len(parts) != 3 {
		return parsed, false
	}
	for i, part := range parts {
		n, err := strconv.Atoi(part)
		if err != nil || n < 0 {
			return parsed, false
		}
		parsed[i] = n
	}
	return parsed, true
}

func newerVersion(current, candidate string) bool {
	a, okA := parseVersion(current)
	b, okB := parseVersion(candidate)
	if !okA || !okB {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return b[i] > a[i]
		}
	}
	return false
}

func latestVersion(r *http.Request, refresh bool) string {
	updateMu.Lock()
	defer updateMu.Unlock()
	if !refresh && time.Since(latestChecked) < 15*time.Minute {
		return latestTag
	}
	request, err := http.NewRequestWithContext(r.Context(), http.MethodGet, tagsURL, nil)
	if err != nil {
		return latestTag
	}
	request.Header.Set("Accept", "application/vnd.github+json")
	response, err := updateClient.Do(request)
	if err != nil {
		logger.Warn("update check failed: %v", err)
		return latestTag
	}
	defer response.Body.Close()
	var tags []struct {
		Name string `json:"name"`
	}
	if response.StatusCode != http.StatusOK {
		logger.Warn("update check failed: GitHub answered %s", response.Status)
		return latestTag
	}
	if err := json.NewDecoder(response.Body).Decode(&tags); err != nil {
		logger.Warn("update check failed: could not read GitHub tags: %v", err)
		return latestTag
	}
	latest := ""
	for _, tag := range tags {
		if _, ok := parseVersion(tag.Name); ok && (latest == "" || newerVersion(latest, tag.Name)) {
			latest = tag.Name
		}
	}
	latestTag = latest
	latestChecked = time.Now()
	return latestTag
}

func (h *Handler) getUpdate(w http.ResponseWriter, r *http.Request) {
	if !h.panelRoot(w, r) {
		return
	}
	latest := latestVersion(r, r.URL.Query().Get("refresh") == "true")
	writeJSON(w, http.StatusOK, map[string]any{"current": Version, "latest": latest, "update_available": newerVersion(Version, latest)})
}
