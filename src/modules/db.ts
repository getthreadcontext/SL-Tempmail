import { open } from "sqlite";
import type { Database } from "sqlite";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sqlite3 = require("sqlite3") as typeof import("sqlite3");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_DIR = path.join(__dirname, "..", "..", "data");
const DB_PATH = path.join(DB_DIR, "tempmail.db");

let dbPromise: Promise<Database> | null = null;

export async function initDb(): Promise<Database> {
	if (!dbPromise) {
		dbPromise = (async () => {
			await mkdir(DB_DIR, { recursive: true });

			const db = await open({
				filename: DB_PATH,
				driver: sqlite3.Database,
			});

			await db.exec(`
				CREATE TABLE IF NOT EXISTS emails (
					uid INTEGER PRIMARY KEY,
					to_address TEXT NOT NULL,
					date TEXT,
					subject TEXT
				);
			`);

			return db;
		})();
	}

	return dbPromise;
}

export interface EmailRowInput {
	uid: number;
	to: string[];
	date: Date | undefined;
	subject: string;
}

export async function saveEmails(emails: EmailRowInput[]): Promise<number> {
	if (emails.length === 0) return 0;

	const db = await initDb();
	const stmt = await db.prepare(
		"INSERT OR IGNORE INTO emails (uid, to_address, date, subject) VALUES (?, ?, ?, ?)"
	);

	let inserted = 0;

	try {
		await db.run("BEGIN");
		for (const email of emails) {
			const result = (await stmt.run(
				email.uid,
				email.to.join(", "),
				email.date ? email.date.toISOString() : null,
				email.subject
			)) as { changes?: number };

			if (result.changes && result.changes > 0) {
				inserted += result.changes;
			}
		}
		await db.run("COMMIT");
	} catch (error) {
		await db.run("ROLLBACK");
		throw error;
	} finally {
		await stmt.finalize();
	}

	return inserted;
}

export interface EmailRow {
	uid: number;
	to_address: string;
	date: string | null;
	subject: string | null;
}

export async function getAllEmailRows(): Promise<EmailRow[]> {
	const db = await initDb();
	const rows = await db.all<EmailRow[]>(
		"SELECT uid, to_address, date, subject FROM emails ORDER BY uid ASC"
	);
	return rows;
}
