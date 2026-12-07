-- +goose Up
CREATE TABLE task_attachments (
    id CHAR(6) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    task_id CHAR(6) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name VARCHAR(255) NOT NULL,
    size BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_task_attachments_task (task_id, created_at),
    CONSTRAINT fk_task_attachments_task FOREIGN KEY (task_id)
        REFERENCES project_tasks (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- +goose Down
DROP TABLE task_attachments;
