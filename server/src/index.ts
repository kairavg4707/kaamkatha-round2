import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { z } from "zod";
import { openDatabase, resetDemo, type Db } from "./db.js";
import { APP_MODE, DEMO_EMAIL, DEMO_PASSWORD, PORT } from "./config.js";
import { extractJobDraft } from "./extract.js";
import { formatMoney, fromPaise, toPaise } from "./money.js";

const db = openDatabase();
const sessions = new Map<string, string>();
const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "1mb" }));

const staticDir = process.env.STATIC_DIR ?? resolve(process.cwd(), "app", "dist");
if (existsSync(staticDir)) {
  app.use(express.static(staticDir));
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api")) {
      res.sendFile(resolve(staticDir, "index.html"), (error) => {
        if (error) next(error);
      });
      return;
    }
    next();
  });
}

type AuthedRequest = Request & { userId?: string };
function currentUser(req: Request): string | null {
  const token = req.header("x-demo-session") ?? req.headers.cookie?.match(/kk_session=([^;]+)/)?.[1];
  return token ? sessions.get(token) ?? null : null;
}
function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const userId = currentUser(req);
  if (!userId) return res.status(401).json({ error: "Demo session required" });
  req.userId = userId;
  next();
}
function user(req: AuthedRequest) { return req.userId as string; }
function sendCookie(res: Response, token: string) {
  res.setHeader("Set-Cookie", `kk_session=${token}; Path=/; HttpOnly; SameSite=Lax`);
}
function today() { return new Date().toISOString().slice(0, 10); }
function serializeJob(row: any) {
  return {
    ...row,
    material_total: fromPaise(row.material_total_paise),
    labour: fromPaise(row.labour_paise),
    additional_costs: fromPaise(row.additional_costs_paise),
    total: fromPaise(row.total_paise),
    received: fromPaise(row.received_paise),
    outstanding: fromPaise(row.outstanding_paise),
    total_label: formatMoney(row.total_paise),
    outstanding_label: formatMoney(row.outstanding_paise)
  };
}
function getJob(db: Db, id: number, userId: string) {
  return db.prepare(`SELECT jobs.*, customers.name AS customer_name FROM jobs JOIN customers ON customers.id = jobs.customer_id WHERE jobs.id = ? AND jobs.user_id = ?`).get(id, userId) as any;
}
function refreshJobBalance(db: Db, jobId: number) {
  const job = db.prepare("SELECT total_paise FROM jobs WHERE id = ?").get(jobId) as { total_paise: number };
  const received = db.prepare("SELECT COALESCE(SUM(amount_paise),0) AS total FROM payments WHERE job_id = ? AND status = 'received'").get(jobId) as { total: number };
  const receivedPaise = Number(received.total);
  const outstanding = Math.max(0, Number(job.total_paise) - receivedPaise);
  db.prepare("UPDATE jobs SET received_paise = ?, outstanding_paise = ?, updated_at = ? WHERE id = ?").run(receivedPaise, outstanding, new Date().toISOString(), jobId);
}
function addNotification(db: Db, userId: string, type: string, message: string) {
  db.prepare("INSERT INTO notifications (user_id,type,message,created_at) VALUES (?,?,?,?)").run(userId, type, message, new Date().toISOString());
}

app.get("/api/health", (_req, res) => res.json({ status: "ok", mode: APP_MODE, database: "sqlite" }));
app.get("/api/integrations/status", (_req, res) => res.json({
  mode: APP_MODE,
  gemini: { configured: Boolean(process.env.GEMINI_API_KEY), label: process.env.GEMINI_API_KEY ? "Gemini connected" : "Gemini key not set — local extraction active." },
  elevenlabs: { configured: Boolean(process.env.ELEVENLABS_API_KEY), label: "Build-time sample audio only." },
  smtp: { configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USERNAME), label: process.env.SMTP_HOST ? "SMTP configured" : "Not configured — local demo notifications are active." }
}));

