"use client";

import { useEffect, useState } from "react";

/** الشاشة ما تنام طول ما active. المتصفح بيفك القفل لما الصفحة تختفي، فبنطلبه تاني لما ترجع. false = الجهاز رفض أو ما يدعمه */
export function useWakeLock(active: boolean): boolean {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | null = null, live = true, asking = false;
    const ask = async () => {
      if (document.visibilityState !== "visible" || asking || (lock && !lock.released)) return;
      asking = true;
      const got = await (navigator.wakeLock?.request("screen") ?? Promise.reject(new Error("unsupported"))).catch(() => null);
      asking = false;
      if (!live) { void got?.release(); return; }
      lock = got;
      setAwake(got !== null);
      // النظام فكّه والصفحة قدامه (بطارية ضعيفة مثلاً)
      got?.addEventListener("release", () => { if (live && document.visibilityState === "visible") setAwake(false); });
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => { live = false; document.removeEventListener("visibilitychange", ask); void lock?.release(); };
  }, [active]);
  return awake;
}
