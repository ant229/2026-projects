-- The recruiting demo's data, for every event. PostgreSQL 15 or newer, which includes Supabase.
--
-- Names follow ../../db/schema.sql, which keeps the names SwimCloud's API uses. Times are in seconds.
-- Everything sits in its own schema, which Supabase's public web API does not serve, and row-level
-- security is on with no policies. So only the server's own login can read or change anything.

CREATE SCHEMA touchpad;
SET LOCAL search_path = touchpad;

CREATE TABLE teams (
    id    INTEGER PRIMARY KEY,
    name  TEXT NOT NULL,
    kind  TEXT NOT NULL CHECK (kind IN ('club', 'high school')),
    city  TEXT NOT NULL,
    state TEXT NOT NULL
);

CREATE TABLE swimmers (
    id           INTEGER PRIMARY KEY,
    first_name   TEXT NOT NULL,
    last_name    TEXT NOT NULL,
    gender       TEXT NOT NULL CHECK (gender IN ('M', 'F')),
    gradhs       INTEGER NOT NULL,       -- high school graduation year
    state        TEXT NOT NULL,
    city         TEXT NOT NULL,
    club_id      INTEGER NOT NULL REFERENCES teams (id),
    school_id    INTEGER NOT NULL REFERENCES teams (id),
    gpa          NUMERIC(3, 2) NOT NULL CHECK (gpa BETWEEN 0 AND 4),
    major        TEXT NOT NULL,
    height_cm    INTEGER NOT NULL,
    committed_to TEXT                    -- college; empty means uncommitted
);
CREATE INDEX swimmers_club_idx ON swimmers (club_id);
CREATE INDEX swimmers_school_idx ON swimmers (school_id);

CREATE TABLE meets (
    id        INTEGER PRIMARY KEY,
    name      TEXT NOT NULL,
    startdate DATE NOT NULL,
    enddate   DATE NOT NULL,
    city      TEXT NOT NULL,
    state     TEXT NOT NULL,
    course    TEXT NOT NULL CHECK (course IN ('Y', 'L')),   -- yards or long course metres
    kind      TEXT NOT NULL
);

CREATE TABLE results (
    id            INTEGER PRIMARY KEY,
    swimmer_id    INTEGER NOT NULL REFERENCES swimmers (id),
    meet_id       INTEGER NOT NULL REFERENCES meets (id),
    eventdistance INTEGER NOT NULL,
    eventstroke   TEXT NOT NULL CHECK (eventstroke IN ('1', '2', '3', '4', '5')),   -- 1 free, 2 back, 3 breast, 4 fly, 5 IM
    eventcourse   TEXT NOT NULL CHECK (eventcourse IN ('Y', 'L')),
    eventround    TEXT NOT NULL CHECK (eventround IN ('P', 'F', 'T')),              -- prelim, final, timed final
    dateofswim    DATE NOT NULL,
    heat          INTEGER NOT NULL,
    lane          INTEGER NOT NULL,
    place         INTEGER,                                  -- empty when disqualified
    seedtime      NUMERIC(7, 2),
    eventtime     NUMERIC(7, 2) NOT NULL CHECK (eventtime > 0),
    laps          NUMERIC(6, 2)[] NOT NULL,                 -- time for each 50, in order; empty for a 50
    legal         BOOLEAN GENERATED ALWAYS AS (place IS NOT NULL) STORED
);
CREATE INDEX results_event_time_idx ON results (eventstroke, eventdistance, eventcourse, eventtime);
CREATE INDEX results_swimmer_idx ON results (swimmer_id);
CREATE INDEX results_meet_idx ON results (meet_id);

CREATE TABLE relays (
    id            INTEGER PRIMARY KEY,
    meet_id       INTEGER NOT NULL REFERENCES meets (id),
    team_id       INTEGER NOT NULL REFERENCES teams (id),
    eventgender   TEXT NOT NULL CHECK (eventgender IN ('M', 'F')),
    eventdistance INTEGER NOT NULL,
    kind          TEXT NOT NULL CHECK (kind IN ('free', 'medley')),
    eventcourse   TEXT NOT NULL CHECK (eventcourse IN ('Y', 'L')),
    place         INTEGER,
    eventtime     NUMERIC(7, 2) NOT NULL CHECK (eventtime > 0)
);
CREATE INDEX relays_meet_idx ON relays (meet_id);
CREATE INDEX relays_team_idx ON relays (team_id);

CREATE TABLE relay_legs (
    relay_id   INTEGER NOT NULL REFERENCES relays (id) ON DELETE CASCADE,
    leg        INTEGER NOT NULL CHECK (leg BETWEEN 1 AND 4),
    swimmer_id INTEGER NOT NULL REFERENCES swimmers (id),
    legtime    NUMERIC(6, 2) NOT NULL,
    PRIMARY KEY (relay_id, leg)
);
CREATE INDEX relay_legs_swimmer_idx ON relay_legs (swimmer_id);

-- One row: where the data came from, and the settings that are not about one swimmer.
CREATE TABLE dataset (
    only_row    BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (only_row),
    source      TEXT NOT NULL,           -- 'sample' is the only kind the loader will replace
    version     TEXT NOT NULL,
    as_of       DATE NOT NULL,
    regions     JSONB NOT NULL,
    reference   JSON NOT NULL,           -- times worth 1000 points; JSON, not JSONB, keeps the events in order
    college     JSONB NOT NULL,          -- the college conferences and their last season
    loaded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row for each question sent to Claude, kept for a day, so the cost has a ceiling.
-- `visitor` is a keyed hash, not an address.
CREATE TABLE claude_reads (
    visitor TEXT NOT NULL,
    read_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX claude_reads_time_idx ON claude_reads (read_at);

ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE swimmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE meets ENABLE ROW LEVEL SECURITY;
ALTER TABLE results ENABLE ROW LEVEL SECURITY;
ALTER TABLE relays ENABLE ROW LEVEL SECURITY;
ALTER TABLE relay_legs ENABLE ROW LEVEL SECURITY;
ALTER TABLE dataset ENABLE ROW LEVEL SECURITY;
ALTER TABLE claude_reads ENABLE ROW LEVEL SECURITY;
