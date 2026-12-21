"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { motion } from "motion/react";
import { CakeSlice, Check, CircleAlert, Citrus, Coffee, CupSoda, LoaderCircle, Sandwich, Store, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Notice } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkSlug, createTenant } from "@/app/login/actions";
import { suggestSlug, SLUG_RE } from "@/lib/slug";
import { SAUDI_CITIES, type BusinessType } from "@/lib/validation";

const TYPES: { value: BusinessType; label: string; icon: typeof Coffee; slug: string }[] = [
  { value: "coffee", label: "قهوة", icon: Coffee, slug: "coffee" },
  { value: "tea_karak", label: "شاي وكرك", icon: CupSoda, slug: "karak" },
  { value: "juice", label: "عصير", icon: Citrus, slug: "juice" },
  { value: "burger", label: "برجر", icon: Sandwich, slug: "burger" },
  { value: "desserts", label: "حلا", icon: CakeSlice, slug: "sweets" },
  { value: "other", label: "غيره", icon: Store, slug: "truck" },
];

type SlugState = { status: "idle" | "checking" | "ok" | "taken" | "invalid" | "error"; alternatives: string[] };

export function SignupForm({ rootDomain, defaultName }: { rootDomain: string; defaultName?: string }) {
  const [type, setType] = useState<BusinessType | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [owner, setOwner] = useState(defaultName ?? "");
  const [city, setCity] = useState("");
  const [remote, setRemote] = useState<{ slug: string; available: boolean; alternatives: string[]; failed?: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // الرابط يتكتب لوحده من الاسم، لحد ما المالك يعدّله بنفسه
  const autoSlug = useMemo(() => {
    const t = TYPES.find((x) => x.value === type);
    return name.trim() ? suggestSlug(name, `${t?.slug ?? "truck"}-1`) : "";
  }, [name, type]);
  const effectiveSlug = slugEdited ? slug : autoSlug;

  // الفحص على السيرفر بعد ما المالك يوقف كتابة شوية
  useEffect(() => {
    if (!SLUG_RE.test(effectiveSlug)) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const r = await checkSlug(effectiveSlug);
        if (live) setRemote({ slug: effectiveSlug, ...r });
      } catch {
        if (live) setRemote({ slug: effectiveSlug, available: false, alternatives: [], failed: true });
      }
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [effectiveSlug]);

  const slugState: SlugState = !effectiveSlug
    ? { status: "idle", alternatives: [] }
    : !SLUG_RE.test(effectiveSlug)
      ? { status: "invalid", alternatives: [] }
      : remote?.slug === effectiveSlug
        ? { status: remote.failed ? "error" : remote.available ? "ok" : "taken", alternatives: remote.alternatives }
        : { status: "checking", alternatives: [] };

  const canSubmit = type && name.trim().length >= 2 && owner.trim() && city && slugState.status === "ok" && !pending;

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await createTenant({ businessType: type, name, slug: effectiveSlug, displayName: owner, city });
      if (r?.error) setError(r.error);
    });

  return (
    <form
      className="grid gap-6 [&>*]:min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit) submit();
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-base font-semibold text-ink-2">وش تبيع عربتك؟</legend>
        <div className="grid grid-cols-3 gap-2.5" role="radiogroup">
          {TYPES.map((t) => {
            const on = type === t.value;
            return (
              <motion.button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={on}
                whileTap={{ scale: 0.95 }}
                onClick={() => setType(t.value)}
                className={cn(
                  "flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border-2 bg-card text-sm font-semibold transition-colors",
                  on ? "border-sky-700 bg-sky-100 text-sky-800" : "border-line text-ink-2 hover:border-sky-200",
                )}
              >
                <t.icon className={cn("size-7", on ? "text-sky-700" : "text-ink-3")} />
                {t.label}
              </motion.button>
            );
          })}
        </div>
        {type && type !== "other" ? <p className="text-xs text-ink-3">بننزّل لك منيو جاهز، وتعدّل أسعاره براحتك.</p> : null}
      </fieldset>

      <div className="grid gap-2">
        <Label htmlFor="name" className="text-base">اسم العربة</Label>
        <Input id="name" placeholder="مثلاً: كرك أبو فهد" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="slug" className="text-base">رابط عربتك</Label>
        <div dir="ltr" className="flex h-[50px] items-center rounded-[14px] border border-input bg-card ps-4 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
          <input
            id="slug"
            className="h-full w-0 min-w-0 flex-1 bg-transparent text-base outline-none"
            size={1}
            placeholder="karak"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={effectiveSlug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
            }}
            maxLength={32}
          />
          <span className="pe-3 text-sm text-ink-3">.{rootDomain}</span>
        </div>
        <SlugHint state={slugState} onPick={(s) => { setSlugEdited(true); setSlug(s); }} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="city" className="text-base">المدينة</Label>
        <select id="city" value={city} onChange={(e) => setCity(e.target.value)}
          className="h-12 rounded-[14px] border border-input bg-card px-3 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/50">
          <option value="" disabled>اختر مدينة العربة</option>
          {SAUDI_CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="owner" className="text-base">اسمك</Label>
        <Input id="owner" placeholder="مثلاً: أبو فهد" value={owner} onChange={(e) => setOwner(e.target.value)} maxLength={60} autoComplete="name" />
      </div>

      {error ? <Notice tone="bad" icon={CircleAlert} role="alert">{error}</Notice> : null}
      <Button type="submit" size="xl" variant="sun" disabled={!canSubmit}>
        {pending ? <LoaderCircle className="animate-spin" /> : null}
        افتح عربتي
      </Button>
      <p className="-mt-3 text-center text-xs leading-relaxed text-ink-3">
        14 يوم مجاناً · بدون بطاقة<br />
        بإنشاء الحساب أنت توافق على <a href="/terms" target="_blank" className="font-semibold text-sky-700 underline">الشروط</a> و<a href="/privacy" target="_blank" className="font-semibold text-sky-700 underline">سياسة الخصوصية</a>
      </p>
    </form>
  );
}

function SlugHint({ state, onPick }: { state: SlugState; onPick: (s: string) => void }) {
  if (state.status === "idle") return <p className="text-xs text-ink-3">حروف إنجليزية وأرقام وشرطة. هذا الرابط اللي تفتح منه عربتك.</p>;
  if (state.status === "checking") return <p className="flex items-center gap-1.5 text-xs text-ink-3"><LoaderCircle className="size-3.5 animate-spin" /> نشوف إذا متاح…</p>;
  if (state.status === "ok") return <p className="flex items-center gap-1.5 text-xs font-semibold text-good"><Check className="size-4" /> متاح</p>;
  if (state.status === "error") return <p className="text-xs font-semibold text-bad">ما قدرنا نتأكد من الرابط. تأكد من النت وعدّل حرف عشان نجرّب مرة ثانية.</p>;
  if (state.status === "invalid") return <p className="text-xs font-semibold text-bad">من 3 لـ 32 حرف، إنجليزي وأرقام وشرطة في الوسط بس.</p>;
  return (
    <div className="grid gap-1.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-bad"><X className="size-4" /> هذا الرابط مأخوذ</p>
      {state.alternatives.length ? (
        <div dir="ltr" className="flex flex-wrap justify-end gap-2">
          {state.alternatives.map((a) => (
            <button key={a} type="button" onClick={() => onPick(a)} className="min-h-12 rounded-full bg-sky-100 px-4 text-sm font-semibold text-sky-800">
              {a}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
