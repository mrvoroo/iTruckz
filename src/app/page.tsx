import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, Car, Check, ChefHat, CloudOff, Hourglass, MessageCircle, QrCode, Truck, Wallet, WifiOff, Wallet2 } from "lucide-react";
import { HeroPhone } from "@/components/marketing/hero-phone";
import { Reveal } from "@/components/marketing/reveal";

export const metadata: Metadata = {
  title: { absolute: "iTruckz | نظام كاشير مصمّم للفود ترك" },
  description: "نظام كاشير ومطبخ مصمّم للفود ترك في السعودية: طلب السيارة باللوحة بلمسة، المطبخ يسمع الطلب فوراً، ويشتغل حتى لو طاح النت. جرّب 14 يوم مجاناً بدون بطاقة.",
};

// الكلام موجّه لصاحب الترك السعودي: باللهجة السعودية، ويركز على مشاكل الترك نفسها مو المطاعم
const PAINS = [
  { icon: Hourglass, title: "الطابور طويل والطلبات تضيع", text: "بين الشباك والمطبخ ينسى طلب، ويتأخر ثاني، والعميل يمشي." },
  { icon: WifiOff, title: "طاح النت والكاشير وقف", text: "في المواقف والبر النت يفصل، وأنظمة المطاعم توقف معه." },
  { icon: Wallet2, title: "آخر الليل الكاش ناقص", text: "ولا تدري كم بعت فعلاً، ولا كم ربحت بعد البنزين والغاز والإيجار." },
];

const FEATURES = [
  { icon: Car, title: "طلب السيارة في 10 ثواني", text: "اللوحة ونوع السيارة ولونها بلمسة. والعميل اللي يرجع؟ يطلع لك تاريخه، وتكرر طلبه بضغطة وحدة." },
  { icon: ChefHat, title: "المطبخ يسمع الطلب فوراً", text: "تنبيه صوتي مع كل طلب، وعدّاد يحمرّ إذا تأخر، والمندوب يوصله تنبيه أول ما يجهز الطلب." },
  { icon: CloudOff, title: "طاح النت؟ ولا يهمك", text: "الطلبات تنحفظ على الجوال وترتفع لحالها أول ما يرجع النت. ولا طلب يضيع، ولا طلب يتكرر." },
  { icon: Wallet, title: "تعرف ربحك الحقيقي", text: "تقفيل الوردية على الكاش الفعلي، ومصاريف البنزين والغاز والمولد، وصافي الربح وأكثر صنف يبيع وأوقات الذروة." },
  { icon: QrCode, title: "فاتورة بـ QR", text: "فاتورة مبسّطة برمز QR بصيغة هيئة الزكاة، والعميل يستلم إيصاله على جواله بدون ورق." },
  { icon: Truck, title: "ترك واحد أو أسطول كامل", text: "كل ترك بمطبخه وموظفينه، وأنت تتابع الكل من جوالك في أي مكان." },
];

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

