import Dexie, { type Table } from "dexie";
import type { CustomerInfo } from "@/app/t/[slug]/order-actions";

/** طلب محفوظ على الجهاز لحد ما يترفع. الـ id نفسه id الطلب، فالرفع مرتين ما يكررش. */
export type OutboxOrder = {
  id: string;
  slug: string;
  payload: Record<string, unknown>;
  total: number;
  count: number;
  label: string; // وصف قصير يظهر للموظف (اللوحة أو أول صنف)
  createdAt: number;
  state: "pending" | "failed";
  error?: string;
  tries: number;
  seq?: number; // رقمه المتسلسل على الجهاز، عشان لو اتمسح يبان عند المالك
};

export type LocalCustomer = { key: string; slug: string; plate: string; info: CustomerInfo };
export type Meta = { key: string; value: number | string };

class OfflineDB extends Dexie {
  outbox!: Table<OutboxOrder, string>;
  customers!: Table<LocalCustomer, string>;
  meta!: Table<Meta, string>;
  constructor() {
    super("itruckz");
    this.version(1).stores({
      outbox: "id, slug, state, createdAt",
      customers: "key, slug",
      meta: "key",
    });
    // نسخة العملاء القديمة كان فيها جوالات كاملة: نمسحها وتنزل من جديد من غيرها
    this.version(2).upgrade(async (tx) => {
      await tx.table("customers").clear();
      await tx.table("meta").clear();
    });
  }
}

let db: OfflineDB | null = null;
/** قاعدة الجهاز (في المتصفح بس) */
export function offlineDb(): OfflineDB {
  if (!db) db = new OfflineDB();
  return db;
}

/** نفس app.normalize_plate في قاعدة البيانات */
export const normalizePlate = (p: string) => p.replace(/\s+/g, "").toUpperCase();
