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
				CREATE TABLE IF NOT EXISTS aliases (
					id INTEGER PRIMARY KEY,
					email TEXT NOT NULL UNIQUE,
					note TEXT,
					created_at TEXT NOT NULL
				);

				CREATE TABLE IF NOT EXISTS emails (
					uid INTEGER PRIMARY KEY,
					alias_id INTEGER NOT NULL,
					from_address TEXT,
					date TEXT,
					subject TEXT,
					FOREIGN KEY (alias_id) REFERENCES aliases(id)
				);

				CREATE INDEX IF NOT EXISTS idx_emails_alias_id ON emails(alias_id);
			`);

			return db;
		})();
	}

	return dbPromise;
}
export interface AliasRow {
	id: number;
	email: string;
	note: string | null;
	created_at: string;
}
export async function saveAlias(
	id: number,
	email: string,
	note: string | null
): Promise<void> {
	const db = await initDb();
	await db.run(
		"INSERT OR REPLACE INTO aliases (id, email, note, created_at) VALUES (?, ?, ?, ?)",
		id,
		email,
		note,
		new Date().toISOString()
	);
}
export async function getAllAliases(): Promise<AliasRow[]> {
	const db = await initDb();
	return db.all<AliasRow[]>("SELECT id, email, note, created_at FROM aliases ORDER BY id ASC");
}
export async function getAliasIdByEmail(email: string): Promise<number | null> {
	const db = await initDb();
	const row = await db.get<{ id: number }>(
		"SELECT id FROM aliases WHERE email = ?",
		email.toLowerCase()
	);
	return row?.id ?? null;
}

export async function getAliasById(id: number): Promise<AliasRow | null> {
	const db = await initDb();
	const row = await db.get<AliasRow>(
		"SELECT id, email, note, created_at FROM aliases WHERE id = ?",
		id
	);
	return row ?? null;
}
export interface EmailRowInput {
	uid: number;
	aliasId: number;
	from: string;
	date: Date | undefined;
	subject: string;
}
export async function saveEmails(emails: EmailRowInput[]): Promise<number> {
	if (emails.length === 0) return 0;

	const db = await initDb();
	const stmt = await db.prepare(
		"INSERT OR IGNORE INTO emails (uid, alias_id, from_address, date, subject) VALUES (?, ?, ?, ?, ?)"
	);
	let inserted = 0;
	try {
		await db.run("BEGIN");
		for (const email of emails) {
			const result = (await stmt.run(
				email.uid,
				email.aliasId,
				email.from,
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
	alias_id: number;
	alias_email: string;
	from_address: string | null;
	date: string | null;
	subject: string | null;
}
export async function getAllEmailRows(): Promise<EmailRow[]> {
	const db = await initDb();
	const rows = await db.all<EmailRow[]>(`
		SELECT e.uid, e.alias_id, a.email as alias_email, e.from_address, e.date, e.subject
		FROM emails e
		JOIN aliases a ON e.alias_id = a.id
		ORDER BY e.uid ASC
	`);
	return rows;
}
export async function getEmailsByAlias(aliasId: number): Promise<EmailRow[]> {
	const db = await initDb();
	const rows = await db.all<EmailRow[]>(
		`SELECT e.uid, e.alias_id, a.email as alias_email, e.from_address, e.date, e.subject
		FROM emails e
		JOIN aliases a ON e.alias_id = a.id
		WHERE e.alias_id = ?
		ORDER BY e.uid ASC`,
		aliasId
	);
	return rows;
}