app.post("/api/auth/demo-login", (req, res) => {
  const body = z.object({ email: z.string().optional(), password: z.string().optional(), instant: z.boolean().optional() }).parse(req.body ?? {});
  if (body.instant || (body.email === DEMO_EMAIL && body.password === DEMO_PASSWORD)) {
    const row = db.prepare("SELECT id, email, display_name, username, profession, language FROM users WHERE email = ?").get(DEMO_EMAIL) as any;
    const token = crypto.randomBytes(24).toString("hex");
    sessions.set(token, row.id);
    sendCookie(res, token);
    return res.json({ user: row, session: token, demo: true });
  }
  return res.status(401).json({ error: "Invalid demo credentials" });
});
app.post("/api/auth/register", (req, res) => {
  const body = z.object({ name: z.string().min(2), username: z.string().min(2), profession: z.string().min(2), language: z.enum(["en", "hi"]).default("en"), email: z.string().email().optional(), password: z.string().min(6).optional() }).parse(req.body ?? {});
  const id = `user-${crypto.randomUUID()}`;
  const email = body.email ?? `${body.username.toLowerCase().replace(/[^a-z0-9]+/g, "-")}@kaamkatha.local`;
  try {
    db.prepare("INSERT INTO users (id,email,password,display_name,username,profession,language,created_at) VALUES (?,?,?,?,?,?,?,?)").run(id, email, body.password ?? "local-demo", body.name, body.username, body.profession, body.language, new Date().toISOString());
    const token = crypto.randomBytes(24).toString("hex");
    sessions.set(token, id); sendCookie(res, token);
    res.status(201).json({ user: { id, email, display_name: body.name, username: body.username, profession: body.profession, language: body.language }, session: token, demo: true });
  } catch { res.status(409).json({ error: "A local profile with that email or username already exists" }); }
});
app.post("/api/auth/logout", (req, res) => { const token = req.header("x-demo-session") ?? req.headers.cookie?.match(/kk_session=([^;]+)/)?.[1]; if (token) sessions.delete(token); res.setHeader("Set-Cookie", "kk_session=; Path=/; Max-Age=0"); res.json({ ok: true }); });
app.get("/api/auth/me", requireUser, (req: AuthedRequest, res) => { res.json({ user: db.prepare("SELECT id,email,display_name,username,profession,language FROM users WHERE id = ?").get(user(req)) }); });

app.post("/api/extract", requireUser, (req, res) => {
  const body = z.object({ transcript: z.string().min(1) }).parse(req.body ?? {});
  const draft = extractJobDraft(body.transcript);
  res.json({ draft, status: draft.needs_clarification ? "clarification_required" : "ready_for_review" });
});

app.get("/api/dashboard", requireUser, (req: AuthedRequest, res) => {
  const userId = user(req);
  const totals = db.prepare(`SELECT COUNT(*) AS jobs_completed, COALESCE(SUM(total_paise),0) AS charges, COALESCE(SUM(received_paise),0) AS received, COALESCE(SUM(outstanding_paise),0) AS outstanding FROM jobs WHERE user_id = ? AND status NOT IN ('cancelled', 'sample')`).get(userId) as any;
  const jobs = db.prepare(`SELECT jobs.*, customers.name AS customer_name FROM jobs JOIN customers ON customers.id = jobs.customer_id WHERE jobs.user_id = ? ORDER BY jobs.created_at DESC LIMIT 8`).all(userId).map(serializeJob);
  const reminders = db.prepare(`SELECT reminders.*, customers.name AS customer_name FROM reminders LEFT JOIN jobs ON jobs.id = reminders.job_id LEFT JOIN customers ON customers.id = jobs.customer_id WHERE reminders.user_id = ? ORDER BY due_date ASC LIMIT 5`).all(userId);
  const notifications = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 6").all(userId);
  res.json({ totals: { jobs_completed: totals.jobs_completed, charges: fromPaise(Number(totals.charges)), received: fromPaise(Number(totals.received)), outstanding: fromPaise(Number(totals.outstanding)) }, jobs, reminders, notifications });
});

app.get("/api/jobs", requireUser, (req: AuthedRequest, res) => { const rows = db.prepare(`SELECT jobs.*, customers.name AS customer_name FROM jobs JOIN customers ON customers.id = jobs.customer_id WHERE jobs.user_id = ? ORDER BY jobs.job_date DESC, jobs.created_at DESC`).all(user(req)); res.json({ jobs: rows.map(serializeJob) }); });
app.get("/api/jobs/:id", requireUser, (req: AuthedRequest, res) => { const row = getJob(db, Number(req.params.id), user(req)); if (!row) return res.status(404).json({ error: "Job not found" }); const payments = db.prepare("SELECT * FROM payments WHERE job_id = ? ORDER BY payment_date DESC").all(row.id).map((p: any) => ({ ...p, amount: fromPaise(p.amount_paise) })); const reminders = db.prepare("SELECT * FROM reminders WHERE job_id = ? ORDER BY due_date ASC").all(row.id); res.json({ job: serializeJob(row), payments, reminders }); });

