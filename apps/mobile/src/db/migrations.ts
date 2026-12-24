import type { Db } from "./driver";
import { TIMED_LIBRARY } from "./library/measures";
import { ML_EVALUATION_SQL } from "./mlEvaluationSchema";
import { collapseDuplicatePrograms } from "./collapsePrograms";
import { applyTolerant, repairSchema } from "./schemaHeal";

/**
 * Schema. Conventions for every table (so sync can come later without a rewrite):
 *   id TEXT PRIMARY KEY  (client-generated UUID v4)
 *   created_at / updated_at INTEGER (unix ms)
 *   deleted_at INTEGER NULL (soft delete; rows are never physically removed by the app)
 * The spec's `set` table is called `workout_set` because SET is an SQL keyword.
 */
const TS = `created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER`;
const EQUIP = `('dumbbell','barbell','plate','cable','machine','assisted')`;
const SETUP = `('free','assisted','bodyweight_plus_added')`;

export type Migration = { version: number; name: string; sql: string; /** A data step in code that runs in the same transaction, after the SQL. */ run?: (db: Db) => Promise<void> };
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: "initial schema",
    sql: `
CREATE TABLE setting (
  id TEXT PRIMARY KEY, value TEXT NOT NULL, ${TS}
);

CREATE TABLE gym (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  is_sample INTEGER NOT NULL DEFAULT 0,
  ${TS}
);

-- What loads exist for one equipment type in one gym: an explicit list (dumbbell pairs) or an increment grid.
CREATE TABLE gym_load (
  id TEXT PRIMARY KEY,
  gym_id TEXT NOT NULL REFERENCES gym(id),
  equipment TEXT NOT NULL CHECK (equipment IN ${EQUIP}),
  loads_json TEXT,
  increment REAL,
  min_load REAL,
  max_load REAL,
  ${TS},
  CHECK (loads_json IS NOT NULL OR increment IS NOT NULL)
);
CREATE UNIQUE INDEX gym_load_one_per_type ON gym_load(gym_id, equipment) WHERE deleted_at IS NULL;

CREATE TABLE exercise (
  id TEXT PRIMARY KEY,
  seed_key TEXT,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  aliases_ar_json TEXT NOT NULL DEFAULT '[]',
  pattern TEXT NOT NULL,
  equipment TEXT NOT NULL CHECK (equipment IN ${EQUIP}),
  setup TEXT NOT NULL DEFAULT 'free' CHECK (setup IN ${SETUP}),
  is_sample INTEGER NOT NULL DEFAULT 0,
  ${TS}
);
CREATE UNIQUE INDEX exercise_seed_key ON exercise(seed_key) WHERE seed_key IS NOT NULL AND deleted_at IS NULL;

-- One history stream per exercise + gym + setup. Streams never mix.
CREATE TABLE exercise_line (
  id TEXT PRIMARY KEY,
  exercise_id TEXT NOT NULL REFERENCES exercise(id),
  gym_id TEXT NOT NULL REFERENCES gym(id),
  setup TEXT NOT NULL CHECK (setup IN ${SETUP}),
  ${TS}
);
CREATE UNIQUE INDEX exercise_line_unique ON exercise_line(exercise_id, gym_id, setup) WHERE deleted_at IS NULL;

CREATE TABLE programme (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, is_sample INTEGER NOT NULL DEFAULT 0, ${TS}
);
-- Versions keep old sessions readable when the programme is edited.
CREATE TABLE programme_version (
  id TEXT PRIMARY KEY,
  programme_id TEXT NOT NULL REFERENCES programme(id),
  version INTEGER NOT NULL,
  ${TS}
);
CREATE UNIQUE INDEX programme_version_unique ON programme_version(programme_id, version) WHERE deleted_at IS NULL;
CREATE TABLE programme_day (
  id TEXT PRIMARY KEY,
  programme_version_id TEXT NOT NULL REFERENCES programme_version(id),
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  ${TS}
);
CREATE TABLE programme_day_exercise (
  id TEXT PRIMARY KEY,
  programme_day_id TEXT NOT NULL REFERENCES programme_day(id),
  exercise_id TEXT NOT NULL REFERENCES exercise(id),
  position INTEGER NOT NULL,
  sets INTEGER NOT NULL,
  rep_min INTEGER NOT NULL,
  rep_max INTEGER NOT NULL,
  is_goal_lift INTEGER NOT NULL DEFAULT 0,
  track_effort INTEGER NOT NULL DEFAULT 0,
  ${TS}
);

CREATE TABLE session (
  id TEXT PRIMARY KEY,
  programme_version_id TEXT NOT NULL REFERENCES programme_version(id),
  programme_day_id TEXT NOT NULL REFERENCES programme_day(id),
  gym_id TEXT NOT NULL REFERENCES gym(id),
  status TEXT NOT NULL CHECK (status IN ('planned','in_progress','finished','skipped')),
  planned_for TEXT,
  started_at INTEGER,
  finished_at INTEGER,
  ${TS}
);
-- At most one open (planned or in-progress) session per programme day: re-opening never duplicates it.
CREATE UNIQUE INDEX session_one_open_per_day ON session(programme_day_id)
  WHERE status IN ('planned','in_progress') AND deleted_at IS NULL;

CREATE TABLE workout_set (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id),
  exercise_id TEXT NOT NULL REFERENCES exercise(id),
  line_id TEXT NOT NULL REFERENCES exercise_line(id),
  position INTEGER NOT NULL,
  load REAL NOT NULL,
  reps INTEGER NOT NULL,
  rir REAL,
  is_warmup INTEGER NOT NULL DEFAULT 0,
  tags_json TEXT NOT NULL DEFAULT '[]',
  outlier_status TEXT NOT NULL DEFAULT 'none' CHECK (outlier_status IN ('none','unconfirmed','confirmed','rejected')),
  ${TS}
);
CREATE INDEX workout_set_session ON workout_set(session_id);
CREATE INDEX workout_set_line ON workout_set(line_id);

CREATE TABLE goal (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('lift','bodyweight','muscle')),
  exercise_id TEXT REFERENCES exercise(id),
  target_load REAL,
  target_reps INTEGER,
  target_weight_kg REAL,
  target_date TEXT,
  note TEXT,
  ${TS}
);
CREATE TABLE bodyweight_entry (
  id TEXT PRIMARY KEY, weight_kg REAL NOT NULL, measured_at INTEGER NOT NULL, ${TS}
);

-- The next-session target written for an exercise, and what the lifter did with it.
CREATE TABLE target (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id),
  exercise_id TEXT NOT NULL REFERENCES exercise(id),
  line_id TEXT NOT NULL REFERENCES exercise_line(id),
  load REAL,
  reps INTEGER,
  target_rir REAL,
  quality TEXT,
  planned_sets INTEGER,
  currency TEXT NOT NULL CHECK (currency IN ('reps','effort','quality','load','none')),
  jump_kind TEXT,
  rule_version TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT 'rule' CHECK (path IN ('rule','model')),
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','accepted','edited','rejected')),
  reason_key TEXT NOT NULL,
  reason_params_json TEXT NOT NULL DEFAULT '{}',
  confidence TEXT NOT NULL,
  edited_load REAL,
  ${TS}
);
CREATE INDEX target_session ON target(session_id);

-- The inputs behind every material suggestion ("Why this weight?" reads this).
CREATE TABLE decision_log (
  id TEXT PRIMARY KEY,
  target_id TEXT NOT NULL REFERENCES target(id),
  rule_version TEXT NOT NULL,
  path TEXT NOT NULL CHECK (path IN ('rule','model')),
  inputs_json TEXT NOT NULL,
  ${TS}
);
CREATE INDEX decision_log_target ON decision_log(target_id);

CREATE TABLE rejection_memory (
  id TEXT PRIMARY KEY,
  line_id TEXT NOT NULL REFERENCES exercise_line(id),
  jump_kind TEXT NOT NULL,
  count INTEGER NOT NULL,
  last_rejected_at INTEGER NOT NULL,
  ${TS}
);
CREATE UNIQUE INDEX rejection_memory_unique ON rejection_memory(line_id, jump_kind) WHERE deleted_at IS NULL;
`,
  },
  {
    version: 2,
    name: "per-lift rep ceiling",
    // NULL = use the default for the kind of lift (10 upper, 12 legs, 15 lateral raises, or the lifter's edited defaults).
    sql: `ALTER TABLE programme_day_exercise ADD COLUMN rep_ceiling INTEGER CHECK (rep_ceiling IS NULL OR (rep_ceiling >= 1 AND rep_ceiling <= 100));`,
  },
  {
    version: 3,
    name: "history import",
    sql: `
-- 'import_history' is a hidden programme that only holds imported sessions (sessions need a programme day). It is never listed,
-- never active and never planned from.
ALTER TABLE programme ADD COLUMN kind TEXT NOT NULL DEFAULT 'user' CHECK (kind IN ('user','import_history'));

CREATE TABLE import_batch (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('hevy','strong')),
  file_name TEXT,
  gym_id TEXT NOT NULL REFERENCES gym(id),
  workouts INTEGER NOT NULL,
  sets INTEGER NOT NULL,
  ${TS}
);

-- The lifter's answer to "which exercise is this title?", remembered per source so a second file does not ask again.
CREATE TABLE import_mapping (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('hevy','strong')),
  source_title TEXT NOT NULL,
  exercise_id TEXT NOT NULL REFERENCES exercise(id),
  ${TS}
);
CREATE UNIQUE INDEX import_mapping_unique ON import_mapping(source, source_title) WHERE deleted_at IS NULL;

-- source|start|title of the workout: importing the same file twice finds the key and adds nothing.
ALTER TABLE session ADD COLUMN import_key TEXT;
ALTER TABLE session ADD COLUMN import_batch_id TEXT REFERENCES import_batch(id);
CREATE UNIQUE INDEX session_import_key ON session(import_key) WHERE import_key IS NOT NULL AND deleted_at IS NULL;
`,
  },
  {
    version: 4,
    name: "weekly review",
    sql: `
-- One review per training week. inputs_json = what the rule saw, review_json = what it proposed, applied_json = what the lifter's tap changed (null if nothing).
CREATE TABLE weekly_review (
  id TEXT PRIMARY KEY,
  week_start TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  inputs_json TEXT NOT NULL,
  review_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','edited','skipped')),
  applied_json TEXT,
  decided_at INTEGER,
  ${TS}
);
CREATE UNIQUE INDEX weekly_review_week ON weekly_review(week_start) WHERE deleted_at IS NULL;
`,
  },
  {
    version: 5,
    name: "short week",
    sql: `
-- A one-week programme rebuild ("I can train 3 days" / "I have 35 minutes"). original_version_id comes back after the week or on undo.
-- Every change is a new programme version, so old sessions stay readable. cuts_json = the list the lifter saw before saving.
CREATE TABLE short_week (
  id TEXT PRIMARY KEY,
  programme_id TEXT NOT NULL REFERENCES programme(id),
  original_version_id TEXT NOT NULL REFERENCES programme_version(id),
  short_version_id TEXT NOT NULL REFERENCES programme_version(id),
  week_start TEXT NOT NULL,
  days INTEGER NOT NULL,
  minutes INTEGER,
  cuts_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended','undone','superseded')),
  restored_version_id TEXT REFERENCES programme_version(id),
  ended_at INTEGER,
  ${TS}
);
CREATE UNIQUE INDEX short_week_one_active ON short_week(programme_id) WHERE status = 'active' AND deleted_at IS NULL;
`,
  },
  {
    version: 6,
    name: "session_exercise",
    sql: `
-- Per-workout changes to ONE programme slot of the open workout (v0.9.0 logger): the lifter removed the exercise, swapped it for another
-- one for today only, wrote a note, or switched its rest timer off. The programme itself is never changed by any of this.
CREATE TABLE session_exercise (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id),
  slot_exercise_id TEXT NOT NULL REFERENCES exercise(id),
  removed INTEGER NOT NULL DEFAULT 0,
  replaced_by TEXT REFERENCES exercise(id),
  note TEXT,
  rest_off INTEGER NOT NULL DEFAULT 0,
  ${TS}
);
CREATE UNIQUE INDEX session_exercise_slot ON session_exercise(session_id, slot_exercise_id) WHERE deleted_at IS NULL;
`,
  },
  {
    version: 7,
    name: "added exercises and supersets",
    sql: `
-- added = 1: an exercise the lifter added to today's workout that is not in the programme day (slot_exercise_id is then the exercise itself;
-- position orders the added ones). superset_group: exercises of one workout that share the same value are a superset (shown next to each
-- other; the rest timer starts after the last one). Neither changes the programme.
ALTER TABLE session_exercise ADD COLUMN added INTEGER NOT NULL DEFAULT 0;
ALTER TABLE session_exercise ADD COLUMN position INTEGER;
ALTER TABLE session_exercise ADD COLUMN superset_group TEXT;
`,
  },
  {
    version: 8,
    name: "backup and sync",
    sql: `
-- Opt-in backup/sync bookkeeping. NOTHING here is exported in the backup file or synced; "delete everything" and "restore" disconnect sync.
-- sync_state: key/value (enabled, account_id, device_token, recovery_code, cursor, last_sync_at, last_error, ...).
CREATE TABLE sync_state (id TEXT PRIMARY KEY, value TEXT NOT NULL);
-- The version (updated_at:deleted_at) of every row the server is known to have. A row whose current version differs is "dirty".
CREATE TABLE sync_row_state (tbl TEXT NOT NULL, row_id TEXT NOT NULL, version TEXT NOT NULL, PRIMARY KEY (tbl, row_id));
-- Events built but not yet acknowledged. The event id stays the same across retries, so re-sending is always safe.
CREATE TABLE sync_outbox (
  event_id TEXT PRIMARY KEY, tbl TEXT NOT NULL, row_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, data TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX sync_outbox_row ON sync_outbox(tbl, row_id);
-- Rows received from the server that could not be applied yet: waiting_parent (its parent row has not arrived), conflict (a local unique
-- rule refuses it, e.g. a second open workout for the same day), newer_app (it has columns this app version does not know).
CREATE TABLE sync_parked (
  tbl TEXT NOT NULL, row_id TEXT NOT NULL, seq INTEGER NOT NULL,
  updated_at INTEGER NOT NULL, deleted_at INTEGER, data TEXT NOT NULL, reason TEXT NOT NULL, detail TEXT,
  PRIMARY KEY (tbl, row_id)
);
`,
  },
  {
    version: 9,
    name: "time and distance exercises",
    sql: `
-- How an exercise is counted: reps (default, everything that existed before), time (a hold, seconds) or distance (a carry, metres).
-- A timed or distance set stores reps = 1 (one hold / one carry) so every reps-based query keeps working, plus duration_s / distance_m.
ALTER TABLE exercise ADD COLUMN measure TEXT NOT NULL DEFAULT 'reps' CHECK (measure IN ('reps','time','distance'));
ALTER TABLE workout_set ADD COLUMN duration_s INTEGER CHECK (duration_s IS NULL OR (duration_s >= 1 AND duration_s <= 3600));
ALTER TABLE workout_set ADD COLUMN distance_m REAL CHECK (distance_m IS NULL OR (distance_m > 0 AND distance_m <= 5000));
-- The next-session target of a timed or distance exercise (reps is NULL then).
ALTER TABLE target ADD COLUMN duration_s INTEGER;
ALTER TABLE target ADD COLUMN distance_m REAL;
-- Existing library rows that are really holds or carries become timed ONLY when the lifter has no logged set and no programme slot for them,
-- so nothing already planned or done changes meaning. The lifter can switch the others in the programme editor.
${Object.entries(TIMED_LIBRARY)
  .map(
    ([k, m]) => `UPDATE exercise SET measure = '${m}' WHERE seed_key = '${k}' AND deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM workout_set ws WHERE ws.exercise_id = exercise.id)
  AND NOT EXISTS (SELECT 1 FROM programme_day_exercise pde WHERE pde.exercise_id = exercise.id)
  AND NOT EXISTS (SELECT 1 FROM session_exercise se WHERE se.slot_exercise_id = exercise.id OR se.replaced_by = exercise.id);`,
  )
  .join("\n")}
`,
  },
  {
    version: 10,
    name: "top set + back-offs",
    sql: `
-- Per program exercise: NULL = straight sets (every planned set must reach the top; what every row meant before this version). n >= 1 = a top set
-- + back-off prescription: only the n heaviest sets are judged for progression, the lighter sets after them are back-offs and never block it.
-- Existing rows keep NULL, so nothing already planned or done changes meaning.
ALTER TABLE programme_day_exercise ADD COLUMN top_sets INTEGER CHECK (top_sets IS NULL OR (top_sets >= 1 AND top_sets <= 11));
`,
  },
  {
    version: 11,
    name: "weights set per exercise",
    sql: `
-- Per exercise: the weights the lifter says exist for it, as JSON in kilograms {"loads":[..]} or {"increment":..,"min":..,"max":..}.
-- NULL (every existing row) = the gym's grid for the exercise's equipment, exactly as before, so no existing target or decision changes.
ALTER TABLE exercise ADD COLUMN load_spec_json TEXT;
`,
  },
  { version: 12, name: "local experimental ML evaluation", sql: ML_EVALUATION_SQL },
  {
    version: 13,
    name: "pausable workout duration",
    sql: `
-- Accumulated paused milliseconds and the instant the duration clock was paused (NULL = running).
-- Existing sessions keep paused_ms = 0 and paused_at NULL, so finished history duration is unchanged.
ALTER TABLE session ADD COLUMN paused_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE session ADD COLUMN paused_at INTEGER;
`,
  },
  {
    version: 14,
    name: "import source kind",
    sql: `
-- FitNotes / generic CSV keep CHECK(source in hevy|strong) and record the real format here (NULL = the CHECK source).
ALTER TABLE import_batch ADD COLUMN source_kind TEXT;
`,
  },
  {
    version: 15,
    name: "evidence-first achievements",
    sql: `
-- Logical training day stamped at log time (local calendar date, rolling at 04:00). Existing finished rows get one stamp from finished_at; the app never recomputes it later.
ALTER TABLE session ADD COLUMN local_calendar_date TEXT;
UPDATE session SET local_calendar_date = date(finished_at / 1000, 'unixepoch', 'localtime', '-4 hours')
 WHERE status = 'finished' AND finished_at IS NOT NULL AND local_calendar_date IS NULL;

CREATE TABLE user_achievements (
  id TEXT PRIMARY KEY,
  badge_id TEXT NOT NULL,
  rule_version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('locked','in_progress','earned','revoked_by_edit')),
  progress_current REAL,
  progress_target REAL,
  earned_at_utc INTEGER,
  earned_local_date TEXT,
  primary_session_id TEXT,
  primary_set_id TEXT,
  evidence_payload_json TEXT,
  is_backfilled INTEGER NOT NULL DEFAULT 0,
  celebrated_at_utc INTEGER,
  ${TS}
);
CREATE INDEX user_achievements_badge ON user_achievements(badge_id) WHERE deleted_at IS NULL;
CREATE INDEX user_achievements_status ON user_achievements(status) WHERE deleted_at IS NULL;

CREATE TABLE achievement_audit_log (
  id TEXT PRIMARY KEY,
  achievement_id TEXT NOT NULL,
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at INTEGER NOT NULL
);
`,
  },
  {
    version: 16,
    name: "quests, pins, machine line loads",
    sql: `
-- Per-machine available weights at a gym (this exercise + gym + setup). Null = exercise then gym grid.
ALTER TABLE exercise_line ADD COLUMN load_spec_json TEXT;

CREATE TABLE user_quest (
  id TEXT PRIMARY KEY,
  month TEXT NOT NULL,
  offer_json TEXT NOT NULL,
  picked_kind TEXT,
  picked_payload_json TEXT,
  swapped_at_utc INTEGER,
  status TEXT NOT NULL CHECK (status IN ('offered','picked','completed','abandoned')),
  progress_current REAL,
  progress_target REAL,
  completed_session_id TEXT,
  completed_at_utc INTEGER,
  ${TS}
);
CREATE UNIQUE INDEX user_quest_month ON user_quest(month) WHERE deleted_at IS NULL;

CREATE TABLE lift_pin (
  id TEXT PRIMARY KEY,
  exercise_id TEXT NOT NULL REFERENCES exercise(id),
  equipment TEXT,
  setup TEXT,
  gym_id TEXT,
  load REAL NOT NULL,
  reps INTEGER NOT NULL,
  reached_at_utc INTEGER,
  reached_session_id TEXT,
  reached_set_id TEXT,
  ${TS}
);
CREATE INDEX lift_pin_exercise ON lift_pin(exercise_id) WHERE deleted_at IS NULL;
`,
  },
  {
    version: 17,
    name: "session readiness and focus-block pins",
    sql: `
-- Optional session flag: normal/fatigued/returning. Null = normal / cleared. Never a recovery percentage.
ALTER TABLE session ADD COLUMN readiness TEXT;
-- 4–6 week focus block on a pin. Null = default 4 weeks from the pin's created_at week when first read.
ALTER TABLE lift_pin ADD COLUMN weeks INTEGER;
ALTER TABLE lift_pin ADD COLUMN started_week TEXT;
`,
  },
  {
    version: 18,
    name: "weekly review applies to the program",
    sql: `
-- An accepted weekly change (easier week / one more exposure / two-week variation) saved as a temporary program version, like the deload
-- "sets" mode. original_version_id comes back at ends_at or on undo (as a NEW version: versions are never deleted). All NULL for a decision
-- that was only recorded. ended_at / ended_how: when and how the change ended (ended / undone / kept_edits / restored).
ALTER TABLE weekly_review ADD COLUMN original_version_id TEXT REFERENCES programme_version(id);
ALTER TABLE weekly_review ADD COLUMN applied_version_id TEXT REFERENCES programme_version(id);
ALTER TABLE weekly_review ADD COLUMN ends_at INTEGER;
ALTER TABLE weekly_review ADD COLUMN ended_at INTEGER;
ALTER TABLE weekly_review ADD COLUMN ended_how TEXT;
`,
  },
  {
    version: 19,
    name: "session feel",
    sql: `
-- How the whole session felt, asked on Finish: smooth / target / heavy (a session-RPE style answer). Null = not answered or cleared.
ALTER TABLE session ADD COLUMN feel TEXT;
`,
  },
  {
    version: 20,
    name: "apple health workout uuid",
    sql: `
-- The Apple Health workout written for this session (opt-in export). Set once; null = not written.
ALTER TABLE session ADD COLUMN health_uuid TEXT;
`,
  },
];

