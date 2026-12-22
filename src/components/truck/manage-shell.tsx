import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { HelpTopic } from "@/lib/help";
import { cn } from "@/lib/utils";
import { TruckHeader } from "./truck-header";

// إطار صفحات الإدارة (المنيو، الموظفين، العربات): رجوع للرئيسية + عنوان + شرح سطر واحد
export function ManageShell({ tenantName, base, title, subtitle, wide, help, children }: { help?: HelpTopic; tenantName: string; base: string; title: string; subtitle: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <>
      <TruckHeader help={help} name={tenantName} home={base || "/"} />
      <main className={cn("mx-auto grid max-w-xl grid-cols-1 gap-5 p-5", wide && "lg:max-w-5xl")}>
        <div>
          <Link href={base || "/"} className="-mt-2 inline-flex min-h-12 items-center gap-1 rounded-lg pe-3 text-sm font-semibold text-sky-700"><ChevronRight className="size-4" /> الرئيسية</Link>
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          <p className="mt-1 text-ink-3">{subtitle}</p>
        </div>
        {children}
      </main>
    </>
  );
}
