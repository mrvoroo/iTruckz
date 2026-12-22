# iTruckz

منصة طلبات وكاشير للفود ترك: طلب السيارة واللوحة، مطبخ لحظي، ويشتغل بدون نت.
كل عربة تسجّل وتاخذ رابطها: `truckname.itruckz.com`.

**التقنية:** Next.js 16 + TypeScript + Tailwind · Supabase (Postgres + Auth + Realtime + RLS) · Railway (Docker).
الخطة الكاملة وملف المتابعة في ريبو `iTruckz-Study` (مجلد `plan/`).

## جرّبه كله على جهازك ببيانات وهمية

محتاج Git وNode 22 أو أحدث وDocker Desktop شغال.

```bash
git clone -b next https://github.com/mrvoroo/iTruckz.git
cd iTruckz
npm install
npm run demo          # بيفتح http://localhost:3101 وفيها زرار دخول لكل نوع مستخدم
```

`npm run demo:stop` يقفل ويحتفظ بالبيانات · `npm run demo:reset` يبدأ من جديد. عشان تاخد آخر شغل: `git pull` وبعدها `npm install` و`npm run demo`.
ما بيلمسش الموقع التجريبي ولا بياناته.

## التشغيل محلياً (للتطوير)

```bash
cp .env.example .env.local   # عبّي مفاتيح Supabase (مشروع dev)
npm install
npm run dev                  # http://localhost:3000
```

روابط العربات محلياً: `http://karak.localhost:3000` (المتصفح يفهم *.localhost تلقائياً).

## الأوامر

| الأمر | وش يسوي |
|---|---|
| `npm run dev` | تشغيل محلي |
| `npm run lint` · `npm run typecheck` | فحص الكود والأنواع |
| `npm test` | اختبارات الكود |
| `npm run test:db` | اختبارات الحماية (RLS) على Postgres مؤقت |
| `npm run build` | بناء الإنتاج |

## الداتابيز

- الجداول والحماية في `supabase/migrations/` (تنطبق بالترتيب).
- تطبيقها على Supabase: `npx supabase link --project-ref <ref>` ثم `npx supabase db push`.
- اختبارات العزل في `supabase/tests/` وتشتغل في CI مع كل PR.

## النشر على Railway

1. New Project ← Deploy from GitHub ← `iTruckz`. يبني من `Dockerfile` تلقائياً (`railway.json`).
2. Variables: `NEXT_PUBLIC_ROOT_DOMAIN`, `ROOT_DOMAIN`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STAFF_PIN_PEPPER`.
3. Settings ← Networking ← Custom Domain: `itruckz.com` و `*.itruckz.com`، وأضف سجلات DNS اللي يعطيك إياها.
4. فعّل PR Environments عشان كل PR ياخذ رابط تجربة.

تفاصيل القرارات: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
