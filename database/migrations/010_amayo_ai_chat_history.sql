CREATE TABLE amayo_ai_chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES amayo_quizzes(id) ON DELETE CASCADE,
  admin_id uuid NOT NULL REFERENCES amayo_users(id) ON DELETE CASCADE,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_amayo_ai_chat_threads_admin_quiz
  ON amayo_ai_chat_threads(admin_id,quiz_id,updated_at DESC);

CREATE TABLE amayo_ai_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES amayo_ai_chat_threads(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_amayo_ai_chat_messages_thread
  ON amayo_ai_chat_messages(thread_id,created_at,id);
