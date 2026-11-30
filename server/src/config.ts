import path from "node:path";
import fs from "node:fs";

export const PORT = Number(process.env.PORT ?? 8000);
export const APP_MODE = process.env.APP_MODE ?? "demo";
export const DATABASE_PATH = path.resolve(process.env.DB_PATH ?? path.join(process.cwd(), "data", "kaamkatha.db"));
export const DEMO_EMAIL = "demo@kaamkatha.local";
export const DEMO_PASSWORD = "KaamKathaDemo26!";

export function ensureDatabaseDirectory() {
  fs.mkdirSync(path.dirname(DATABASE_PATH), { recursive: true });
}
