"use client";

// تنبيهات صوتية من غير ملفات (Web Audio). آيفون وأندرويد ما يسمحوش بالصوت
// غير بعد أول لمسة من المستخدم، فلازم نستدعي unlockSound() من زرار.
let ctx: AudioContext | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

export function unlockSound(): boolean {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctx) { ctx = new AC(); ctx.onstatechange = changed; }
    void ctx.resume().catch(() => {});
    beep([0], 0.001); // صوت صامت يفتح الصوت على iOS
    return true;
  } catch {
    return false;
  }
}

export const soundReady = () => ctx?.state === "running";

/** يبلّغ لما الصوت يفتح أو يقفل، ويحاول يرجّعه لما الصفحة ترجع قدامه */
export function onSoundChange(f: () => void): () => void {
  const back = () => { if (document.visibilityState === "visible" && ctx && !soundReady()) void ctx.resume().catch(() => {}); };
  listeners.add(f);
  document.addEventListener("visibilitychange", back);
  return () => { listeners.delete(f); document.removeEventListener("visibilitychange", back); };
}

function beep(freqsAt: number[], volume = 0.25, freq = 880, dur = 0.16) {
  if (!ctx) return;
  for (const t0 of freqsAt) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const start = ctx.currentTime + t0;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }
}

/** طلب جديد للمطبخ: 3 نغمات عالية */
export function playNewOrder() {
  beep([0, 0.22, 0.44], 0.35, 988);
  navigator.vibrate?.([120, 80, 120]);
}

/** الطلب جاهز للمندوب: نغمتين */
export function playReady() {
  beep([0, 0.2], 0.3, 660, 0.22);
  navigator.vibrate?.(200);
}
