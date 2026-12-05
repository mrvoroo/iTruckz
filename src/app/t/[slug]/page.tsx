import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { supabaseConfigured } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";

// نظام العربة (truckname.itruckz.com). الشاشات الكاملة تنبني من الأسبوع 2.
async function Truck({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/.test(slug)) notFound();

  let name: string | null = null;
  if (supabaseConfigured) {
    const supabase = await supabaseServer();
    const { data } = await supabase.from("tenants").select("name").eq("slug", slug).maybeSingle();
    name = data?.name ?? null; // RLS: يرجع الاسم بس لو المستخدم موظف في هذي العربة
  }

  return (
    <main className="mx-auto grid max-w-md gap-4 p-5">
      <Card>
        <Badge>رابط العربة</Badge>
        <h1 className="mt-3 font-display text-2xl font-bold">{name ?? slug}</h1>
        <p className="mt-2 text-ink-3">
          {supabaseConfigured ? (name ? "أهلاً! شاشات الطلب والمطبخ جاية في الأسبوع 2–4." : "سجّل دخولك عشان تفتح نظام العربة.") : "الداتابيز لسه ما انربطت (متغيرات Supabase)."}
        </p>
      </Card>
    </main>
  );
}

export default function Page(props: PageProps<"/t/[slug]">) {
  return (
    <Suspense fallback={<main className="p-5 text-ink-3">جاري التحميل…</main>}>
      <Truck params={props.params} />
    </Suspense>
  );
}
