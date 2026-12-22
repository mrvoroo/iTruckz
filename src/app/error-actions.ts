"use server";

import { reportError } from "@/lib/watch";
import { cleanCode, cleanScreen } from "@/lib/error-shape";
import { supabaseServer } from "@/lib/supabase/server";

/** خطأ في المتصفح. للي داخل بس (حد من بره ما يملاش السجل)، ومن غير نص الخطأ */
export async function reportBrowserError(input: { name: string; at: string; path: string }): Promise<void> {
  if (![input?.name, input?.at, input?.path].every((x) => typeof x === "string" && x.length < 300)) return;
  const user = (await (await supabaseServer()).auth.getClaims()).data?.claims.sub;
  if (!user) return;
  const path = /^\/(t|platform|login|signup|auth)(\/|$)/.test(input.path) ? input.path : `/t/x${input.path}`; // على دومين العربة المسار من غير ‎/t/slug
  reportError({ code: cleanCode(`js_${input.name}${input.at ? `.${input.at}` : ""}`), screen: cleanScreen(path), user });
}
