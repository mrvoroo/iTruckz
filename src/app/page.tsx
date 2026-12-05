import Link from "next/link";
import { Badge, Button, Card } from "@/components/ui";

const PLANS = [
  { name: "أساسي", price: 99, items: ["عربة وحدة و3 موظفين", "كاشير ومطبخ لحظي وحسابات", "يشتغل بدون نت", "تقفيل الوردية"] },
  { name: "احترافي", price: 199, pop: true, items: ["موظفين بلا حد", "صفحة «الترك فين النهارده؟»", "طلب مسبق بالـ QR بدون عمولة", "واتساب وولاء وتقرير يومي"] },
  { name: "أسطول", price: 449, items: ["لحد 3 عربات (+129 لكل عربة)", "لوحة لكل العربات", "دعم بأولوية"] },
];

// صفحة البيع (مؤقتة لحد الأسبوع 6)
export default function Home() {
  return (
    <main>
      <section className="bg-gradient-to-b from-sky-900 to-sky-700 px-5 pb-20 pt-14 text-white">
        <div className="mx-auto max-w-5xl">
          <div className="mb-10 flex items-center justify-between">
            <b className="font-display text-xl">iTruckz</b>
            <Link href="/signup" className="rounded-full border border-white/25 px-4 py-2 text-sm">ابدأ مجاناً</Link>
          </div>
          <h1 className="font-display max-w-3xl text-4xl font-bold leading-tight sm:text-5xl">نظام الفود ترك اللي يشتغل حتى لو النت قطع</h1>
          <p className="mt-4 max-w-2xl text-lg text-sky-100">طلب السيارة واللوحة بضغطة، المطبخ يستلم في نفس اللحظة، وأنت تشوف كل شي من جوالك. سجّل في 5 دقايق وخذ رابطك الخاص.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup"><Button>جرّب 14 يوم مجاناً</Button></Link>
            <Badge tone="info">بدون بطاقة · بدون أجهزة</Badge>
          </div>
        </div>
      </section>
      <section className="mx-auto -mt-10 grid max-w-5xl gap-4 px-5 pb-16 sm:grid-cols-3">
        {PLANS.map((p) => (
          <Card key={p.name} className={p.pop ? "border-2 border-sky-500" : ""}>
            <h2 className="font-display text-lg font-bold">{p.name}</h2>
            <p className="mt-1 font-display text-4xl font-bold">
              <span className="num">{p.price}</span> <small className="text-base text-ink-3">ر.س / شهر</small>
            </p>
            <ul className="mt-4 grid gap-2 text-sm text-ink-2">
              {p.items.map((i) => <li key={i}>✓ {i}</li>)}
            </ul>
          </Card>
        ))}
      </section>
    </main>
  );
}
