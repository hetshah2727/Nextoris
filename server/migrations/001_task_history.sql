CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tasks (
    id text PRIMARY KEY,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    project_id text GENERATED ALWAYS AS (payload ->> 'projectId') STORED NOT NULL,
    prompt text GENERATED ALWAYS AS (payload ->> 'prompt') STORED NOT NULL,
    status text GENERATED ALWAYS AS (payload ->> 'status') STORED NOT NULL
        CHECK (status IN ('running', 'needs-you', 'done', 'failed')),
    created_at_ms bigint GENERATED ALWAYS AS ((payload ->> 'createdAt')::bigint) STORED NOT NULL,
    summary text GENERATED ALWAYS AS (payload ->> 'summary') STORED,
    outcome text GENERATED ALWAYS AS (payload ->> 'outcome') STORED,
    CHECK ((payload ->> 'id') IS NOT DISTINCT FROM id)
);

CREATE INDEX IF NOT EXISTS tasks_created_at_idx ON tasks (created_at_ms DESC, id);
CREATE INDEX IF NOT EXISTS tasks_project_history_idx ON tasks (project_id, created_at_ms DESC);

CREATE TABLE IF NOT EXISTS chat_items (
    task_id text NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    id text NOT NULL,
    sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
    kind text GENERATED ALWAYS AS (payload ->> 'kind') STORED NOT NULL,
    PRIMARY KEY (task_id, id),
    CHECK ((payload ->> 'id') IS NOT DISTINCT FROM id)
);

CREATE INDEX IF NOT EXISTS chat_items_task_sequence_idx ON chat_items (task_id, sequence);

INSERT INTO schema_migrations (name) VALUES ('001_task_history') ON CONFLICT DO NOTHING;
