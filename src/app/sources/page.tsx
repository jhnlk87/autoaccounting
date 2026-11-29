"use client";

import { useState } from "react";
import { FolderOpen, Mail, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

interface Source {
  id: string;
  name: string;
  kind: "folder" | "email" | "upload" | "manual";
  description: string | null;
  enabled: boolean;
  config: Record<string, unknown>;
  lastScanAt: string | null;
  lastScanSummary: string | null;
}

export default function SourcesPage() {
  const { data, loading, refreshing, refresh } = useAsyncData<Source[]>("/api/sources");
  const [scanning, setScanning] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [kind, setKind] = useState<Source["kind"]>("folder");
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const [host, setHost] = useState("");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [folder, setFolder] = useState("INBOX");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function scan(source: Source) {
    setScanning(source.id);
    try {
      const res = await fetch(`/api/sources/${source.id}/scan`, { method: "POST" });
      const body = (await res.json()) as { added?: number; errors?: string[] };
      if (!res.ok) throw new Error("Kunde inte söka källan");
      toast.success(`${body.added ?? 0} nya dokument hittades`);
      if (body.errors?.length) toast.error(body.errors.join(" · "));
      await refresh();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setScanning(null);
    }
  }

  async function create() {
    setFormError(null);
    if (!name.trim()) {
      setFormError("Ge källan ett namn.");
      return;
    }
    if (kind === "folder" && !path.trim()) {
      setFormError("Ange sökvägen till mappen.");
      return;
    }
    if (kind === "email" && (!host.trim() || !user.trim() || !password)) {
      setFormError("Ange server, användarnamn och lösenord för postkontot.");
      return;
    }
    setSaving(true);
    try {
      const config =
        kind === "folder"
          ? { path: path.trim() }
          : kind === "email"
            ? { host: host.trim(), user: user.trim(), password, folder: folder.trim() || "INBOX" }
            : {};
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), kind, config }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Kunde inte spara källan");
      toast.success("Källan sparad");
      setDialogOpen(false);
      setName("");
      setPath("");
      setHost("");
      setUser("");
      setPassword("");
      await refresh();
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(source: Source) {
    await fetch(`/api/sources/${source.id}`, { method: "DELETE" });
    toast.success("Källan borttagen");
    await refresh();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Källor</h1>
          <p className="text-sm text-muted-foreground">
            Mappar och postkonton där fakturor hämtas ifrån automatiskt.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {refreshing && <Spinner className="size-4 text-muted-foreground" />}
          <Button variant="outline" size="sm" onClick={() => void refresh()}>
            <RefreshCw className="size-4" /> Uppdatera
          </Button>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm">Lägg till källa</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Ny källa</DialogTitle>
                <DialogDescription>
                  Välj om agenten ska hämta fakturor från en mapp eller från ett postkonto.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="kind">Typ</Label>
                  <Select value={kind} onValueChange={(v) => setKind(v as Source["kind"])}>
                    <SelectTrigger id="kind">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="folder">Mapp på servern</SelectItem>
                      <SelectItem value="email">Postkonto (IMAP)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="name">Namn</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Fakturor inkommande"
                  />
                </div>

                {kind === "folder" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="path">Sökväg</Label>
                    <Input
                      id="path"
                      value={path}
                      onChange={(e) => setPath(e.target.value)}
                      placeholder="/home/user/project/data/inbox"
                    />
                  </div>
                )}

                {kind === "email" && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="host">Server</Label>
                      <Input
                        id="host"
                        value={host}
                        onChange={(e) => setHost(e.target.value)}
                        placeholder="imap.example.com"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="user">Användarnamn</Label>
                      <Input id="user" value={user} onChange={(e) => setUser(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="password">Lösenord</Label>
                      <Input
                        id="password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="folder">Mapp</Label>
                      <Input
                        id="folder"
                        value={folder}
                        onChange={(e) => setFolder(e.target.value)}
                        placeholder="INBOX"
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
          <Spinner className="mr-2" /> Hämtar källor…
        </div>
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<FolderOpen className="size-6 text-muted-foreground" />}
          title="Inga källor ännu"
          description="Lägg till en mapp med fakturor eller ett postkonto. Agenten hämtar och läser dokumenten automatiskt."
          action={
            <Button onClick={() => setDialogOpen(true)}>Lägg till källa</Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {data?.map((source) => (
            <li key={source.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    {source.kind === "folder" ? (
                      <FolderOpen className="size-5 shrink-0 text-muted-foreground" />
                    ) : (
                      <Mail className="size-5 shrink-0 text-muted-foreground" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{source.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {source.kind === "folder"
                          ? String(source.config.path ?? "–")
                          : `${String(source.config.host ?? "–")} · ${String(source.config.user ?? "")}`}
                      </p>
                      {source.lastScanSummary && (
                        <p className="text-xs text-muted-foreground">
                          Senast: {new Date(source.lastScanAt ?? "").toLocaleString("sv-SE")} –{" "}
                          {source.lastScanSummary}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={scanning === source.id}
                      onClick={() => void scan(source)}
                    >
                      {scanning === source.id && <Spinner className="size-3" />}
                      Sök
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Ta bort ${source.name}`}
                      onClick={() => void remove(source)}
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
