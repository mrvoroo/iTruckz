"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/env";

export type OrderEvent = {
  type: "new" | "update";
  id: string;
  number: number | null;
  status: string;
  paymentStatus: string;
  editedAt: string | null;
  prevStatus?: string;
  prevPaymentStatus?: string;
};

/**
 * تحديث لحظي: أي طلب جديد أو تعديل في عربات العميل يعيد تحميل البيانات من السيرفر
 * (Supabase Realtime + RLS، فكل واحد يستقبل اللي مسموح له يشوفه بس).
 * لو الاتصال وقع، فيه تحديث احتياطي كل 30 ثانية.
 */
export function useLiveOrders(tenantId: string, onEvent?: (e: OrderEvent) => void) {
  const router = useRouter();
  const cb = useRef(onEvent);
  useEffect(() => { cb.current = onEvent; }, [onEvent]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250); // نجمع الأحداث اللي ورا بعض في تحديث واحد
    };
    const fallback = setInterval(() => router.refresh(), 30_000);
    if (!supabaseConfigured) return () => clearInterval(fallback);
    const supabase = supabaseBrowser();
    const channel = supabase
      .channel(`orders:${tenantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `tenant_id=eq.${tenantId}` }, (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        const n = payload.new as Record<string, unknown>;
        const o = payload.old as Record<string, unknown>;
        if (n?.id) {
          cb.current?.({
            type: payload.eventType === "INSERT" ? "new" : "update",
            id: String(n.id),
            number: (n.number as number) ?? null,
            status: String(n.status),
            paymentStatus: String(n.payment_status),
            editedAt: (n.edited_at as string) ?? null,
            prevStatus: o?.status ? String(o.status) : undefined,
            prevPaymentStatus: o?.payment_status ? String(o.payment_status) : undefined,
          });
        }
        refresh();
      });
    // لازم توكن الموظف يتحمّل قبل الاشتراك، وإلا الطلب يتبعت كزائر والسيرفر يرفضه (supabase-js ما بيستناش الجلسة).
    // بعدها المكتبة بتبعت التوكن الجديد لوحدها مع كل تجديد. لو فشل: التحديث الاحتياطي شغّال
    let gone = false;
    supabase.realtime.setAuth().then(() => { if (!gone) channel.subscribe(); }, () => {});
    return () => {
      gone = true;
      if (timer) clearTimeout(timer);
      clearInterval(fallback);
      void supabase.removeChannel(channel);
    };
  }, [tenantId, router]);
}
