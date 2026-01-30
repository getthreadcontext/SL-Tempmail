import { ImapFlow } from "imapflow";
import type { FetchMessageObject } from "imapflow";
import { simpleParser } from "mailparser";
import type { ParsedMail } from "mailparser";
import { imapConfig } from "./config.js";

export interface EmailInfo {
  uid: number;
  subject: string;
  from: string[];
  to: string[];
  cc: string[];
  bcc: string[];
  deliveredTo: string[];
  xOriginalTo: string[];
  allRecipients: string[];
  date: Date | undefined;
}

export interface FullEmail {
  uid: number;
  subject: string;
  from: string[];
  to: string[];
  cc: string[];
  bcc: string[];
  date: Date | undefined;
  text: string | undefined;
  html: string | false | undefined;
  headers: Array<[string, string]>;
}
export class ImapClient {
  private client: ImapFlow;
  constructor() {
    this.client = new ImapFlow({
      host: imapConfig.host,
      port: imapConfig.port,
      auth: {
        user: imapConfig.user,
        pass: imapConfig.password,
      },
      secure: imapConfig.tls,
      tls: imapConfig.tlsOptions,
      logger: false,
    });
  }
  async connect(): Promise<void> {
    await this.client.connect();
    console.log("Connected to IMAP server");
  }
  async disconnect(): Promise<void> {
    await this.client.logout();
    console.log("Disconnected from IMAP server");
  }
  async getAllEmails(): Promise<EmailInfo[]> {
    const emails: EmailInfo[] = [];
    const mailbox = await this.client.mailboxOpen("INBOX");
    console.log(`Mailbox opened: ${mailbox.exists} messages`);

    if (mailbox.exists === 0) {
      return emails;
    }
    for await (const message of this.client.fetch("1:*", {
      envelope: true,
      source: true,
      uid: true,
    })) {
      try {
        const emailInfo = await this.parseMessage(message);
        emails.push(emailInfo);
      } catch (error) {
        console.error(`Error parsing message UID ${message.uid}:`, error);
      }
    }
    return emails;
  }

  async getEmailByUid(uid: number): Promise<FullEmail | null> {
    const mailbox = await this.client.mailboxOpen("INBOX");
    if (mailbox.exists === 0) {
      return null;
    }

    for await (const message of this.client.fetch(uid.toString(), {
      uid: true,
      source: true,
    })) {
      try {
        return await this.parseFullMessage(message);
      } catch (error) {
        console.error(`Error parsing message UID ${message.uid}:`, error);
        return null;
      }
    }

    return null;
  }
  private async parseMessage(message: FetchMessageObject): Promise<EmailInfo> {
    const parsed = await simpleParser(message.source!);
    const from = this.extractAddresses(parsed.from);
    const to = this.extractAddresses(parsed.to);
    const cc = this.extractAddresses(parsed.cc);
    const bcc = this.extractAddresses(parsed.bcc);
    const deliveredTo = this.extractHeaderAddresses(parsed.headers, "delivered-to");
    const xOriginalTo = this.extractHeaderAddresses(parsed.headers, "x-original-to");
    const xForwardedTo = this.extractHeaderAddresses(parsed.headers, "x-forwarded-to");
    const xForwardedFor = this.extractHeaderAddresses(parsed.headers, "x-forwarded-for");
    const allRecipients = [
      ...new Set([
        ...to,
        ...cc,
        ...bcc,
        ...deliveredTo,
        ...xOriginalTo,
        ...xForwardedTo,
        ...xForwardedFor,
      ]),
    ];
    return {
      uid: message.uid,
      subject: parsed.subject || "(No Subject)",
      from,
      to,
      cc,
      bcc,
      deliveredTo,
      xOriginalTo,
      allRecipients,
      date: parsed.date,
    };
  }

  private async parseFullMessage(message: FetchMessageObject): Promise<FullEmail> {
    const parsed = await simpleParser(message.source!);
    const from = this.extractAddresses(parsed.from);
    const to = this.extractAddresses(parsed.to);
    const cc = this.extractAddresses(parsed.cc);
    const bcc = this.extractAddresses(parsed.bcc);
    const headers: Array<[string, string]> = Array.from(
      parsed.headers.entries()
    ).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]);

    return {
      uid: message.uid,
      subject: parsed.subject || "(No Subject)",
      from,
      to,
      cc,
      bcc,
      date: parsed.date,
      text: parsed.text || undefined,
      html: parsed.html || undefined,
      headers,
    };
  }
  private extractAddresses(
    addressField: ParsedMail["from"] | ParsedMail["to"] | ParsedMail["cc"] | ParsedMail["bcc"]
  ): string[] {
    if (!addressField) return [];
    if (Array.isArray(addressField)) {
      return addressField.flatMap((addr) =>
        addr.value.map((v) => v.address).filter((a): a is string => !!a)
      );
    }
    return addressField.value.map((v) => v.address).filter((a): a is string => !!a);
  }
  private extractHeaderAddresses(
    headers: ParsedMail["headers"],
    headerName: string
  ): string[] {
    const headerValue = headers.get(headerName);
    if (!headerValue) return [];
    const values = Array.isArray(headerValue) ? headerValue : [headerValue];
    return values
      .flatMap((v) => {
        if (typeof v === "string") {
          const emailRegex = /[\w.-]+@[\w.-]+\.\w+/g;
          return v.match(emailRegex) || [];
        }
        return [];
      })
      .filter((a): a is string => !!a);
  }
  async listMailboxes(): Promise<void> {
    const mailboxes = await this.client.list();
    console.log("Available mailboxes:");
    for (const mailbox of mailboxes) {
      console.log(`  - ${mailbox.path}`);
    }
  }
}
