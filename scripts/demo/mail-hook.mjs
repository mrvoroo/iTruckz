// بيتحمّل قبل الموقع في النسخة الأونلاين بس (node --import). أي إيميل دخول ما بيطلعش لحد: بيروح لصندوق التجربة في online.mjs
const real = globalThis.fetch;
const otp = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/otp`;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : (input.url ?? String(input));
  if (!url.startsWith(otp)) return real(input, init);
  const body = init?.body ?? (await input.clone().text());
  return real(`http://127.0.0.1:${process.env.DEMO_PORT}/demo/mail`, { method: "POST", headers: { "content-type": "application/json", "x-demo": process.env.DEMO_HOOK }, body });
};
