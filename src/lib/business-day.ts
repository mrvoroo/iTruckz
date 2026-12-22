/** يوم العربة بتوقيت الرياض: بيبدأ الساعة cutoff (نفس app.business_day في الداتابيز) */
export function businessToday(cutoff: string, now: Date = new Date()): string {
  const [h, m] = cutoff.split(":").map(Number);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date(now.getTime() - (h * 60 + m) * 60_000));
}

/** تاريخ اليوم في الرياض بالتقويم (نص الليل). للضريبة بس */
export const calendarDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(now);
