-- +goose Up
ALTER TABLE project_environments ADD COLUMN status_page_hidden BOOLEAN NOT NULL DEFAULT FALSE;

-- +goose Down
ALTER TABLE project_environments DROP COLUMN status_page_hidden;
