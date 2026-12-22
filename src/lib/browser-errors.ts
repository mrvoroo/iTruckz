import { reportBrowserError } from "@/app/error-actions";

const sent = new Set<string>();

/** يبعت الخطأ مرة واحدة لكل فتحة صفحة، وبحد أقصى 5. من غير نت بنسيبه: ما نأخرش رفع الطلبات عشانه */
export function sendBrowserError(error: unknown): void {
  if (!(error instanceof Error) || !navigator.onLine) return;
  if ("digest" in error || /fetch|network|load failed/i.test(error.message)) return; // السيرفر سجّله، أو النت قطع
  const [, line = "0", col = "0"] = error.stack?.match(/:(\d+):(\d+)/) ?? [];
  const at = `${Number(line).toString(36)}-${Number(col).toString(36)}`; // مكانه في الملف، بيفرّق بين خطأين بنفس الاسم
  const key = `${error.name}${at}`;
  if (sent.has(key) || sent.size >= 5) return;
  sent.add(key);
  reportBrowserError({ name: error.name, at, path: location.pathname }).catch(() => {});
}
