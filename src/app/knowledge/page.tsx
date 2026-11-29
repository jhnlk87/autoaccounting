"use client";

import { useState } from "react";
import { Brain, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";
import { useAsyncData } from "@/hooks/use-async-data";

interface KnowledgeItem {
  id: string;
  kind: string;
  title: string;
  body: string;
  vendorPattern: string | null;
  account: string | null;
  costCenter: string | null;
  docType: string | null;
  hits: number;
  hasEmbedding: boolean;
  createdAt: string;
}

const kindLabels: Record<string, string> = {
  rule: "Regel",
  vendor_rule: "Leverantörsregel",
  correction: "Korrigering",
  example: "Exempel",
  account_map: "Kontomappning",
};

export default function KnowledgePage() {
  const { data, loading, refreshing, refresh } = useAsyncData<KnowledgeItem[]>("/api/knowledge");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [kind, setKind] = useState("rule");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [vendorPattern, setVendorPattern] = useState("");
  const [account, setAccount] = useState("");
  const [costCenter, setCostCenter] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [testFile, setTestFile] = useState<File | null>(null);
  const [testResult, setTestResult] = useState<{
    extraction: Record<string, unknown>;
    knowledgeUsed: { id: string; title: string; kind: string }[];
  } | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  async function create() {
    setFormError(null);
    if (!title.trim() || !body.trim()) {
      setFormError("Både titel och beskrivning behövs.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          title: title.trim(),
          body: body.trim(),
          vendorPattern: vendorPattern.trim() || null,
          account: account.trim() || null,
          costCenter: costCenter.trim() || null,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Kunde inte spara regeln");
      toast.success("Regeln sparad");
      setDialogOpen(false);
      setTitle("");
      setBody("");
      setVendorPattern("");
      setAccount("");
      setCostCenter("");
      await refresh();
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: KnowledgeItem) {
    await fetch(`/api/knowledge/${item.id}`, { method: "DELETE" });
    toast.success("Regeln borttagen");
    await refresh();
  }

  async function runTest() {
    if (!testFile) {
      setTestError("Välj ett dokument att testa.");
      return;
    }
    setTesting(true);
    setTestError(null);
    setTestResult(null);
    try {
      const form = new FormData();
      form.append("file", testFile);
      form.append("fileName", testFile.name);
      form.append("mimeType", testFile.type);
      const res = await fetch("/api/training/extract", { method: "POST", body: form });
      const payload = (await res.json()) as {
        error?: string;
        extraction?: Record<string, unknown>;
        knowledgeUsed?: { id: string; title: string; kind: string }[];
      };
      if (!res.ok) throw new Error(payload.error ?? "Analysen misslyckades");
      setTestResult({
        extraction: payload.extraction ?? {},
        knowledgeUsed: payload.knowledgeUsed ?? [],
      });
    } catch (error) {
      setTestError((error as Error).message);
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Inlärning</h1>
          <p className="text-sm text-muted-foreground">
            Regler som agenten har lärt sig. De hämtas lika relevanta varje gång ett dokument läses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {refreshing && <Spinner className="size-4 text-muted-foreground" />}
          <Button variant="outline" size="sm" onClick={() => void refresh()}>
            <RefreshCw className="size-4" /> Uppdatera
          </Button>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="size-4" /> Lägg till regel
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Ny regel</DialogTitle>
                <DialogDescription>
                  Skriv regeln som du vill att agenten ska följa. Den sparas i kunskapsbasen och
                  hämtas vid nästa läsning.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="kind">Typ</Label>
                  <Select value={kind} onValueChange={setKind}>
                    <SelectTrigger id="kind">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(kindLabels).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="title">Titel</Label>
                  <Input
                    id="title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Kostnadsställe för hyreskostnader"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="body">Regel</Label>
                  <Textarea
                    id="body"
                    rows={4}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Använd konto 6310 för hyra. Ange kostnadsställe 401 för kontor och 402 för lager."
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="vendorPattern">Leverantör (valfritt)</Label>
                    <Input
                      id="vendorPattern"
                      value={vendorPattern}
                      onChange={(e) => setVendorPattern(e.target.value)}
                      placeholder="Fastighets"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="account">Konto</Label>
                    <Input
                      id="account"
                      value={account}
                      onChange={(e) => setAccount(e.target.value)}
                      placeholder="6310"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="costCenter">Kostnadsställe</Label>
                    <Input
                      id="costCenter"
                      value={costCenter}
                      onChange={(e) => setCostCenter(e.target.value)}
                      placeholder="401"
                    />
                  </div>
                </div>
                {formError && (
                  <p className="text-sm text-destructive" role="alert">
                    {formError}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  Avbryt
                </Button>
                <Button onClick={() => void create()} disabled={saving}>
                  {saving ? <Spinner className="size-4" /> : null}
                  {saving ? "Sparar…" : "Spara"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Testa agenten</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Ladda upp ett exempeldokument och se hur agenten tolkar det, vilka regler den hittar och
            vad den är osäker på.
          </p>
          <Input
            type="file"
            accept="application/pdf,image/*"
            aria-label="Testdokument"
            onChange={(e) => setTestFile(e.target.files?.[0] ?? null)}
          />
          <Button onClick={() => void runTest()} disabled={testing}>
            {testing ? <Spinner className="size-4" /> : <Upload className="size-4" />}
            {testing ? "Analyserar…" : "Analysera dokument"}
          </Button>
          {testError && (
            <p className="text-sm text-destructive" role="alert">
              {testError}
            </p>
          )}
          {testResult && (
            <div className="space-y-3 rounded-md border p-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Regler som användes
                </p>
                {testResult.knowledgeUsed.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Inga särskilda regler hittades.</p>
                ) : (
                  <ul className="list-disc pl-5 text-sm">
                    {testResult.knowledgeUsed.map((k) => (
                      <li key={k.id}>{k.title}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Agentens tolkning
                </p>
                <pre className="mt-1 overflow-x-auto rounded bg-muted p-3 text-xs">
                  {JSON.stringify(testResult.extraction, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {loading ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground">
          <Spinner className="mr-2" /> Hämtar regler…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<Brain className="size-6 text-muted-foreground" />}
          title="Inga regler ännu"
          description="När agenten misstag sig kan du korrigera den direkt på dokumentet, eller lägga upp regler här."
          action={<Button onClick={() => setDialogOpen(true)}>Lägg till regel</Button>}
        />
      ) : (
        <ul className="space-y-3">
          {data?.map((item) => (
            <li key={item.id}>
              <Card>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {kindLabels[item.kind] ?? item.kind}
                        {item.vendorPattern ? ` · ${item.vendorPattern}` : ""}
                        {item.account ? ` · konto ${item.account}` : ""}
                        {item.costCenter ? ` · kostnadsställe ${item.costCenter}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {item.hits} träffar
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Ta bort ${item.title}`}
                        onClick={() => void remove(item)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">{item.body}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
