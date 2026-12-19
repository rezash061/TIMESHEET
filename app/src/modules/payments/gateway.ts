import { one, pool, q } from "@/shared/server/db";
import { config, requireIntegration } from "@/shared/server/config";
import { randomToken } from "@/shared/server/crypto";

export type Inquiry = {
  status: "paid" | "failed" | "pending" | "unknown";
  amount: number | null;
  currency: string;
  merchant: string;
  providerRef: string;
};

/** Provider-specific code stays behind this adapter. A real Iranian PSP adapter maps its own fields to Inquiry. */
export interface Gateway {
  name: string;
  merchantFor(branch: string): string;
  create(p: {
    merchantRef: string;
    amount: number;
    currency: "IRR";
    merchant: string;
    callbackUrl: string;
  }): Promise<{ providerRef: string; redirectUrl: string }>;
  inquire(providerRef: string): Promise<Inquiry>;
  refund(p: { providerRef: string; amount: number }): Promise<{ refundRef: string }>;
}

/**
 * Deterministic local sandbox. Scenarios: success, failure, pending (no result), delayed (pending then paid),
 * duplicate (callback twice), mismatch (provider reports a different amount).
 */
export const sandboxGateway: Gateway = {
  name: "sandbox",
  merchantFor: (branch) => `sandbox-${branch}`,
  async create(p) {
    const ref = `sbx_${randomToken(12)}`;
    await q(
      pool(),
      `INSERT INTO sandbox_gateway_txns(ref,merchant,amount,currency,status) VALUES($1,$2,$3,$4,'created')`,
      [ref, p.merchant, p.amount, p.currency],
    );
    return { providerRef: ref, redirectUrl: `/sandbox/gateway/${ref}` };
  },
  async inquire(ref) {
    // delayed confirmation scenario resolves once its confirm time passes
    await q(
      pool(),
      `UPDATE sandbox_gateway_txns SET status='paid' WHERE ref=$1 AND status='pending' AND confirm_at IS NOT NULL AND confirm_at<=now()`,
      [ref],
    );
    const t = await one<{
      status: string;
      amount: number;
      reported_amount: number | null;
      currency: string;
      merchant: string;
    }>(
      pool(),
      `SELECT status,amount,reported_amount,currency,merchant FROM sandbox_gateway_txns WHERE ref=$1`,
      [ref],
    );
    if (!t) return { status: "unknown", amount: null, currency: "IRR", merchant: "", providerRef: ref };
    const status = t.status === "paid" ? "paid" : t.status === "failed" ? "failed" : "pending";
    return {
      status,
      amount: t.reported_amount ?? t.amount,
      currency: t.currency,
      merchant: t.merchant,
      providerRef: ref,
    };
  },
  async refund(p) {
    const ref = `sbr_${randomToken(10)}`;
    await q(pool(), `INSERT INTO sandbox_refunds(ref,payment_ref,amount) VALUES($1,$2,$3)`, [
      ref,
      p.providerRef,
      p.amount,
    ]);
    return { refundRef: ref };
  },
};

export function gateway(provider = "sandbox"): Gateway {
  const c = config();
  if (provider === "sandbox") {
    if (!c.sandbox) requireIntegration("payment"); // production never silently uses the sandbox
    if (!c.sandbox)
      throw Object.assign(new Error("sandbox gateway disabled in production"), {
        code: "INTEGRATION_NOT_CONFIGURED",
      });
    return sandboxGateway;
  }
  requireIntegration("payment");
  throw Object.assign(new Error(`payment provider ${provider} not implemented`), {
    code: "INTEGRATION_NOT_CONFIGURED",
  });
}

export function defaultProvider() {
  return config().sandbox ? "sandbox" : "psp";
}