MIGRATIONS.push({
  version: 21,
  name: "permanent collection and explicit target versions",
  sql: `
ALTER TABLE lift_pin ADD COLUMN explicit_target INTEGER NOT NULL DEFAULT 0;
ALTER TABLE workout_set ADD COLUMN identity_reliable INTEGER NOT NULL DEFAULT 1;
-- A generic custom import title is not an exact exercise variation. It still contributes training dates.
UPDATE workout_set SET identity_reliable = 0, updated_at = updated_at + 1
 WHERE identity_reliable != 0 AND session_id IN (SELECT id FROM session WHERE import_key IS NOT NULL)
 AND exercise_id IN (SELECT id FROM exercise WHERE seed_key IS NULL AND lower(trim(name_en)) IN ('press','row','curl','raise','extension','pull','push','squat','deadlift'));
-- Old target timestamps do not prove intent. Only new explicit saves set this bit.
-- Retain every old award, anchor and payload. Collection v2 replays into separate IDs.
UPDATE user_achievements SET celebrated_at_utc = COALESCE(celebrated_at_utc, earned_at_utc, created_at)
 WHERE rule_version < 2 AND status = 'earned';
`,
});

MIGRATIONS.push({
  version: 22,
  name: "one entry per saved program",
  sql: `
-- Programs that share a name are one program to the lifter. Folded into one by collapseDuplicatePrograms (code, same transaction):
-- the active (else newest) one is kept, the others' versions move under it, nothing is deleted.
`,
  run: (db) => collapseDuplicatePrograms(db).then(() => undefined),
});

