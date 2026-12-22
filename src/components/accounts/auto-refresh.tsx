"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** يحدّث الصفحة لحالها كم مرة ثم يوقف */
export function AutoRefresh({ seconds, times }: { seconds: number; times: number }) {
  const router = useRouter();
  useEffect(() => {
    let left = times;
    const timer = setInterval(() => {
      if (left-- <= 0) clearInterval(timer);
      else router.refresh();
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds, times]);
  return null;
}
