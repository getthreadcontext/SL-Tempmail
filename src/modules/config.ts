import "dotenv/config";

export const imapConfig = {
  host: process.env.IMAP_HOST || "127.0.0.1",
  port: parseInt(process.env.IMAP_PORT || "1143", 10),
  user: process.env.IMAP_USER || "",
  password: process.env.IMAP_PASSWORD || "",
  tls: process.env.IMAP_TLS === "true",
  tlsOptions: {
    rejectUnauthorized: false,
  },
};
export const simpleLoginConfig = {
  apiKey: process.env.SIMPLELOGIN_API_KEY || "",
  baseUrl: process.env.SIMPLELOGIN_BASE_URL || "https://app.simplelogin.io/api",
};
