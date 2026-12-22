import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Notice } from "@/components/kit";

/** منتجات تنقص من البضاعة وتكلفتها صفر. السيرفر يقرر مين */
export function NoCost({ names, base }: { names: string[]; base: string }) {
  if (!names.length) return null;
  const list = names.slice(0, 3).map((n) => `«${n}»`).join(" و");
  return (
    <Notice tone="warn" icon={TriangleAlert}>
      <p>سجّل تكلفة {list}{names.length > 3 ? <> و<span className="num">{names.length - 3}</span> غيرها</> : null} عشان الربح يطلع صحيح. <Link className="underline underline-offset-4" href={`${base}/menu`}>افتح المنيو</Link></p>
    </Notice>
  );
}
