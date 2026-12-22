"use client";

import { unstable_rethrow } from "next/navigation";
import { OFFLINE_TEXT } from "./errors";

/** نداء سيرفر من زر: لو النت طاح يرجع كلام مفهوم بدل ما تطيح الشاشة. التحويل لصفحة ثانية يعدّي زي ما هو */
export async function safely<T extends { error?: string } | void>(call: Promise<T>): Promise<T> {
  try {
    return await call;
  } catch (e) {
    unstable_rethrow(e);
    return { error: OFFLINE_TEXT } as T;
  }
}
