"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraOff, ImagePlus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";

interface Capture {
  dataUrl: string;
  fileName: string;
}

/**
 * The phone scanner. It opens the rear camera, lets the user shoot one frame at
 * a time and uploads every capture straight into the document flow.
 */
export default function ScanPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraState, setCameraState] = useState<"idle" | "starting" | "live" | "denied" | "error">(
    "idle",
  );
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraState("idle");
  }, []);

  const startCamera = useCallback(async () => {
    setCameraState("starting");
    setCameraMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraState("live");
    } catch (error) {
      const err = error as Error;
      setCameraState(err.name === "NotAllowedError" ? "denied" : "error");
      setCameraMessage(
        err.name === "NotAllowedError"
          ? "Kameran behöver godkännas för att skanna kvitton."
          : `Kameran kunde inte startas: ${err.message}`,
      );
    }
  }, []);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function capture() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      toast.error("Kameran är inte redo ännu.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setCaptures((prev) => [
      ...prev,
      { dataUrl, fileName: `kvitton-${prev.length + 1}-${Date.now()}.jpg` },
    ]);
    toast.success("Kvitto taget.");
  }

  function dataUrlToBlob(dataUrl: string): Blob {
    const [header, body] = dataUrl.split(",");
    const mime = header.match(/:(.*?);/)?.[1] ?? "image/jpeg";
    const binary = atob(body);
    const buffer = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) buffer[i] = binary.charCodeAt(i);
    return new Blob([buffer], { type: mime });
  }

  async function uploadAll() {
    if (captures.length === 0) return;
    setUploading(true);
    setProgress("Laddar upp…");
    try {
      for (const [index, capture] of captures.entries()) {
        setProgress(`Laddar upp ${index + 1} av ${captures.length}…`);
        const form = new FormData();
        form.append("file", dataUrlToBlob(capture.dataUrl), capture.fileName);
        form.append("fileName", capture.fileName);
        form.append("mimeType", "image/jpeg");
        const res = await fetch("/api/documents/upload", { method: "POST", body: form });
        const body = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(body.error ?? "Uppladdningen misslyckades");
      }
      setProgress("Klart – dokumenten skickas till agenten.");
      toast.success(`${captures.length} kvitto${captures.length === 1 ? "" : "n"} uppladdade.`);
      setCaptures([]);
    } catch (error) {
      setProgress(null);
      toast.error((error as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setProgress(`Laddar upp ${files.length} fil(er)…`);
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.append("file", file);
        form.append("fileName", file.name);
        form.append("mimeType", file.type);
        const res = await fetch("/api/documents/upload", { method: "POST", body: form });
        const body = (await res.json()) as { error?: string };
        if (!res.ok) throw new Error(body.error ?? "Uppladdningen misslyckades");
      }
      toast.success("Filerna är uppladdade.");
      setProgress("Klart.");
    } catch (error) {
      toast.error((error as Error).message);
      setProgress(null);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Skanna kvitton</h1>
        <p className="text-sm text-muted-foreground">
          Fotografera kvitton med telefonen eller ladda upp filer. Agenten läser dem och bokför dem
          direkt.
        </p>
      </header>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Kamera</CardTitle>
          {cameraState === "live" && (
            <Button variant="ghost" size="sm" onClick={stopCamera}>
              <X className="size-4" /> Stäng
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative overflow-hidden rounded-lg border bg-muted">
            <video
              ref={videoRef}
              playsInline
              muted
              className="aspect-[4/3] w-full object-cover"
              aria-label="Kamerabild"
            />
            {cameraState !== "live" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                {cameraState === "starting" ? (
                  <>
                    <Spinner className="size-6 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">Startar kameran…</p>
                  </>
                ) : (
                  <>
                    <CameraOff className="size-8 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      {cameraMessage ?? "Kameran är avstängd."}
                    </p>
                    <Button onClick={() => void startCamera()}>
                      <Camera className="size-4" /> Starta kameran
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button disabled={cameraState !== "live"} onClick={capture}>
              <Camera className="size-4" /> Ta bild
            </Button>
            <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
              <ImagePlus className="size-4" /> Välj filer
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />
          </div>

          {cameraState === "denied" && (
            <p className="text-sm text-muted-foreground">
              Tillåt kameraåtkomst i webbläsarens inställningar, eller ladda upp en bild i stället.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Insamlade bilder</CardTitle>
          {captures.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setCaptures([])} disabled={uploading}>
              Rensa
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {captures.length === 0 ? (
            <EmptyState
              icon={<Upload className="size-6 text-muted-foreground" />}
              title="Inga bilder ännu"
              description="Ta en bild i kameran eller välj filer från telefonen. Flera kvitton kan laddas upp samtidigt."
            />
          ) : (
            <>
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {captures.map((capture, index) => (
                  <li key={capture.fileName} className="space-y-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={capture.dataUrl}
                      alt={`Kvitto ${index + 1}`}
                      className="aspect-[3/4] w-full rounded-md border object-cover"
                    />
                    <button
                      type="button"
                      className="w-full text-left text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => setCaptures((prev) => prev.filter((c) => c.fileName !== capture.fileName))}
                    >
                      Kvitto {index + 1}
                    </button>
                  </li>
                ))}
              </ul>
              <Button onClick={() => void uploadAll()} disabled={uploading}>
                {uploading ? <Spinner className="size-4" /> : <Upload className="size-4" />}
                {uploading ? "Laddar upp…" : `Ladda upp ${captures.length} kvitto`}
              </Button>
              {progress && <p className="text-sm text-muted-foreground">{progress}</p>}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
