"use client";

import { Oops } from "@/components/oops";
import "./globals.css";

// الإطار نفسه طاح: لازم الصفحة كلها من هنا
export default function GlobalError({ retry }: { retry: () => void }) {
  return <html lang="ar" dir="rtl"><body className="font-sans"><title>الصفحة ما فتحت · iTruckz</title><Oops retry={retry} /></body></html>;
}
