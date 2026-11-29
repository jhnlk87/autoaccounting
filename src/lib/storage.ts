import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const STORAGE_DIR = path.join(process.cwd(), "data", "documents");

export async function ensureStorage(): Promise<string> {
  await mkdir(STORAGE_DIR, { recursive: true });
  return STORAGE_DIR;
}

export function checksum(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export async function storeFile(
  fileName: string,
  buffer: Buffer,
  mimeType: string,
): Promise<{ path: string; checksum: string; sizeBytes: number }> {
  await ensureStorage();
  const hash = checksum(buffer);
  const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const target = path.join(STORAGE_DIR, `${hash.slice(0, 12)}-${safe}`);
  await writeFile(target, buffer);
  return { path: target, checksum: hash, sizeBytes: buffer.byteLength };
}

export async function readStored(filePath: string): Promise<Buffer> {
  return readFile(filePath);
}

export function mimeFor(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case ".pdf":
      return "application/pdf";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".heic":
      return "image/heic";
    case ".txt":
      return "text/plain";
    case ".csv":
      return "text/csv";
    case ".xml":
      return "application/xml";
    default:
      return "application/octet-stream";
  }
}

export const acceptedExtensions = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".heic", ".txt", ".csv", ".xml"];
