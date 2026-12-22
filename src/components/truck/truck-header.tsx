import Link from "next/link";
import { BrandMark } from "@/components/kit";
import { Help } from "@/components/help/help";
import type { HelpTopic } from "@/lib/help";
import { cn } from "@/lib/utils";
import { SignOutButton } from "./sign-out-button";

export function TruckHeader({ name, home, right, wide, help }: { name: string; home: string; help?: HelpTopic; right?: React.ReactNode; wide?: boolean }) {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-background/95">
      <div className={cn("mx-auto flex h-16 items-center gap-3 px-5", wide ? "max-w-7xl" : "max-w-3xl")}>
        <Link href={home} className="flex min-h-12 min-w-0 items-center gap-2.5 rounded-lg">
          <BrandMark />
          <span className="truncate font-display text-lg font-bold">{name}</span>
        </Link>
        <div className="ms-auto flex items-center gap-2">
          {right}
          <div className="-me-2 flex">
            {help ? <Help topic={help} /> : null}
            <SignOutButton />
          </div>
        </div>
      </div>
    </header>
  );
}
