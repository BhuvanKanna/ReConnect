-- ReConnect accounts and data (Cloudflare D1). Apply with:
--   npx wrangler d1 migrations apply reconnect --remote     (live)
--   npx wrangler d1 migrations apply reconnect --local      (wrangler dev)
CREATE TABLE providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE patients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  side TEXT NOT NULL DEFAULT 'right',
  enabled TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
-- Which providers have which patients on their list. A patient with no row is a new sign-up.
CREATE TABLE care (
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  PRIMARY KEY (patient_id, provider_id)
);
CREATE INDEX care_provider ON care(provider_id);
-- One 30-day plan per patient, stored as the app's plan JSON.
CREATE TABLE plans (
  patient_id TEXT PRIMARY KEY REFERENCES patients(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Finished exercises, stored as the app's session JSON; "at" (ISO time) is unique per patient.
CREATE TABLE sessions (
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (patient_id, at)
);
-- Sign-in tokens: only the SHA-256 of each token is kept.
CREATE TABLE tokens (
  hash TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  user_id TEXT NOT NULL,
  expires TEXT NOT NULL
);
CREATE INDEX tokens_user ON tokens(user_id);
