import { ImapClient } from "./modules/Imap-client.js";
import { getAllEmailRows, initDb, saveEmails } from "./modules/db.js";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

async function main() {
  const rl = createInterface({ input, output });
  const mode = await rl.question(
    "Type 'scan' to fetch IMAP or 'db' to read database: "
  );
  rl.close();

  if (mode.trim().toLowerCase() === "db") {
    await initDb();
    const rows = await getAllEmailRows();
    console.log(`Found ${rows.length} rows in DB:\n`);
    for (const row of rows) {
      console.log("=".repeat(60));
      console.log(`UID: ${row.uid}`);
      console.log(`Date: ${row.date || "Unknown"}`);
      console.log(`Subject: ${row.subject || "(No Subject)"}`);
      console.log(`To: ${row.to_address || "N/A"}`);
    }
    console.log("=".repeat(60));
    console.log("DB read complete!");
    return;
  }

  console.log("Running");
  const client = new ImapClient();
  try {
    await initDb();
    await client.connect();
    await client.listMailboxes();
    console.log("\n--- Fetching all emails ---\n");
    const emails = await client.getAllEmails();
    const inserted = await saveEmails(emails);
    console.log(`Found ${emails.length} emails:\n`);
    console.log(`Stored ${inserted} new emails in DB.\n`);
    for (const email of emails) {
      console.log("=".repeat(60));
      console.log(`UID: ${email.uid}`);
      console.log(`Date: ${email.date?.toISOString() || "Unknown"}`);
      console.log(`Subject: ${email.subject}`);
      console.log(`From: ${email.from.join(", ") || "N/A"}`);
      console.log(`To: ${email.to.join(", ") || "N/A"}`);
      if (email.cc.length > 0) {
        console.log(`CC: ${email.cc.join(", ")}`);
      }
      if (email.bcc.length > 0) {
        console.log(`BCC: ${email.bcc.join(", ")}`);
      }
      if (email.deliveredTo.length > 0) {
        console.log(`Delivered-To: ${email.deliveredTo.join(", ")}`);
      }
      console.log(`\n>>> All Recipients (including forwarded): ${email.allRecipients.join(", ")}`);
      console.log("");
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
