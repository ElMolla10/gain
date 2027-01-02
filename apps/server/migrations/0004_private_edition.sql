-- Singleton, independent of sync accounts. Neither names nor welcome copy are stored here.
CREATE TABLE private_edition_claim (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  device_hash TEXT NOT NULL,
  claimed_at INTEGER NOT NULL
);
