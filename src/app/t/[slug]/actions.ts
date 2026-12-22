"use server";

import { randomUUID, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin, staffPepper } from "@/lib/supabase/admin";
import { currentMember, isManager, baseFor } from "@/lib/session";
import { currentDevice, tenantIdBySlug } from "@/lib/device";
import { DEVICE_COOKIE, hashDeviceToken, newDeviceToken, staffEmail, staffPassword } from "@/lib/pin";
import { pinAttempt } from "@/lib/limits";
import { addStaffSchema, deviceNameSchema, pinSchema, firstError } from "@/lib/validation";

export type ActionResult = { ok?: boolean; error?: string; lockedUntil?: string };

/** المالك أو الأدمن في العربة دي بس */
async function requireManager(slug: string) {
  const me = await currentMember();
  if (!me?.member || me.member.tenant.slug !== slug || !isManager(me.member.role)) return null;
  return me.member;
}

// ---------- ربط الجهاز ----------
export async function linkDevice(slug: string, name: string, truckId: string): Promise<ActionResult> {
  const m = await requireManager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يربط الأجهزة" };
  const n = deviceNameSchema.safeParse(name);
  if (!n.success) return { error: firstError(n.error) };

  const token = newDeviceToken();
  const supabase = await supabaseServer();
  // RLS تتأكد إن العربة تبع نفس العميل وإن المستخدم مدير
  const { error } = await supabase
    .from("devices")
    .insert({ tenant_id: m.tenant.id, truck_id: truckId, name: n.data, token_hash: hashDeviceToken(token), created_by: (await supabase.auth.getUser()).data.user?.id });
  if (error) return { error: "ما قدرنا نربط الجهاز. جرّب مرة ثانية." };

  (await cookies()).set(DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 400 * 24 * 60 * 60,
  });
  return { ok: true };
}

export async function unlinkDevice(slug: string): Promise<ActionResult> {
  const m = await requireManager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يشيل الأجهزة" };
  const device = await currentDevice();
  if (device && device.tenantId === m.tenant.id) {
    const supabase = await supabaseServer();
    await supabase.from("devices").update({ revoked_at: new Date().toISOString() }).eq("id", device.id);
  }
  (await cookies()).delete(DEVICE_COOKIE);
  return { ok: true };
}

// ---------- الموظفين ----------
export async function addStaff(slug: string, input: unknown): Promise<ActionResult> {
  const m = await requireManager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يضيف موظفين" };
  const parsed = addStaffSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const v = parsed.data;

  const admin = supabaseAdmin();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: staffEmail(randomUUID()),
    password: randomBytes(24).toString("hex"),
    email_confirm: true,
    app_metadata: { staff: true },
  });
  if (createErr || !created.user) return { error: "ما قدرنا نضيف الموظف. جرّب مرة ثانية." };
  const userId = created.user.id;

  const { error: pwErr } = await admin.auth.admin.updateUserById(userId, { password: staffPassword(staffPepper(), userId, v.pin) });
  // العضوية تنضاف بصلاحية المستخدم نفسه، فـ RLS هي اللي تقرر لو مسموح
  const supabase = await supabaseServer();
  const { error: insErr } = pwErr
    ? { error: pwErr }
    : await supabase.from("memberships").insert({
        tenant_id: m.tenant.id,
        user_id: userId,
        display_name: v.displayName,
        role: v.role,
        truck_id: v.role === "admin" ? null : v.truckId,
      });
  if (insErr) {
    await admin.auth.admin.deleteUser(userId);
    return { error: "ما قدرنا نضيف الموظف. جرّب مرة ثانية." };
  }
  refresh();
  return { ok: true };
}

export async function setStaffPin(slug: string, membershipId: string, pin: string): Promise<ActionResult> {
  const m = await requireManager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يغيّر الرمز" };
  const p = pinSchema.safeParse(pin);
  if (!p.success) return { error: firstError(p.error) };
  const supabase = await supabaseServer();
  const { data: target } = await supabase.from("memberships").select("user_id, role").eq("id", membershipId).eq("tenant_id", m.tenant.id).maybeSingle();
  if (!target || target.role === "owner") return { error: "ما لقينا الموظف. حدّث الصفحة وشوف القائمة." };
  if (target.role === "admin" && m.role !== "owner") return { error: "المالك بس يغيّر رمز الأدمن" };
  const { error } = await supabaseAdmin().auth.admin.updateUserById(target.user_id, { password: staffPassword(staffPepper(), target.user_id, p.data) });
  return error ? { error: "ما قدرنا نغيّر الرمز. جرّب مرة ثانية." } : { ok: true };
}

