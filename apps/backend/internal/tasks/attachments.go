package tasks

import (
	"context"
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"kymber/backend/internal/database"
)

const maxAttachmentBytes = 25 << 20

type TaskAttachment struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Size      uint64    `json:"size"`
	CreatedAt time.Time `json:"created_at"`
}

func attachmentPath(projectID, attachmentID string) (string, error) {
	path, err := imagePath(projectID, "attachment-"+attachmentID)
	if err != nil {
		return "", errors.New("task file storage is not configured")
	}
	return path, nil
}

func (h *Handler) loadAttachments(ctx context.Context, taskID string) ([]TaskAttachment, error) {
	rows, err := h.db.QueryContext(ctx, "SELECT id, name, size, created_at FROM task_attachments WHERE task_id = ? ORDER BY created_at, id", taskID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	attachments := make([]TaskAttachment, 0)
	for rows.Next() {
		var attachment TaskAttachment
		if err := rows.Scan(&attachment.ID, &attachment.Name, &attachment.Size, &attachment.CreatedAt); err != nil {
			return nil, err
		}
		attachments = append(attachments, attachment)
	}
	return attachments, rows.Err()
}

func (h *Handler) uploadAttachment(w http.ResponseWriter, r *http.Request) {
	_, projectID, taskID, ok := h.authorizeTask(w, r, "")
	if !ok {
		return
	}
	name := strings.TrimSpace(filepath.Base(r.URL.Query().Get("name")))
	if name == "." || name == "/" || utf8.RuneCountInString(name) > 255 {
		writeError(w, http.StatusBadRequest, "file name is empty or too long")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxAttachmentBytes))
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "file must be 25 MB or smaller")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, "could not read file")
		return
	}
	id, err := database.NewShortID()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save file")
		return
	}
	path, err := attachmentPath(projectID, id)
	if err == nil {
		err = os.MkdirAll(filepath.Dir(path), 0o700)
	}
	if err == nil {
		err = os.WriteFile(path, data, 0o600)
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save file")
		return
	}
	if _, err := h.db.ExecContext(r.Context(), "INSERT INTO task_attachments (id, task_id, name, size) VALUES (?, ?, ?, ?)", id, taskID, name, len(data)); err != nil {
		_ = os.Remove(path)
		writeError(w, http.StatusInternalServerError, "could not save file")
		return
	}
	h.writeTaskDetail(w, r, http.StatusCreated, projectID, taskID)
}

func (h *Handler) authorizeAttachment(w http.ResponseWriter, r *http.Request) (projectID, attachmentID, name string, ok bool) {
	_, projectID, ok = h.authorizeProjectAccess(w, r, "")
	if !ok {
		return "", "", "", false
	}
	attachmentID, ok = pathID(w, r, "attachmentID")
	if !ok {
		return "", "", "", false
	}
	err := h.db.QueryRowContext(r.Context(), "SELECT a.name FROM task_attachments a JOIN project_tasks t ON t.id = a.task_id WHERE a.id = ? AND t.project_id = ?", attachmentID, projectID).Scan(&name)
	if err != nil {
		writeError(w, http.StatusNotFound, "file not found")
		return "", "", "", false
	}
	return projectID, attachmentID, name, true
}

func (h *Handler) downloadAttachment(w http.ResponseWriter, r *http.Request) {
	projectID, attachmentID, name, ok := h.authorizeAttachment(w, r)
	if !ok {
		return
	}
	path, err := attachmentPath(projectID, attachmentID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not read file")
		return
	}
	file, err := os.Open(path)
	if err != nil {
		writeError(w, http.StatusNotFound, "file not found")
		return
	}
	defer file.Close()
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-store")
	http.ServeContent(w, r, "", time.Time{}, file)
}

func (h *Handler) deleteAttachment(w http.ResponseWriter, r *http.Request) {
	projectID, attachmentID, _, ok := h.authorizeAttachment(w, r)
	if !ok {
		return
	}
	if _, err := h.db.ExecContext(r.Context(), "DELETE FROM task_attachments WHERE id = ?", attachmentID); err != nil {
		writeError(w, http.StatusInternalServerError, "could not delete file")
		return
	}
	if path, err := attachmentPath(projectID, attachmentID); err == nil {
		_ = os.Remove(path)
	}
	w.WriteHeader(http.StatusNoContent)
}
