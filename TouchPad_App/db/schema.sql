-- Touchpad database, version one. PostgreSQL 16.
--
-- Tables and columns keep SwimCloud's own names (gradhs, eventtime, dateofswim, ...) and
-- SwimCloud's own ids, so rows can be matched one-to-one with SwimCloud's records. The names
-- come from the fields SwimCloud's API returns, not from its real database, which we can't see.
--
-- Many swimmers are under 18. Photos, city, zip code, age and date of birth are deliberately
-- not stored, because no version one question needs them.

CREATE TABLE teams (
    id           INTEGER PRIMARY KEY,
    name         TEXT NOT NULL,
    abbr         TEXT NOT NULL,
    teamcode     TEXT NOT NULL,
    lsc          TEXT NOT NULL,          -- USA Swimming region, e.g. 'VA'
    state        TEXT,
    absolute_url TEXT                    -- path on swimcloud.com; NULL for sample data
);

CREATE TABLE swimmers (
    id           INTEGER PRIMARY KEY,
    display_name TEXT NOT NULL,
    first_name   TEXT NOT NULL,
    last_name    TEXT NOT NULL,
    gender       TEXT NOT NULL CHECK (gender IN ('M', 'F')),
    gradhs       INTEGER,                -- high school graduation year; about 1 in 10 are missing
    state        TEXT,                   -- home state, which is not always VA
    country      TEXT,
    absolute_url TEXT
);

CREATE TABLE meets (
    id           INTEGER PRIMARY KEY,
    name         TEXT NOT NULL,
    startdate    DATE NOT NULL,
    enddate      DATE NOT NULL,
    city         TEXT,
    state        TEXT,
    lsc          TEXT,
    absolute_url TEXT
);

-- Touchpad's own table: one row per load, so the page can say where its data came from.
CREATE TABLE imports (
    id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source       TEXT NOT NULL CHECK (source IN ('sample', 'swimcloud_web', 'swimcloud_api')),
    region       TEXT NOT NULL,          -- SwimCloud region key, e.g. 'lsc_VA'
    record_count INTEGER NOT NULL,
    loaded_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE results (
    id            INTEGER PRIMARY KEY,
    swimmer_id    INTEGER NOT NULL REFERENCES swimmers (id),
    meet_id       INTEGER NOT NULL REFERENCES meets (id),
    team_id       INTEGER REFERENCES teams (id),   -- team at the time of the swim; can be missing
    import_id     INTEGER NOT NULL REFERENCES imports (id),
    eventgender   TEXT NOT NULL,         -- 'M', 'F' or 'X' (mixed). Men swim in 'X' events too,
                                         -- so filter on swimmers.gender, never on this.
    eventdistance INTEGER NOT NULL,
    eventstroke   TEXT NOT NULL,         -- 1 free, 2 back, 3 breast, 4 fly, 5 IM
    eventcourse   TEXT NOT NULL,         -- 'Y' short course yards, 'L' long course, 'S' short course metres
    eventround    TEXT,                  -- FIN, PRE, SOP (swim-off) or TIM (timed final)
    eventtime     NUMERIC(7, 2) NOT NULL CHECK (eventtime > 0),   -- seconds
    seedtime      NUMERIC(7, 2),
    seedcourse    TEXT,                  -- only comparable with eventtime when it equals eventcourse
    dateofswim    DATE NOT NULL,
    place         TEXT,
    fina_points   NUMERIC(7, 2),
    legal         BOOLEAN NOT NULL,      -- false means disqualified
    is_valid      BOOLEAN NOT NULL       -- SwimCloud's "isValid"
);
CREATE INDEX results_event_time_idx ON results (eventstroke, eventdistance, eventcourse, eventtime);
CREATE INDEX results_swimmer_idx ON results (swimmer_id);

CREATE TABLE splits (
    result_id     INTEGER PRIMARY KEY REFERENCES results (id) ON DELETE CASCADE,
    splitdistance INTEGER,               -- e.g. 50
    splittimes    TEXT                   -- running totals in seconds: '25.59,54.62,83.73,113.28'
);

-- The only thing search reads. It is already limited to version one's event: men's 200
-- breaststroke, short course yards, legal swims. Adding events later means widening this view.
CREATE VIEW swim_results AS
SELECT r.id             AS result_id,
       s.id             AS swimmer_id,
       s.display_name   AS swimmer_name,
       s.gradhs         AS grad_year,
       s.absolute_url   AS swimmer_path,
       t.id             AS team_id,
       t.name           AS team_name,
       t.abbr           AS team_abbr,
       t.teamcode       AS team_code,
       m.id             AS meet_id,
       m.name           AS meet_name,
       m.absolute_url   AS meet_path,
       r.dateofswim     AS swim_date,
       r.eventtime      AS time_seconds,
       CASE WHEN r.seedcourse = r.eventcourse
            THEN r.seedtime - r.eventtime END AS drop_seconds,   -- positive means faster than seed
       r.fina_points    AS points
FROM results r
JOIN swimmers s ON s.id = r.swimmer_id
JOIN meets m    ON m.id = r.meet_id
LEFT JOIN teams t ON t.id = r.team_id
WHERE s.gender = 'M'
  AND r.eventstroke = '3' AND r.eventdistance = 200 AND r.eventcourse = 'Y'
  AND r.legal AND r.is_valid;
