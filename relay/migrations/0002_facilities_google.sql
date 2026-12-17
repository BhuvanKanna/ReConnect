-- Facilities with join codes, Google sign-in, and limits on wrong guesses.
-- Every provider and patient belongs to one facility; a provider can see and plan for every patient at
-- their facility (this replaces the per-provider "care" lists and the New sign-ups step).
CREATE TABLE facilities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,      -- 8 characters, stored without the dash (shown as ABCD-2345)
  created_at TEXT NOT NULL
);
ALTER TABLE providers ADD COLUMN facility_id TEXT REFERENCES facilities(id);
ALTER TABLE patients ADD COLUMN facility_id TEXT REFERENCES facilities(id);
CREATE INDEX patients_facility ON patients(facility_id);

-- Google account id ("sub"). Accounts made with Google have an empty pass_hash, so no password works.
ALTER TABLE providers ADD COLUMN google_sub TEXT;
ALTER TABLE patients ADD COLUMN google_sub TEXT;
CREATE UNIQUE INDEX providers_google ON providers(google_sub);
CREATE UNIQUE INDEX patients_google ON patients(google_sub);

-- Wrong passwords and wrong facility codes, counted per login name and per network address.
CREATE TABLE attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at TEXT NOT NULL
);

DROP TABLE IF EXISTS care;
