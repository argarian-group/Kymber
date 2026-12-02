-- +goose Up
ALTER TABLE task_images DROP COLUMN data;

-- +goose Down
ALTER TABLE task_images ADD COLUMN data MEDIUMBLOB NOT NULL;
