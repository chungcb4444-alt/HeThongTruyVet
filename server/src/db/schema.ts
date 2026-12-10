import type { DbConnection } from "./connection.ts"

export function applySchema(db: DbConnection): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      unit_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('citizen', 'staff')),
      active INTEGER NOT NULL CHECK (active IN (0, 1)),
      password_hash TEXT NOT NULL,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id_hash TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      csrf_token TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clusters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      risk TEXT NOT NULL,
      score REAL NOT NULL,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      unit_id TEXT NOT NULL,
      submitted_by TEXT REFERENCES accounts(id),
      cluster_id TEXT REFERENCES clusters(id) ON DELETE SET NULL,
      account_norm TEXT NOT NULL DEFAULT '',
      phone_norm TEXT NOT NULL DEFAULT '',
      website_norm TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL,
      received_at TEXT,
      updated_at TEXT,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY,
      unit_id TEXT NOT NULL,
      assigned_to TEXT REFERENCES accounts(id),
      cluster_id TEXT REFERENCES clusters(id) ON DELETE SET NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      data_json TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS case_reports (
      case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE RESTRICT,
      PRIMARY KEY (case_id, report_id)
    );

    CREATE TABLE IF NOT EXISTS versions (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
      version_no INTEGER NOT NULL,
      state TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      data_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      unit_id TEXT,
      category TEXT NOT NULL,
      time TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      result TEXT NOT NULL,
      data_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_reports_account_norm ON reports(account_norm);
    CREATE INDEX IF NOT EXISTS idx_reports_phone_norm ON reports(phone_norm);
    CREATE INDEX IF NOT EXISTS idx_reports_website_norm ON reports(website_norm);
    CREATE INDEX IF NOT EXISTS idx_reports_cluster_id ON reports(cluster_id);
    CREATE INDEX IF NOT EXISTS idx_reports_unit_received ON reports(unit_id, received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cases_unit_assigned ON cases(unit_id, assigned_to);
    CREATE INDEX IF NOT EXISTS idx_versions_case_no ON versions(case_id, version_no);
    CREATE INDEX IF NOT EXISTS idx_logs_unit_seq ON logs(unit_id, seq DESC);
  `)
}
