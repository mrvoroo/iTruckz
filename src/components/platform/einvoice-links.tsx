"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Pause, Play, ShieldAlert } from "lucide-react";
import { Badge, Notice } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel, fmtDay } from "@/components/platform/shared";
import { setEInvoicePaused } from "@/app/platform/actions";
import { safely } from "@/lib/safely";

export type EInvoiceLink = { id: string; name: string; environment: string; state: "active" | "paused"; expires_at: string | null; cert: "expired" | "week" | "month" | "ok" | "unknown"; waiting: number };

const CERT = { expired: ["bad", "الشهادة انتهت"], week: ["bad", "الشهادة تنتهي خلال أسبوع"], month: ["warn", "الشهادة تنتهي خلال شهر"], ok: ["good", "الشهادة سارية"], unknown: ["warn", "تاريخ الشهادة غير معروف"] } as const;

/** شهادات قرّبت تنتهي: بعدها الهيئة ترفض فواتير العربة */
export function CertAlert({ rows }: { rows: EInvoiceLink[] | null }) {
  if (!rows) return <Notice tone="bad" icon={ShieldAlert} role="alert">ما قدرنا نتأكد من شهادات هيئة الزكاة. حدّث الصفحة.</Notice>;
  const near = rows.filter((r) => r.cert !== "ok");
  if (!near.length) return null;
  return (
    <Notice tone={near.some((r) => CERT[r.cert][0] === "bad") ? "bad" : "warn"} icon={ShieldAlert} role="alert">
      <p className="font-bold">شهادات محتاجة تجديد</p>
      <ul className="mt-1 grid gap-1">
        {near.map((r) => <li key={r.id}><a className="font-semibold underline underline-offset-4" href={`/platform/tenants/${r.id}`}>{r.name}</a>: {CERT[r.cert][1]}{r.expires_at ? ` (${fmtDay(r.expires_at)})` : ""}</li>)}
      </ul>
    </Notice>
  );
}

/** ربط العربة مع الهيئة: حالته وشهادته، وإيقافه أو رجوعه بسبب مكتوب */
export function EInvoiceLinkPanel({ link }: { link: EInvoiceLink }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const pause = link.state === "active";
  return (
    <Panel title="الفاتورة الإلكترونية">
      <p className="flex flex-wrap gap-2">
        <Badge tone={pause ? "good" : "warn"}>{pause ? "الربط شغّال" : "الربط متوقف"}</Badge>
        <Badge tone={CERT[link.cert][0]}>{CERT[link.cert][1]}{link.expires_at ? ` · ${fmtDay(link.expires_at)}` : ""}</Badge>
      </p>
      <p className="text-sm text-ink-2">{link.waiting ? `${link.waiting} فاتورة تنتظر الإرسال.` : "ما فيه فواتير تنتظر."} {pause ? "الإيقاف ما يوقف البيع: الفواتير تنتظر لين يرجع." : "الفواتير الجديدة ما تنرسل لين ترجّع الربط، ومهلة الهيئة 24 ساعة."}</p>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => {
        e.preventDefault();
        start(async () => { setError(null); const r = await safely(setEInvoicePaused(link.id, pause, reason)); if (r.error) setError(r.error); else setReason(""); });
      }}>
        <Input required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="السبب" placeholder={pause ? "ليش توقفه؟" : "ليش ترجّعه؟"} className="min-w-40 flex-1" />
        <Button type="submit" variant="outline" disabled={pending || !reason.trim()}>{pending ? <LoaderCircle className="animate-spin" /> : pause ? <Pause /> : <Play />} {pause ? "وقّف الربط" : "رجّع الربط"}</Button>
      </form>
      {error ? <Notice tone="bad" role="alert">{error}</Notice> : null}
    </Panel>
  );
}
