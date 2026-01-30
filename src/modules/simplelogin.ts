import { simpleLoginConfig, imapConfig } from "./config.js";
export interface Alias {
  id: number;
  email: string;
  name: string | null;
  enabled: boolean;
  creation_timestamp: number;
  note: string | null;
  mailbox: { id: number; email: string };
}
export interface CreateAliasResponse {
  id: number;
  email: string;
  creation_date: string;
  creation_timestamp: number;
  enabled: boolean;
  name: string | null;
  note: string | null;
}
export interface Mailbox {
  id: number;
  email: string;
  default: boolean;
  creation_timestamp: number;
  nb_alias: number;
  verified: boolean;
}
export interface AliasSuffixOption {
  suffix: string;
  signed_suffix: string;
  is_custom?: boolean;
  is_premium?: boolean;
}
export interface AliasOptionsResponse {
  can_create: boolean;
  prefix_suggestion: string;
  suffixes: AliasSuffixOption[];
}
async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${simpleLoginConfig.baseUrl}${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      Authentication: simpleLoginConfig.apiKey,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`SimpleLogin API error ${response.status}: ${errorText}`);
  }
  return response.json() as Promise<T>;
}
export async function getMailboxes(): Promise<Mailbox[]> {
  const result = await apiRequest<{ mailboxes: Mailbox[] }>("/v2/mailboxes");
  return result.mailboxes;
}
export async function getMailboxByEmail(email: string): Promise<Mailbox | null> {
  const mailboxes = await getMailboxes();
  return mailboxes.find((m) => m.email === email) || null;
}
export async function getOrCreateMailboxForImapUser(): Promise<Mailbox> {
  const imapUser = imapConfig.user;
  if (!imapUser) {
    throw new Error("IMAP_USER is not configured");
  }
  const existing = await getMailboxByEmail(imapUser);
  if (existing) {
    console.log(`Using existing mailbox: ${existing.email}`);
    return existing;
  }
  const result = await apiRequest<Mailbox>("/mailboxes", {
    method: "POST",
    body: JSON.stringify({ email: imapUser }),
  });

  console.log(`Created mailbox: ${result.email} (verification required)`);
  return result;
}
export async function getAliasOptions(): Promise<AliasOptionsResponse> {
  return apiRequest<AliasOptionsResponse>("/v5/alias/options");
} 
export async function createCustomAlias(
  mailboxId: number,
  aliasPrefix: string,
  signedSuffix: string,
  note?: string
): Promise<CreateAliasResponse> {
  const result = await apiRequest<CreateAliasResponse>("/v3/alias/custom/new", {
    method: "POST",
    body: JSON.stringify({
      alias_prefix: aliasPrefix,
      signed_suffix: signedSuffix,
      mailbox_ids: [mailboxId],
      note: note || "Created by tempmail",
    }),
  });
  console.log(`Created alias: ${result.email}`);
  return result;
}
export async function getAliases(page: number = 0): Promise<Alias[]> {
  const result = await apiRequest<{ aliases: Alias[] }>(`/v2/aliases?page_id=${page}`);
  return result.aliases;
}
export async function getAllAliases(): Promise<Alias[]> {
  const all: Alias[] = [];
  let page = 0;

  while (true) {
    const aliases = await getAliases(page);
    if (aliases.length === 0) break;
    all.push(...aliases);
    page++;
  }
  return all;
}
export async function getAliasesForMailbox(mailboxEmail: string): Promise<Alias[]> {
  const all = await getAllAliases();
  return all.filter((a) => a.mailbox.email === mailboxEmail);
}
