import express from "express";
import { randomBytes } from "node:crypto";
import { ImapClient } from "../modules/Imap-client.js";
import {
	getAllAliases,
	getAliasById,
	saveAlias,
	getAllEmailRows,
} from "../modules/db.js";
import {
	getAliasesForMailbox,
	getAliasOptions,
	createCustomAlias,
	getOrCreateMailboxForImapUser,
} from "../modules/simplelogin.js";
import { imapConfig } from "../modules/config.js";
const app = express();
app.use(express.json());
const PORT = 6856;
function generateLocalPart(length: number = 10): string {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
	const bytes = randomBytes(length);
	let result = "";
	for (let i = 0; i < length; i++) {
		const byte = bytes[i] ?? 0;
		result += chars[byte % chars.length];
	}
	return result;
}
app.get("/health", (_req, res) => {
	res.json({ ok: true });
});
app.post("/aliases/sync", async (_req, res) => {
	try {
		const aliases = await getAliasesForMailbox(imapConfig.user);
		for (const alias of aliases) {
			await saveAlias(alias.id, alias.email.toLowerCase(), alias.note);
		}
		res.json({ synced: aliases.length });
	} catch (error) {
		res.status(500).json({ error: String(error) });
	}
});
app.post("/aliases", async (req, res) => {
	try {
		const { prefix, suffixIndex, signedSuffix, note } = req.body as {
			prefix?: string;
			suffixIndex?: number;
			signedSuffix?: string;
			note?: string;
		};

		const mailbox = await getOrCreateMailboxForImapUser();
		const options = await getAliasOptions();
		if (!options.suffixes || options.suffixes.length === 0) {
			return res.status(400).json({ error: "No alias suffixes available" });
		}

		const localPart = (prefix && prefix.trim()) || generateLocalPart();
		let chosenSignedSuffix = signedSuffix?.trim();

		if (!chosenSignedSuffix) {
			const index = Math.max(
				0,
				Math.min(options.suffixes.length - 1, Number(suffixIndex ?? 0))
			);
			chosenSignedSuffix = options.suffixes[index]?.signed_suffix;
		}

		if (!chosenSignedSuffix) {
			return res.status(400).json({ error: "Invalid suffix selection" });
		}

		const alias = await createCustomAlias(
			mailbox.id,
			localPart,
			chosenSignedSuffix,
			note
		);
		await saveAlias(alias.id, alias.email.toLowerCase(), note ?? null);

		res.json({ alias });
	} catch (error) {
		res.status(500).json({ error: String(error) });
	}
});
app.get("/aliases", async (_req, res) => {
	try {
		const aliases = await getAllAliases();
		res.json({ aliases });
	} catch (error) {
		res.status(500).json({ error: String(error) });
	}
});
app.get("/aliases/:aliasId/emails", async (req, res) => {
	try {
		const aliasId = Number(req.params.aliasId);
		if (!Number.isFinite(aliasId)) {
			return res.status(400).json({ error: "Invalid alias id" });
		}

		const alias = await getAliasById(aliasId);
		if (!alias) {
			return res.status(404).json({ error: "Alias not found" });
		}

		const client = new ImapClient();
		await client.connect();
		const emails = await client.getAllEmails();
		await client.disconnect();

		const matched = emails.filter((email) =>
			email.allRecipients.some((addr) => addr.toLowerCase() === alias.email)
		);

		res.json({ alias: alias.email, count: matched.length, emails: matched });
	} catch (error) {
		res.status(500).json({ error: String(error) });
	}
});
app.get("/emails/:uid", async (req, res) => {
	try {
		const uid = Number(req.params.uid);
		if (!Number.isFinite(uid)) {
			return res.status(400).json({ error: "Invalid UID" });
		}

		const client = new ImapClient();
		await client.connect();
		const email = await client.getEmailByUid(uid);
		await client.disconnect();

		if (!email) {
			return res.status(404).json({ error: "Email not found" });
		}

		res.json({ email });
	} catch (error) {
		res.status(500).json({ error: String(error) });
	}
});

app.get("/db/emails", async (_req, res) => {
	try {
		const emails = await getAllEmailRows();
		res.json({ emails });
	} catch (error) {
		res.status(500).json({ error: String(error) });
	}
});
app.listen(PORT, () => {
	console.log(`API running on http://127.0.0.1:${PORT}`);
});
