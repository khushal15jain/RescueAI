import fs from "node:fs";
import path from "node:path";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import * as schema from "@shared/schema";

const { Pool } = pg;

export type AppDatabase =
  | ReturnType<typeof drizzlePg<typeof schema>>
  | ReturnType<typeof drizzlePglite<typeof schema>>;

let dbInstance: AppDatabase | null = null;
let rawExecutor: { query: (sql: string) => Promise<unknown> } | null = null;
let dbMode: "postgres" | "pglite" = "pglite";

export function getDbMode() {
  return dbMode;
}

export async function getDb(): Promise<AppDatabase> {
  if (dbInstance) return dbInstance;

  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    const useSsl =
      !databaseUrl.includes("sslmode=disable") &&
      (databaseUrl.includes("sslmode=require") ||
        process.env.NODE_ENV === "production");

    let pool = new Pool({
      connectionString: databaseUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    });

    try {
      await pool.query("SELECT 1");
    } catch (err: any) {
      if (
        useSsl &&
        typeof err?.message === "string" &&
        err.message.toLowerCase().includes("does not support ssl")
      ) {
        await pool.end().catch(() => {});
        pool = new Pool({ connectionString: databaseUrl, ssl: undefined });
        await pool.query("SELECT 1");
      } else {
        throw err;
      }
    }

    dbMode = "postgres";
    rawExecutor = {
      query: (sql: string) => pool.query(sql),
    };
    dbInstance = drizzlePg(pool, { schema });
    console.log("[DB] Connected to external PostgreSQL via DATABASE_URL");
  } else {
    const dataDir = path.resolve(process.cwd(), "data", "pgdata");
    fs.mkdirSync(dataDir, { recursive: true });
    const pglite = new PGlite(dataDir);
    await pglite.waitReady;
    dbMode = "pglite";
    rawExecutor = {
      query: (sql: string) => pglite.exec(sql),
    };
    dbInstance = drizzlePglite(pglite, { schema });
    console.log(
      `[DB] Using persistent embedded PostgreSQL (PGlite) at ${dataDir}`
    );
  }

  await ensureSchema();
  return dbInstance;
}

