import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, Car, Check, ChefHat, CloudOff, MessageCircle, QrCode, Truck, Wallet } from "lucide-react";
import { HeroPhone } from "@/components/marketing/hero-phone";
import { Reveal } from "@/components/marketing/reveal";

export const metadata: Metadata = {
  title: { absolute: "iTruckz — نظام الفود ترك اللي يشتغل حتى لو النت قطع" },
  description: "طلب السيارة باللوحة بضغطة، مطبخ يستلم في نفس اللحظة بصوت، وحسابات وأرباح وفاتورة QR. جرّب 14 يوم مجاناً بدون بطاقة.",
};

const FEATURES = [
  { icon: Car, title: "طلب السيارة في 10 ثواني", text: "اللوحة ونوع السيارة ولونها بضغطة. العميل القديم يطلع لوحده مع «كرّر آخر طلب»." },
  { icon: ChefHat, title: "المطبخ يستلم في نفس اللحظة", text: "صوت مع كل طلب، وعدّاد يحمرّ لو اتأخر، والمندوب يتنبه أول ما الطلب يجهز." },
  { icon: CloudOff, title: "يشتغل حتى لو النت قطع", text: "الطلبات بتتحفظ على الجوال وتترفع لوحدها أول ما النت يرجع. ولا طلب يضيع أو يتكرر." },
  { icon: Wallet, title: "تقفيل الوردية والأرباح", text: "الكاش المفروض في الدرج، والمصاريف، وصافي الربح، وأكتر حاجة بتتباع وأوقات الزحمة." },
  { icon: QrCode, title: "فاتورة برمز QR", text: "فاتورة مبسّطة برمز هيئة الزكاة، والعميل ياخد الإيصال على جواله من غير ورق." },
  { icon: Truck, title: "عربة وحدة أو أسطول", text: "كل عربة بمطبخها وموظفينها، وإنت تشوف الكل من جوالك." },
];

const STEPS = [
  { title: "سجّل في دقيقة", text: "إيميلك واسم العربة. خلاص." },
  { title: "المنيو جاهز", text: "بننزّلك منيو حسب نشاطك، وإنت تعدّل الأسعار." },
  { title: "ابدأ تبيع", text: "من أي جوال. مفيش أجهزة تشتريها." },
];

const PLANS = [
  { name: "أساسي", price: 99, items: ["عربة وحدة و3 موظفين", "طلبات ومطبخ لحظي", "يشتغل بدون نت", "تقفيل الوردية والتقارير", "فاتورة QR"] },
  { name: "احترافي", price: 199, pop: true, items: ["كل حاجة في الأساسي", "موظفين بلا حد", "صفحة «الترك فين النهارده؟» (قريباً)", "طلب مسبق بالـ QR (قريباً)", "ولاء وتقرير يومي على واتساب (قريباً)"] },
  { name: "أسطول", price: 449, items: ["لحد 3 عربات (+129 لكل عربة زيادة)", "كل حاجة في الاحترافي", "لوحة لكل العربات", "دعم بأولوية"] },
];

