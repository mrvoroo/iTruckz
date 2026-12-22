"use client";

import { useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { KeyRound, LoaderCircle, PencilLine, Plus, Power, Truck as TruckIcon, UserRoundPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Avatar, Badge, Choice, Notice } from "@/components/kit";
import { addStaff, renameStaff, setStaffActive, setStaffPin } from "@/app/t/[slug]/actions";
import { setStaffTruck } from "@/app/t/[slug]/manage-actions";
import { ROLE_LABEL } from "@/components/orders/labels";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

type Truck = { id: string; name: string };
export type StaffRow = { id: string; displayName: string; role: "owner" | "admin" | "runner" | "kitchen"; truckId: string | null; active: boolean };

const ROLES = [
  { value: "runner", label: "مندوب", hint: "ياخذ الطلب من السيارة ويحاسب" },
  { value: "kitchen", label: "مطبخ", hint: "يشوف الطلبات ويجهزها" },
  { value: "admin", label: "أدمن", hint: "يدير الموظفين والمنيو" },
] as const;

const onlyDigits = (s: string) => s.replace(/\D/g, "").slice(0, 4);

export function StaffManager({ slug, trucks, staff, canManageAdmins }: { slug: string; trucks: Truck[]; staff: StaffRow[]; canManageAdmins: boolean }) {
  const [adding, setAdding] = useState(staff.filter((s) => s.role !== "owner").length === 0);
  const [replacing, setReplacing] = useState<StaffRow | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const truckName = (id: string | null) => trucks.find((t) => t.id === id)?.name ?? "كل العربات";
  // الفلتر بالعربة: المالك والأدمن على كل العربات فيظهروا دايماً
  const shown = filter === "all" ? staff : staff.filter((s) => s.role === "owner" || s.role === "admin" || s.truckId === filter);

  return (
    <div className="grid gap-4">
      {trucks.length > 1 ? (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]" role="tablist" aria-label="فلتر بالعربة">
          {[{ id: "all", name: "الكل" }, ...trucks].map((t) => (
            <Choice key={t.id} role="tab" on={filter === t.id} onClick={() => setFilter(t.id)}>
              {t.name} <span className="num opacity-75">{t.id === "all" ? staff.length : staff.filter((s) => s.truckId === t.id).length}</span>
            </Choice>
          ))}
        </div>
      ) : null}
      <ul className="grid gap-3">
        {shown.map((s) => (
          <StaffItem key={s.id} slug={slug} s={s} trucks={trucks} truck={truckName(s.truckId)} canEdit={s.role !== "owner" && (s.role !== "admin" || canManageAdmins)}
            canRename={canManageAdmins || s.role === "runner" || s.role === "kitchen"} onReplace={() => { setReplacing(s); setAdding(true); }} />
        ))}
      </ul>

      <AnimatePresence initial={false}>
        {adding ? (
          <motion.div key="form" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <AddForm key={replacing?.id ?? "new"} slug={slug} trucks={trucks} canAddAdmin={canManageAdmins} instead={replacing} onDone={() => { setAdding(false); setReplacing(null); }} />
          </motion.div>
        ) : (
          <Button size="xl" onClick={() => setAdding(true)}>
            <Plus /> أضف موظف
          </Button>
        )}
      </AnimatePresence>
    </div>
  );
}

type Panel = "name" | "pin" | "truck";

function StaffItem({ slug, s, trucks, truck, canEdit, canRename, onReplace }: { slug: string; s: StaffRow; trucks: Truck[]; truck: string; canEdit: boolean; canRename: boolean; onReplace: () => void }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const canMove = canEdit && s.active && trucks.length > 1 && (s.role === "runner" || s.role === "kitchen");
  const [pin, setPin] = useState("");
  const [name, setName] = useState(s.displayName);
  const [msg, setMsg] = useState<{ ok?: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const open = (p: Panel) => { setPanel(panel === p ? null : p); setName(s.displayName); setPin(""); setMsg(null); };
  const save = (fn: () => ReturnType<typeof setStaffPin>, text: string) => start(async () => {
    const r = await safely(fn());
    setMsg(r.error ? { text: r.error } : { ok: true, text });
    if (!r.error) { setPin(""); setPanel(null); }
  });
  const tool = "px-2.5 text-sm text-sky-700";

  return (
    <li className={cn("rounded-[var(--radius-card)] bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-line/70", !s.active && "bg-muted shadow-none")}>
      <div className="flex items-center gap-3">
        <Avatar name={s.displayName} className={cn("size-12", !s.active && "grayscale")} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{s.displayName}</p>
          <p className="text-sm text-ink-3">{ROLE_LABEL[s.role]}{s.role === "runner" || s.role === "kitchen" ? ` · ${truck}` : ""}</p>
        </div>
        {!s.active ? <Badge tone="muted">موقوف، ما يدخل</Badge> : null}
      </div>
      {canEdit || canRename ? (
        <div className="-mx-1.5 mt-2 flex flex-wrap border-t border-line pt-1.5">
          {canRename ? <Button variant="ghost" className={tool} aria-expanded={panel === "name"} onClick={() => open("name")}><PencilLine /> غيّر الاسم</Button> : null}
          {canEdit && s.active ? <Button variant="ghost" className={tool} aria-expanded={panel === "pin"} onClick={() => open("pin")}><KeyRound /> غيّر الرمز</Button> : null}
          {canMove ? <Button variant="ghost" className={tool} aria-expanded={panel === "truck"} onClick={() => open("truck")}><TruckIcon /> غيّر العربة</Button> : null}
          {canEdit && s.active ? <Button variant="ghost" className={tool} onClick={onReplace}><UserRoundPlus /> موظف جديد مكانه</Button> : null}
          {canEdit ? (
            <Button variant="ghost" className={cn(tool, s.active ? "text-bad" : "text-good")} disabled={pending}
              onClick={() => save(() => setStaffActive(slug, s.id, !s.active), s.active ? "توقف، وما يقدر يدخل" : "رجع، ويدخل برمزه")}>
              {pending ? <LoaderCircle className="animate-spin" /> : <Power />} {s.active ? "أوقف الموظف" : "رجّع الموظف"}
            </Button>
          ) : null}
        </div>
      ) : null}
      {panel === "name" ? (
        <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); save(() => renameStaff(slug, s.id, name), "تغيّر الاسم"); }}>
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="الاسم الجديد" autoFocus />
            <Button type="submit" disabled={pending || !name.trim() || name.trim() === s.displayName}>حفظ</Button>
          </div>
          {canEdit ? <p className="text-sm text-ink-3">لو جاك شخص ثاني لا تغيّر الاسم، اضغط «موظف جديد مكانه». كذا مبيعات كل واحد تبقى باسمه.</p> : null}
        </form>
      ) : null}
      {panel === "truck" ? (
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="العربة">
          {trucks.map((t) => (
            <Choice key={t.id} on={s.truckId === t.id} disabled={pending}
              onClick={() => save(() => setStaffTruck(slug, s.id, t.id), `انتقل إلى ${t.name}`)}>
              {t.name}
            </Choice>
          ))}
        </div>
      ) : null}
      {panel === "pin" ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => { e.preventDefault(); save(() => setStaffPin(slug, s.id, pin), "تغيّر الرمز"); }}
        >
          <Input dir="ltr" inputMode="numeric" autoComplete="off" placeholder="رمز جديد" value={pin} onChange={(e) => setPin(onlyDigits(e.target.value))} className="text-center tracking-[0.5em]" aria-label="الرمز الجديد" />
          <Button type="submit" disabled={pending || pin.length !== 4}>حفظ</Button>
        </form>
      ) : null}
      {msg ? <p role="status" className={cn("mt-2 text-sm font-semibold", msg.ok ? "text-good" : "text-bad")}>{msg.text}</p> : null}
    </li>
  );
}

