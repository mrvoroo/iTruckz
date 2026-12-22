"use client";

import { useEffect } from "react";
import { Oops } from "@/components/oops";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <Oops retry={retry} />;
}
