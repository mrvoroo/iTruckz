"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, ExternalLink, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * إيصال العميل: QR يصوّره بكاميرا جواله (من شباك العربية)، أو يتبعتله بالمشاركة (واتساب وغيره).
 */
export function InvoicePanel({ url, number }: { url: string; number: number }) {
  const [svg, setSvg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } })
      .then((s) => { if (live) setSvg(s); })
      .catch(() => {});
    return () => { live = false; };
  }, [url]);

  const share = async () => {
    if (navigator.share) {
      await navigator.share({ title: `فاتورة رقم ${number}`, url }).catch(() => {});
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="grid justify-items-center gap-3 rounded-xl bg-sky-50 p-4 text-center">
      <p className="font-semibold">فاتورة رقم <span className="num">{number}</span> · خلّي العميل يصوّر الكود</p>
      <div className="size-44 rounded-xl bg-white p-2 shadow-sm [&_svg]:size-full" aria-label="رمز رابط الإيصال" role="img"
        dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />
      <div className="grid w-full grid-cols-2 gap-2">
        <Button variant="outline" onClick={share}>{copied ? <Check /> : <Share2 />} {copied ? "اتنسخ" : "ابعت الرابط"}</Button>
        <Button variant="outline" asChild><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink /> افتح</a></Button>
      </div>
    </div>
  );
}
