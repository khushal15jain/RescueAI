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
  `;

  await rawExecutor.query(ddl);
}
