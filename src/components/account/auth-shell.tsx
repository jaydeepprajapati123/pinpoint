import Link from "next/link";
import { ArrowLeft, MapPinned } from "lucide-react";
import type { ReactNode } from "react";

/** Narrow centered layout shared by the account, sign-in and password pages. */
export function AuthShell({ children, backHref = "/" }: { children: ReactNode; backHref?: string }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8 sm:py-14">
      <div className="flex items-center justify-between">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back
        </Link>
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
          <MapPinned className="size-4" aria-hidden /> Pinpoint
        </span>
      </div>
      {children}
    </main>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning" | "success"; children: ReactNode }) {
  const styles = {
    info: "border-border bg-muted/60 text-foreground",
    warning: "border-amber-300 bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100",
    success: "border-emerald-300 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100",
  }[tone];
  return (
    <div role={tone === "warning" ? "alert" : "status"} className={`rounded-lg border px-3 py-2.5 text-sm ${styles}`}>
      {children}
    </div>
  );
}
