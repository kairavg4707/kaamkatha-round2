import { DatabaseSync } from "node:sqlite";
import { ensureDatabaseDirectory, DATABASE_PATH, DEMO_EMAIL, DEMO_PASSWORD } from "./config.js";

export type Db = DatabaseSync;

export function openDatabase(): Db {
  ensureDatabaseDirectory();
  const db = new DatabaseSync(DATABASE_PATH);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      display_name TEXT NOT NULL,
      username TEXT NOT NULL,
      profession TEXT NOT NULL DEFAULT 'Independent service professional',
      language TEXT NOT NULL DEFAULT 'en',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      phone TEXT,
      notes TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, name)
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      description TEXT NOT NULL,
      job_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      material_total_paise INTEGER NOT NULL DEFAULT 0 CHECK(material_total_paise >= 0),
      labour_paise INTEGER NOT NULL DEFAULT 0 CHECK(labour_paise >= 0),
      additional_costs_paise INTEGER NOT NULL DEFAULT 0 CHECK(additional_costs_paise >= 0),
      total_paise INTEGER NOT NULL DEFAULT 0 CHECK(total_paise >= 0),
      received_paise INTEGER NOT NULL DEFAULT 0 CHECK(received_paise >= 0),
      outstanding_paise INTEGER NOT NULL DEFAULT 0 CHECK(outstanding_paise >= 0),
      follow_up_date TEXT,
      client_key TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, client_key)
    );
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
      payment_date TEXT NOT NULL,
      method TEXT,
      status TEXT NOT NULL DEFAULT 'received',
      client_key TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, client_key)
    );
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS support_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT,
      message TEXT NOT NULL,
      reference_id TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
  `);
  seedDemo(db);
  return db;
}

function now() { return new Date().toISOString(); }

export function seedDemo(db: Db) {
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(DEMO_EMAIL) as { id: string } | undefined;
  if (existing) return;
  const userId = "demo-user";
  const createdAt = now();
  db.prepare("INSERT INTO users (id,email,password,display_name,username,profession,language,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(userId, DEMO_EMAIL, DEMO_PASSWORD, "Kairav", "kairav", "Independent service professional", "en", createdAt);
  const customer = db.prepare("INSERT INTO customers (user_id,name,notes,created_at) VALUES (?,?,?,?)")
    .run(userId, "Sharma ji", "Sample demo customer", createdAt);
  const customerId = Number(customer.lastInsertRowid);
  db.prepare(`INSERT INTO jobs
    (user_id,customer_id,description,job_date,status,material_total_paise,labour_paise,additional_costs_paise,total_paise,received_paise,outstanding_paise,follow_up_date,client_key,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    userId, customerId, "Sample kitchen tap and pipe fitting", new Date().toISOString().slice(0, 10), "sample", 25000, 65000, 0, 90000, 50000, 40000, null, "seed-sharma-sample", createdAt, createdAt
  );
}

export function resetDemo(db: Db) {
  const user = db.prepare("SELECT id FROM users WHERE email = ?").get(DEMO_EMAIL) as { id: string } | undefined;
  if (!user) { seedDemo(db); return; }
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM notifications WHERE user_id = ?").run(user.id);
    db.prepare("DELETE FROM reminders WHERE user_id = ?").run(user.id);
    db.prepare("DELETE FROM payments WHERE user_id = ?").run(user.id);
    db.prepare("DELETE FROM jobs WHERE user_id = ?").run(user.id);
    db.prepare("DELETE FROM customers WHERE user_id = ?").run(user.id);
    db.prepare("UPDATE users SET display_name = ?, username = ?, profession = ?, language = ? WHERE id = ?")
      .run("Kairav", "kairav", "Independent service professional", "en", user.id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  seedDemo(db);
}
