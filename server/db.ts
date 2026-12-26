import Database from "better-sqlite3";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve, join } from "node:path";

const migrationsDirectory = resolve("migrations");

export function createDatabase(databasePath: string): Database.Database {
  const resolvedPath = resolve(databasePath);
  mkdirSync(dirname(resolvedPath), { recursive: true });

  const database = new Database(resolvedPath);
  database.pragma("foreign_keys = ON");
  database.pragma("journal_mode = WAL");
  database.pragma("busy_timeout = 5000");
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      filename TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )
  `);

  const migrationFiles = readdirSync(migrationsDirectory)
    .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
    .sort();
  for (const filename of migrationFiles) {
    const version = Number(filename.match(/^\d+/)?.[0]);
    if (!Number.isSafeInteger(version)) throw new Error(`Invalid migration filename: ${filename}`);
    const applied = database.prepare("SELECT 1 FROM schema_migrations WHERE version = ?").get(version);
    if (applied) continue;

    const migration = readFileSync(join(migrationsDirectory, filename), "utf8");
    database.transaction(() => {
      database.exec(migration);
      database.prepare("INSERT INTO schema_migrations (version, filename, applied_at) VALUES (?, ?, ?)")
        .run(version, filename, new Date().toISOString());
    })();
  }
  return database;
}
