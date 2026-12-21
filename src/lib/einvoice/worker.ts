import { randomUUID } from "node:crypto";
import type { Credentials, EInvoicePayload, EInvoiceProvider, ReportResult, SealedDocument } from "./types.ts";

export type Job = {
  id: string; token: string; tenantId: string; unitId: string; attempts: number;
  payload: EInvoicePayload | null; // موجود لو لسه ما اتختمتش
  icv: string; pih: string;
  sealed: SealedDocument | null;
};

/** الطابور في الداتابيز. القفل والترتيب والتأخير كلهم هناك */
export interface EInvoiceStore {
  next(): Promise<Job | null>;
  credentials(tenantId: string, unitId: string): Promise<{ provider: string; credentials: Credentials }>;
  seal(job: Job, doc: SealedDocument): Promise<boolean>;
  result(job: Job, result: ReportResult): Promise<boolean>;
}

export type RunSummary = { sealed: number; reported: number; rejected: number; retried: number; lost: number };

/** يختم اللي عليه الدور ويبلّغ. المستند بيتحفظ مختوم قبل ما يتبعت، فلو وقعنا في النص بنبعت نفس الـ XML */
export async function runQueue(store: EInvoiceStore, providers: Record<string, EInvoiceProvider>, { budgetMs = 50_000, maxJobs = 200 } = {}): Promise<RunSummary> {
  const summary: RunSummary = { sealed: 0, reported: 0, rejected: 0, retried: 0, lost: 0 };
  const stopAt = Date.now() + budgetMs;
  for (let n = 0; n < maxJobs && Date.now() < stopAt; n++) {
    const job = await store.next();
    if (!job) break;
    let result: ReportResult;
    try {
      const { provider: name, credentials } = await store.credentials(job.tenantId, job.unitId);
      const provider = providers[name];
      if (!provider) throw new Error("einvoice_unknown_provider");
      let doc = job.sealed;
      if (!doc) {
        if (!job.payload) throw new Error("einvoice_payload_missing");
        doc = provider.seal(job.payload, { icv: job.icv, pih: job.pih }, credentials, randomUUID());
        if (!(await store.seal(job, doc))) { summary.lost++; continue; } // حد تاني خد الدور
        summary.sealed++;
      }
      result = await provider.report(doc, credentials);
    } catch (e) {
      // رسالة الخطأ بتتكتب في الداتابيز: اسم الخطأ بتاعنا بس، عشان ما يتسربش سر من رسالة مكتبة
      const text = e instanceof Error ? e.message : "";
      result = { outcome: "retry", httpStatus: null, message: /^einvoice_[a-z_]+$/.test(text) ? text : "einvoice_internal_error" };
    }
    // لو التسجيل وقع: القفل بيخلص لوحده ونفس المستند يتبعت تاني، والباقي يكمّل
    const saved = await store.result(job, result).catch(() => false);
    if (!saved) { summary.lost++; continue; }
    if (result.outcome === "retry") summary.retried++;
    else if (result.outcome === "rejected") summary.rejected++;
    else summary.reported++;
  }
  return summary;
}
