import { MessageCircle } from "lucide-react";

const PLANS = [
  { name: "أساسي", price: 99, note: "عربة وحدة" },
  { name: "احترافي", price: 199, note: "موظفين بلا حد + الولاء" },
  { name: "أسطول", price: 449, note: "حتى 3 عربات" },
];

// التجربة خلصت أو الاشتراك موقوف: البيع واقف، والمالك لسه يقدر يعدّل المنيو والموظفين
export function SubscriptionEnded({ status }: { status: string }) {
  const wa = process.env.SUPPORT_WHATSAPP;
  return (
    <section role="alert" className="grid gap-4 rounded-[var(--radius-card)] border-2 border-warn/30 bg-warn-bg p-5">
      <div>
        <h2 className="font-display text-xl font-bold text-ink">{status === "trial" ? "خلصت التجربة المجانية" : status === "suspended" ? "الاشتراك موقوف" : "انتهى الاشتراك"}</h2>
        <p className="mt-1 text-ink-2">البيع واقف لين تفعّل اشتراكك. المنيو والموظفين محفوظين مثل ما هم.</p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-3">
        {PLANS.map((p) => (
          <li key={p.name} className="rounded-2xl bg-card p-3">
            <p className="font-semibold">{p.name}</p>
            <p className="font-display text-2xl font-bold"><span className="num">{p.price}</span> <small className="text-sm font-normal text-ink-3">ر.س / شهر</small></p>
            <p className="text-xs text-ink-3">{p.note}</p>
          </li>
        ))}
      </ul>
      {wa ? (
        <a href={`https://wa.me/${wa}?text=${encodeURIComponent("السلام عليكم، أبغى أفعّل اشتراك iTruckz")}`} target="_blank" rel="noreferrer"
          className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-good px-6 text-lg font-semibold text-white">
          <MessageCircle className="size-5" /> فعّل اشتراكك على واتساب
        </a>
      ) : (
        <p className="text-center font-semibold text-ink-2">بنتواصل معك ونفعّل اشتراكك.</p>
      )}
    </section>
  );
}

/** تنبيه قبل انتهاء الاشتراك (أو في أيام السماح) للمالك */
export function RenewalBanner({ kind, days }: { kind: "soon" | "grace"; days: number }) {
  const wa = process.env.SUPPORT_WHATSAPP;
  return (
    <section role="status" className={`flex flex-wrap items-center gap-3 rounded-2xl p-4 ${kind === "grace" ? "bg-bad-bg text-bad" : "bg-amber-100 text-amber-900"}`}>
      <p className="min-w-0 flex-1 font-semibold">
        {kind === "soon"
          ? <>اشتراكك ينتهي بعد <span className="num">{days}</span> {days === 1 ? "يوم" : "أيام"}. جدّده عشان ما يوقف البيع.</>
          : <>انتهى اشتراكك. البيع بيوقف بعد <span className="num">{days}</span> {days === 1 ? "يوم" : "أيام"} إذا ما تجدد.</>}
      </p>
      {wa ? (
        <a href={`https://wa.me/${wa}?text=${encodeURIComponent("السلام عليكم، أبغى أجدد اشتراك iTruckz")}`} target="_blank" rel="noreferrer"
          className="inline-flex h-12 items-center gap-2 rounded-xl bg-good px-4 font-semibold text-white">
          <MessageCircle className="size-4" /> جدّد على واتساب
        </a>
      ) : null}
    </section>
  );
}