/** instead: موظف جديد مكان واحد موجود. الجديد ينضاف أول، وبعدها يتوقف القديم */
function AddForm({ slug, trucks, canAddAdmin, instead, onDone }: { slug: string; trucks: Truck[]; canAddAdmin: boolean; instead: StaffRow | null; onDone: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<(typeof ROLES)[number]["value"]>(instead && instead.role !== "owner" ? instead.role : "runner");
  const [truckId, setTruckId] = useState<string>(trucks.find((t) => t.id === instead?.truckId)?.id ?? trucks[0]?.id ?? "");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [late, setLate] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const roles = ROLES.filter((r) => r.value !== "admin" || canAddAdmin);

  return (
    <form
      className="grid gap-5 rounded-[var(--radius-card)] bg-card p-5 shadow-[var(--shadow-card)] ring-2 ring-sky-200"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const r = await safely(addStaff(slug, { displayName: name, role, truckId: role === "admin" ? null : truckId, pin }));
          if (r.error) return setError(r.error);
          const off = instead ? await safely(setStaffActive(slug, instead.id, false)) : null;
          if (off?.error) return setLate(`انضاف ${name}، بس ${instead?.displayName} ما توقف. أوقفه من القائمة.`);
          onDone();
        });
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold">{instead ? `موظف جديد مكان ${instead.displayName}` : "موظف جديد"}</h2>
        <Button type="button" size="icon" variant="ghost" aria-label="إلغاء" onClick={onDone}><X /></Button>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="staff-name" className="text-base">الاسم</Label>
        <Input id="staff-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً: سالم" maxLength={60} autoFocus />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-base font-semibold">وش شغله؟</legend>
        <div className="grid gap-2" role="radiogroup">
          {roles.map((r) => (
            <button key={r.value} type="button" role="radio" aria-checked={role === r.value} onClick={() => setRole(r.value)}
              className={cn("flex min-h-14 items-center justify-between gap-3 rounded-[14px] border-2 bg-card px-4 py-3 text-start transition-colors", role === r.value ? "border-sky-700 bg-sky-50 text-sky-800" : "border-line")}>
              <span className="font-semibold">{r.label}</span>
              <span className="text-xs text-ink-3">{r.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {role !== "admin" && trucks.length > 1 ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-base font-semibold">على أي عربة؟</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup">
            {trucks.map((t) => (
              <Choice key={t.id} on={truckId === t.id} onClick={() => setTruckId(t.id)}>{t.name}</Choice>
            ))}
          </div>
        </fieldset>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="staff-pin" className="text-base">رمز الدخول (4 أرقام)</Label>
        <Input id="staff-pin" dir="ltr" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(onlyDigits(e.target.value))} placeholder="••••" className="text-center text-xl tracking-[0.6em]" />
        <p className="text-xs text-ink-3">عطِ الموظف الرمز. يدخل به من جهاز العربة بس.</p>
      </div>
      {instead ? <Notice tone="info">أول ما تضيفه يتوقف {instead.displayName} وما يقدر يدخل. مبيعاته القديمة تبقى باسمه.</Notice> : null}
      {error ? <ErrorNote text={error} /> : null}
      {late ? <Notice tone="warn">{late}</Notice> : null}
      <Button type="submit" size="xl" disabled={late !== null || pending || !name.trim() || pin.length !== 4}>
        {pending ? <LoaderCircle className="animate-spin" /> : null} أضف الموظف
      </Button>
    </form>
  );
}