MIGRATIONS.push({
  version: 23,
  name: "set cap for a swapped exercise",
  sql: `
-- set_cap: how many working sets this slot shows today. Set when the lifter swaps an exercise part-way through: the logged sets stay
-- on the original (cap = how many it has) and the rest of the sets move to the replacement. Null = the program's own set count.
ALTER TABLE session_exercise ADD COLUMN set_cap INTEGER;
`,
});

MIGRATIONS.push({
  version: 24,
  name: "feeling tired for one session",
  sql: `
-- tired: the lifter tapped "Feeling tired" in this workout. This session only (never carried to the next one): today's unlogged sets are
-- eased like Ease In stage 1, and the session is left out of progression like an Ease In session. 0 = not tired.
ALTER TABLE session ADD COLUMN tired INTEGER NOT NULL DEFAULT 0;
`,
});

MIGRATIONS.push({
  version: 25,
  name: "warm-ups added by the lifter for one exercise in one session",
  sql: `
-- warmups_added: the lifter tapped "Add warm-ups" in this exercise's menu in this workout. Warm-up rows are never added on their own;
-- while this is 1, the gray placeholder warm-ups show above the working sets, also after the logger is reopened. 0 = not added (or removed).
ALTER TABLE session_exercise ADD COLUMN warmups_added INTEGER NOT NULL DEFAULT 0;
`,
});

