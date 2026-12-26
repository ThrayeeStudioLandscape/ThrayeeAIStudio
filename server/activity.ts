import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";

export function logActivity(
  database: Database.Database,
  actorUserId: string | null,
  eventType: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown> = {},
): void {
  database.prepare(`
    INSERT INTO activity_logs (id, actor_user_id, event_type, target_type, target_id, details_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), actorUserId, eventType, targetType, targetId, JSON.stringify(details), new Date().toISOString());
}
