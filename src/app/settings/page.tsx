"use client";

import { useState } from "react";
import { Cpu, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

interface Provider {
  id: string;
  provider: string;
  label: string;
  baseUrl: string | null;
  model: string;
  embeddingModel: string | null;
  enabled: boolean;
  isDefault: boolean;
  hasKey: boolean;
}

const providerOptions = [
  { value: "openai", label: "OpenAI", needsKey: true, placeholder: "gpt-4o" },
  { value: "anthropic", label: "Anthropic", needsKey: true, placeholder: "claude-sonnet-4-5" },
  { value: "openrouter", label: "OpenRouter", needsKey: true, placeholder: "anthropic/claude-sonnet-4.5" },
  { value: "ollama", label: "Ollama (lokal)", needsKey: false, placeholder: "llama3.2-vision" },
  { value: "custom", label: "Annan OpenAI-kompatibel", needsKey: false, placeholder: "gpt-4o-mini" },
];

export default function SettingsPage() {
  const { data, loading, refreshing, refresh } = useAsyncData<Provider[]>("/api/providers");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [provider, setProvider] = useState("openai");
  const [label, setLabel] = useState("");
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [embeddingModel, setEmbeddingModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const option = providerOptions.find((o) => o.value === provider);

  async function create() {
    setFormError(null);
    if (!label.trim() || !model.trim()) {
      setFormError("Namn och modell behövs.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          label: label.trim(),
          model: model.trim(),
          baseUrl: baseUrl.trim() || null,
          apiKey: apiKey.trim() || null,
          embeddingModel: embeddingModel.trim() || null,
        }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Kunde inte spara modellen");
      toast.success("Modellen sparad");
      setDialogOpen(false);
      setLabel("");
      setModel("");
      setApiKey("");
      setBaseUrl("");
      setEmbeddingModel("");
      await refresh();
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function makeDefault(providerRow: Provider) {
    await fetch(`/api/providers/${providerRow.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isDefault: true }),
    });
    toast.success("Standardmodellen uppdaterad");
    await refresh();
  }

  async function remove(providerRow: Provider) {
    await fetch(`/api/providers/${providerRow.id}`, { method: "DELETE" });
    toast.success("Modellen borttagen");
    await refresh();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Inställningar</h1>
          <p className="text-sm text-muted-foreground">
            Vilken AI-modell som läser dokumenten. Flera modeller kan vara igång, men en används som
            standard.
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
                <Plus className="size-4" /> Lägg till modell
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Ny AI-modell</DialogTitle>
                <DialogDescription>
                  Nyckeln lagras i databasen och används bara för att anropa modellen.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="provider">Leverantör</Label>
                  <Select value={provider} onValueChange={setProvider}>
                    <SelectTrigger id="provider">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {providerOptions.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="label">Namn</Label>
                  <Input
                    id="label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Min OpenAI"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="model">Modell</Label>
                  <Input
                    id="model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder={option?.placeholder}
                  />
                </div>
                {option?.needsKey && (
                  <div className="space-y-1.5">
                    <Label htmlFor="apiKey">API-nyckel</Label>
                    <Input
                      id="apiKey"
                      type="password"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="sk-…"
                    />
                  </div>
                )}
                {provider === "ollama" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="baseUrl">Adress</Label>
                    <Input
                      id="baseUrl"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="http://127.0.0.1:11434"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="embeddingModel">Embeddingsmodell (valfritt)</Label>
                  <Input
                    id="embeddingModel"
                    value={embeddingModel}
                    onChange={(e) => setEmbeddingModel(e.target.value)}
                    placeholder="text-embedding-3-small"
                  />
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

      {loading ? (
        <div className="flex items-center justify-center p-12 text-muted-foreground">
          <Spinner className="mr-2" /> Hämtar modeller…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<Cpu className="size-6 text-muted-foreground" />}
          title="Ingen AI-modell är inställd"
          description="Lägg till en modell så att agenten kan läsa fakturor och kvitton. Ollama kräver ingen nyckel om den körs lokalt."
          action={<Button onClick={() => setDialogOpen(true)}>Lägg till modell</Button>}
        />
      ) : (
        <ul className="space-y-3">
          {data?.map((row) => (
            <li key={row.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {row.label}
                      {row.isDefault && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          standard
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {row.provider} · {row.model}
                      {row.baseUrl ? ` · ${row.baseUrl}` : ""}
                      {row.hasKey ? " · nyckel sparad" : " · ingen nyckel"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!row.isDefault && (
                      <Button size="sm" variant="outline" onClick={() => void makeDefault(row)}>
                        Gör till standard
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Ta bort ${row.label}`}
                      onClick={() => void remove(row)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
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
