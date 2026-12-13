-- What happens to a lead after /api/lead stores it: the free audit is
-- delivered by hand, then the lead is qualified or not. src/lifecycle.mjs
-- holds the rules; tools/lead-status.mjs is the one way to record a step.
--
-- Each stamp is nullable: a lead that has not reached a step has no time for
-- it, and leads stored before this migration have no record at all. The
-- funnel report counts those as unrecorded, never as on time or late.
ALTER TABLE leads ADD COLUMN audit_delivered_at TEXT;
ALTER TABLE leads ADD COLUMN qualified_at TEXT;
ALTER TABLE leads ADD COLUMN disqualified_at TEXT;

-- One row per step a lead takes, with who recorded it. The unique index is the
-- dedupe: a step recorded twice (a retried command, two people at once) is one
-- row, and the status update below it only fires for the row that landed.
CREATE TABLE IF NOT EXISTS lead_transitions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id     INTEGER NOT NULL REFERENCES leads(id),
  from_status TEXT    NOT NULL,
  to_status   TEXT    NOT NULL,
  at          TEXT    NOT NULL,  -- ISO 8601 UTC
  by          TEXT    NOT NULL,  -- PHOENIX, CLYDE or CHUDI
  note        TEXT               -- 200 characters at most, no contact details
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_lead_transitions_once ON lead_transitions (lead_id, to_status);
CREATE INDEX IF NOT EXISTS idx_leads_delivered ON leads (audit_delivered_at) WHERE audit_delivered_at IS NOT NULL;
