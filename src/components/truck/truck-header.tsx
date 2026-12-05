import Link from "next/link";
import { Truck } from "lucide-react";
import { SignOutButton } from "./sign-out-button";

export function TruckHeader({ name, home, right }: { name: string; home: string; right?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-5">
        <Link href={home} className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white">
            <Truck className="size-4.5" />
          </span>
          <span className="truncate font-display text-lg font-bold">{name}</span>
        </Link>
        <div className="ms-auto flex items-center gap-2">
          {right}
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
