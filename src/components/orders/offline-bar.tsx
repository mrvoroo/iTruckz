"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { CloudOff, CloudUpload, LoaderCircle, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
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
        <motion.div key="bar" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
          <div className="grid gap-2">
            {!online || pending.length ? (
              <div role="status" className={cn("flex items-center gap-3 rounded-2xl p-3.5 font-semibold",
                !online ? "bg-amber-100 text-amber-900" : needsLogin ? "bg-bad-bg text-bad" : "bg-sky-50 text-sky-800")}>
                {!online ? <CloudOff className="size-5 shrink-0" /> : needsLogin ? <TriangleAlert className="size-5 shrink-0" /> : <LoaderCircle className="size-5 shrink-0 animate-spin" />}
                <p className="flex-1 text-sm leading-relaxed">
                  {!online ? "ما فيه نت · الطلبات تنحفظ على الجهاز" : needsLogin ? "سجّل دخول مرة ثانية عشان تنرفع الطلبات المحفوظة" : "رجع النت · جاري رفع الطلبات المحفوظة"}
                </p>
                {pending.length ? (
                  <span className="num flex shrink-0 items-center gap-1 rounded-full bg-white/70 px-2.5 py-1 text-sm">
                    <CloudUpload className="size-4" /> {pending.length}
                  </span>
                ) : null}
              </div>
            ) : null}

            {failed.length ? (
              <p role="status" className="flex items-center gap-3 rounded-2xl bg-bad-bg p-3.5 text-sm font-semibold text-bad">
                <TriangleAlert className="size-5 shrink-0" />
                <span className="flex-1"><span className="num">{failed.length}</span> {failed.length === 1 ? "طلب ما انقبل" : "طلبات ما انقبلت"} · جاري إرسالها للمدير يراجعها</span>
              </p>
            ) : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
