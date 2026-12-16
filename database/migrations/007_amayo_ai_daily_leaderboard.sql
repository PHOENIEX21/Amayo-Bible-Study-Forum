ALTER TABLE amayo_quiz_answers
  DROP CONSTRAINT IF EXISTS amayo_quiz_answers_answer_text_check,
  ADD CONSTRAINT amayo_quiz_answers_answer_text_length
    CHECK (char_length(btrim(answer_text)) BETWEEN 1 AND 100000),
  ADD COLUMN ai_suggested_marks numeric(8,2),
  ADD COLUMN ai_feedback text,
  ADD COLUMN ai_rationale text,
  ADD CONSTRAINT amayo_answer_ai_marks_range
    CHECK (ai_suggested_marks IS NULL OR ai_suggested_marks BETWEEN 0 AND 1000),
  ADD CONSTRAINT amayo_answer_ai_feedback_length
    CHECK (ai_feedback IS NULL OR char_length(ai_feedback) <= 5000),
  ADD CONSTRAINT amayo_answer_ai_rationale_length
    CHECK (ai_rationale IS NULL OR char_length(ai_rationale) <= 2000);

ALTER TABLE amayo_quiz_submissions
  ADD COLUMN ai_review_status text NOT NULL DEFAULT 'NOT_REQUESTED'
    CHECK (ai_review_status IN ('NOT_REQUESTED','PENDING','PROCESSING','COMPLETED','FAILED')),
  ADD COLUMN ai_reviewed_at timestamptz,
  ADD COLUMN ai_consent_at timestamptz,
  ADD COLUMN ai_model text,
  ADD COLUMN ai_review_started_at timestamptz,
  ADD COLUMN ai_review_attempts integer NOT NULL DEFAULT 0
    CHECK (ai_review_attempts BETWEEN 0 AND 3),
  ADD COLUMN ai_review_error text;

CREATE INDEX idx_amayo_submissions_ai_review
  ON amayo_quiz_submissions(quiz_id,ai_review_status,submitted_at);

CREATE INDEX idx_amayo_pending_ai_reviews
  ON amayo_quiz_submissions(ai_review_status,submitted_at)
  WHERE ai_review_status IN ('PENDING','PROCESSING');

CREATE TABLE amayo_quiz_ai_summaries (
  quiz_id uuid NOT NULL,
  version integer NOT NULL,
  status text NOT NULL CHECK (status IN ('PROCESSING','COMPLETED','FAILED')),
  summary jsonb,
  model text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  started_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quiz_id,version),
  FOREIGN KEY (quiz_id,version) REFERENCES amayo_quiz_versions(quiz_id,version) ON DELETE CASCADE,
  CHECK ((status='COMPLETED')=(summary IS NOT NULL))
);
