"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge, money } from "@/components/status-badge";
import { useAsyncData } from "@/hooks/use-async-data";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";

interface Dashboard {
  documents: { total: number; posted: number; needsReview: number; failed: number; newDocs: number };
  bookings: { total: number; posted: number; failed: number; pending: number };
  recentDocuments: {
    id: string;
    fileName: string;
    vendorName: string | null;
    totalCents: number;
    currency: string;
    status: string;
    docType: string | null;
    createdAt: string;
  }[];
  failedBookings: {
    id: string;
    documentId: string;
    fileName: string | null;
    vendorName: string | null;
    error: string | null;
    attempts: number;
    createdAt: string;
  }[];
  reviewQueue: {
    id: string;
    fileName: string;
    vendorName: string | null;
    totalCents: number;
    currency: string;
    status: string;
    confidence: number;
    docType: string | null;
  }[];
  activity: { id: string; level: string; action: string; message: string; createdAt: string }[];
  sources: { id: string; name: string; kind: string; enabled: boolean; lastScanAt: string | null }[];
  connectors: {
    id: string;
    name: string;
    provider: string;
    status: string;
    statusMessage: string | null;
    enabled: boolean;
  }[];
  providers: {
    id: string;
    label: string;
    provider: string;
    model: string;
    enabled: boolean;
    isDefault: boolean;
  }[];
  volume: { day: string; amount: number; count: number }[];
}

