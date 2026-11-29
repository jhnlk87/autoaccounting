"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge, money } from "@/components/status-badge";
import { useAsyncData } from "@/hooks/use-async-data";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";

interface ReviewItem {
  id: string;
  fileName: string;
  vendorName: string | null;
  docType: string | null;
  totalCents: number;
  currency: string;
  status: string;
  confidence: number;
  error: string | null;
}

export default function ReviewPage() {
  const { data, loading, refreshing, refresh } = useAsyncData<ReviewItem[]>(
    "/api/documents?limit=200",
  );
  const [busy, setBusy] = useState<string | null>(null);

  const queue = (data ?? []).filter((d) => d.status === "needs_review" || d.status === "failed");

  async function act(doc: ReviewItem, action: "process" | "book") {
    setBusy(doc.id);
    try {
      await fetch(`/api/documents/${doc.id}/${action}`, { method: "POST" });
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Granskning</h1>
          <p className="text-sm text-muted-foreground">
            Dokument som behöver en mänsklig bedömning, och bokföringar som misslyckades.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {refreshing && <Spinner className="size-4 text-muted-foreground" />}
          <Button variant="outline" size="sm" onClick={() => void refresh()}>
            <RefreshCw className="size-4" /> Uppdatera
          </Button>
        </div>
      </header>

      {loading ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground">
          <Spinner className="mr-2" /> Hämtar kö…
        </div>
      ) : queue.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 className="size-6 text-emerald-600" />}
          title="Kön är tom"
          description="Alla dokument är antingen bokförda eller hanterade. Nya dokument hamnar här automatiskt när agenten är osäker."
        />
      ) : (
        <ul className="space-y-3">
          {queue.map((doc) => (
            <li key={doc.id}>
              <Card>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{doc.vendorName ?? doc.fileName}</p>
                      <p className="text-xs text-muted-foreground">
                        {doc.fileName} · {doc.docType ?? "okänt typ"} · {doc.confidence}% säkerhet
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm tabular-nums">{money(doc.totalCents, doc.currency)}</span>
                      <StatusBadge status={doc.status} />
                    </div>
                  </div>

                  {doc.error && (
                    <p className="flex items-start gap-2 rounded-md bg-destructive/5 p-2 text-xs text-destructive">
                      <TriangleAlert className="mt-0.5 size-3 shrink-0" />
                      {doc.error}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" asChild>
                      <Link href={`/documents/${doc.id}`}>Granska och rätta</Link>
                    </Button>
                    {doc.status === "failed" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === doc.id}
                        onClick={() => void act(doc, "process")}
                      >
                        {busy === doc.id && <Spinner className="size-3" />}
                        Läs igen
                      </Button>
                    )}
                    {doc.status === "needs_review" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === doc.id}
                        onClick={() => void act(doc, "book")}
                      >
                        {busy === doc.id && <Spinner className="size-3" />}
                        Bokför ändå
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
