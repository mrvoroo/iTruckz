// واجهة واحدة للربط: مباشر مع الهيئة أو عن طريق مزوّد. باقي النظام ما يعرفش مين اللي بيبعت.
// كل المبالغ نصوص جاهزة من الداتابيز (app.einvoice_payload). ممنوع حساب فلوس هنا.

export type Environment = "sandbox" | "simulation" | "production";

export type EInvoiceLine = { id: string; name: string; qty: string; net: string; vat: string; total: string };

export type EInvoicePayload = {
  kind: "invoice" | "credit_note" | "debit_note"; // المدين لاختبارات المطابقة بس
  number: string;
  issueDate: string; // YYYY-MM-DD بتوقيت الرياض
  issueTime: string; // HH:mm:ss بتوقيت الرياض
  originalNumber: string | null; // رقم الفاتورة الأصلية (للإشعار الدائن)
  reason: string | null;
  paymentMeans: string; // UNTDID 4461
  seller: {
    name: string; vatNumber: string; idScheme: string; id: string;
    street: string; buildingNo: string; district: string; city: string; postalCode: string;
  };
  lines: EInvoiceLine[];
  net: string;
  vat: string;
  total: string;
};

/** مكان المستند في السلسلة: رقمه (ICV)، والـ hash بتاع اللي قبله (PIH) */
export type ChainPosition = { icv: string; pih: string };

export type SealedDocument = ChainPosition & { uuid: string; hash: string; xml: string; qr: string };

/** أسرار الوحدة بعد فك التشفير. ما تطلعش بره السيرفر ولا تتكتب في أي log */
export type Credentials = {
  environment: Environment;
  privateKeyPem: string;
  certificate: string; // base64 لـ DER، من غير سطور
  token: string; // binarySecurityToken
  secret: string;
};

export type ReportResult = {
  outcome: "reported" | "warned" | "rejected" | "retry";
  httpStatus: number | null;
  message: string | null;
  retryAfterSeconds?: number;
};

export interface EInvoiceProvider {
  readonly name: string;
  /** يكتب المستند ويختمه في مكانه في السلسلة. من غير أي اتصال بره */
  seal(payload: EInvoicePayload, chain: ChainPosition, credentials: Credentials, uuid: string): SealedDocument;
  /** يبعت المستند المختوم زي ما هو. نفس المستند ممكن يتبعت أكتر من مرة */
  report(doc: SealedDocument, credentials: Credentials): Promise<ReportResult>;
}
