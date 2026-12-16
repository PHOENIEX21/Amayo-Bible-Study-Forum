ALTER TABLE amayo_quiz_submissions
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN reviewed_by uuid REFERENCES amayo_users(id),
  ADD CONSTRAINT amayo_submission_review_consistency
    CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL));

ALTER TABLE amayo_quiz_answers
  ADD COLUMN marks_awarded numeric(8,2),
  ADD COLUMN feedback text,
  ADD CONSTRAINT amayo_answer_marks_range
    CHECK (marks_awarded IS NULL OR marks_awarded BETWEEN 0 AND 1000),
  ADD CONSTRAINT amayo_answer_feedback_length
    CHECK (feedback IS NULL OR char_length(feedback) <= 5000);

CREATE INDEX idx_amayo_submissions_review_queue
  ON amayo_quiz_submissions(reviewed_at, submitted_at);
