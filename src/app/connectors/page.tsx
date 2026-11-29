"use client";

import { useState } from "react";
import { Link2, Plug, RefreshCw, Trash2 } from "lucide-react";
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
import { StatusBadge } from "@/components/status-badge";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";
import { useAsyncData } from "@/hooks/use-async-data";

interface Connector {
  id: string;
  name: string;
  provider: string;
  providerLabel: string;
  baseUrl: string | null;
  enabled: boolean;
  status: string;
  statusMessage: string | null;
  hasCredentials: boolean;
  config: Record<string, unknown>;
}

const providers = [
  { value: "fortnox", label: "Fortnox" },
  { value: "speedledger", label: "Speedledger" },
  { value: "bookio", label: "Bookio" },
  { value: "visma", label: "Visma Spiris" },
  { value: "mcp", label: "MCP-server" },
];

export default function ConnectorsPage() {
  const { data, loading, refreshing, refresh } = useAsyncData<Connector[]>("/api/connectors");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [provider, setProvider] = useState("fortnox");
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function create() {
    setFormError(null);
    if (!name.trim()) {
      setFormError("Ge kopplingen ett namn.");
      return;
    }
    setSaving(true);
    try {
      const config: Record<string, unknown> =
        provider === "mcp"
          ? { baseUrl: baseUrl.trim() }
          : { accessToken: token.trim() || undefined, baseUrl: baseUrl.trim() || undefined };
      const res = await fetch("/api/connectors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), provider, baseUrl: baseUrl.trim() || null, config }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Kunde inte spara kopplingen");
      toast.success("Kopplingen sparad");
      setDialogOpen(false);
      setName("");
      setToken("");
      await refresh();
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function test(connector: Connector) {
    setBusy(`${connector.id}:test`);
    try {
      const res = await fetch(`/api/connectors/${connector.id}/test`, { method: "POST" });
      const body = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        authUrl?: string;
      };
      if (!res.ok) throw new Error(body.error ?? "Kontrollen misslyckades");

      if (body.authUrl) {
        toast.info("Skickar dig till inloggning…");
        window.location.href = body.authUrl;
        return;
      }

      if (body.ok) toast.success(body.message ?? "Ansluten");
      else toast.error(body.message ?? "Kunde inte ansluta");
      await refresh();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }


  async function sync(connector: Connector) {
    setBusy(`${connector.id}:sync`);
    try {
      const res = await fetch(`/api/connectors/${connector.id}/sync`, { method: "POST" });
      const body = (await res.json()) as { accounts?: number; vendors?: number; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Synkningen misslyckades");
      toast.success(`${body.accounts ?? 0} konton och ${body.vendors ?? 0} leverantörer synkade`);
      await refresh();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove(connector: Connector) {
    await fetch(`/api/connectors/${connector.id}`, { method: "DELETE" });
    toast.success("Kopplingen borttagen");
    await refresh();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Bokföring</h1>
          <p className="text-sm text-muted-foreground">
            Koppla de bokföringssystem agenten ska skicka fakturor till.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {refreshing && <Spinner className="size-4 text-muted-foreground" />}
          <Button variant="outline" size="sm" onClick={() => void refresh()}>
            <RefreshCw className="size-4" /> Uppdatera
          </Button>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm">Lägg till koppling</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Ny koppling</DialogTitle>
                <DialogDescription>
                  Ange uppgifterna för ditt bokföringssystem. Uppgifterna lagras i databasen.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="provider">System</Label>
                  <Select value={provider} onValueChange={setProvider}>
                    <SelectTrigger id="provider">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {providers.map((p) => (
                        <SelectItem key={p.value} value={p.value}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cname">Namn</Label>
                  <Input
                    id="cname"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Fortnox huvudkontoret"
                  />
                </div>
                {provider === "mcp" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="mcpUrl">MCP-serveradress</Label>
                    <Input
                      id="mcpUrl"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://mcp.example.com/mcp"
                    />
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="token">Access token</Label>
                      <Input
                        id="token"
                        type="password"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        placeholder="OAuth-token eller API-nyckel"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="baseUrl">Basadress (valfritt)</Label>
                      <Input
                        id="baseUrl"
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                        placeholder="Lämna tomt för standard"
                      />
                    </div>
                  </>
                )}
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
          <Spinner className="mr-2" /> Hämtar kopplingar…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<Plug className="size-6 text-muted-foreground" />}
          title="Inget bokföringssystem är kopplat"
          description="Agenten kan läsa och förstå fakturor utan koppling, men kan inte bokföra dem förrän ett system är kopplat."
          action={<Button onClick={() => setDialogOpen(true)}>Lägg till koppling</Button>}
        />
      ) : (
        <ul className="space-y-3">
          {data?.map((connector) => (
            <li key={connector.id}>
              <Card>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{connector.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {connector.providerLabel}
                        {connector.baseUrl ? ` · ${connector.baseUrl}` : ""}
                      </p>
                    </div>
                    <StatusBadge status={connector.status} />
                  </div>

                  {connector.statusMessage && (
                    <p className="text-xs text-muted-foreground">{connector.statusMessage}</p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === `${connector.id}:test`}
                      onClick={() => void test(connector)}
                    >
                      {busy === `${connector.id}:test` && <Spinner className="size-3" />}
                      Testa anslutning
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === `${connector.id}:sync`}
                      onClick={() => void sync(connector)}
                    >
                      {busy === `${connector.id}:sync` && <Spinner className="size-3" />}
                      <Link2 className="size-3" /> Synka konton
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Ta bort ${connector.name}`}
                      onClick={() => void remove(connector)}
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
