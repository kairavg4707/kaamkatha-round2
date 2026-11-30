import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

test("local parser extracts the Sharma ji scenario and resolves a Friday follow-up", async () => {
  const { extractJobDraft } = await import("../src/extract.js");
  const draft = extractJobDraft("Namaste, aaj Sharma ji ke ghar kitchen fitting ka kaam kiya. Material ke 250 rupaye kharch hue aur labour 650 rupaye hai. Sharma ji ne aaj 500 rupaye de diye hain. Baaki 400 rupaye Friday ko lene hain.");
  assert.equal(draft.customer_name, "Sharma ji");
  assert.equal(draft.materials[0].amount, 250);
  assert.equal(draft.labour_amount, 650);
  assert.equal(draft.amount_received, 500);
  assert.equal(draft.follow_up.relative_date, "Friday");
  assert.match(draft.follow_up.resolved_date ?? "", /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(draft.needs_clarification, false);
});

test("money conversion rejects negative and malformed values", async () => {
  const { toPaise } = await import("../src/money.js");
  assert.equal(toPaise(250, "amount"), 25000);
  assert.throws(() => toPaise(-1, "amount"));
  assert.throws(() => toPaise("abc", "amount"));
  assert.throws(() => toPaise("1.234", "amount"));
});

test("database can initialize in a temporary directory and seeds one demo workspace", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "kaamkatha-test-"));
  process.env.DB_PATH = path.join(temp, "demo.db");
  const { openDatabase } = await import("../src/db.js");
  const db = openDatabase();
  const user = db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
  const job = db.prepare("SELECT total_paise, outstanding_paise FROM jobs").get() as { total_paise: number; outstanding_paise: number };
  assert.equal(user.count, 1);
  assert.equal(job.total_paise, 90000);
  assert.equal(job.outstanding_paise, 40000);
  db.close();
});
