import { cn } from "@/lib/utils";

/** ظهور خفيف مع السكرول، بالـ CSS بس (globals.css). المتصفح اللي ما يدعمه يعرض المحتوى عادي، فما فيه نص يختفي */
export function Reveal({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("reveal", className)}>{children}</div>;
}
