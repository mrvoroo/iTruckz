"use client";

import { useState, useTransition } from "react";
import { setOrderCar } from "@/app/t/[slug]/order-actions";
import { safely } from "@/lib/safely";
import { CarSheet } from "./car-sheet";

/** نفس ورقة السيارة لطلب انرسل خلاص */
export function OrderCarSheet({ slug, orderId, type, color, onClose, onSaved }: { slug: string; orderId: string; type: string; color: string; onClose: () => void; onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <CarSheet type={type} color={color} submitLabel="احفظ" pending={pending} error={error} onClose={onClose}
      onDone={(t, c) => start(async () => { setError(null); const r = await safely(setOrderCar(slug, orderId, t, c)); if (r.error) setError(r.error); else onSaved(); })} />
  );
}
