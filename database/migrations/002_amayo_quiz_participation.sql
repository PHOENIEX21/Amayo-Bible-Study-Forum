ALTER TABLE amayo_quiz_questions
  ADD CONSTRAINT amayo_quiz_questions_quiz_version_id_unique
  UNIQUE (quiz_id, version, id);

CREATE TABLE amayo_quiz_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL,
  version integer NOT NULL,
  participant_id uuid NOT NULL REFERENCES amayo_users(id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (quiz_id, version)
    REFERENCES amayo_quiz_versions(quiz_id, version),
  UNIQUE (quiz_id, participant_id),
  UNIQUE (id, quiz_id, version)
);

CREATE TABLE amayo_quiz_answers (
  submission_id uuid NOT NULL,
  quiz_id uuid NOT NULL,
  version integer NOT NULL,
  question_id uuid NOT NULL,
  answer_text text NOT NULL CHECK (char_length(btrim(answer_text)) BETWEEN 1 AND 20000),
  PRIMARY KEY (submission_id, question_id),
  FOREIGN KEY (submission_id, quiz_id, version)
    REFERENCES amayo_quiz_submissions(id, quiz_id, version) ON DELETE CASCADE,
  FOREIGN KEY (quiz_id, version, question_id)
    REFERENCES amayo_quiz_questions(quiz_id, version, id)
);

CREATE INDEX idx_amayo_submissions_participant_time
  ON amayo_quiz_submissions(participant_id, submitted_at DESC);
