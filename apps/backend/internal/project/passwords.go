package project

import (
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"kymber/backend/internal/database"
	"kymber/backend/internal/permissions"
	"kymber/backend/internal/secrets"
)

type projectPassword struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Username  string    `json:"username"`
	URL       string    `json:"url"`
	Notes     string    `json:"notes"`
	UpdatedAt time.Time `json:"updated_at"`
}

type passwordPayload struct {
	Name     string `json:"name"`
	Username string `json:"username"`
	URL      string `json:"url"`
	Notes    string `json:"notes"`
	Password string `json:"password"`
}

func validatePassword(input *passwordPayload, requirePassword bool) string {
	input.Name = strings.TrimSpace(input.Name)
	input.Username = strings.TrimSpace(input.Username)
	input.URL = strings.TrimSpace(input.URL)
	singleLine := func(value string) bool { return !strings.ContainsFunc(value, unicode.IsControl) }
	switch {
	case utf8.RuneCountInString(input.Name) < 1 || utf8.RuneCountInString(input.Name) > 120 || !singleLine(input.Name):
		return "name must be 1 to 120 characters"
	case utf8.RuneCountInString(input.Username) > 255 || !singleLine(input.Username):
		return "username must be at most 255 characters"
	case len(input.URL) > 2048 || !singleLine(input.URL):
		return "URL must be at most 2048 characters"
	case len(input.Notes) > 10000:
		return "notes must be at most 10000 characters"
	case len(input.Password) > 4096:
		return "password must be at most 4096 characters"
	case requirePassword && input.Password == "":
		return "password is required"
	}
	return ""
}

func (h *Handler) listPasswords(w http.ResponseWriter, r *http.Request) {
	_, projectID, ok := h.authorizeProjectAccess(w, r, permissions.PasswordsManage)
	if !ok {
		return
	}
	rows, err := h.db.QueryContext(r.Context(), "SELECT id, name, username, url, notes, updated_at FROM project_passwords WHERE project_id = ? ORDER BY name, id", projectID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not list passwords")
		return
	}
	defer rows.Close()
	passwords := make([]projectPassword, 0)
	for rows.Next() {
		var password projectPassword
		if err := rows.Scan(&password.ID, &password.Name, &password.Username, &password.URL, &password.Notes, &password.UpdatedAt); err != nil {
			writeError(w, http.StatusInternalServerError, "could not read passwords")
			return
		}
		passwords = append(passwords, password)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "could not read passwords")
		return
	}
	writeJSON(w, http.StatusOK, map[string][]projectPassword{"passwords": passwords})
}

func (h *Handler) createPassword(w http.ResponseWriter, r *http.Request) {
	_, projectID, ok := h.authorizeProjectAccess(w, r, permissions.PasswordsManage)
	if !ok {
		return
	}
	var input passwordPayload
	if !decodeJSON(w, r, &input) {
		return
	}
	if message := validatePassword(&input, true); message != "" {
		writeError(w, http.StatusBadRequest, message)
		return
	}
	encrypted, err := secrets.Encrypt([]byte(input.Password))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not encrypt password")
		return
	}
	id, err := database.NewShortID()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not generate password id")
		return
	}
	if _, err := h.db.ExecContext(r.Context(), "INSERT INTO project_passwords (id, project_id, name, username, url, notes, encrypted_password) VALUES (?, ?, ?, ?, ?, ?, ?)", id, projectID, input.Name, input.Username, input.URL, input.Notes, encrypted); err != nil {
		writeError(w, http.StatusInternalServerError, "could not save password")
		return
	}
	writeJSON(w, http.StatusCreated, projectPassword{ID: id, Name: input.Name, Username: input.Username, URL: input.URL, Notes: input.Notes, UpdatedAt: time.Now()})
}

func (h *Handler) updatePassword(w http.ResponseWriter, r *http.Request) {
	_, projectID, ok := h.authorizeProjectAccess(w, r, permissions.PasswordsManage)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "passwordID")
	if !ok {
		return
	}
	var input passwordPayload
	if !decodeJSON(w, r, &input) {
		return
	}
	if message := validatePassword(&input, false); message != "" {
		writeError(w, http.StatusBadRequest, message)
		return
	}
	var found string
	if err := h.db.QueryRowContext(r.Context(), "SELECT id FROM project_passwords WHERE id = ? AND project_id = ?", id, projectID).Scan(&found); err != nil {
		writeError(w, http.StatusNotFound, "password not found")
		return
	}
	query, args := "UPDATE project_passwords SET name = ?, username = ?, url = ?, notes = ? WHERE id = ?", []any{input.Name, input.Username, input.URL, input.Notes, id}
	if input.Password != "" {
		encrypted, err := secrets.Encrypt([]byte(input.Password))
		if err != nil {
			writeError(w, http.StatusInternalServerError, "could not encrypt password")
			return
		}
		query, args = "UPDATE project_passwords SET name = ?, username = ?, url = ?, notes = ?, encrypted_password = ? WHERE id = ?", []any{input.Name, input.Username, input.URL, input.Notes, encrypted, id}
	}
	if _, err := h.db.ExecContext(r.Context(), query, args...); err != nil {
		writeError(w, http.StatusInternalServerError, "could not save password")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) deletePassword(w http.ResponseWriter, r *http.Request) {
	_, projectID, ok := h.authorizeProjectAccess(w, r, permissions.PasswordsManage)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "passwordID")
	if !ok {
		return
	}
	result, err := h.db.ExecContext(r.Context(), "DELETE FROM project_passwords WHERE id = ? AND project_id = ?", id, projectID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not delete password")
		return
	}
	if deleted, _ := result.RowsAffected(); deleted == 0 {
		writeError(w, http.StatusNotFound, "password not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) revealPassword(w http.ResponseWriter, r *http.Request) {
	_, projectID, ok := h.authorizeProjectAccess(w, r, permissions.PasswordsManage)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "passwordID")
	if !ok {
		return
	}
	var encrypted []byte
	if err := h.db.QueryRowContext(r.Context(), "SELECT encrypted_password FROM project_passwords WHERE id = ? AND project_id = ?", id, projectID).Scan(&encrypted); err != nil {
		writeError(w, http.StatusNotFound, "password not found")
		return
	}
	password, err := secrets.Decrypt(encrypted)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not decrypt password")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]string{"password": string(password)})
}