MIGRATIONS.push({
  version: 26,
  name: "folders for saved splits",
  sql: `
-- One level of folders the lifter makes on Saved splits. A folder only groups saved splits: it never changes a split or its history.
CREATE TABLE split_folder (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  ${TS}
);
-- Which folder a saved split sits in. At most one live row per split (one level, one folder). No live row = unfiled.
-- programme_id deliberately has NO foreign key: an older app version that has not got this table yet cannot clear it when it removes a
-- program row (sample cleanup), and a foreign key would then block that removal. Readers ignore rows whose split is gone.
CREATE TABLE split_folder_item (
  id TEXT PRIMARY KEY,
  folder_id TEXT NOT NULL REFERENCES split_folder(id),
  programme_id TEXT NOT NULL,
  ${TS}
);
CREATE UNIQUE INDEX split_folder_item_one_folder ON split_folder_item(programme_id) WHERE deleted_at IS NULL;
CREATE INDEX split_folder_item_folder ON split_folder_item(folder_id);
-- Existing saved splits get no rows here, so after the update every one of them is still there, unfiled.
`,
  run: async (db) => {
    // A phone still on an older app version skips rows of tables it does not know (split_folder, split_folder_item) but still moves its
    // sync cursor past them. Reading from the start once after this update fetches those folder rows. Applying rows again is safe
    // (same row ids, last write wins), so nothing is duplicated.
    await db.run("UPDATE sync_state SET value = '0' WHERE id = 'cursor'");
  },
});

