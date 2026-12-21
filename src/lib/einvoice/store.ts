import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { decryptSecrets } from "./keys";
import type { Environment } from "./types";
import type { EInvoiceStore, Job } from "./worker";

export function supabaseStore(keySecret: string): EInvoiceStore {
  const db = supabaseAdmin();
  async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data as T;
  }
  return {
    next: () => call<Job | null>("einvoice_next", {}),
    async credentials(tenantId, unitId) {
      const c = await call<{ unitId: string; environment: Environment; provider: string; sealed: string | null } | null>("einvoice_credentials", { p_tenant: tenantId });
      if (!c?.sealed || c.unitId !== unitId) throw new Error("einvoice_keys_missing");
      return { provider: c.provider, credentials: decryptSecrets(c.sealed, tenantId, unitId, c.environment, keySecret) };
    },
    seal: (job, doc) => call<boolean>("einvoice_seal", { p_id: job.id, p_token: job.token, p_doc: doc }),
    result: (job, r) => call<boolean>("einvoice_result", {
      p_id: job.id, p_token: job.token, p_outcome: r.outcome, p_http: r.httpStatus, p_error: r.message, p_retry_after: r.retryAfterSeconds ?? null,
    }),
  };
}
