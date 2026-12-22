import type { Instrumentation } from "next";

// أي خطأ طلع من صفحة أو action على السيرفر من غير ما حد يمسكه
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const e = error as { name?: string; digest?: string; code?: unknown; cause?: { code?: unknown } };
  if (e?.digest?.startsWith("NEXT_")) return; // redirect وnotFound مش أخطاء
  const { reportError } = await import("@/lib/watch");
  const { cleanCode, cleanScreen } = await import("@/lib/error-shape");
  const { resolveHost } = await import("@/lib/host");
  const { ROOT_DOMAIN } = await import("@/lib/env");
  const code = [e?.cause?.code, e?.code].find((c) => typeof c === "string") ?? e?.name ?? "error";
  // الـ digest بيوصّل لسطر الخطأ الكامل في سجل السيرفر
  const digest = /^\d+$/.test(e?.digest ?? "") ? `.${Number(e.digest).toString(36)}` : "";
  const host = resolveHost(String(request.headers.host ?? ""), ROOT_DOMAIN);
  reportError({
    code: cleanCode(`${code}${digest}`),
    screen: cleanScreen(context.routePath || request.path),
    slug: host.kind === "tenant" ? host.slug : request.path.match(/^\/t\/([a-z0-9-]+)/)?.[1],
  });
};