// صفحة البيع: محتوى على السيرفر (سريع على الجوال)، وحركة وحدة بس في أول الصفحة
export default function Home() {
  return (
    <main className="overflow-x-clip">
      {/* أول الصفحة */}
      <section className="relative bg-gradient-to-b from-sky-950 via-sky-900 to-sky-700 text-white">
        <nav className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5">
          <span className="grid size-9 place-items-center rounded-xl bg-white/15"><Truck className="size-5" /></span>
          <b className="font-display text-xl">iTruckz</b>
          <div className="ms-auto hidden items-center gap-6 text-sm text-sky-100 sm:flex">
            <a href="#features" className="hover:text-white">المميزات</a>
            <a href="#pricing" className="hover:text-white">الأسعار</a>
            <a href="#faq" className="hover:text-white">الأسئلة</a>
          </div>
          <Link href="/login" className="ms-auto rounded-full border border-white/25 px-4 py-2 text-sm font-semibold hover:bg-white/10 sm:ms-0">دخول</Link>
        </nav>
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-10 lg:grid-cols-[1.15fr_1fr] lg:pb-28 lg:pt-16">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm text-sky-100"><BellRing className="size-4" /> مصمّم للفود ترك، وبس</p>
            <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">كاشير الفود ترك اللي ما يوقف حتى لو طاح النت</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-sky-100">
              طلب السيارة باللوحة بلمسة، والمطبخ يسمع الطلب لحظة ما ينرسل، وأرباحك قدامك من جوالك.
              مو نظام مطاعم معدّل؛ مبني من الصفر لشغل الترك.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="inline-flex h-14 items-center rounded-2xl bg-white px-7 text-lg font-bold text-sky-900 shadow-xl shadow-sky-950/30 transition hover:bg-sky-50">جرّب 14 يوم مجاناً</Link>
              <span className="text-sm text-sky-200">بدون بطاقة · بدون أجهزة · جاهز في دقيقة</span>
            </div>
          </div>
          <HeroPhone />
        </div>
      </section>

      {/* المشكلة */}
      <section className="mx-auto max-w-6xl px-5 pt-20">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl font-bold sm:text-4xl">تعرف هالمشاهد؟</h2>
          <p className="mt-3 text-lg text-ink-3">كل صاحب ترك مرّ فيها، خصوصاً وقت الذروة.</p>
        </Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {PAINS.map((p, i) => (
            <Reveal key={p.title} delay={i * 0.06}>
              <article className="h-full rounded-[var(--radius-card)] border border-bad/15 bg-bad-bg/40 p-6">
                <span className="grid size-11 place-items-center rounded-2xl bg-card text-bad shadow-sm"><p.icon className="size-5" /></span>
                <h3 className="mt-4 font-display text-lg font-bold">{p.title}</h3>
                <p className="mt-1.5 leading-relaxed text-ink-3">{p.text}</p>
              </article>
            </Reveal>
          ))}
        </div>
        <Reveal><p className="mt-8 text-center font-display text-2xl font-bold text-sky-800">iTruckz يحلّها كلها، من جوال واحد.</p></Reveal>
      </section>

      {/* المميزات */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-20">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl font-bold sm:text-4xl">كل اللي يحتاجه الترك، في جوالك</h2>
          <p className="mt-3 text-lg text-ink-3">أزرار كبيرة وخطوات قليلة، والموظف يتعلمه في دقيقة.</p>
        </Reveal>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 0.06}>
              <article className="h-full rounded-[var(--radius-card)] border border-line bg-card p-6 shadow-[var(--shadow-card)]">
                <span className="grid size-12 place-items-center rounded-2xl bg-sky-50 text-sky-700"><f.icon className="size-6" /></span>
                <h3 className="mt-4 font-display text-xl font-bold">{f.title}</h3>
                <p className="mt-2 leading-relaxed text-ink-3">{f.text}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* كيف تبدأ */}
      <section className="bg-sky-50/70 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal><h2 className="text-center font-display text-3xl font-bold sm:text-4xl">جاهز تبيع في 3 خطوات</h2></Reveal>
          <ol className="mt-12 grid gap-4 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <Reveal key={s.title} delay={i * 0.08}>
                <li className="flex h-full gap-4 rounded-[var(--radius-card)] bg-card p-6 shadow-[var(--shadow-card)]">
                  <span className="num grid size-11 shrink-0 place-items-center rounded-full bg-sky-700 font-display text-lg font-bold text-white">{i + 1}</span>
                  <div><h3 className="font-display text-lg font-bold">{s.title}</h3><p className="mt-1 text-ink-3">{s.text}</p></div>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* الأسعار */}
      <section id="pricing" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-20">
        <Reveal className="text-center">
          <h2 className="font-display text-3xl font-bold sm:text-4xl">أسعار واضحة، بدون نسبة من مبيعاتك</h2>
          <p className="mt-3 text-lg text-ink-3">اشتراك شهري ثابت تدفعه بالتحويل أو STC Pay، وتوقف متى ما بغيت.</p>
        </Reveal>
        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {PLANS.map((p, i) => (
            <Reveal key={p.name} delay={i * 0.06}>
              <article className={`relative flex h-full flex-col rounded-[var(--radius-card)] bg-card p-6 shadow-[var(--shadow-card)] ${p.pop ? "border-2 border-sky-600" : "border border-line"}`}>
                {p.pop ? <span className="absolute -top-3 start-6 rounded-full bg-sky-700 px-3 py-1 text-xs font-bold text-white">الأكثر طلباً</span> : null}
                <h3 className="font-display text-xl font-bold">{p.name}</h3>
                <p className="mt-2 font-display text-5xl font-bold"><span className="num">{p.price}</span> <small className="text-base font-normal text-ink-3">ريال / شهر</small></p>
                <ul className="mt-6 grid flex-1 content-start gap-3 text-ink-2">
                  {p.items.map((it) => <li key={it} className="flex gap-2"><Check className="mt-0.5 size-5 shrink-0 text-good" /> {it}</li>)}
                </ul>
                <Link href="/signup" className={`mt-8 inline-flex h-12 items-center justify-center rounded-2xl font-semibold ${p.pop ? "bg-sky-700 text-white hover:bg-sky-800" : "border border-sky-200 text-sky-800 hover:bg-sky-50"}`}>ابدأ مجاناً</Link>
              </article>
            </Reveal>
          ))}
        </div>
        <p className="mt-4 text-center text-sm text-ink-3">كل الباقات تبدأ بتجربة مجانية 14 يوم.</p>
      </section>

      {/* الأسئلة */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-6 px-5 pb-20">
        <h2 className="text-center font-display text-3xl font-bold">أسئلة تتكرر علينا</h2>
        <div className="mt-8 grid gap-3">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-2xl border border-line bg-card p-5 open:shadow-[var(--shadow-card)]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
                {f.q}<span className="text-2xl leading-none text-sky-700 transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 leading-relaxed text-ink-3">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* آخر الصفحة */}
      <section className="bg-gradient-to-br from-sky-800 to-sky-950 px-5 py-16 text-center text-white">
        <h2 className="font-display text-3xl font-bold">ذروة الليلة الجاية، خلّها تمشي أسهل</h2>
        <p className="mt-2 text-sky-100">جرّب iTruckz 14 يوم مجاناً، وبدون بطاقة.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className="inline-flex h-14 items-center rounded-2xl bg-white px-7 text-lg font-bold text-sky-900">افتح حسابك الحين</Link>
          <a href="/support" target="_blank" rel="noreferrer"
            className="inline-flex h-14 items-center gap-2 rounded-2xl border border-white/25 px-6 font-semibold hover:bg-white/10"><MessageCircle className="size-5" /> كلّمنا على واتساب</a>
        </div>
      </section>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-5 py-6 text-sm text-ink-3">
        <span>© iTruckz</span>
        <Link href="/terms" className="hover:text-ink">الشروط</Link>
        <Link href="/privacy" className="hover:text-ink">الخصوصية</Link>
      </footer>
    </main>
  );
}
