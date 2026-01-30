import { ImapClient } from "./modules/Imap-client.js";

console.log("Tempmail backend running 🚀");

async function main() {
  const client = new ImapClient();

  try {
    await client.connect();
    await client.listMailboxes();

    console.log("\n--- Fetching all emails ---\n");
    const emails = await client.getAllEmails();

    console.log(`Found ${emails.length} emails:\n`);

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
