import { cn } from "@/lib/utils";
import { CAR_COLORS } from "./labels";

/** «حلم4821» تنقرا «ح ل م 4821» زي اللوحة. للعرض بس */
const spaced = (plate: string) => plate.replace(/\s+/g, "").replace(/([^\d٠-٩])(?=.)/g, "$1 ").replace(/([\d٠-٩])(?=[^\d٠-٩\s])/g, "$1 ");

/** السيارة كما يشوفها المندوب: دائرة لونها، نوعها، واللوحة */
export function CarTag({ type, color, plate, className }: { type: string | null; color: string | null; plate: string | null; className?: string }) {
  const hex = CAR_COLORS.find((c) => c.name === color)?.hex;
  return (
    <p className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-ink-2", className)}>
      {hex ? <span aria-hidden className="size-4.5 shrink-0 rounded-full ring-1 ring-black/25" style={{ background: hex }} /> : null}
      {type || color ? <span>{[type, color].filter(Boolean).join(" ")}</span> : null}
      {plate ? <bdi className="rounded-lg border-2 border-ink/70 bg-white px-2 py-0.5 font-display text-sm font-bold tracking-wide text-ink">{spaced(plate)}</bdi> : null}
    </p>
  );
}
