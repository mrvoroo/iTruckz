// اقتراح رابط العربة من اسمها (عربي أو إنجليزي)، بنفس قواعد الداتابيز:
// حروف إنجليزية صغيرة وأرقام وشرطة، من 3 لـ 32 حرف، ما يبدأ ولا ينتهي بشرطة.

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;

const AR: Record<string, string> = {
  ا: "a", أ: "a", إ: "e", آ: "a", ء: "", ؤ: "o", ئ: "e", ب: "b", ت: "t", ث: "th", ج: "j", ح: "h", خ: "kh",
  د: "d", ذ: "th", ر: "r", ز: "z", س: "s", ش: "sh", ص: "s", ض: "d", ط: "t", ظ: "z", ع: "a", غ: "gh",
  ف: "f", ق: "q", ك: "k", ل: "l", م: "m", ن: "n", ه: "h", ة: "a", و: "w", ي: "y", ى: "a",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};

// كلمات شائعة في أسماء العربات ونطقها المعروف
const WORDS: Record<string, string> = {
  كرك: "karak", قهوة: "coffee", قهوه: "coffee", شاي: "tea", عصير: "juice", عصائر: "juices", برجر: "burger",
  برقر: "burger", حلا: "hala", حلويات: "sweets", عربة: "truck", عربية: "truck", ابو: "abu", أبو: "abu", ام: "um", أم: "um",
};

export function toSlug(name: string): string {
  const words = name
    .normalize("NFKC")
    .replace(/[ً-ْـ]/g, "") // التشكيل والتطويل
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w) => WORDS[w] ?? [...w].map((ch) => AR[ch] ?? ch).join(""));
  const slug = words
    .join("-")
    .replace(/[^a-z0-9-]+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32)
    .replace(/-$/, "");
  return slug;
}

/** رابط مقترح: من الاسم لو طلع صالح، وإلا من نوع النشاط */
export function suggestSlug(name: string, fallback: string): string {
  const s = toSlug(name);
  if (SLUG_RE.test(s)) return s;
  return fallback;
}

/** بدائل لو الرابط مأخوذ */
export function slugAlternatives(slug: string): string[] {
  const base = slug.slice(0, 27).replace(/-$/, "");
  return [`${base}-sa`, `${base}-truck`, `${base}-1`].filter((s) => SLUG_RE.test(s));
}
