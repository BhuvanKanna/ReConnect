-- Who did what to whose record, and when (HIPAA asks for audit controls). Written by the API only;
-- nothing in the app reads it. Each row: the time, the account that acted, what it did, the patient
-- it concerned (if any) and the network address. Reads of a patient's data are logged at most once
-- an hour per sign-in, because the app refreshes every minute.
CREATE TABLE audit (
  at TEXT NOT NULL,
  actor_role TEXT NOT NULL,      -- provider, patient, or anon (sign-in attempts)
  actor_id TEXT,
  action TEXT NOT NULL,          -- login, login_failed, signup, logout, read, patient_add, patient_update, password_reset, plan_save, session_add, session_update, sessions_clear
  patient_id TEXT,
  ip TEXT
);
CREATE INDEX audit_at ON audit(at);
CREATE INDEX audit_patient ON audit(patient_id, at);
CREATE INDEX audit_actor ON audit(actor_id, at);
