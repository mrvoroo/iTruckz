"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/kit";
import { useBase } from "@/hooks/use-base";
import { FIX, OFFLINE_TEXT, fixFor } from "@/lib/errors";

/** رسالة خطأ: وش صار، ووش تسوي، وزر الحل لو الحل مو في نفس المكان */
export function ErrorNote({ text, className }: { text: string; className?: string }) {
  const router = useRouter();
  const path = usePathname();
  const base = useBase();
  const [fixed, setFixed] = useState(false);
  if (fixed) return null;
  const fix = text === OFFLINE_TEXT ? undefined : fixFor(text);
  // الزر يوصّل لصفحة ثانية: لو هو فيها أصلاً يحدّثها
  const href = fix && (fix === "login" ? `${base}/login` : fix === "support" ? "/support" : FIX[fix].href && base + FIX[fix].href);
  return (
    <Notice tone="bad" icon={CircleAlert} role="alert" className={className}>
      <p>{text}</p>
      {!fix ? null : href && href !== path ? (
        <Button asChild variant="outline" className="mt-2 border-bad/30 text-bad"><Link href={href} prefetch={false} {...(fix === "support" ? { target: "_blank" } : {})}>{FIX[fix].label}</Link></Button>
      ) : (
        <Button type="button" variant="outline" className="mt-2 border-bad/30 text-bad" onClick={() => { router.refresh(); setFixed(true); }}>{FIX.reload.label}</Button>
      )}
    </Notice>
  );
}
