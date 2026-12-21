import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Check, CloudOff, CloudUpload, Flame, MessageCircle, Plus, Volume2 } from "lucide-react";
import { Awning, BrandMark } from "@/components/kit";
import { CarDemo } from "@/components/marketing/car-demo";
import { Reveal } from "@/components/marketing/reveal";
import { TruckStage } from "@/components/marketing/truck-stage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: { absolute: "iTruckz | نظام كاشير مصمّم للفود ترك" },
  description: "نظام كاشير ومطبخ مصمّم للفود ترك في السعودية: طلب السيارة باللوحة، المطبخ يسمع الطلب فوراً، ويشتغل حتى لو طاح النت. جرّب 14 يوم مجاناً بدون بطاقة.",
};

const STEPS = [
  { title: "سجّل في دقيقة", text: "إيميلك واسم الترك، بس كذا." },
  { title: "المنيو جاهز", text: "ننزّل لك منيو حسب نشاطك، وتعدّل الأسعار براحتك." },
  { title: "ابدأ البيع", text: "من أي جوال، بدون أجهزة ولا تركيب." },
];

const PLANS = [
  { name: "أساسي", price: 99, items: ["ترك واحد و3 موظفين", "طلبات ومطبخ لحظي", "يشتغل بدون نت", "تقفيل الوردية والتقارير", "فاتورة QR"] },
  { name: "احترافي", price: 199, pop: true, items: ["كل مزايا الأساسي", "موظفين بلا حد", "صفحة «وين الترك اليوم؟» (قريباً)", "طلب مسبق بالـ QR (قريباً)", "ولاء العملاء وتقرير يومي على واتساب (قريباً)"] },
  { name: "أسطول", price: 449, items: ["حتى 3 تركات (+129 لكل ترك زيادة)", "كل مزايا الاحترافي", "لوحة وحدة لكل التركات", "دعم بأولوية"] },
];

const FAQ = [
  { q: "أحتاج أشتري أجهزة؟", a: "لا. أي جوال أندرويد أو آيفون يكفي، وتقدر تثبّته على الشاشة الرئيسية مثل أي تطبيق." },
  { q: "إذا طاح النت وش يصير؟", a: "شاشة الطلب تكمل شغل عادي، والطلبات تنحفظ على الجوال. أول ما يرجع النت ترتفع لحالها بدون تكرار." },
  { q: "كيف يدخل الموظف؟", a: "برمز من 4 أرقام على جوال الترك. وكل موظف يشوف شغله هو بس: المندوب الطلبات، والمطبخ شاشة المطبخ." },
  { q: "وش يصير بعد الـ 14 يوم؟", a: "البيع يوقف لين تفعّل اشتراكك بالتحويل أو STC Pay. المنيو والموظفين والتقارير كلها محفوظة." },
  { q: "الفاتورة متوافقة مع هيئة الزكاة؟", a: "الفاتورة المبسّطة فيها رمز QR بصيغة المرحلة الأولى: اسم البائع والرقم الضريبي والوقت والإجمالي والضريبة." },
];

const PAINS = [
  { before: "بين الشباك والمطبخ ينسى طلب، والعميل يمشي", after: "الطلب يوصل شاشة المطبخ بصوت، ومعه عدّاد" },
  { before: "النت يفصل في المواقف والبر، والكاشير يوقف", after: "تكمل بيع عادي، والطلبات ترتفع أول ما يرجع" },
  { before: "آخر الليل الكاش ناقص، وما تدري كم ربحت", after: "تقفل الوردية على الكاش الفعلي وتشوف صافي ربحك" },
];

