"use client";

import { useEffect } from "react";
import { sendBrowserError } from "@/lib/browser-errors";

/**
 * تثبيت التطبيق والشغل بدون نت، وتسجيل أخطاء المتصفح:
 * - يسجّل الـ service worker (في النسخة المرفوعة بس)
 * - على روابط التجربة (/t/slug) يخلي التطبيق المثبّت يفتح على العربة مش صفحة البيع، ومن /platform يفتح على اللوحة
 */
export function PwaSetup() {
  useEffect(() => {
    const m = location.pathname.match(/^\/t\/([a-z0-9-]+)/);
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (m && link) link.href = `/t/${m[1]}/manifest.webmanifest`;
    else if (link && /^\/platform(\/|$)/.test(location.pathname)) link.href = "/platform/manifest.webmanifest";

    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);

  // زر وقع والصفحة لسه واقفة: error.tsx ما بيشوفوش
  useEffect(() => {
    const onError = (e: ErrorEvent) => sendBrowserError(e.error);
    const onReject = (e: PromiseRejectionEvent) => sendBrowserError(e.reason);
    addEventListener("error", onError);
    addEventListener("unhandledrejection", onReject);
    return () => { removeEventListener("error", onError); removeEventListener("unhandledrejection", onReject); };
  }, []);
  return null;
}
