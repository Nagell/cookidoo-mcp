-- Accounts, their connections, login attempts and used tickets.
-- Ids are text, so an id made up by a stranger is simply not found instead of an SQL error.

CREATE TABLE users (
  id text PRIMARY KEY, -- Cookidoo account id
  email text NOT NULL,
  site text NOT NULL, -- country and locale in one, such as de-DE
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE connections (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_name text NOT NULL,
  tokens text NOT NULL, -- encrypted; the key is never stored
  refresh_expires_at timestamptz NOT NULL,
  lease_owner text,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE INDEX connections_user_id ON connections (user_id);

-- Not linked to users on purpose: deleting an account must not reset the limits.
CREATE TABLE login_attempts (
  id text PRIMARY KEY, -- makes a repeated insert count once
  email_hash text NOT NULL,
  ip_hash text NOT NULL,
  at timestamptz NOT NULL
);

CREATE TABLE used_tickets (
  id text PRIMARY KEY,
  use_id text NOT NULL, -- who used it, so a repeated query recognises its own use
  expires_at timestamptz NOT NULL
);