const FAQ = [
  { q: "محتاج أشتري أجهزة؟", a: "لأ. أي جوال أندرويد أو آيفون، وتقدر تثبّته على الشاشة الرئيسية زي التطبيق." },
  { q: "لو النت قطع إيه اللي بيحصل؟", a: "شاشة الطلب بتكمل شغل، والطلبات بتتحفظ على الجوال. أول ما النت يرجع بتترفع لوحدها من غير تكرار." },
  { q: "الموظف بيدخل إزاي؟", a: "برمز من 4 أرقام على جوال العربة. وكل موظف بيشوف الشغل اللي يخصه بس." },
  { q: "إيه اللي بيحصل بعد الـ 14 يوم؟", a: "البيع بيقف لحد ما تفعّل اشتراكك بالتحويل أو STC Pay. المنيو والموظفين والتقارير محفوظين." },
  { q: "الفاتورة متوافقة مع هيئة الزكاة؟", a: "الفاتورة المبسّطة فيها رمز QR بصيغة المرحلة الأولى (اسم البائع، الرقم الضريبي، الوقت، الإجمالي، الضريبة)." },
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
            <a href="#faq" className="hover:text-white">أسئلة</a>
          </div>
          <Link href="/login" className="ms-auto rounded-full border border-white/25 px-4 py-2 text-sm font-semibold hover:bg-white/10 sm:ms-0">دخول</Link>
        </nav>
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-10 lg:grid-cols-[1.15fr_1fr] lg:pb-28 lg:pt-16">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm text-sky-100"><BellRing className="size-4" /> للفود ترك في السعودية</p>
            <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">نظام الفود ترك اللي يشتغل حتى لو النت قطع</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-sky-100">طلب السيارة باللوحة بضغطة، والمطبخ يستلم في نفس اللحظة، وإنت تشوف الأرباح من جوالك. سجّل وابدأ تبيع في نفس الدقيقة.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="inline-flex h-14 items-center rounded-2xl bg-white px-7 text-lg font-bold text-sky-900 shadow-xl shadow-sky-950/30 transition hover:bg-sky-50">جرّب 14 يوم مجاناً</Link>
              <span className="text-sm text-sky-200">بدون بطاقة · بدون أجهزة</span>
            </div>
          </div>
          <HeroPhone />
        </div>
      </section>

      {/* المميزات */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-6 px-5 py-20">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl font-bold sm:text-4xl">كل اللي العربة محتاجاه، ببساطة</h2>
          <p className="mt-3 text-lg text-ink-3">أزرار كبيرة وخطوات قليلة، عشان الموظف يتعلمه في دقيقة.</p>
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

      {/* إزاي تبدأ */}
      <section className="bg-sky-50/70 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal><h2 className="text-center font-display text-3xl font-bold sm:text-4xl">تبدأ في 3 خطوات</h2></Reveal>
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
          <h2 className="font-display text-3xl font-bold sm:text-4xl">أسعار واضحة، من غير عمولة على الطلبات</h2>
          <p className="mt-3 text-lg text-ink-3">ادفع شهري بالتحويل أو STC Pay، ووقّف وقت ما تحب.</p>
        </Reveal>
        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {PLANS.map((p, i) => (
            <Reveal key={p.name} delay={i * 0.06}>
              <article className={`relative flex h-full flex-col rounded-[var(--radius-card)] bg-card p-6 shadow-[var(--shadow-card)] ${p.pop ? "border-2 border-sky-600" : "border border-line"}`}>
                {p.pop ? <span className="absolute -top-3 start-6 rounded-full bg-sky-700 px-3 py-1 text-xs font-bold text-white">الأكتر طلباً</span> : null}
                <h3 className="font-display text-xl font-bold">{p.name}</h3>
                <p className="mt-2 font-display text-5xl font-bold"><span className="num">{p.price}</span> <small className="text-base font-normal text-ink-3">ر.س / شهر</small></p>
                <ul className="mt-6 grid flex-1 content-start gap-3 text-ink-2">
                  {p.items.map((it) => <li key={it} className="flex gap-2"><Check className="mt-0.5 size-5 shrink-0 text-good" /> {it}</li>)}
                </ul>
                <Link href="/signup" className={`mt-8 inline-flex h-12 items-center justify-center rounded-2xl font-semibold ${p.pop ? "bg-sky-700 text-white hover:bg-sky-800" : "border border-sky-200 text-sky-800 hover:bg-sky-50"}`}>ابدأ مجاناً</Link>
              </article>
            </Reveal>
          ))}
        </div>
        <p className="mt-4 text-center text-sm text-ink-3">الأسعار شاملة الضريبة. كل الباقات تبدأ بتجربة 14 يوم.</p>
      </section>

      {/* أسئلة */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-6 px-5 pb-20">
        <h2 className="text-center font-display text-3xl font-bold">أسئلة بتتسأل كتير</h2>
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
        <h2 className="font-display text-3xl font-bold">جاهز تجرّب؟</h2>
        <p className="mt-2 text-sky-100">14 يوم مجاناً، ومن غير بطاقة.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className="inline-flex h-14 items-center rounded-2xl bg-white px-7 text-lg font-bold text-sky-900">افتح عربتك دلوقتي</Link>
          <a href="/support" target="_blank" rel="noreferrer"
            className="inline-flex h-14 items-center gap-2 rounded-2xl border border-white/25 px-6 font-semibold hover:bg-white/10"><MessageCircle className="size-5" /> اسألنا على واتساب</a>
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
