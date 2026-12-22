"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

const PHASES = [
  { title: "انطلب", text: "من السيارة، باللوحة" },
  { title: "يتجهز", text: "المطبخ سمعه فوراً" },
  { title: "تم التسليم", text: "والحساب مسجّل" },
];

/**
 * مشهد العربة: صورة ثابتة أول (خفيفة، وتكفي لوحدها)، وبعدين الـ 3D فوقها بنفس الكادر.
 * الـ 3D ما يتحمّل مع: تقليل الحركة، توفير البيانات، جهاز ضعيف، أو متصفح بدون WebGL. وعلى الجوال يستنى أول لمسة أو سكرول.
 */
export function TruckStage() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const playing = useRef(true);
  const wake = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || nav.connection?.saveData || (nav.deviceMemory ?? 8) < 4) return;
    let dead = false;
    let cleanup = () => {};

    const boot = async () => {
      const el = canvas.current, host = box.current;
      if (dead || !el || !host) return;
      const { createTruckScene, phaseAt } = await import("./truck-scene");
      await document.fonts.ready;
      if (dead) return;
      let scene: ReturnType<typeof createTruckScene>;
      try { scene = createTruckScene(el, getComputedStyle(host).fontFamily); } catch { return; } // مفيش WebGL: الصورة تفضل

      let raf = 0, last = 0, t = 2.75, visible = true, dpr = Math.min(devicePixelRatio, 1.5), slow = 0;
      const size = () => scene.resize(host.clientWidth, host.clientHeight, dpr);
      const tick = (now: number) => {
        raf = 0;
        const dt = last ? (now - last) / 1000 : 0; last = now;
        t += Math.min(dt, 0.05);
        // جهاز بطيء: نقلل الدقة مرة وحدة بدل ما المشهد يقطّع
        slow = dt > 0.034 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 45 && dpr > 1) { dpr = 1; slow = 0; size(); }
        scene.frame(t); setPhase(phaseAt(t));
        run();
      };
      const run = () => { if (!raf && visible && playing.current && !document.hidden) raf = requestAnimationFrame(tick); };
      const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; };
      wake.current = () => { if (playing.current) run(); else stop(); };

      const ro = new ResizeObserver(() => { size(); scene.frame(t); }); ro.observe(host);
      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) run(); else stop(); }); io.observe(host);
      const onVis = () => { if (document.hidden) stop(); else run(); };
      const onMove = (e: PointerEvent) => { if (e.pointerType === "mouse") scene.look((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); };
      document.addEventListener("visibilitychange", onVis);
      addEventListener("pointermove", onMove, { passive: true });
      size(); scene.frame(t); setReady(true); run();
      cleanup = () => { stop(); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", onVis); removeEventListener("pointermove", onMove); scene.dispose(); };
    };

    const events = ["pointerdown", "touchstart", "scroll", "keydown"] as const;
    const once = () => { events.forEach((e) => removeEventListener(e, once)); void boot(); };
    let idle: ReturnType<typeof setTimeout> | undefined;
    if (matchMedia("(min-width: 1024px) and (pointer: fine)").matches) idle = setTimeout(once, 600);
    else events.forEach((e) => addEventListener(e, once, { passive: true }));

    return () => { dead = true; clearTimeout(idle); events.forEach((e) => removeEventListener(e, once)); cleanup(); };
  }, []);

  const toggle = () => { playing.current = paused; setPaused(!paused); wake.current(); };

  return (
    <div className="relative">
      <div ref={box} className="relative mx-auto aspect-[1.15] w-full max-w-[46rem] font-display">
        <Image src="/marketing/truck-night.webp" alt="عربة أكل زرقاء بالليل، وسيارة واقفة عند الشباك، وطلبها داخل للمطبخ" fill priority sizes="(min-width: 1024px) 46rem, 100vw"
          className={cn("object-contain transition-opacity duration-500", ready && "opacity-0")} />
        <canvas ref={canvas} aria-hidden className={cn("absolute inset-0 size-full transition-opacity duration-500", ready ? "opacity-100" : "opacity-0")} />
        {ready ? (
          <button type="button" onClick={toggle} aria-label={paused ? "شغّل الحركة" : "وقّف الحركة"}
            className="absolute bottom-6 end-1 grid size-12 place-items-center rounded-full bg-night-800/80 text-night-ink transition-colors hover:bg-night-700">
            {paused ? <Play className="size-5" /> : <Pause className="size-5" />}
          </button>
        ) : null}
      </div>
      <ol className="mx-auto -mt-1 grid max-w-xl grid-cols-3 gap-2 sm:gap-3">
        {PHASES.map((p, i) => (
          <li key={p.title} className={cn("text-center transition-colors duration-300", ready && i !== phase ? "text-night-ink-2" : "text-night-ink")}>
            <span aria-hidden className={cn("mb-2.5 block h-1.5 rounded-full transition-colors duration-300", ready && i !== phase ? "bg-night-700" : "bg-saffron-400")} />
            <b className="block font-display text-lg font-bold leading-tight">{p.title}</b>
            <span className="text-xs leading-snug sm:text-sm">{p.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