async function ensureSchema() {
  if (!rawExecutor) return;

  const ddl = `
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'citizen',
      phone TEXT NOT NULL DEFAULT '',
      is_demo BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS users_email_idx ON users (email);
    CREATE INDEX IF NOT EXISTS users_role_idx ON users (role);

    CREATE TABLE IF NOT EXISTS emergency_requests (
      id SERIAL PRIMARY KEY,
      emergency_code TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Medium',
      classification_method TEXT NOT NULL DEFAULT 'rule_based',
      affected_people INTEGER NOT NULL DEFAULT 1,
      contact_info TEXT NOT NULL DEFAULT '',
      latitude DOUBLE PRECISION NOT NULL,
      longitude DOUBLE PRECISION NOT NULL,
      address TEXT NOT NULL,
      image_url TEXT,
      status TEXT NOT NULL DEFAULT 'Submitted',
      reported_at TIMESTAMP NOT NULL DEFAULT NOW(),
      is_demo BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS emergencies_user_idx ON emergency_requests (user_id);
    CREATE INDEX IF NOT EXISTS emergencies_status_idx ON emergency_requests (status);
    CREATE INDEX IF NOT EXISTS emergencies_priority_idx ON emergency_requests (priority);
    CREATE INDEX IF NOT EXISTS emergencies_category_idx ON emergency_requests (category);

    CREATE TABLE IF NOT EXISTS rescue_teams (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      team_name TEXT NOT NULL,
      leader_name TEXT NOT NULL,
      contact TEXT NOT NULL,
      latitude DOUBLE PRECISION NOT NULL,
      longitude DOUBLE PRECISION NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 10,
      skills TEXT NOT NULL,
      availability TEXT NOT NULL DEFAULT 'available',
      is_demo BOOLEAN NOT NULL DEFAULT FALSE
    );
    CREATE INDEX IF NOT EXISTS rescue_teams_availability_idx ON rescue_teams (availability);
    CREATE INDEX IF NOT EXISTS rescue_teams_user_idx ON rescue_teams (user_id);

    CREATE TABLE IF NOT EXISTS volunteers (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      skills TEXT NOT NULL DEFAULT 'First Aid, Evacuation Support',
      availability TEXT NOT NULL DEFAULT 'available',
      location TEXT NOT NULL DEFAULT 'Not specified',
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      location_consent BOOLEAN NOT NULL DEFAULT FALSE,
      is_demo BOOLEAN NOT NULL DEFAULT FALSE
    );
    CREATE INDEX IF NOT EXISTS volunteers_user_idx ON volunteers (user_id);
    CREATE INDEX IF NOT EXISTS volunteers_availability_idx ON volunteers (availability);

    CREATE TABLE IF NOT EXISTS shelters (
      id SERIAL PRIMARY KEY,
      shelter_name TEXT NOT NULL,
      address TEXT NOT NULL,
      latitude DOUBLE PRECISION NOT NULL,
      longitude DOUBLE PRECISION NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 100,
      available_capacity INTEGER NOT NULL DEFAULT 100,
      is_demo BOOLEAN NOT NULL DEFAULT FALSE
    );

    CREATE TABLE IF NOT EXISTS resources (
      id SERIAL PRIMARY KEY,
      resource_name TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      location TEXT NOT NULL,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      availability TEXT NOT NULL DEFAULT 'available',
      is_demo BOOLEAN NOT NULL DEFAULT FALSE
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id SERIAL PRIMARY KEY,
      emergency_id INTEGER NOT NULL REFERENCES emergency_requests(id) ON DELETE CASCADE,
      team_id INTEGER REFERENCES rescue_teams(id) ON DELETE SET NULL,
      volunteer_id INTEGER REFERENCES volunteers(id) ON DELETE SET NULL,
      assigned_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assigned_at TIMESTAMP NOT NULL DEFAULT NOW(),
      status TEXT NOT NULL DEFAULT 'Assigned',
      notes TEXT NOT NULL DEFAULT '',
      is_demo BOOLEAN NOT NULL DEFAULT FALSE
    );
    CREATE INDEX IF NOT EXISTS assignments_emergency_idx ON assignments (emergency_id);
    CREATE INDEX IF NOT EXISTS assignments_team_idx ON assignments (team_id);
    CREATE INDEX IF NOT EXISTS assignments_volunteer_idx ON assignments (volunteer_id);

    CREATE TABLE IF NOT EXISTS ai_analysis (
      id SERIAL PRIMARY KEY,
      emergency_id INTEGER REFERENCES emergency_requests(id) ON DELETE CASCADE,
      analysis_type TEXT NOT NULL DEFAULT 'text_classification',
      category TEXT NOT NULL,
      priority TEXT NOT NULL,
      affected_people INTEGER,
      medical_required BOOLEAN NOT NULL DEFAULT FALSE,
      keywords TEXT NOT NULL DEFAULT '[]',
      explanation TEXT NOT NULL,
      classification_method TEXT NOT NULL,
      image_url TEXT,
      vision_labels TEXT,
      reviewed_by_admin BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS ai_analysis_emergency_idx ON ai_analysis (emergency_id);

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emergency_id INTEGER REFERENCES emergency_requests(id) ON DELETE SET NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id);
    CREATE INDEX IF NOT EXISTS notifications_read_idx ON notifications (is_read);
    CREATE TABLE IF NOT EXISTS rescue_updates (
      id SERIAL PRIMARY KEY,
      emergency_id INTEGER NOT NULL REFERENCES emergency_requests(id) ON DELETE CASCADE,
      assignment_id INTEGER REFERENCES assignments(id) ON DELETE SET NULL,
      team_id INTEGER REFERENCES rescue_teams(id) ON DELETE SET NULL,
      updated_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      newly_rescued INTEGER NOT NULL DEFAULT 0,
      newly_injured INTEGER NOT NULL DEFAULT 0,
      newly_missing INTEGER NOT NULL DEFAULT 0,
      team_status TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      idempotency_key TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS rescue_updates_emergency_idx ON rescue_updates (emergency_id);
    CREATE INDEX IF NOT EXISTS rescue_updates_team_idx ON rescue_updates (team_id);
    CREATE UNIQUE INDEX IF NOT EXISTS rescue_updates_idempotency_idx ON rescue_updates (idempotency_key);

    CREATE TABLE IF NOT EXISTS emergency_status_history (
      id SERIAL PRIMARY KEY,
      emergency_id INTEGER NOT NULL REFERENCES emergency_requests(id) ON DELETE CASCADE,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      changed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reason TEXT NOT NULL DEFAULT '',
      is_admin_override BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS status_history_emergency_idx ON emergency_status_history (emergency_id);

    CREATE TABLE IF NOT EXISTS medical_operations (
      id SERIAL PRIMARY KEY,
      emergency_id INTEGER NOT NULL REFERENCES emergency_requests(id) ON DELETE CASCADE,
      injured_count INTEGER NOT NULL DEFAULT 0,
      medical_urgency TEXT NOT NULL DEFAULT 'MODERATE',
      ambulance_required BOOLEAN NOT NULL DEFAULT FALSE,
      hospital_name TEXT NOT NULL DEFAULT '',
      hospital_address TEXT NOT NULL DEFAULT '',
      medical_status TEXT NOT NULL DEFAULT 'NONE',
      handover_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
      handover_confirmed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      handover_confirmed_at TIMESTAMP,
      notes TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS medical_ops_emergency_idx ON medical_operations (emergency_id);

    -- Safe incremental column migrations for existing databases
    ALTER TABLE emergency_requests ADD COLUMN IF NOT EXISTS rescued_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE emergency_requests ADD COLUMN IF NOT EXISTS injured_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE emergency_requests ADD COLUMN IF NOT EXISTS missing_count INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE emergency_requests ADD COLUMN IF NOT EXISTS remaining_count INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE emergency_requests ADD COLUMN IF NOT EXISTS rescue_progress_pct INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE emergency_requests ADD COLUMN IF NOT EXISTS reconciled_by_admin BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE emergency_requests ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
    ALTER TABLE emergency_requests ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
    CREATE UNIQUE INDEX IF NOT EXISTS emergencies_idempotency_idx ON emergency_requests (idempotency_key);

    ALTER TABLE rescue_teams ADD COLUMN IF NOT EXISTS operational_status TEXT NOT NULL DEFAULT 'AVAILABLE';
    ALTER TABLE rescue_teams ADD COLUMN IF NOT EXISTS last_gps_update TIMESTAMP;
    ALTER TABLE rescue_teams ADD COLUMN IF NOT EXISTS current_emergency_id INTEGER;
    CREATE INDEX IF NOT EXISTS rescue_teams_op_status_idx ON rescue_teams (operational_status);

    ALTER TABLE assignments ADD COLUMN IF NOT EXISTS rescued_by_team INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE assignments ADD COLUMN IF NOT EXISTS injured_by_team INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE assignments ADD COLUMN IF NOT EXISTS missing_by_team INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE assignments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW();

    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
    CREATE INDEX IF NOT EXISTS notifications_dedupe_idx ON notifications (dedupe_key);

    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS analysis_status TEXT NOT NULL DEFAULT 'completed';
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS provider_used TEXT;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS model_used TEXT;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS error_details TEXT;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS structured_result TEXT;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS human_verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS human_verified_at TIMESTAMP;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS human_corrected_category TEXT;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS human_corrected_severity TEXT;
    ALTER TABLE ai_analysis ADD COLUMN IF NOT EXISTS human_correction_notes TEXT;
    CREATE INDEX IF NOT EXISTS ai_analysis_user_idx ON ai_analysis (user_id);
    CREATE INDEX IF NOT EXISTS ai_analysis_image_idx ON ai_analysis (image_url);

    -- Safe non-destructive normalization of legacy statuses if present
    UPDATE emergency_requests SET status = 'REPORTED' WHERE status = 'Submitted';
    UPDATE emergency_requests SET status = 'UNDER_REVIEW' WHERE status = 'Under Review';
    UPDATE emergency_requests SET status = 'TEAM_ASSIGNED' WHERE status = 'Assigned';
    UPDATE emergency_requests SET status = 'RESCUE_IN_PROGRESS' WHERE status = 'Rescue in Progress';
    UPDATE emergency_requests SET status = 'RESCUE_COMPLETED' WHERE status = 'Resolved';
    UPDATE emergency_requests SET status = 'REJECTED' WHERE status = 'Rejected';

    UPDATE emergency_requests
      SET remaining_count = GREATEST(affected_people - rescued_count, 0),
          rescue_progress_pct = CASE
            WHEN affected_people > 0 THEN LEAST(100, ROUND((rescued_count::numeric / affected_people::numeric) * 100)::int)
            ELSE 0
          END
      WHERE rescued_count = 0 AND remaining_count = 1 AND affected_people > 1;

    UPDATE rescue_teams SET operational_status = 'AVAILABLE' WHERE availability = 'available' AND operational_status = 'AVAILABLE';
    UPDATE rescue_teams SET operational_status = 'RESCUE_IN_PROGRESS' WHERE availability = 'deployed' AND operational_status = 'AVAILABLE';

    UPDATE assignments SET status = 'ASSIGNED' WHERE status = 'Assigned';
    UPDATE assignments SET status = 'DISPATCHED' WHERE status = 'En Route';
    UPDATE assignments SET status = 'ARRIVED' WHERE status = 'On Site';
    UPDATE assignments SET status = 'RESCUE_COMPLETED' WHERE status = 'Completed';
    UPDATE assignments SET status = 'CANCELLED' WHERE status = 'Cancelled';
  `;

  await rawExecutor.query(ddl);
}