export default function DashboardPage() {
  const { data, loading, refreshing, refresh, error } = useAsyncData<Dashboard>("/api/dashboard");
  const [retrying, setRetrying] = useState<string | null>(null);
  const [retryMessage, setRetryMessage] = useState<string | null>(null);

  const maxVolume = useMemo(
    () => Math.max(1, ...(data?.volume ?? []).map((v) => v.amount)),
    [data],
  );

  async function retryBooking(bookingId: string) {
    setRetrying(bookingId);
    setRetryMessage(null);
    try {
      const res = await fetch(`/api/bookings/${bookingId}/retry`, { method: "POST" });
      const body = (await res.json()) as { error?: string; message?: string };
      setRetryMessage(body.error ?? body.message ?? "Klart");
      await refresh();
    } catch (err) {
      setRetryMessage((err as Error).message);
    } finally {
      setRetrying(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center p-16 text-muted-foreground">
        <Spinner className="mr-2" /> Hämtar översikt…
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8">
        <EmptyState
          title="Kunde inte hämta översikten"
          description={error}
          action={
            <Button onClick={() => void refresh()}>
              <RefreshCw className="size-4" /> Försök igen
            </Button>
          }
        />
      </div>
    );
  }

  const stats = data?.documents;
  const needsSetup =
    (data?.providers.length ?? 0) === 0 || (data?.connectors.length ?? 0) === 0;

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Översikt</h1>
          <p className="text-sm text-muted-foreground">
            Senaste dokumenten, bokföringarna och problemen som behöver handläggas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {refreshing && <Spinner className="size-4 text-muted-foreground" />}
          <Button variant="outline" size="sm" onClick={() => void refresh()} aria-label="Uppdatera översikten">
            <RefreshCw className="size-4" /> Uppdatera
          </Button>
          <Button size="sm" asChild>
            <Link href="/scan">
              <FileText className="size-4" /> Skanna kvitton
            </Link>
          </Button>
        </div>
      </header>

      {needsSetup && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-sm">
              {data?.providers.length === 0
                ? "Ingen AI-modell är inställd ännu."
                : "Inget bokföringssystem är kopplat ännu."}{" "}
              Agenten kan inte arbeta förrän båda är på plats.
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" asChild>
                <Link href="/settings">AI-modell</Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/connectors">Bokföring</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Dokument" value={stats?.total ?? 0} hint="totalt inkomna" />
        <StatCard label="Bokförda" value={stats?.posted ?? 0} hint={`${data?.bookings.posted ?? 0} bokföringar`} />
        <StatCard
          label="Granskas"
          value={stats?.needsReview ?? 0}
          hint="väntar på dig"
          tone={stats?.needsReview ? "warn" : "default"}
        />
        <StatCard
          label="Misslyckade"
          value={stats?.failed ?? 0}
          hint="att hantera"
          tone={stats?.failed ? "danger" : "default"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Belopp per dag</CardTitle>
        </CardHeader>
        <CardContent>
          {(data?.volume.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">
              Inga dokument har kommit in ännu. Skanna ett kvitto eller peka på en mapp under
              Källor.
            </p>
          ) : (
            <div className="flex h-32 items-end gap-1">
              {data?.volume.map((v) => (
                <div
                  key={v.day}
                  className="flex-1 rounded-t bg-primary/70"
                  style={{ height: `${Math.max(4, (v.amount / maxVolume) * 100)}%` }}
                  title={`${v.day}: ${money(v.amount)}`}
                >
                  <span className="sr-only">
                    {v.day}: {money(v.amount)} för {v.count} dokument
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Behöver granskning</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/review">
                Öppna <ArrowUpRight className="size-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {(data?.reviewQueue.length ?? 0) === 0 ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-emerald-600" /> Allt är hanterat.
              </p>
            ) : (
              data?.reviewQueue.map((doc) => (
                <Link
                  key={doc.id}
                  href={`/documents/${doc.id}`}
                  className="flex items-center justify-between gap-3 rounded-md border p-3 hover:bg-accent"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{doc.vendorName ?? doc.fileName}</p>
                    <p className="text-xs text-muted-foreground">
                      {doc.docType ?? "dokument"} · {doc.confidence}% säkerhet
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-sm tabular-nums">{money(doc.totalCents, doc.currency)}</span>
                    <StatusBadge status={doc.status} />
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Misslyckade bokföringar</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/review">
                Öppna <ArrowUpRight className="size-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {(data?.failedBookings.length ?? 0) === 0 ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-emerald-600" /> Inga misslyckade bokföringar.
              </p>
            ) : (
              data?.failedBookings.map((booking) => (
                <div key={booking.id} className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {booking.vendorName ?? booking.fileName ?? "Okänd"}
                      </p>
                      <p className="mt-1 flex items-start gap-1 text-xs text-destructive">
                        <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                        <span>{booking.error ?? "Okänt fel"}</span>
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={retrying === booking.id}
                      onClick={() => void retryBooking(booking.id)}
                    >
                      {retrying === booking.id && <Spinner className="size-3" />}
                      Försök igen
                    </Button>
                  </div>
                </div>
              ))
            )}
            {retryMessage && <p className="text-xs text-muted-foreground">{retryMessage}</p>}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Senaste dokumenten</CardTitle>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/documents">
                Alla <ArrowUpRight className="size-4" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {(data?.recentDocuments.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">Inga dokument ännu.</p>
            ) : (
              data?.recentDocuments.map((doc) => (
                <Link
                  key={doc.id}
                  href={`/documents/${doc.id}`}
                  className="flex items-center justify-between gap-3 rounded-md p-2 hover:bg-accent"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm">{doc.vendorName ?? doc.fileName}</p>
                    <p className="truncate text-xs text-muted-foreground">{doc.fileName}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-sm tabular-nums">{money(doc.totalCents, doc.currency)}</span>
                    <StatusBadge status={doc.status} />
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Systemstatus</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                AI-modell
              </p>
              {(data?.providers.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">Ingen modell konfigurerad.</p>
              ) : (
                data?.providers.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3 py-1">
                    <span className="text-sm">
                      {p.label} · <span className="text-muted-foreground">{p.model}</span>
                    </span>
                    {p.isDefault && <span className="text-xs text-muted-foreground">standard</span>}
                  </div>
                ))
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Bokföringssystem
              </p>
              {(data?.connectors.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">Inget kopplat.</p>
              ) : (
                data?.connectors.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 py-1">
                    <span className="text-sm">{c.name}</span>
                    <StatusBadge status={c.status} />
                  </div>
                ))
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Källor
              </p>
              {(data?.sources.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">Inga källor satta upp.</p>
              ) : (
                data?.sources.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-3 py-1">
                    <span className="text-sm">{s.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {s.kind === "folder" ? "mapp" : s.kind === "email" ? "post" : "manuell"}
                    </span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Händelser</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(data?.activity.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">Inget har hänt ännu.</p>
          ) : (
            data?.activity.map((event) => (
              <div key={event.id} className="flex items-start justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-start gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground" />
                  <span className="min-w-0 truncate">{event.message}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {new Date(event.createdAt).toLocaleString("sv-SE")}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: number;
  hint: string;
  tone?: "default" | "warn" | "danger";
}) {
  const toneClass =
    tone === "danger"
      ? "text-destructive"
      : tone === "warn"
        ? "text-amber-600 dark:text-amber-400"
        : "";
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className={`mt-1 text-2xl font-semibold tabular-nums ${toneClass}`}>{value}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}
