"use client";

import { placeOrder, reportRejected, customersSnapshot, type CustomerInfo } from "@/app/t/[slug]/order-actions";
import { offlineDb, normalizePlate, type OutboxOrder } from "./db";

export type SendResult =
  | { kind: "sent"; number?: number; total?: number }
  | { kind: "queued"; reason: "offline" | "auth" | "server" }
  | { kind: "rejected"; error: string; code?: "shift_required" };

const TIMEOUT = 15_000;
const inflight = new Set<string>();

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

const seqKey = (slug: string) => `seq:${slug}`;
const deviceKey = (slug: string) => `device:${slug}`;

/** يحفظ الطلب على الجهاز الأول (عشان ما يضيعش لو النت قطع في النص)، ومعاه رقمه المتسلسل على الجهاز */
export async function queueOrder(o: Omit<OutboxOrder, "state" | "tries" | "seq">) {
  const db = offlineDb();
  await db.transaction("rw", db.outbox, db.meta, async () => {
    const device = (await db.meta.get(deviceKey(o.slug)))?.value ?? crypto.randomUUID();
    const seq = Number((await db.meta.get(seqKey(o.slug)))?.value ?? 0) + 1;
    await db.meta.bulkPut([{ key: deviceKey(o.slug), value: device }, { key: seqKey(o.slug), value: seq }]);
    await db.outbox.put({ ...o, seq, payload: { ...o.payload, deviceId: device, deviceSeq: seq }, state: "pending", tries: 0 });
  });
}

/** interactive: الموظف لسه قدام الطلب وفيه نت، فلو اترفض يصلّحه. غير كده البيع حصل خلاص: يتقبل كـ offline. يرفع طلب واحد من الجهاز. لو اترفع يتمسح، لو اترفض يتعلّم «ما اترفعش»، ولو مفيش نت يفضل مستني */
export async function sendQueued(id: string, interactive = false): Promise<SendResult> {
  const db = offlineDb();
  const o = await db.outbox.get(id);
  if (!o) return { kind: "sent" };
  if (inflight.has(id)) return { kind: "queued", reason: "offline" };
  inflight.add(id);
  try {
    if (typeof navigator !== "undefined" && !navigator.onLine) return { kind: "queued", reason: "offline" };
    let r: Awaited<ReturnType<typeof placeOrder>>;
    try {
      r = await withTimeout(placeOrder(o.slug, { ...o.payload, offline: !interactive || o.tries > 0, sentAt: new Date().toISOString() }), TIMEOUT);
    } catch {
      await db.outbox.update(id, { tries: o.tries + 1 });
      return { kind: "queued", reason: "offline" };
    }
    if (r.ok) {
      await db.outbox.delete(id);
      return { kind: "sent", number: r.number, total: r.total };
    }
    if (r.retry) {
      await db.outbox.update(id, { tries: o.tries + 1, error: r.error });
      return { kind: "queued", reason: r.error?.includes("دخول") ? "auth" : "server" };
    }
    await db.outbox.update(id, { state: "failed", error: r.error ?? "ما انقبل", tries: o.tries + 1 });
    return { kind: "rejected", error: r.error ?? "ما انقبل", code: r.code };
  } finally {
    inflight.delete(id);
  }
}

let running: Promise<number> | null = null;
/** يرفع كل الطلبات المستنية للعربة دي بالترتيب. يرجّع عدد اللي اترفعت */
export function syncOutbox(slug: string): Promise<number> {
  if (running) return running;
  running = (async () => {
    let sent = 0;
    const list = await offlineDb().outbox.where("slug").equals(slug).filter((o) => o.state === "pending").sortBy("createdAt");
    for (const o of list) {
      const r = await sendQueued(o.id);
      if (r.kind === "sent") sent++;
      else if (r.kind === "queued") break; // لسه مفيش نت أو محتاج دخول: نستنى المرة الجاية
    }
    return sent;
  })().finally(() => { running = null; });
  return running;
}

/** اللي السيرفر رفضه يوصل للمدير بمحتواه، وبعدها بس يتشال من الجهاز. المندوب ما يقدرش يمسحه */
export async function reportFailed(slug: string) {
  const db = offlineDb();
  for (const o of await db.outbox.where("slug").equals(slug).filter((x) => x.state === "failed").toArray()) {
    const r = await reportRejected(slug, { ...o.payload, label: o.label, count: o.count, clientTotal: o.total }, o.error ?? "ما انقبل").catch(() => null);
    if (r?.ok) await db.outbox.delete(o.id);
  }
}

/** الطلب اترفض والموظف لسه قدامه: يتشال ورقمه يرجع (لو هو آخر رقم) عشان ما يبانش كأنه طلب ناقص */
export async function takeBack(id: string) {
  const db = offlineDb();
  await db.transaction("rw", db.outbox, db.meta, async () => {
    const o = await db.outbox.get(id);
    if (!o) return;
    const last = await db.meta.get(seqKey(o.slug));
    // فيه طلب بعده من شاشة تانية: يفضل على الجهاز ويوصل للمدير
    if (o.seq !== undefined && Number(last?.value) !== o.seq) return;
    if (last && o.seq !== undefined) await db.meta.put({ key: last.key, value: o.seq - 1 });
    await db.outbox.delete(id);
  });
}

// ---------- العملاء على الجهاز ----------
const SNAP_EVERY = 10 * 60_000;

/** ينزّل نسخة العملاء لو آخر نسخة أقدم من 10 دقايق */
export async function refreshCustomers(slug: string, force = false) {
  const db = offlineDb();
  const key = `customers:${slug}`;
  const last = Number((await db.meta.get(key))?.value ?? 0);
  if (!force && Date.now() - last < SNAP_EVERY) return;
  const list = await customersSnapshot(slug).catch(() => null);
  if (!list) return;
  await db.transaction("rw", db.customers, db.meta, async () => {
    await db.customers.where("slug").equals(slug).delete();
    await db.customers.bulkPut(list.map((info) => ({ key: `${slug}:${info.plate}`, slug, plate: info.plate, info })));
    await db.meta.put({ key, value: Date.now() });
  });
}

export async function localCustomer(slug: string, plate: string): Promise<CustomerInfo | null> {
  const p = normalizePlate(plate);
  if (p.length < 3) return null;
  return (await offlineDb().customers.get(`${slug}:${p}`))?.info ?? null;
}

/** بعد طلب بدون نت: نحدّث نسخة العميل على الجهاز (عدد الطلبات وآخر طلب) */
export async function rememberCustomer(slug: string, plate: string, patch: {
  carType: string; carColor: string; phone: string; total: number; paid: boolean; items: CustomerInfo["last_items"];
}) {
  const p = normalizePlate(plate);
  if (p.length < 1) return;
  const db = offlineDb();
  const key = `${slug}:${p}`;
  const old = (await db.customers.get(key))?.info;
  const info: CustomerInfo = {
    id: old?.id ?? "", plate: p,
    car_type: patch.carType || old?.car_type || null,
    car_color: patch.carColor || old?.car_color || null,
    phone: null, // الجوال ما يتخزنش على الجهاز، آخر 3 أرقام بس
    phone_hint: patch.phone.slice(-3) || old?.phone_hint || null,
    orders_count: (old?.orders_count ?? 0) + 1,
    total_paid: Number(old?.total_paid ?? 0) + (patch.paid ? patch.total : 0),
    last_order_at: new Date().toISOString(),
    last_items: patch.items,
  };
  await db.customers.put({ key, slug, plate: p, info });
}
