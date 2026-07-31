import { clsx } from "clsx";

export function StatusPill({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "good" | "warn" }) {
  return (
    <span className={clsx(
      "inline-flex rounded-md px-2 py-1 text-xs font-semibold",
      tone === "good" && "bg-emerald-100 text-emerald-800",
      tone === "warn" && "bg-amber-100 text-amber-800",
      tone === "neutral" && "bg-slate-100 text-slate-700"
    )}>
      {children}
    </span>
  );
}