// صفحة البيع: محتوى على السيرفر (سريع على الجوال)، ولحظة وحدة كبيرة بس: مشهد العربة
export default function Home() {
  return (
    <main className="overflow-x-clip">
      {/* أول الصفحة */}
      <section className="relative isolate overflow-hidden bg-night-900 text-night-ink">
        <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(48rem_36rem_at_28%_62%,rgb(251_178_36/0.16),transparent_70%),radial-gradient(60rem_40rem_at_80%_-10%,rgb(3_105_161/0.5),transparent_70%)]" />
        <Awning className="h-6 sm:h-8" />
        <nav aria-label="الرئيسية" className="mx-auto flex h-18 max-w-7xl items-center gap-2 px-5">
          <Link href="/" className="flex min-h-12 items-center gap-2.5 rounded-lg font-display text-xl font-bold text-white"><BrandMark /> iTruckz</Link>
          <div className="ms-auto hidden items-center text-night-ink-2 sm:flex [&>a]:flex [&>a]:min-h-12 [&>a]:items-center [&>a]:rounded-lg [&>a]:px-4 [&>a]:transition-colors hover:[&>a]:text-white">
            <a href="#features">المميزات</a>
            <a href="#pricing">الأسعار</a>
            <a href="#faq">الأسئلة</a>
          </div>
          <Link href="/login" className="ms-auto inline-flex h-12 items-center rounded-full border-2 border-night-700 px-5 font-semibold text-white transition-colors hover:bg-night-800 sm:ms-0">دخول</Link>
        </nav>
        <div className="mx-auto grid max-w-7xl items-center gap-x-6 gap-y-8 px-5 pb-12 pt-6 lg:grid-cols-[1fr_1.12fr] lg:pb-16 lg:pt-4">
          <div>
            <h1 className="font-display text-[2.6rem] font-bold leading-[1.18] text-white sm:text-6xl sm:leading-[1.15] xl:text-7xl xl:leading-[1.12]">كاشير الفود ترك اللي ما يوقف لو <span className="text-saffron-400">طاح النت</span></h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-night-ink-2 sm:text-xl">
              تاخذ طلب السيارة باللوحة، والمطبخ يسمعه لحظة ما ينرسل، وربحك قدامك على جوالك. مبني من الصفر لشغل الترك.
            </p>
            <div className="mt-8 grid gap-3 sm:flex sm:flex-wrap sm:items-center">
              <Button asChild variant="sun" size="xl" className="h-16 px-9 text-xl font-bold"><Link href="/signup">جرّب 14 يوم مجاناً</Link></Button>
              <span className="text-center text-night-ink-2 sm:text-start">بدون بطاقة، وبدون أجهزة</span>
            </div>
          </div>
          <TruckStage />
        </div>
      </section>

      {/* قبل وبعد */}
      <section className="mx-auto max-w-5xl px-5 py-20 sm:py-24">
        <Reveal><h2 className="font-display text-3xl font-bold sm:text-5xl">تعرف هالمشاهد؟</h2></Reveal>
        <ul className="mt-8 divide-y-2 divide-line border-y-2 border-line">
          {PAINS.map((p) => (
            <li key={p.before} className="grid gap-x-10 gap-y-2 py-6 sm:grid-cols-2 sm:py-8">
              <p className="text-lg leading-relaxed text-ink-3">{p.before}</p>
              <p className="flex gap-3 font-display text-xl font-bold leading-relaxed"><span aria-hidden className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-good text-white"><Check className="size-4.5" strokeWidth={3} /></span>{p.after}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* المميزات: كل وحدة بقطعة من النظام نفسه */}
      <section id="features" className="scroll-mt-4 bg-sky-100/60 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold sm:text-5xl sm:leading-tight">كل اللي يحتاجه الترك، في جوالك</h2>
            <p className="mt-3 text-lg text-ink-2">أزرار كبيرة وخطوات قليلة، ويتعلمه الموظف وهو واقف.</p>
          </Reveal>
          <div className="mt-10 grid gap-4 lg:grid-cols-12">
            <Feature className="lg:col-span-7" title="تعرف السيارة قبل ما تسأل" text="اللوحة والنوع واللون بلمسة. والعميل اللي يرجع يطلع لك تاريخه، وتكرر طلبه بضغطة.">
              <CarDemo />
            </Feature>
            <Feature dark className="lg:col-span-5" title="المطبخ يسمع الطلب" text="صوت مع كل طلب، ولون يتغير إذا تأخر.">
              <div className="overflow-hidden rounded-[var(--radius-card)] bg-[#0c2738] ring-2 ring-saffron-400">
                <div className="flex items-center gap-3 bg-saffron-400 px-4 py-2 text-saffron-900"><b className="num font-display text-3xl font-bold">#41</b><span className="flex-1 font-semibold">كامري · أبيض</span><Volume2 aria-hidden className="size-5" /><b className="font-display text-xl"><span className="num">6</span> د</b></div>
                <div className="grid gap-3 p-4">
                  <p className="flex items-center gap-3 text-xl font-bold"><span className="num grid size-10 place-items-center rounded-xl bg-night-ink font-display text-night-900">2</span>كرك زعفران</p>
                  <p className="flex items-center gap-3 text-xl font-bold"><span className="num grid size-10 place-items-center rounded-xl bg-night-700 font-display">1</span>شباتي</p>
                  <span className="mt-1 flex h-12 items-center justify-center gap-2 rounded-[14px] bg-[#38bdf8] font-bold text-night-950"><Flame aria-hidden className="size-5" /> ابدأ التجهيز</span>
                </div>
              </div>
            </Feature>
            <Feature className="lg:col-span-5" title="طاح النت؟ كمّل بيع" text="الطلبات تنحفظ على الجوال وترتفع لحالها. ولا طلب يضيع، ولا يتكرر.">
              <div className="grid gap-2">
                <p className="flex items-center gap-3 rounded-2xl bg-warn-bg p-3.5 font-semibold text-warn"><CloudOff aria-hidden className="size-5" /><span className="flex-1">النت مقطوع، والبيع شغّال</span></p>
                {["هايلكس · كرك وشاي عدني", "يوكن · 3 كرك"].map((t) => (
                  <p key={t} className="flex items-center gap-3 rounded-2xl bg-background p-3.5"><CloudUpload aria-hidden className="size-5 text-sky-700" /><span className="flex-1 font-semibold">{t}</span><span className="text-sm text-ink-3">محفوظ</span></p>
                ))}
              </div>
            </Feature>
            <Feature className="lg:col-span-7" title="تعرف ربحك الحقيقي" text="تكلفة كل صنف، والبنزين والغاز والإيجار، كلها محسوبة. والباقي لك.">
              <ul className="grid gap-3 rounded-[var(--radius-card)] bg-background p-4 sm:p-5">
                {[["المبيعات", "1,240", "100%", "bg-sky-700"], ["تكلفة البضاعة", "410", "33%", "bg-[#7fb4d3]"], ["المصاريف", "180", "14.5%", "bg-[#7fb4d3]"], ["صافي الربح", "650", "52.4%", "bg-saffron-400"]].map(([k, v, w, c], i) => (
                  <li key={k} className="grid gap-1.5">
                    <div className="flex items-baseline justify-between"><span className={i === 3 ? "font-bold" : "text-ink-2"}>{k}</span><span className={cn("font-display font-bold", i === 3 ? "text-3xl" : "text-lg")}><span className="num">{v}</span> <small className="text-sm font-normal text-ink-3">ر.س</small></span></div>
                    <div aria-hidden className="h-3 rounded-full bg-muted"><div className={cn("h-full rounded-full", c)} style={{ width: w }} /></div>
                  </li>
                ))}
                <li className="text-xs text-ink-3">أرقام للتوضيح</li>
              </ul>
            </Feature>
          </div>
          <Reveal className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-[var(--radius-card)] bg-card p-6"><h3 className="font-display text-xl font-bold">فاتورة بـ QR</h3><p className="mt-1.5 leading-relaxed text-ink-2">فاتورة مبسّطة برمز QR بصيغة هيئة الزكاة، والعميل يستلم إيصاله على جواله بدون ورق.</p></div>
            <div className="rounded-[var(--radius-card)] bg-card p-6"><h3 className="font-display text-xl font-bold">ترك واحد أو أسطول</h3><p className="mt-1.5 leading-relaxed text-ink-2">كل ترك بمطبخه وموظفينه، وأنت تتابع الكل من جوالك وأنت في البيت.</p></div>
          </Reveal>
        </div>
      </section>

      {/* كيف تبدأ */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
        <Reveal><h2 className="font-display text-3xl font-bold sm:text-5xl">تبيع الليلة، في 3 خطوات</h2></Reveal>
        <ol className="mt-10 grid gap-8 sm:grid-cols-3 sm:gap-6">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-4 border-t-4 border-sky-700 pt-5 sm:block">
              <span className="num font-display text-6xl font-bold leading-none text-sky-700">{i + 1}</span>
              <div className="sm:mt-4"><h3 className="font-display text-2xl font-bold">{s.title}</h3><p className="mt-1 text-lg text-ink-2">{s.text}</p></div>
            </li>
          ))}
        </ol>
      </section>

      {/* الأسعار */}
      <section id="pricing" className="scroll-mt-4 bg-sky-100/60 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="max-w-3xl">
            <h2 className="font-display text-3xl font-bold sm:text-5xl sm:leading-tight">سعر ثابت، بدون نسبة من مبيعاتك</h2>
            <p className="mt-3 text-lg text-ink-2">اشتراك شهري بالتحويل أو STC Pay، وتوقف متى ما بغيت. وكل باقة تبدأ بـ 14 يوم مجاناً.</p>
          </Reveal>
          <div className="mt-10 grid items-stretch gap-4 lg:grid-cols-3">
            {PLANS.map((p) => (
              <article key={p.name} className={cn("relative flex flex-col overflow-hidden rounded-[var(--radius-card)]", p.pop ? "bg-night-900 text-night-ink shadow-2xl shadow-night-900/30" : "bg-card")}>
                {p.pop ? <Awning className="h-7" /> : null}
                <div className="flex flex-1 flex-col p-6 sm:p-7">
                  <h3 className="flex items-center gap-3 font-display text-2xl font-bold">{p.name}{p.pop ? <span className="rounded-full bg-saffron-400 px-3 py-1 text-xs font-bold text-saffron-900">نرشّحها لك</span> : null}</h3>
                  <p className="mt-3 font-display text-6xl font-bold leading-none"><span className="num">{p.price}</span> <small className={cn("font-sans text-base font-normal", p.pop ? "text-night-ink-2" : "text-ink-3")}>ريال / شهر</small></p>
                  <ul className="mt-7 grid flex-1 content-start gap-3">
                    {p.items.map((it) => <li key={it} className="flex gap-2.5"><Check aria-hidden className={cn("mt-0.5 size-5 shrink-0", p.pop ? "text-saffron-400" : "text-good")} strokeWidth={2.6} /> {it}</li>)}
                  </ul>
                  <Button asChild size="xl" variant={p.pop ? "sun" : "secondary"} className="mt-8"><Link href="/signup" aria-label={`ابدأ مجاناً، باقة ${p.name}`}>ابدأ مجاناً</Link></Button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* الأسئلة */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-4 px-5 py-20 sm:py-24">
        <h2 className="font-display text-3xl font-bold sm:text-5xl">أسئلة تتكرر</h2>
        <div className="mt-8 divide-y-2 divide-line border-y-2 border-line">
          {FAQ.map((f) => (
            <details key={f.q} className="group">
              <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-3 font-display text-lg font-bold sm:text-xl [&::-webkit-details-marker]:hidden">
                {f.q}<Plus aria-hidden className="size-6 shrink-0 text-sky-700 transition-transform duration-200 group-open:rotate-45" />
              </summary>
              <p className="pb-5 text-lg leading-relaxed text-ink-2">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* آخر الصفحة */}
      <section className="relative overflow-hidden bg-night-900 text-night-ink">
        <Awning className="h-8" />
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-14 sm:grid-cols-[1.3fr_1fr]">
          <div>
            <h2 className="font-display text-4xl font-bold leading-tight text-white sm:text-5xl sm:leading-tight">زحمة الليلة الجاية، خلّها تمشي أسهل</h2>
            <div className="mt-8 grid gap-3 sm:flex sm:flex-wrap">
              <Button asChild variant="sun" size="xl" className="h-16 px-9 text-xl font-bold"><Link href="/signup">افتح حسابك الحين</Link></Button>
              <a href="/support" target="_blank" rel="noreferrer"
                className="inline-flex h-16 items-center justify-center gap-2 rounded-[14px] border-2 border-night-700 px-6 text-lg font-semibold text-white transition-colors hover:bg-night-800"><MessageCircle aria-hidden className="size-5" /> كلّمنا على واتساب</a>
            </div>
          </div>
          <Image src="/marketing/truck-night.webp" alt="" width={1150} height={1000} sizes="(min-width: 640px) 26rem, 90vw" className="mx-auto w-full max-w-sm" />
        </div>
        <footer className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 border-t border-night-700 px-5 py-3 text-night-ink-2 [&>a]:inline-flex [&>a]:min-h-12 [&>a]:items-center [&>a]:rounded-lg [&>a]:px-3 hover:[&>a]:text-white">
          <span className="me-auto">© iTruckz</span>
          <Link href="/terms">الشروط</Link>
          <Link href="/privacy">الخصوصية</Link>
        </footer>
      </section>
    </main>
  );
}

function Feature({ title, text, dark, className, children }: { title: string; text: string; dark?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <article className={cn("flex flex-col justify-between gap-6 rounded-[26px] p-5 sm:p-7", dark ? "bg-night-900 text-night-ink" : "bg-card", className)}>
      <div>
        <h3 className="font-display text-2xl font-bold sm:text-3xl">{title}</h3>
        <p className={cn("mt-2 max-w-md text-lg leading-relaxed", dark ? "text-night-ink-2" : "text-ink-2")}>{text}</p>
      </div>
      {children}
    </article>
  );
}
