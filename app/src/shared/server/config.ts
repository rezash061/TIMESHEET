import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_MODE: z.enum(["sandbox", "production"]).default("sandbox"),
  DATABASE_URL: z.string().min(1),
  APP_ORIGIN: z.string().url(),
  SESSION_SECRET: z.string().min(24),
  TABLE_CODE_SECRET: z.string().min(16),
  TICK_SECRET: z.string().min(16),
  OIDC_ISSUER: z.string().optional().default(""),
  OIDC_CLIENT_ID: z.string().optional().default(""),
  OIDC_CLIENT_SECRET: z.string().optional().default(""),
  PAYMENT_CONFIG_REF: z.string().optional().default(""),
  VAPID_PUBLIC_KEY: z.string().optional().default(""),
  VAPID_PRIVATE_KEY: z.string().optional().default(""),
  VAPID_SUBJECT: z.string().optional().default("mailto:ops@example.invalid"),
  STORAGE_URL: z.string().default("local:./uploads"),
});

export type AppConfig = z.infer<typeof schema> & {
  sandbox: boolean;
  /** Names of required production integrations that are not configured. Production fails closed on these. */
  missing: string[];
};

let cached: AppConfig | undefined;

export function config(): AppConfig {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server configuration: ${fields}`);
  }
  const c = parsed.data;
  const missing: string[] = [];
  if (c.APP_MODE === "production") {
    if (!c.OIDC_ISSUER || !c.OIDC_CLIENT_ID || !c.OIDC_CLIENT_SECRET) missing.push("identity");
    if (!c.PAYMENT_CONFIG_REF) missing.push("payment");
    if (c.STORAGE_URL.startsWith("local:")) missing.push("storage");
    if (!c.APP_ORIGIN.startsWith("https://")) missing.push("https");
  }
  cached = { ...c, sandbox: c.APP_MODE === "sandbox", missing };
  return cached;
}

/** Throws a 503 style error when a production integration is not configured (fail closed). */
export function requireIntegration(name: "identity" | "payment" | "storage" | "push") {
  const c = config();
  if (name === "push") {
    if (!c.VAPID_PUBLIC_KEY || !c.VAPID_PRIVATE_KEY) return false;
    return true;
  }
  if (c.missing.includes(name)) {
    const err = new Error(`INTEGRATION_NOT_CONFIGURED:${name}`);
    (err as Error & { code?: string }).code = "INTEGRATION_NOT_CONFIGURED";
    throw err;
  }
  return true;
}
