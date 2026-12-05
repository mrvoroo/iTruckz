import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { TruckHeader } from "./truck-header";

// إطار صفحات الإدارة (المنيو، الموظفين، العربات): رجوع للرئيسية + عنوان + شرح سطر واحد
export function ManageShell({ tenantName, base, title, subtitle, children }: { tenantName: string; base: string; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <>
      <TruckHeader name={tenantName} home={base || "/"} />
      <main className="mx-auto grid max-w-xl gap-5 p-5">
        <div>
          <Link href={base || "/"} className="inline-flex items-center gap-1 text-sm font-semibold text-sky-700"><ChevronRight className="size-4" /> الرئيسية</Link>
          <h1 className="mt-2 font-display text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-ink-3">{subtitle}</p>
        </div>
        {children}
      </main>
    </>
  );
}
