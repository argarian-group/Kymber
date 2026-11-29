package monitoring

import (
	"database/sql"
	"errors"
	"net/http"
	"regexp"

	"kymber/backend/internal/logger"
)

var statusTokenPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{22}$`)

type publicApp struct {
	Name   string `json:"name"`
	Status string `json:"status"`
}

type publicEnvironment struct {
	Name string      `json:"name"`
	Apps []publicApp `json:"apps"`
}

// publicStatus maps an app's state to what a status page shows: operational, degraded, down or deploying.
func publicStatus(status string, alerting bool) string {
	switch {
	case status == "failed":
		return "down"
	case status == "queued" || status == "deploying":
		return "deploying"
	case alerting:
		return "degraded"
	default:
		return "operational"
	}
}

func (h *Handler) statusPage(w http.ResponseWriter, r *http.Request) {
	token := r.PathValue("token")
	if !statusTokenPattern.MatchString(token) {
		writeError(w, http.StatusNotFound, "status page not found")
		return
	}
	var projectID, name string
	err := h.db.QueryRowContext(r.Context(), "SELECT id, name FROM projects WHERE status_page_token = ?", token).Scan(&projectID, &name)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusNotFound, "status page not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not read status page")
		return
	}
	alerting := map[string]bool{}
	if firing, err := firingAlerts(r.Context()); err == nil {
		for _, alert := range firing {
			if alert.Name == "ServerDown" {
				alerting["server:"+alert.ServerID] = true
			} else if alert.ServiceID != "" {
				alerting[alert.ServiceID] = true
			}
		}
	} else {
		logger.Warn("status page could not read alerts: %v", err)
	}
	rows, err := h.db.QueryContext(r.Context(), `SELECT d.id, d.name, d.status, COALESCE(d.server_id, ''), COALESCE(e.name, '') FROM database_services d
		LEFT JOIN project_environments e ON e.id = d.environment_id
		WHERE d.project_id = ? AND d.preview_of IS NULL AND d.status IN ('running', 'failed', 'queued', 'deploying') AND NOT COALESCE(e.status_page_hidden, FALSE)
		ORDER BY e.name IS NULL, e.created_at, e.id, d.category, d.name`, projectID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not read status page")
		return
	}
	defer rows.Close()
	environments := make([]publicEnvironment, 0)
	for rows.Next() {
		var id, appName, status, serverID, environment string
		if err := rows.Scan(&id, &appName, &status, &serverID, &environment); err != nil {
			writeError(w, http.StatusInternalServerError, "could not read status page")
			return
		}
		if alerting["server:"+serverID] {
			status = "failed"
		}
		if len(environments) == 0 || environments[len(environments)-1].Name != environment {
			environments = append(environments, publicEnvironment{Name: environment})
		}
		group := &environments[len(environments)-1]
		group.Apps = append(group.Apps, publicApp{Name: appName, Status: publicStatus(status, alerting[id])})
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "could not read status page")
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{"name": name, "environments": environments})
}
