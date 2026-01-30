import { ImapClient } from "./modules/Imap-client.js";
import {
  getAllEmailRows,
  initDb,
  saveEmails,
  saveAlias,
  getAllAliases,
  type EmailRowInput,
} from "./modules/db.js";
import {
  getAliasesForMailbox,
  createCustomAlias,
  getAliasOptions,
  getOrCreateMailboxForImapUser,
} from "./modules/simplelogin.js";
import { imapConfig } from "./modules/config.js";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { randomBytes } from "node:crypto";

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
async function syncAliasesFromSimpleLogin(): Promise<void> {
  console.log("Syncing aliases from SimpleLogin...");
  const aliases = await getAliasesForMailbox(imapConfig.user);
  for (const alias of aliases) {
    await saveAlias(alias.id, alias.email.toLowerCase(), alias.note);
  }
  console.log(`Synced ${aliases.length} aliases to DB.`);
}
async function createNewAlias(): Promise<void> {
  const mailbox = await getOrCreateMailboxForImapUser();
  const options = await getAliasOptions();
  if (!options.suffixes || options.suffixes.length === 0) {
    throw new Error("No alias suffixes available from SimpleLogin");
  }
  const rl = createInterface({ input, output });
  const localPartInput = await rl.question(
    "Enter alias name (leave empty for random): "
  );
  const suffixList = options.suffixes
    .map((s, idx) => `${idx + 1}) ${s.suffix}`)
    .join("\n");
  const suffixIndexInput = await rl.question(
    `Choose suffix number (default 1):\n${suffixList}\nSuffix #: `
  );
  const note = await rl.question("Enter a note for the alias (optional): ");
  rl.close();
  const localPart = localPartInput.trim() || generateLocalPart();
  const suffixIndex = Math.max(
    0,
    Math.min(
      options.suffixes.length - 1,
      Number(suffixIndexInput.trim() || "1") - 1
    )
  );
  const chosenSuffix = options.suffixes[suffixIndex];
  if (!chosenSuffix) {
    throw new Error("Invalid suffix selection");
  }
  const alias = await createCustomAlias(
    mailbox.id,
    localPart,
    chosenSuffix.signed_suffix,
    note || undefined
  );
  await saveAlias(alias.id, alias.email.toLowerCase(), note || null);
  console.log(`Alias created and saved: ${alias.email}`);
}
async function main() {
  await initDb();
  const rl = createInterface({ input, output });
  const mode = await rl.question(
    "Type 'scan' to fetch IMAP, 'db' to read database, 'sync' to sync aliases, 'new' to create alias, or 'check' to check inbox for an alias: "
  );
  rl.close();
  const cmd = mode.trim().toLowerCase();
  if (cmd === "sync") {
    await syncAliasesFromSimpleLogin();
    return;
  }
  if (cmd === "new") {
    await createNewAlias();
    return;
  }
  if (cmd === "db") {
    const aliases = await getAllAliases();
    const rows = await getAllEmailRows();
    console.log(`Found ${aliases.length} aliases and ${rows.length} emails in DB:\n`);

    for (const alias of aliases) {
      console.log("=".repeat(60));
      console.log(`Alias: ${alias.email}`);
      console.log(`Alias ID: ${alias.id}`);
      const emailsForAlias = rows.filter((r) => r.alias_id === alias.id);
      if (emailsForAlias.length === 0) {
        console.log("No emails stored for this alias.");
        continue;
      }

      for (const row of emailsForAlias) {
        console.log("-".repeat(40));
        console.log(`UID: ${row.uid}`);
        console.log(`From: ${row.from_address || "N/A"}`);
        console.log(`Date: ${row.date || "Unknown"}`);
        console.log(`Subject: ${row.subject || "(No Subject)"}`);
      }
    }

    console.log("=".repeat(60));
    console.log("DB read complete!");
    return;
  }
  if (cmd === "check") {
    const rlCheck = createInterface({ input, output });
    const aliasInput = await rlCheck.question("Alias email to check: ");
    rlCheck.close();

    const aliasToCheck = aliasInput.trim().toLowerCase();
    if (!aliasToCheck) {
      console.log("No alias provided.");
      return;
    }
    const client = new ImapClient();
    try {
      await client.connect();
      console.log("\n--- Fetching all emails ---\n");
      const emails = await client.getAllEmails();

      const matched = emails.filter((email) =>
        email.allRecipients.some(
          (addr) => addr.toLowerCase() === aliasToCheck
        )
      );
      console.log(`Found ${matched.length} emails for ${aliasToCheck}:\n`);
      for (const email of matched) {
        console.log("=".repeat(60));
        console.log(`UID: ${email.uid}`);
        console.log(`Date: ${email.date?.toISOString() || "Unknown"}`);
        console.log(`Subject: ${email.subject}`);
        console.log(`From: ${email.from.join(", ") || "N/A"}`);
        console.log(`To: ${email.to.join(", ") || "N/A"}`);
      }
      console.log("=".repeat(60));
      console.log("Alias check complete!");
    } catch (error) {
      console.error("Error:", error);
    } finally {
      await client.disconnect();
    }
    return;
  }
  console.log("Running scan...");
  await syncAliasesFromSimpleLogin();
 const knownAliases = await getAllAliases();
  const aliasMap = new Map(knownAliases.map((a) => [a.email.toLowerCase(), a.id]));
  if (aliasMap.size === 0) {
    console.log("No aliases found. Create one first with 'new' command.");
    return;
  }
  console.log(`Tracking ${aliasMap.size} aliases.`);
  const client = new ImapClient();
  try {
    await client.connect();
    console.log("\n--- Fetching all emails ---\n");
    const emails = await client.getAllEmails();
    console.log(`Found ${emails.length} emails total.`);
    const toSave: EmailRowInput[] = [];
    for (const email of emails) {
      const matchedAlias = email.allRecipients.find((addr) =>
        aliasMap.has(addr.toLowerCase())
      );
      if (matchedAlias) {
        const aliasId = aliasMap.get(matchedAlias.toLowerCase())!;
        toSave.push({
          uid: email.uid,
          aliasId,
          from: email.from.join(", "),
          date: email.date,
          subject: email.subject,
        });
      }
    }
    const inserted = await saveEmails(toSave);
    console.log(`Matched ${toSave.length} emails to aliases, stored ${inserted} new.`);
    for (const email of toSave) {
      const aliasRow = knownAliases.find((a) => a.id === email.aliasId);
      console.log("=".repeat(60));
      console.log(`UID: ${email.uid}`);
      console.log(`Alias: ${aliasRow?.email || email.aliasId}`);
      console.log(`From: ${email.from || "N/A"}`);
      console.log(`Date: ${email.date?.toISOString() || "Unknown"}`);
      console.log(`Subject: ${email.subject}`);
    }
    console.log("=".repeat(60));
    console.log("Scan complete!");
  } catch (error) {
    console.error("Error:", error);
  } finally {
    await client.disconnect();
  }
}
main();