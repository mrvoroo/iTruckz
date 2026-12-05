"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { liveQuery } from "dexie";
import { offlineDb, type OutboxOrder } from "@/lib/offline/db";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); };
}

/** فيه نت ولا لأ (حسب الجهاز) */
export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** الطلبات المحفوظة على الجهاز للعربة دي (بتتحدث لوحدها) */
export function useOutbox(slug: string) {
  const [list, setList] = useState<OutboxOrder[]>([]);
  useEffect(() => {
    const sub = liveQuery(() => offlineDb().outbox.where("slug").equals(slug).sortBy("createdAt")).subscribe({
      next: setList,
      error: () => setList([]),
    });
    return () => sub.unsubscribe();
  }, [slug]);
  return list;
}
