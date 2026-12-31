-- Coach accounts. Kept apart from the `touchpad` schema because loading new sample data replaces that one.
-- Every deployment runs this file, so each statement must be safe to run again and must never drop anything.
--
-- Supabase's public web API does not serve this schema, and row-level security is on with no policies,
-- so only the server's own login can read or change anything. Codes and passwords are kept only as hashes.

CREATE SCHEMA IF NOT EXISTS accounts;

CREATE TABLE IF NOT EXISTS accounts.coaches (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         TEXT NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
    name          TEXT NOT NULL CHECK (btrim(name) <> ''),
    team          INTEGER NOT NULL,      -- an id in touchpad.dataset's college teams; accounts.invite() checks it
    password_hash TEXT,                  -- empty until the coach opens their invitation
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS accounts.invitations (
    code_hash  BYTEA PRIMARY KEY,
    coach_id   UUID NOT NULL UNIQUE REFERENCES accounts.coaches ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts.sessions (
    code_hash  BYTEA PRIMARY KEY,
    coach_id   UUID NOT NULL REFERENCES accounts.coaches ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_coach_idx ON accounts.sessions (coach_id);

-- swimmer_id has no foreign key, because the swimmers are replaced whenever the sample data changes.
CREATE TABLE IF NOT EXISTS accounts.recruits (
    coach_id   UUID NOT NULL REFERENCES accounts.coaches ON DELETE CASCADE,
    swimmer_id INTEGER NOT NULL,
    saved_at   TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (coach_id, swimmer_id)
);

CREATE TABLE IF NOT EXISTS accounts.plans (
    coach_id UUID NOT NULL REFERENCES accounts.coaches ON DELETE CASCADE,
    name     TEXT NOT NULL,              -- the team and high school class, such as F2027
    plan     JSONB NOT NULL,
    PRIMARY KEY (coach_id, name)
);

-- One row for each sign-in try, kept for a day at most. `visitor` and `email` are keyed hashes.
CREATE TABLE IF NOT EXISTS accounts.tries (
    visitor  TEXT NOT NULL,
    email    TEXT NOT NULL,
    tried_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tries_time_idx ON accounts.tries (tried_at);

ALTER TABLE accounts.coaches ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts.recruits ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts.tries ENABLE ROW LEVEL SECURITY;

-- Run by the owner in Supabase's SQL editor. Gives the end of a link that works once, for 7 days:
--   select accounts.invite('coach@school.edu', 'Dana Reyes', 'Hallam Valley University');
-- Running it again for the same address makes a new link, which is also how a forgotten password is reset.
CREATE OR REPLACE FUNCTION accounts.invite(coach_email TEXT, coach_name TEXT, team_name TEXT) RETURNS TEXT
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    team_id INTEGER;
    coach   UUID;
    code    TEXT := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
BEGIN
    SELECT (t ->> 'id')::int INTO team_id
    FROM touchpad.dataset, jsonb_array_elements(college -> 'teams') AS t WHERE t ->> 'name' = team_name;
    IF team_id IS NULL THEN
        RAISE EXCEPTION 'There is no college team called "%"', team_name;
    END IF;
    INSERT INTO accounts.coaches AS c (email, name, team) VALUES (lower(btrim(coach_email)), btrim(coach_name), team_id)
    ON CONFLICT (email) DO UPDATE SET name = excluded.name, team = excluded.team
    RETURNING c.id INTO coach;
    INSERT INTO accounts.invitations (code_hash, coach_id, expires_at)
    VALUES (sha256(code::bytea), coach, now() + interval '7 days')
    ON CONFLICT (coach_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at;
    RETURN '/#join-' || code;
END $$;
REVOKE EXECUTE ON FUNCTION accounts.invite FROM PUBLIC;
