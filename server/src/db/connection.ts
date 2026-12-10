import fs from "node:fs"
import path from "node:path"
import { DatabaseSync, type StatementSync } from "node:sqlite"

export interface DbConnection {
  exec(sql: string): void
  prepare(sql: string): StatementSync
  pragma(sql: string): unknown
  transaction<T>(fn: () => T): T
  close(): void
}

export function openDatabase(databasePath: string): DbConnection {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true })
  }
  const db = new DatabaseSync(databasePath)
  db.exec("PRAGMA foreign_keys = ON;")
  db.exec("PRAGMA journal_mode = WAL;")
  db.exec("PRAGMA busy_timeout = 5000;")

  return {
    exec(sql: string) {
      db.exec(sql)
    },
    prepare(sql: string) {
      return db.prepare(sql)
    },
    pragma(sql: string) {
      return db.prepare(`PRAGMA ${sql}`).get()
    },
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN IMMEDIATE;")
      try {
        const result = fn()
        db.exec("COMMIT;")
        return result
      } catch (err) {
        try {
          db.exec("ROLLBACK;")
        } catch {
          /* Ignore rollback errors when already rolled back. */
        }
        throw err
      }
    },
    close() {
      db.close()
    },
  }
}