/** نفس الموظف باسم أصح. موظف جديد مكانه = «بدّله»، عشان مبيعات القديم تبقى باسمه. التغيير يتسجل لحاله (memberships_audit) */
export async function renameStaff(slug: string, membershipId: string, name: string): Promise<ActionResult> {
  const m = await requireManager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يغيّر الاسم" };
  const p = addStaffSchema.shape.displayName.safeParse(name);
  if (!p.success) return { error: firstError(p.error) };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from("memberships").update({ display_name: p.data }).eq("id", membershipId).eq("tenant_id", m.tenant.id).select("id");
  if (error || !data?.length) return { error: "ما قدرنا نغيّر الاسم. حدّث الصفحة وجرّب مرة ثانية." };
  refresh();
  return { ok: true };
}

export async function setStaffActive(slug: string, membershipId: string, active: boolean): Promise<ActionResult> {
  const m = await requireManager(slug);
  if (!m) return { error: "المالك أو الأدمن بس يوقف الموظفين" };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("memberships").update({ active }).eq("id", membershipId).eq("tenant_id", m.tenant.id).neq("role", "owner");
  if (error) return { error: "ما قدرنا نحدّث الموظف. جرّب مرة ثانية." };
  refresh();
  return { ok: true };
}

// ---------- دخول الموظف بالـ PIN ----------
export async function pinLogin(slug: string, membershipId: string, pin: string): Promise<ActionResult> {
  if (!pinSchema.safeParse(pin).success) return { error: "الرمز 4 أرقام" };
  const device = await currentDevice();
  if (!device) return { error: "هذا الجهاز ما هو مربوط بالعربة. خل صاحب العربة يربطه من الرئيسية." };
  const tenantId = await tenantIdBySlug(slug);
  if (!tenantId || tenantId !== device.tenantId) return { error: "هذا الجهاز مربوط بعربة ثانية. خل صاحب العربة يربطه من جديد." };

  const admin = supabaseAdmin();
  const { data: mem } = await admin
    .from("memberships")
    .select("id, user_id, role, truck_id")
    .eq("id", membershipId)
    .eq("tenant_id", tenantId)
    .eq("active", true)
    .in("role", ["admin", "runner", "kitchen"])
    .maybeSingle();
  if (!mem || (mem.role !== "admin" && mem.truck_id !== device.truckId)) return { error: "أنت غير مسجّل على هذي العربة. كلّم صاحب العربة ينقلك عليها." };

  const { data: locked } = await admin.rpc("pin_locked_until", { p_membership: mem.id, p_device: device.id });
  if (locked) return { error: "محاولات كثيرة غلط. انتظر شوي وجرّب", lockedUntil: locked as string };

  // المحاولة بتتحسب قبل التجربة: 100 رمز في نفس اللحظة ما يعدّوش
  const tries = await pinAttempt(device.id);
  if (tries.lockedUntil) return { error: "محاولات كثيرة غلط. انتظر شوي وجرّب", lockedUntil: tries.lockedUntil };

  const { data: u } = await admin.auth.admin.getUserById(mem.user_id);
  if (!u.user?.email) return { error: "ما قدرنا ندخّلك. كلّم صاحب العربة يغيّر رمزك." };

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword({ email: u.user.email, password: staffPassword(staffPepper(), mem.user_id, pin) });
  const { data: lockAfter } = await admin.rpc("register_pin_result", { p_membership: mem.id, p_device: device.id, p_ok: !error });
  if (error) {
    return lockAfter
      ? { error: "محاولات كثيرة غلط. انقفل الدخول ربع ساعة", lockedUntil: lockAfter as string }
      : { error: "الرمز غلط" };
  }
  await tries.giveBack();
  redirect((await baseFor(slug)) || "/");
}
