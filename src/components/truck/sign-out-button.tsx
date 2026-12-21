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
      if (waiting > 0 && !window.confirm(`فيه ${waiting} طلب للحين ما ارتفع. بيرتفع أول ما يدخل أحد على هذا الجهاز. تبغى تطلع؟`)) return;
      navigator.serviceWorker?.controller?.postMessage("clear-pages");
      await signOut();
    });
  return (
    <button type="button" onClick={onClick} disabled={pending} aria-label="خروج" className="grid size-12 place-items-center rounded-xl transition-colors text-ink-3 hover:bg-muted">
      {pending ? <LoaderCircle className="size-5 animate-spin" /> : <LogOut className="size-5" />}
    </button>
  );
}