MIGRATIONS.push({
  version: 27,
  name: "saved one-off workouts",
  sql: `
-- A generated single workout the lifter saved for later. The full prescription (exercises, sets, reps, mode, style, tired) lives in plan_json
-- so starting it later is the same as starting it right after generating. It is not a weekly split and never becomes the current program.
CREATE TABLE saved_one_off (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  plan_json TEXT NOT NULL,
  ${TS}
);
`,
  run: async (db) => {
    // Same rule as migration 26: an older app skips rows of tables it does not know (saved_one_off) but still moves its sync cursor past
    // them. Reading from the start once after this update fetches those saved workouts. Applying rows again is safe (same row ids).
    await db.run("UPDATE sync_state SET value = '0' WHERE id = 'cursor'");
  },
});

MIGRATIONS.push({
  version: 28,
  name: "training style for programs, workouts and sessions",
  sql: `
-- Optional high volume / high intensity choice. No row = unset, so existing programs keep their stored sets, reps and loads.
-- scope + target_id: programme (whole program), programme_day (one workout override), session (this workout, including a mid-session change),
-- saved_one_off (a saved generated workout). target_id has no foreign key: programme days are rewritten on every save, and an older app
-- that does not know this table must still be able to delete a program row.
CREATE TABLE training_style_setting (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('programme','programme_day','session','saved_one_off')),
  target_id TEXT NOT NULL,
  style TEXT NOT NULL CHECK (style IN ('intensity','volume')),
  ${TS}
);
CREATE UNIQUE INDEX training_style_one ON training_style_setting(scope, target_id) WHERE deleted_at IS NULL;
CREATE INDEX training_style_target ON training_style_setting(target_id);
`,
  run: async (db) => {
    // Same rule as migrations 26 and 27: an older app skips rows of tables it does not know but still moves its sync cursor past them.
    await db.run("UPDATE sync_state SET value = '0' WHERE id = 'cursor'");
  },
});

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

