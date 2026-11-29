import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statusMap: Record<string, { label: string; className: string }> = {
  new: { label: "Ny", className: "bg-muted text-muted-foreground" },
  extracting: { label: "Läser", className: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  extracted: { label: "Utläst", className: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  posted: { label: "Bokförd", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  failed: { label: "Misslyckades", className: "bg-destructive/15 text-destructive" },
  needs_review: { label: "Granskas", className: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  pending: { label: "Väntar", className: "bg-muted text-muted-foreground" },
  skipped: { label: "Överhoppad", className: "bg-muted text-muted-foreground" },
  ok: { label: "Anluten", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  error: { label: "Fel", className: "bg-destructive/15 text-destructive" },
  unknown: { label: "Okänd", className: "bg-muted text-muted-foreground" },
  not_configured: { label: "Saknar uppgifter", className: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const entry = statusMap[status] ?? { label: status, className: "bg-muted text-muted-foreground" };
  return (
    <Badge variant="outline" className={cn("border-transparent", entry.className, className)}>
      {entry.label}
    </Badge>
  );
}

export function statusLabel(status: string): string {
  return statusMap[status]?.label ?? status;
}

export function money(cents: number, currency = "SEK"): string {
  return new Intl.NumberFormat("sv-SE", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export function moneyExact(cents: number, currency = "SEK"): string {
  return new Intl.NumberFormat("sv-SE", { style: "currency", currency }).format(cents / 100);
}

export function dateLabel(value: string | Date | null | undefined): string {
  if (!value) return "–";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "–";
  return date.toLocaleDateString("sv-SE");
}
