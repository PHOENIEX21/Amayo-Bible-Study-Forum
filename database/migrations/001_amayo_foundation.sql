CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS amayo_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  full_name text NOT NULL,
  phone text,
  profile_photo_url text,
  role text NOT NULL DEFAULT 'PARTICIPANT' CHECK (role IN ('PARTICIPANT','ADMIN')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  registered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz,
  deactivated_by uuid REFERENCES amayo_users(id),
  privacy_accepted_at timestamptz
);

CREATE TABLE IF NOT EXISTS amayo_quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  quiz_type text NOT NULL CHECK (quiz_type IN ('DAILY','WEEKLY','MONTHLY','ANNUAL')),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','CLOSED','ARCHIVED')),
  instructions text,
  opening_at timestamptz NOT NULL,
  closing_at timestamptz NOT NULL,
  result_release_at timestamptz,
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  current_version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES amayo_users(id),
  published_at timestamptz,
  closed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (closing_at > opening_at),
  CHECK (result_release_at IS NULL OR result_release_at >= closing_at)
);

CREATE TABLE IF NOT EXISTS amayo_quiz_versions (
  quiz_id uuid NOT NULL REFERENCES amayo_quizzes(id) ON DELETE CASCADE,
  version integer NOT NULL,
  title text NOT NULL,
  quiz_type text NOT NULL CHECK (quiz_type IN ('DAILY','WEEKLY','MONTHLY','ANNUAL')),
  instructions text,
  opening_at timestamptz NOT NULL,
  closing_at timestamptz NOT NULL,
  result_release_at timestamptz,
  timezone text NOT NULL,
  snapshot jsonb NOT NULL,
  published_at timestamptz,
  created_by uuid NOT NULL REFERENCES amayo_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quiz_id, version)
);

CREATE TABLE IF NOT EXISTS amayo_quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL,
  version integer NOT NULL,
  order_index integer NOT NULL CHECK (order_index BETWEEN 1 AND 10),
  question_text text NOT NULL,
  model_answer text NOT NULL,
  marking_scheme text NOT NULL,
  maximum_marks numeric(8,2) NOT NULL CHECK (maximum_marks > 0),
  marking_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (quiz_id, version) REFERENCES amayo_quiz_versions(quiz_id, version) ON DELETE CASCADE,
  UNIQUE (quiz_id, version, order_index)
);

CREATE TABLE IF NOT EXISTS amayo_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES amayo_users(id),
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  previous_data jsonb,
  new_data jsonb,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS amayo_login_failures (
  identifier_hash text PRIMARY KEY,
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  blocked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION amayo_reject_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Amayo audit records are append-only';
END;
$$;

DROP TRIGGER IF EXISTS amayo_audit_append_only ON amayo_audit_events;
CREATE TRIGGER amayo_audit_append_only
BEFORE UPDATE OR DELETE ON amayo_audit_events
FOR EACH ROW EXECUTE FUNCTION amayo_reject_audit_mutation();

CREATE INDEX IF NOT EXISTS idx_amayo_users_role_status ON amayo_users(role, status);
CREATE INDEX IF NOT EXISTS idx_amayo_quizzes_status_window ON amayo_quizzes(status, opening_at, closing_at);
CREATE INDEX IF NOT EXISTS idx_amayo_quiz_versions_history ON amayo_quiz_versions(quiz_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_amayo_audit_entity_history ON amayo_audit_events(entity, entity_id, created_at DESC);
