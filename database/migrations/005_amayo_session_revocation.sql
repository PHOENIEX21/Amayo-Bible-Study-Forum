ALTER TABLE amayo_users
  ADD COLUMN session_version integer NOT NULL DEFAULT 0
    CHECK (session_version >= 0);
