import Link from "next/link";
import { MapPinOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-[70dvh] max-w-md place-content-center justify-items-center gap-4 p-6 text-center">
      <span aria-hidden className="grid size-20 place-items-center rounded-[26px] bg-sky-100 text-sky-800"><MapPinOff className="size-10" /></span>
      <h1 className="font-display text-3xl font-bold">ما لقينا هالصفحة</h1>
      <p className="text-lg text-ink-2">يمكن الرابط ناقص حرف. ارجع للرئيسية وافتحها من هناك.</p>
      <Button asChild size="xl" className="w-full"><Link href="/">افتح الرئيسية</Link></Button>
    </main>
  );
}