/** The schema version the database is at and the one this app needs. `from` 0 = a brand-new database (nothing to protect). */
export async function migrationInfo(db: Db, migrations: readonly { version: number }[] = MIGRATIONS): Promise<{ from: number; to: number }> {
  const row = await db.get<{ user_version: number }>("PRAGMA user_version");
  return { from: Number(row?.user_version ?? 0), to: migrations[migrations.length - 1]!.version };
}

/**
 * The database on this phone was written by a NEWER GAIN than this one (for example: main was installed, then an older branch build went on
 * top). This app must not touch it: it does not know the newer tables, and it never downgrades. The data is intact; installing the newer
 * build opens it again.
 */
export class DbNewerError extends Error {
  readonly code = "db_newer";
  constructor(
    readonly from: number,
    readonly to: number,
  ) {
    super(`Database is newer (v${from}) than this app (v${to})`);
    this.name = "DbNewerError";
  }
}

/**
 * Applies pending migrations in order, each in its own transaction together with its `user_version` bump, so a failure (or the process
 * being killed) leaves the database at the last complete version, never half-migrated. Safety rule: callers take a backup first when
 * `migrationInfo` says `0 < from < to` (see preMigrate.ts).
 *
 * Self-healing (schemaHeal.ts): a migration skips a table / index / trigger / column that already exists, so a database that already has
 * part of a pending migration (another build, a half-run older migration) still updates instead of failing on "duplicate column". After the
 * numbered steps, structure that the version number claims but the file lacks is re-added (`repaired`). Only additions, never removals.
 */
export async function migrate(db: Db, migrations: readonly Migration[] = MIGRATIONS): Promise<{ from: number; to: number; repaired?: string[] }> {
  const { from, to } = await migrationInfo(db, migrations);
  if (from > to) throw new DbNewerError(from, to);
  let current = from;
  for (const m of migrations) {
    if (m.version <= current) continue;
    await db.transaction(async () => {
      await applyTolerant(db, m.sql);
      if (m.run) await m.run(db);
      await db.exec(`PRAGMA user_version = ${m.version}`);
    });
    current = m.version;
  }
  // Brand-new databases were just built from these same migrations; only an existing one can be missing something.
  const repaired = from > 0 ? await repairSchema(db, migrations.filter((m) => m.version <= current)) : [];
  return repaired.length ? { from, to: current, repaired } : { from, to: current };
}
