-- What happens to a lead after /api/lead stores it: the free audit is
-- delivered by hand, then the lead is qualified or not. src/lifecycle.mjs
-- holds the rules; tools/lead-status.mjs is the one way to record a step.
--
-- Statement order is for recovery. Everything except the three ALTERs is safe
-- to run twice. If an apply stops partway, DEPLOYMENT.md says how to finish.
-- The schema_events row is written last, so its presence proves the whole
-- file landed, and it tells the funnel report when delivery started being
-- recorded.

-- One row per step a lead takes, with who recorded it and when it was
-- recorded. The unique index is the dedupe: a step recorded twice (a retried
-- command, two people at once) is one row. Deleting a lead (a privacy
-- request) deletes its log rows with it.
CREATE TABLE IF NOT EXISTS lead_transitions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id     INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  from_status TEXT    NOT NULL,
  to_status   TEXT    NOT NULL,
  at          TEXT    NOT NULL,  -- when the step happened, ISO 8601 UTC
  by          TEXT    NOT NULL,  -- PHOENIX, CLYDE or CHUDI
  note        TEXT,              -- 200 characters at most, no contact details
  recorded_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_lead_transitions_once ON lead_transitions (lead_id, to_status);

-- Each stamp is nullable: a lead that has not reached a step has no time for it.
ALTER TABLE leads ADD COLUMN audit_delivered_at TEXT;
ALTER TABLE leads ADD COLUMN qualified_at TEXT;
ALTER TABLE leads ADD COLUMN disqualified_at TEXT;
CREATE INDEX IF NOT EXISTS idx_leads_delivered ON leads (audit_delivered_at) WHERE audit_delivered_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS schema_events (
  name       TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
INSERT OR IGNORE INTO schema_events (name) VALUES ('0004_lead_lifecycle');
