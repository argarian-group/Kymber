package tasks

import (
	"database/sql"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"

	"kymber/backend/internal/database"
)

const maxImageBytes = 5 << 20

func imagePath(projectID, imageID string) (string, error) {
	directory := os.Getenv("KYMBER_TASK_IMAGE_DIR")
	if directory == "" {
		return "", errors.New("task image storage is not configured")
	}
	return filepath.Join(directory, projectID, imageID), nil
}

var imageTypes = map[string]bool{"image/png": true, "image/jpeg": true, "image/gif": true, "image/webp": true}

func (h *Handler) uploadImage(w http.ResponseWriter, r *http.Request) {
	workspaceID, projectID, ok := h.authorizeProjectAccess(w, r, "")
	if !ok {
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxImageBytes))
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "image must be 5 MB or smaller")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not read image")
		return
	}
	contentType := http.DetectContentType(data)
	if !imageTypes[contentType] {
		writeError(w, http.StatusUnsupportedMediaType, "image must be a PNG, JPEG, GIF or WebP file")
		return
	}
	id, err := database.NewShortID()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save image")
		return
	}
	path, err := imagePath(projectID, id)
	if err == nil {
		err = os.MkdirAll(filepath.Dir(path), 0o700)
	}
	if err == nil {
		err = os.WriteFile(path, data, 0o600)
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save image")
		return
	}
	if _, err := h.db.ExecContext(r.Context(), "INSERT INTO task_images (id, project_id, content_type) VALUES (?, ?, ?)", id, projectID, contentType); err != nil {
		_ = os.Remove(path)
		writeError(w, http.StatusInternalServerError, "could not save image")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]string{"url": "/api/workspaces/" + workspaceID + "/projects/" + projectID + "/task-images/" + id})
}

func (h *Handler) getImage(w http.ResponseWriter, r *http.Request) {
	_, projectID, ok := h.authorizeProjectAccess(w, r, "")
	if !ok {
		return
	}
	imageID, ok := pathID(w, r, "imageID")
	if !ok {
		return
	}
	var contentType string
	err := h.db.QueryRowContext(r.Context(), "SELECT content_type FROM task_images WHERE id = ? AND project_id = ?", imageID, projectID).Scan(&contentType)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusNotFound, "image not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not read image")
		return
	}
	path, err := imagePath(projectID, imageID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not read image")
		return
	}
	data, err := os.ReadFile(path)
	if err != nil {
		writeError(w, http.StatusNotFound, "image not found")
		return
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
	_, _ = w.Write(data)
}
