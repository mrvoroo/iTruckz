import "server-only";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { DEVICE_COOKIE, hashDeviceToken } from "@/lib/pin";

export type Device = { id: string; tenantId: string; truckId: string; name: string };
export type StaffTile = { id: string; displayName: string; role: "admin" | "runner" | "kitchen" };

/** الجهاز الحالي لو مربوط (من الكوكي). مفتاح الجهاز نفسه ما يتخزن، بس الـ hash. */
export async function currentDevice(): Promise<Device | null> {
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!token || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const { data } = await supabaseAdmin()
    .from("devices")
    .select("id, tenant_id, truck_id, name")
    .eq("token_hash", hashDeviceToken(token))
    .is("revoked_at", null)
    .maybeSingle();
  return data ? { id: data.id, tenantId: data.tenant_id, truckId: data.truck_id, name: data.name } : null;
}

/** الموظفين اللي يقدرون يدخلون من الجهاز: موظفين عربته + الأدمن */
export async function deviceStaff(device: Device): Promise<StaffTile[]> {
  const { data } = await supabaseAdmin()
    .from("memberships")
    .select("id, display_name, role")
    .eq("tenant_id", device.tenantId)
    .eq("active", true)
    .in("role", ["admin", "runner", "kitchen"])
    .or(`truck_id.eq.${device.truckId},truck_id.is.null`)
    .order("display_name");
  return (data ?? []).map((m) => ({ id: m.id, displayName: m.display_name, role: m.role as StaffTile["role"] }));
}

/** العميل اللي له الرابط ده (بالـ service role، عشان الجهاز يعرف عربته قبل ما أحد يسجّل دخول) */
export async function tenantIdBySlug(slug: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("tenants").select("id").eq("slug", slug).maybeSingle();
  return data?.id ?? null;
}
