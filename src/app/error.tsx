"use client";

import { useEffect } from "react";
import { Oops } from "@/components/oops";
import { sendBrowserError } from "@/lib/browser-errors";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); sendBrowserError(error); }, [error]);
  return <Oops retry={retry} />;
}
