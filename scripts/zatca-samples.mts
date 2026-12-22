// يكتب فاتورة وإشعار دائن وإشعار مدين (لاختبارات المطابقة) تجربة في فولدر، بمفتاح مؤقت. بيستخدمه zatca-validate.sh
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { CREDIT, FIRST_PIH, INVOICE, testCredentials } from "../src/lib/einvoice/fixtures.ts";
import { zatcaDirect } from "../src/lib/einvoice/zatca.ts";

const out = process.argv[2];
const creds = testCredentials();
const now = new Date(Date.now() + 3 * 3_600_000 - 60_000).toISOString();
const when = { issueDate: now.slice(0, 10), issueTime: now.slice(11, 19) };
const invoice = zatcaDirect().seal({ ...INVOICE, ...when }, { icv: "1", pih: FIRST_PIH }, creds, randomUUID());
const credit = zatcaDirect().seal({ ...CREDIT, ...when }, { icv: "2", pih: invoice.hash }, creds, randomUUID());
writeFileSync(join(out, "invoice.xml"), invoice.xml);
writeFileSync(join(out, "credit.xml"), credit.xml);
const debit = zatcaDirect().seal({ ...CREDIT, ...when, kind: "debit_note", number: "TEST-3" }, { icv: "3", pih: credit.hash }, creds, randomUUID());
writeFileSync(join(out, "debit.xml"), debit.xml);
