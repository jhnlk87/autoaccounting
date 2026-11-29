"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Brain, Check, RefreshCw, Send, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge, moneyExact } from "@/components/status-badge";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";
import { useAsyncData } from "@/hooks/use-async-data";

interface Line {
  id: string;
  description: string;
  amountCents: number;
  vatCents: number;
  vatRate: number | null;
  account: string | null;
  costCenter: string | null;
  note: string | null;
}

interface DocumentDetail {
  id: string;
  fileName: string;
  mimeType: string;
  status: string;
  docType: string | null;
  vendorName: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  currency: string;
  totalCents: number;
  vatCents: number;
  confidence: number;
  error: string | null;
  extraction: { raw?: unknown; appliedRules?: string[]; warnings?: string[] } | null;
  lines: Line[];
  bookings: {
    id: string;
    status: string;
    error: string | null;
    externalId: string | null;
    attempts: number;
    createdAt: string;
  }[];
}

export default function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const [id, setId] = useState<string>("");
  useEffect(() => {
    void params.then((p) => setId(p.id));
  }, [params]);

  const { data, loading, refresh } = useAsyncData<DocumentDetail>(
    id ? `/api/documents/${id}` : "/api/documents",
  );

  const [lines, setLines] = useState<Line[]>([]);
  const [vendor, setVendor] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [total, setTotal] = useState("");
  const [vat, setVat] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState<"save" | "process" | "book" | "learn" | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setLines(data.lines);
    setVendor(data.vendorName ?? "");
    setInvoiceNumber(data.invoiceNumber ?? "");
    setInvoiceDate(data.invoiceDate ?? "");
    setTotal((data.totalCents / 100).toFixed(2));
    setVat((data.vatCents / 100).toFixed(2));
  }, [data]);

  async function call(url: string, method: string, body?: unknown) {
    setBusy(null);
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = (await res.json()) as { error?: string; message?: string };
    if (!res.ok) throw new Error(payload.error ?? payload.message ?? "Kunde inte utföra åtgärden");
    return payload;
  }

  async function saveEdits() {
    setBusy("save");
    try {
      await call(`/api/documents/${id}`, "PATCH", {
        vendorName: vendor || null,
        invoiceNumber: invoiceNumber || null,
        invoiceDate: invoiceDate || null,
        totalCents: Math.round(Number(total.replace(",", ".")) * 100) || 0,
        vatCents: Math.round(Number(vat.replace(",", ".")) * 100) || 0,
        lines: lines.map((line) => ({
          id: line.id,
          description: line.description,
          amountCents: line.amountCents,
          vatCents: line.vatCents,
          vatRate: line.vatRate,
          account: line.account,
          costCenter: line.costCenter,
        })),
      });
      setActionMessage("Ändringarna sparades.");
      await refresh();
    } catch (error) {
      setActionMessage((error as Error).message);
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function process() {
    setBusy("process");
    setActionMessage(null);
    try {
      const payload = await call(`/api/documents/${id}/process`, "POST");
      setActionMessage(payload.message ?? "Klart");
      await refresh();
    } catch (error) {
      setActionMessage((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function book() {
    setBusy("book");
    setActionMessage(null);
    try {
      const payload = await call(`/api/documents/${id}/book`, "POST");
      setActionMessage(payload.message ?? "Bokförd");
      await refresh();
    } catch (error) {
      setActionMessage((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function saveLearning() {
    if (!feedback.trim()) {
      toast.error("Skriv vad agenten gjorde fel först.");
      return;
    }
    setBusy("learn");
    try {
      await call("/api/training/feedback", "POST", {
        documentId: id,
        feedback: feedback.trim(),
        vendorPattern: vendor || null,
        docType: data?.docType ?? null,
        kind: "rule",
      });
      setFeedback("");
      setActionMessage("Regeln sparades. Agenten använder den nästa gång.");
      toast.success("Regeln sparades");
    } catch (error) {
      setActionMessage((error as Error).message);
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center p-16 text-muted-foreground">
        <Spinner className="mr-2" /> Hämtar dokument…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8">
        <EmptyState
          title="Dokumentet hittades inte"
          action={
            <Button asChild>
              <Link href="/documents">Till dokumenten</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const warnings = (data.extraction?.warnings ?? []) as string[];
  const appliedRules = (data.extraction?.appliedRules ?? []) as string[];

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-3">
          <Link href="/documents">
            <ArrowLeft className="size-4" /> Tillbaka
          </Link>
        </Button>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{data.vendorName ?? data.fileName}</h1>
            <p className="text-sm text-muted-foreground">
              {data.fileName} · {data.docType ?? "okänt typ"} · {data.confidence}% säkerhet
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={data.status} />
            <Button variant="outline" size="sm" onClick={() => void process()} disabled={busy !== null}>
              {busy === "process" ? <Spinner className="size-4" /> : <RefreshCw className="size-4" />}
              {busy === "process" ? "Läser…" : "Läs igen"}
            </Button>
            <Button size="sm" onClick={() => void book()} disabled={busy !== null}>
              {busy === "book" ? <Spinner className="size-4" /> : <Send className="size-4" />}
              {busy === "book" ? "Bokför…" : "Bokför"}
            </Button>
          </div>
        </div>
      </div>

      {actionMessage && (
        <p className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">
          {actionMessage}
        </p>
      )}

      {data.error && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span>{data.error}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <Card className="border-amber-500/40">
          <CardHeader>
            <CardTitle className="text-base">Vad agenten är osäker på</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {appliedRules.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Regler som tillämpades</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {appliedRules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Grunduppgifter</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Leverantör" id="vendor">
            <Input
              id="vendor"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="Leverantörens namn"
            />
          </Field>
          <Field label="Fakturanummer" id="invoiceNumber">
            <Input
              id="invoiceNumber"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Fakturanummer"
            />
          </Field>
          <Field label="Fakturadatum" id="invoiceDate">
            <Input
              id="invoiceDate"
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Summa" id="total">
              <Input
                id="total"
                inputMode="decimal"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
              />
            </Field>
            <Field label="Moms" id="vat">
              <Input id="vat" inputMode="decimal" value={vat} onChange={(e) => setVat(e.target.value)} />
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Rader</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setLines((prev) => [
                ...prev,
                {
                  id: crypto.randomUUID(),
                  description: "",
                  amountCents: 0,
                  vatCents: 0,
                  vatRate: null,
                  account: null,
                  costCenter: null,
                  note: null,
                },
              ])
            }
          >
            Lägg till rad
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Inga rader. En faktura utan rader bokförs som ett enda belopp.
            </p>
          ) : (
            lines.map((line, index) => (
              <div key={line.id} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_7rem_7rem_8rem]">
                <Input
                  aria-label={`Beskrivning rad ${index + 1}`}
                  value={line.description}
                  placeholder="Beskrivning"
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.id === line.id ? { ...l, description: e.target.value } : l,
                      ),
                    )
                  }
                />
                <Input
                  aria-label={`Konto rad ${index + 1}`}
                  value={line.account ?? ""}
                  placeholder="Konto"
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) => (l.id === line.id ? { ...l, account: e.target.value } : l)),
                    )
                  }
                />
                <Input
                  aria-label={`Kostnadställe rad ${index + 1}`}
                  value={line.costCenter ?? ""}
                  placeholder="Kostn.ställe"
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) => (l.id === line.id ? { ...l, costCenter: e.target.value } : l)),
                    )
                  }
                />
                <div className="flex items-center justify-end gap-2">
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {moneyExact(line.amountCents + line.vatCents, data.currency)}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Ta bort rad ${index + 1}`}
                    onClick={() => setLines((prev) => prev.filter((l) => l.id !== line.id))}
                  >
                    ×
                  </Button>
                </div>
              </div>
            ))
          )}
          <Button onClick={() => void saveEdits()} disabled={busy !== null}>
            {busy === "save" ? <Spinner className="size-4" /> : <Check className="size-4" />}
            {busy === "save" ? "Sparar…" : "Spara ändringar"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lär agenten</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Beskriv med egna ord vad som blev fel. Regeln sparas och används nästa gång agenten läser
            ett liknande dokument.
          </p>
          <Label htmlFor="feedback" className="sr-only">
            Vad gick fel
          </Label>
          <Textarea
            id="feedback"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Exempel: På hyreskostnader från Fastighets AB ska alltid konto 6310 användas."
            rows={3}
          />
          <Button onClick={() => void saveLearning()} disabled={busy !== null}>
            {busy === "learn" ? <Spinner className="size-4" /> : <Brain className="size-4" />}
            {busy === "learn" ? "Sparar…" : "Spara som regel"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Bokföringar</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.bookings.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ingen bokföring ännu.</p>
          ) : (
            data.bookings.map((booking) => (
              <div key={booking.id} className="flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-0">
                <span className="text-sm">
                  {booking.externalId ? `Bokförd som ${booking.externalId}` : booking.status}
                </span>
                {booking.error && <span className="text-xs text-destructive">{booking.error}</span>}
                <StatusBadge status={booking.status} />
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Field({
  label,
  id,
  children,
}: {
  label: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}
