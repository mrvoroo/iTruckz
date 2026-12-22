"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { CloudOff, CloudUpload, LoaderCircle, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Notice } from "@/components/kit";
import { useOnline, useOutbox } from "@/hooks/use-offline";
import { syncOutbox, refreshCustomers, reportFailed } from "@/lib/offline/sync";

const SYNC_EVERY = 15_000;

/**
 * حالة النت والطلبات المحفوظة على الجهاز (W5-04)، وبيرفعها لوحده أول ما النت يرجع.
 * مرة وحدة في الصفحة. لو فيه نت ومفيش حاجة مستنية: ما بيظهرش خالص.
 */
export function OfflineBar({ slug }: { slug: string }) {
  const online = useOnline();
  const outbox = useOutbox(slug);
  const router = useRouter();
  const pending = outbox.filter((o) => o.state === "pending");
  const failed = outbox.filter((o) => o.state === "failed");
  const needsLogin = pending.some((o) => o.error?.includes("دخول"));
  const hasPending = pending.length + failed.length > 0;

  // الرفع: أول ما الصفحة تفتح، لما النت يرجع، لما الشاشة ترجع قدامه، وكل 15 ثانية لو فيه حاجة مستنية
  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (!navigator.onLine) return;
      const sent = await syncOutbox(slug).catch(() => 0);
      await reportFailed(slug).catch(() => {});
      if (alive && sent > 0) router.refresh();
      refreshCustomers(slug).catch(() => {});
    };
    const onVisible = () => { if (document.visibilityState === "visible") run(); };
    const first = setTimeout(run, 0);
    const t = hasPending ? setInterval(run, SYNC_EVERY) : undefined;
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearTimeout(first);
      if (t) clearInterval(t);
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [slug, router, hasPending]);

  const show = !online || pending.length > 0 || failed.length > 0;

  return (
    <AnimatePresence initial={false}>
      {show ? (
        <motion.div key="bar" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
          <div className="grid gap-2">
            {!online || pending.length ? (
              <div role="status" className={cn("flex min-h-16 items-center gap-3 rounded-[var(--radius-card)] px-4 py-2.5",
                !online ? "bg-night-900 text-night-ink" : needsLogin ? "bg-warn-bg text-warn" : "bg-sky-100 text-sky-900")}>
                {!online ? <CloudOff aria-hidden className="size-6 shrink-0 text-saffron-400" /> : needsLogin ? <TriangleAlert aria-hidden className="size-6 shrink-0" /> : <LoaderCircle aria-hidden className="size-6 shrink-0 animate-spin" />}
                <p className="min-w-0 flex-1 leading-snug">
                  <b className="block font-display text-base font-bold">{!online ? "النت مقطوع، كمّل بيع" : needsLogin ? "سجّل دخولك مرة ثانية" : "النت رجع"}</b>
                  <span className={cn("text-sm", !online && "text-night-ink-2")}>{!online ? "طلباتك محفوظة على الجهاز وترتفع لحالها" : needsLogin ? "عشان ترتفع الطلبات المحفوظة" : "جاري رفع الطلبات المحفوظة"}</span>
                </p>
                {pending.length ? (
                  <span className={cn("flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 font-display font-bold", !online ? "bg-white/12" : "bg-white/70")}>
                    <CloudUpload aria-hidden className="size-4" /> <span className="num">{pending.length}</span><span className="sr-only">طلب محفوظ</span>
                  </span>
                ) : null}
              </div>
            ) : null}

            {failed.length ? (
              <Notice role="status" tone="bad" icon={TriangleAlert}>
                <span><span className="num">{failed.length}</span> {failed.length === 1 ? "طلب ما انقبل" : "طلبات ما انقبلت"} · جاري إرسالها للمدير يراجعها</span>
              </Notice>
            ) : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
