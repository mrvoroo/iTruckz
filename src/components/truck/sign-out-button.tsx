"use client";

import { useTransition } from "react";
import { LoaderCircle, LogOut } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { offlineDb } from "@/lib/offline/db";

// الخروج: لو فيه طلبات لسه على الجهاز ننبّه، ونمسح الصفحات المحفوظة (فيها بيانات الموظف)
export function SignOutButton() {
  const [pending, start] = useTransition();
  const onClick = () =>
    start(async () => {
      const waiting = await offlineDb().outbox.where("state").equals("pending").count().catch(() => 0);
      if (waiting > 0 && !window.confirm(`فيه ${waiting} طلب لسه ما اترفعش. هيترفع أول ما حد يدخل تاني على الجهاز ده. تخرج؟`)) return;
      navigator.serviceWorker?.controller?.postMessage("clear-pages");
      await signOut();
    });
  return (
    <button type="button" onClick={onClick} disabled={pending} aria-label="خروج" className="grid size-11 place-items-center rounded-xl text-ink-3 hover:bg-muted">
      {pending ? <LoaderCircle className="size-5 animate-spin" /> : <LogOut className="size-5" />}
    </button>
  );
}
