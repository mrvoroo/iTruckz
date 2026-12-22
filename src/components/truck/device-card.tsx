"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, LoaderCircle, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Choice, IconTile } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { linkDevice, unlinkDevice } from "@/app/t/[slug]/actions";
import { ErrorNote } from "@/components/error-note";
import { safely } from "@/lib/safely";

type Truck = { id: string; name: string };

// «الجهاز ده»: المالك يربط جوال أو تابلت العربة، والموظفين يدخلون منه بالـ PIN
export function DeviceCard({ slug, trucks, linked }: { slug: string; trucks: Truck[]; linked: { name: string; truckName: string } | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("جوال العربة");
  const [truckId, setTruckId] = useState(trucks[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await safely(fn());
      if (r.error) setError(r.error);
      else {
        setOpen(false);
        router.refresh();
      }
    });

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center gap-3">
        <IconTile icon={linked ? Check : Smartphone} tone={linked ? "good" : "info"} />
        <div>
          <h2 className="font-display text-lg font-bold">هذا الجهاز</h2>
          <p className="text-sm text-ink-3">{linked ? `مربوط بـ ${linked.truckName} · ${linked.name}` : "اربطه عشان يدخل منه الموظفين بالرمز"}</p>
        </div>
      </div>

      {linked ? (
        <Button variant="outline" disabled={pending} onClick={() => run(() => unlinkDevice(slug))} className="mt-auto">
          {pending ? <LoaderCircle className="animate-spin" /> : null} فك الربط
        </Button>
      ) : !open ? (
        <Button variant="secondary" className="mt-auto" onClick={() => setOpen(true)}>اربط هذا الجهاز بالعربة</Button>
      ) : (
        <form
          className="mt-auto grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => linkDevice(slug, name, truckId));
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="اسم الجهاز" maxLength={40} />
          {trucks.length > 1 ? (
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="العربة">
              {trucks.map((t) => (
                <Choice key={t.id} on={truckId === t.id} onClick={() => setTruckId(t.id)}>{t.name}</Choice>
              ))}
            </div>
          ) : null}
          <Button type="submit" disabled={pending || !name.trim()}>
            {pending ? <LoaderCircle className="animate-spin" /> : null} اربط
          </Button>
        </form>
      )}
      {error ? <ErrorNote text={error} /> : null}
    </div>
  );
}