app.post("/api/jobs", requireUser, (req: AuthedRequest, res) => {
  const body = z.object({ customer_name: z.string().min(1), work_description: z.string().min(1), materials: z.array(z.object({ description: z.string().default("Materials"), amount: z.union([z.number(), z.string()]) })).default([]), labour_amount: z.union([z.number(), z.string()]).default(0), additional_costs: z.union([z.number(), z.string()]).default(0), amount_received: z.union([z.number(), z.string()]).default(0), follow_up_date: z.string().nullable().optional(), job_date: z.string().optional(), client_key: z.string().optional() }).parse(req.body ?? {});
  const userId = user(req);
  try {
    const materialPaise = body.materials.reduce((sum, item) => sum + toPaise(item.amount, "material amount"), 0);
    const labourPaise = toPaise(body.labour_amount, "labour amount");
    const additionalPaise = toPaise(body.additional_costs, "additional costs");
    const receivedPaise = toPaise(body.amount_received, "amount received");
    const totalPaise = materialPaise + labourPaise + additionalPaise;
    if (receivedPaise > totalPaise) return res.status(422).json({ error: "Received payment cannot exceed the job total" });
    const existing = body.client_key ? db.prepare("SELECT id FROM jobs WHERE user_id = ? AND client_key = ?").get(userId, body.client_key) as { id: number } | undefined : undefined;
    if (existing) return res.status(200).json({ job: serializeJob(getJob(db, existing.id, userId)), duplicate: true });
    db.exec("BEGIN");
    let jobId: number;
    try {
      let customer = db.prepare("SELECT id FROM customers WHERE user_id = ? AND lower(name) = lower(?)").get(userId, body.customer_name) as { id: number } | undefined;
      if (!customer) { const created = db.prepare("INSERT INTO customers (user_id,name,created_at) VALUES (?,?,?)").run(userId, body.customer_name, new Date().toISOString()); customer = { id: Number(created.lastInsertRowid) }; }
      const createdAt = new Date().toISOString();
      const jobInsert = db.prepare(`INSERT INTO jobs (user_id,customer_id,description,job_date,status,material_total_paise,labour_paise,additional_costs_paise,total_paise,received_paise,outstanding_paise,follow_up_date,client_key,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(userId, customer.id, body.work_description, body.job_date ?? today(), "completed", materialPaise, labourPaise, additionalPaise, totalPaise, receivedPaise, totalPaise - receivedPaise, body.follow_up_date ?? null, body.client_key ?? null, createdAt, createdAt);
      jobId = Number(jobInsert.lastInsertRowid);
      if (receivedPaise > 0) db.prepare("INSERT INTO payments (user_id,job_id,amount_paise,payment_date,method,status,client_key,created_at) VALUES (?,?,?,?,?,?,?,?)").run(userId, jobId, receivedPaise, body.job_date ?? today(), "spoken", "received", body.client_key ? `initial-${body.client_key}` : null, createdAt);
      if (body.follow_up_date) db.prepare("INSERT INTO reminders (user_id,job_id,title,due_date,status,created_at) VALUES (?,?,?,?,?,?)").run(userId, jobId, `Payment follow-up for ${body.customer_name}`, body.follow_up_date, "pending", createdAt);
      addNotification(db, userId, "job_saved", `Job saved successfully. ${formatMoney(totalPaise - receivedPaise)} remains outstanding.`);
      if (totalPaise - receivedPaise > 0) addNotification(db, userId, "payment_follow_up", `${formatMoney(totalPaise - receivedPaise)} is pending for ${body.customer_name}.`);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    res.status(201).json({ job: serializeJob(getJob(db, jobId, userId)), saved: true });
  } catch (error) { res.status(422).json({ error: error instanceof Error ? error.message : "Unable to save job" }); }
});

app.patch("/api/jobs/:id", requireUser, (req: AuthedRequest, res) => {
  const job = getJob(db, Number(req.params.id), user(req)); if (!job) return res.status(404).json({ error: "Job not found" });
  const body = z.object({ description: z.string().min(1).optional(), status: z.enum(["completed", "in_progress", "cancelled", "sample"]).optional(), follow_up_date: z.string().nullable().optional() }).parse(req.body ?? {});
  db.prepare("UPDATE jobs SET description = COALESCE(?, description), status = COALESCE(?, status), follow_up_date = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(body.description ?? null, body.status ?? null, body.follow_up_date === undefined ? job.follow_up_date : body.follow_up_date, new Date().toISOString(), job.id, user(req));
  res.json({ job: serializeJob(getJob(db, job.id, user(req))) });
});

app.post("/api/jobs/:id/payments", requireUser, (req: AuthedRequest, res) => {
  const job = getJob(db, Number(req.params.id), user(req)); if (!job) return res.status(404).json({ error: "Job not found" });
  const body = z.object({ amount: z.union([z.number(), z.string()]), payment_date: z.string().optional(), method: z.string().optional(), client_key: z.string().optional() }).parse(req.body ?? {});
  try { const amountPaise = toPaise(body.amount, "payment amount"); const paymentDate = body.payment_date ?? today(); const method = body.method ?? "manual"; if (amountPaise <= 0) throw new Error("Payment amount must be greater than zero"); if (amountPaise > job.outstanding_paise) throw new Error("Payment cannot exceed the outstanding balance"); const duplicate = body.client_key ? db.prepare("SELECT id FROM payments WHERE user_id = ? AND client_key = ?").get(user(req), body.client_key) : db.prepare("SELECT id FROM payments WHERE user_id = ? AND job_id = ? AND amount_paise = ? AND payment_date = ? AND COALESCE(method, '') = ?").get(user(req), job.id, amountPaise, paymentDate, method); if (duplicate) return res.status(200).json({ duplicate: true, job: serializeJob(getJob(db, job.id, user(req))) }); const createdAt = new Date().toISOString(); db.prepare("INSERT INTO payments (user_id,job_id,amount_paise,payment_date,method,status,client_key,created_at) VALUES (?,?,?,?,?,?,?,?)").run(user(req), job.id, amountPaise, paymentDate, method, "received", body.client_key ?? null, createdAt); refreshJobBalance(db, job.id); addNotification(db, user(req), "payment_received", `${formatMoney(amountPaise)} received for ${job.customer_name}.`); res.status(201).json({ job: serializeJob(getJob(db, job.id, user(req))) }); } catch (error) { res.status(422).json({ error: error instanceof Error ? error.message : "Unable to record payment" }); }
});

app.get("/api/customers", requireUser, (req: AuthedRequest, res) => { const rows = db.prepare(`SELECT c.*, COUNT(j.id) AS job_count, COALESCE(SUM(j.outstanding_paise),0) AS outstanding_paise FROM customers c LEFT JOIN jobs j ON j.customer_id = c.id AND j.status NOT IN ('cancelled', 'sample') WHERE c.user_id = ? GROUP BY c.id ORDER BY c.name`).all(user(req)).map((row: any) => ({ ...row, outstanding: fromPaise(Number(row.outstanding_paise)) })); res.json({ customers: rows }); });
app.post("/api/customers", requireUser, (req: AuthedRequest, res) => { const body = z.object({ name: z.string().min(1), phone: z.string().optional(), notes: z.string().optional() }).parse(req.body ?? {}); try { const result = db.prepare("INSERT INTO customers (user_id,name,phone,notes,created_at) VALUES (?,?,?,?,?)").run(user(req), body.name, body.phone ?? null, body.notes ?? null, new Date().toISOString()); res.status(201).json({ customer: db.prepare("SELECT * FROM customers WHERE id = ?").get(result.lastInsertRowid) }); } catch { res.status(409).json({ error: "Customer already exists" }); } });
app.get("/api/customers/:id", requireUser, (req: AuthedRequest, res) => { const customer = db.prepare("SELECT * FROM customers WHERE id = ? AND user_id = ?").get(Number(req.params.id), user(req)) as any; if (!customer) return res.status(404).json({ error: "Customer not found" }); const jobs = db.prepare("SELECT jobs.*, customers.name AS customer_name FROM jobs JOIN customers ON customers.id = jobs.customer_id WHERE jobs.customer_id = ? ORDER BY jobs.created_at DESC").all(customer.id).map(serializeJob); res.json({ customer, jobs }); });

app.get("/api/payments", requireUser, (req: AuthedRequest, res) => { const payments = db.prepare(`SELECT payments.*, jobs.description, customers.name AS customer_name FROM payments JOIN jobs ON jobs.id = payments.job_id JOIN customers ON customers.id = jobs.customer_id WHERE payments.user_id = ? ORDER BY payments.payment_date DESC`).all(user(req)).map((p: any) => ({ ...p, amount: fromPaise(p.amount_paise) })); res.json({ payments }); });
app.get("/api/reminders", requireUser, (req: AuthedRequest, res) => { const reminders = db.prepare(`SELECT reminders.*, jobs.description, customers.name AS customer_name, jobs.outstanding_paise FROM reminders LEFT JOIN jobs ON jobs.id = reminders.job_id LEFT JOIN customers ON customers.id = jobs.customer_id WHERE reminders.user_id = ? ORDER BY due_date ASC`).all(user(req)).map((r: any) => ({ ...r, outstanding: r.outstanding_paise == null ? 0 : fromPaise(r.outstanding_paise) })); res.json({ reminders }); });
app.post("/api/reminders/:id/complete", requireUser, (req: AuthedRequest, res) => { const result = db.prepare("UPDATE reminders SET status = 'completed' WHERE id = ? AND user_id = ?").run(Number(req.params.id), user(req)); if (result.changes === 0) return res.status(404).json({ error: "Reminder not found" }); res.json({ ok: true, reminder: db.prepare("SELECT * FROM reminders WHERE id = ?").get(Number(req.params.id)) }); });
app.post("/api/reminders/:id/reschedule", requireUser, (req: AuthedRequest, res) => { const body = z.object({ due_date: z.string().min(8) }).parse(req.body ?? {}); const result = db.prepare("UPDATE reminders SET due_date = ?, status = 'pending' WHERE id = ? AND user_id = ?").run(body.due_date, Number(req.params.id), user(req)); if (result.changes === 0) return res.status(404).json({ error: "Reminder not found" }); res.json({ ok: true, reminder: db.prepare("SELECT * FROM reminders WHERE id = ?").get(Number(req.params.id)) }); });
app.get("/api/notifications", requireUser, (req: AuthedRequest, res) => { res.json({ notifications: db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC").all(user(req)) }); });
app.post("/api/notifications/:id/read", requireUser, (req: AuthedRequest, res) => { db.prepare("UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?").run(Number(req.params.id), user(req)); res.json({ ok: true }); });

app.get("/api/profile", requireUser, (req: AuthedRequest, res) => { res.json({ profile: db.prepare("SELECT id,email,display_name,username,profession,language,created_at FROM users WHERE id = ?").get(user(req)) }); });
app.patch("/api/profile", requireUser, (req: AuthedRequest, res) => { const body = z.object({ display_name: z.string().min(1).optional(), username: z.string().min(2).optional(), profession: z.string().min(2).optional(), language: z.enum(["en", "hi"]).optional() }).parse(req.body ?? {}); db.prepare("UPDATE users SET display_name = COALESCE(?, display_name), username = COALESCE(?, username), profession = COALESCE(?, profession), language = COALESCE(?, language) WHERE id = ?").run(body.display_name ?? null, body.username ?? null, body.profession ?? null, body.language ?? null, user(req)); res.json({ profile: db.prepare("SELECT id,email,display_name,username,profession,language,created_at FROM users WHERE id = ?").get(user(req)) }); });
app.post("/api/reset-demo", requireUser, (req: AuthedRequest, res) => { if (user(req) !== "demo-user") return res.status(403).json({ error: "Reset is available for the local demo profile only" }); resetDemo(db); res.json({ ok: true }); });
app.post("/api/support", (req, res) => { const body = z.object({ kind: z.enum(["contact", "feedback"]), name: z.string().min(1), email: z.string().email().optional(), message: z.string().min(5) }).parse(req.body ?? {}); const referenceId = `KK-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`; db.prepare("INSERT INTO support_requests (kind,name,email,message,reference_id,created_at) VALUES (?,?,?,?,?,?)").run(body.kind, body.name, body.email ?? null, body.message, referenceId, new Date().toISOString()); res.status(201).json({ reference_id: referenceId, local_only: true, message: "Saved locally. No external email was sent." }); });

const frontendDist = path.resolve(process.env.FRONTEND_DIST ?? process.env.STATIC_DIR ?? path.join(process.cwd(), "app", "dist"));
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get("/", (_req, res) => res.sendFile(path.join(frontendDist, "index.html")));
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => { if (error instanceof z.ZodError) return res.status(400).json({ error: "Invalid request", details: error.issues }); console.error("Request error", error instanceof Error ? error.message : error); res.status(500).json({ error: "Unexpected server error" }); });

export { app, db };

if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, "0.0.0.0", () => console.log(`KaamKatha demo server listening on port ${PORT}`));
}
