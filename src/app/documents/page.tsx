"use client";

import Link from "next/link";
import { useState } from "react";
import { FileText, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge, money, dateLabel } from "@/components/status-badge";
import { useAsyncData } from "@/hooks/use-async-data";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";

interface DocumentItem {
  id: string;
  fileName: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  totalCents: number;
  currency: string;
  status: string;
  docType: string | null;
  confidence: number;
  createdAt: string;
  lines: { id: string; description: string; account: string | null; amountCents: number }[];
}

const filters = [
  { value: "all", label: "Alla" },
  { value: "new", label: "Nya" },
  { value: "needs_review", label: "Granskas" },
  { value: "failed", label: "Misslyckade" },
  { value: "posted", label: "Bokförda" },
];

export default function DocumentsPage() {
  const { data, loading, refreshing, refresh, error } = useAsyncData<DocumentItem[]>("/api/documents");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");

  const filtered = (data ?? []).filter((doc) => {
    if (filter !== "all" && doc.status !== filter) return false;
    if (!query.trim()) return true;
    const needle = query.toLowerCase();
    return (
      doc.fileName.toLowerCase().includes(needle) ||
      (doc.vendorName ?? "").toLowerCase().includes(needle) ||
      (doc.invoiceNumber ?? "").toLowerCase().includes(needle)
    );
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Dokument</h1>
          <p className="text-sm text-muted-foreground">
            Alla fakturor och kvitton som kommit in, med agentens tolkning.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {refreshing && <Spinner className="size-4 text-muted-foreground" />}
          <Button variant="outline" size="sm" onClick={() => void refresh()}>
            <RefreshCw className="size-4" /> Uppdatera
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sök leverantör eller filnamn"
            className="pl-9"
            aria-label="Sök dokument"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {filters.map((f) => (
            <Button
              key={f.value}
              size="sm"
              variant={filter === f.value ? "default" : "outline"}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground">
          <Spinner className="mr-2" /> Hämtar dokument…
        </div>
      ) : error ? (
        <EmptyState title="Kunde inte hämta dokumenten" description={error} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-6 text-muted-foreground" />}
          title="Inga dokument matchar"
          description="Skanna ett kvitto, ladda upp en fil eller peka appen på en mapp med fakturor."
          action={
            <Button asChild>
              <Link href="/scan">Skanna kvitton</Link>
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <ul className="divide-y">
              {filtered.map((doc) => (
                <li key={doc.id}>
                  <Link
                    href={`/documents/${doc.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-accent"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {doc.vendorName ?? doc.fileName}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {doc.fileName}
                        {doc.invoiceNumber ? ` · ${doc.invoiceNumber}` : ""} ·{" "}
                        {dateLabel(doc.invoiceDate ?? doc.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-sm tabular-nums">{money(doc.totalCents, doc.currency)}</span>
                      <StatusBadge status={doc.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
