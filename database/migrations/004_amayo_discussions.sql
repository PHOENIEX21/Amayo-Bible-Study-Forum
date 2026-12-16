CREATE TABLE amayo_discussion_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES amayo_users(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 140),
  body text NOT NULL CHECK (char_length(body) BETWEEN 2 AND 5000),
  status text NOT NULL DEFAULT 'VISIBLE' CHECK (status IN ('VISIBLE','HIDDEN')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE amayo_discussion_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES amayo_discussion_topics(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES amayo_users(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 2 AND 2000),
  status text NOT NULL DEFAULT 'VISIBLE' CHECK (status IN ('VISIBLE','HIDDEN')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_amayo_discussion_topics_feed
  ON amayo_discussion_topics(status, created_at DESC);
CREATE INDEX idx_amayo_discussion_replies_topic
  ON amayo_discussion_replies(topic_id, status, created_at);
