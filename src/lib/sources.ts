import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { documents, sources, type Source } from "@/lib/schema";
import { checksum, mimeFor, storeFile } from "@/lib/storage";

export interface ScanResult {
  sourceId: string;
  found: number;
  added: number;
  skipped: number;
  errors: string[];
}

async function folderCandidates(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry);
    const info = await stat(full).catch(() => null);
    if (!info) continue;
    if (info.isDirectory()) {
      out.push(...(await folderCandidates(full)));
    } else {
      out.push(full);
    }
  }
  return out;
}

/**
 * Walks a watched folder and registers every document that is not yet known.
 * Files are copied into the app storage so the original folder stays intact.
 */
export async function scanFolder(userId: string, source: Source): Promise<ScanResult> {
  const config = source.config as { path?: string; extensions?: string[] };
  const dir = config.path;
  if (!dir) {
    return { sourceId: source.id, found: 0, added: 0, skipped: 0, errors: ["No folder path configured"] };
  }

  const allowed = (config.extensions ?? [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".heic"]).map((e) =>
    e.toLowerCase(),
  );
  const files = await folderCandidates(dir);
  const candidates = files.filter((f) => allowed.includes(path.extname(f).toLowerCase()));

  const result: ScanResult = {
    sourceId: source.id,
    found: candidates.length,
    added: 0,
    skipped: 0,
    errors: [],
  };

  for (const file of candidates) {
    try {
      const { readFile } = await import("node:fs/promises");
      const buffer = await readFile(file);
      const hash = checksum(buffer);
      const [existing] = await db
        .select({ id: documents.id })
        .from(documents)
        .where(and(eq(documents.checksum, hash), eq(documents.userId, userId)))
        .limit(1);
      if (existing) {
        result.skipped += 1;
        continue;
      }
      const stored = await storeFile(path.basename(file), buffer, mimeFor(file));
      await db.insert(documents).values({
        id: crypto.randomUUID(),
        userId,
        sourceId: source.id,
        fileName: path.basename(file),
        mimeType: mimeFor(file),
        storagePath: stored.path,
        checksum: stored.checksum,
        sizeBytes: stored.sizeBytes,
        status: "new",
      });
      result.added += 1;
    } catch (error) {
      result.errors.push(`${path.basename(file)}: ${(error as Error).message}`);
    }
  }

  await db
    .update(sources)
    .set({
      lastScanAt: new Date(),
      lastScanSummary: `${result.added} new, ${result.skipped} already known, ${result.found} files seen`,
    })
    .where(eq(sources.id, source.id));

  return result;
}

/**
 * Pulls invoice attachments from a mailbox over IMAP. Attachments are stored
 * and registered as documents, the same way as files from a folder.
 */
export async function scanMailbox(userId: string, source: Source): Promise<ScanResult> {
  const config = source.config as {
    host?: string;
    port?: number;
    secure?: boolean;
    user?: string;
    password?: string;
    folder?: string;
    searchSince?: string;
  };
  const result: ScanResult = { sourceId: source.id, found: 0, added: 0, skipped: 0, errors: [] };

  if (!config.host || !config.user || !config.password) {
    result.errors.push("Mailbox needs host, user and password");
    return result;
  }

  const { ImapFlow } = await import("imapflow");
  const client = new ImapFlow({
    host: config.host,
    port: config.port ?? (config.secure === false ? 143 : 993),
    secure: config.secure !== false,
    auth: { user: config.user, pass: config.password },
    logger: false,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock(config.folder ?? "INBOX");
    try {
      const since = config.searchSince ? new Date(config.searchSince) : new Date(Date.now() - 30 * 86400000);
      const found = await client.search({ since }, { uid: true });
      const uids = found === false ? [] : found;
      for (const uid of uids) {
        const message = await client.fetchOne(String(uid), { envelope: true, source: true }, { uid: true });
        if (!message || message === false) continue;
        const attachments = collectAttachments(message.source, message.envelope?.subject ?? "");
        result.found += 1;
        for (const attachment of attachments) {
          const hash = checksum(attachment.content);
          const [existing] = await db
            .select({ id: documents.id })
            .from(documents)
            .where(and(eq(documents.checksum, hash), eq(documents.userId, userId)))
            .limit(1);
          if (existing) {
            result.skipped += 1;
            continue;
          }
          const stored = await storeFile(attachment.fileName, attachment.content, attachment.mimeType);
          await db.insert(documents).values({
            id: crypto.randomUUID(),
            userId,
            sourceId: source.id,
            fileName: attachment.fileName,
            mimeType: attachment.mimeType,
            storagePath: stored.path,
            checksum: stored.checksum,
            sizeBytes: stored.sizeBytes,
            status: "new",
          });
          result.added += 1;
        }
      }
    } finally {
      lock.release();
    }
  } catch (error) {
    result.errors.push((error as Error).message);
  } finally {
    await client.logout().catch(() => {});
  }

  await db
    .update(sources)
    .set({
      lastScanAt: new Date(),
      lastScanSummary: `${result.added} new, ${result.skipped} already known`,
    })
    .where(eq(sources.id, source.id));

  return result;
}

interface RawAttachment {
  content: Buffer;
  fileName: string;
  mimeType: string;
}

/** Pulls attachments out of a raw RFC822 message without a full MIME parser. */
function collectAttachments(raw: Buffer, subject: string): RawAttachment[] {
  const out: RawAttachment[] = [];
  const text = raw.toString("latin1");
  const boundaryMatch = /boundary="?([^"\r\n;]+)"?/i.exec(text);
  const boundary = boundaryMatch?.[1];
  if (!boundary) return out;

  const parts = text.split(`--${boundary}`);
  for (const part of parts) {
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd < 0) continue;
    const header = part.slice(0, headerEnd);
    if (!/content-disposition:\s*attachment/i.test(header)) continue;
    const fileNameMatch = /filename="?([^"\r\n;]+)"?/i.exec(header);
    const typeMatch = /content-type:\s*([^\r\n;]+)/i.exec(header);
    if (!fileNameMatch) continue;
    const body = part.slice(headerEnd + 4);
    const cleaned = body.replace(/\r\n$/, "").replace(/\n--$/, "");
    const isBase64 = /content-transfer-encoding:\s*base64/i.test(header);
    const content = isBase64
      ? Buffer.from(cleaned.replace(/\s/g, ""), "base64")
      : Buffer.from(cleaned, "latin1");
    out.push({
      content,
      fileName: fileNameMatch[1],
      mimeType: (typeMatch?.[1] ?? "application/octet-stream").trim(),
    });
  }
  if (out.length === 0 && /\.(pdf|png|jpe?g)$/i.test(subject)) {
    out.push({
      content: raw,
      fileName: `mail-${subject.slice(0, 40).replace(/[^a-zA-Z0-9.-]/g, "_")}.bin`,
      mimeType: "application/pdf",
    });
  }
  return out;
}

export async function listSources(userId: string): Promise<Source[]> {
  return db
    .select()
    .from(sources)
    .where(eq(sources.userId, userId))
    .orderBy(sources.createdAt);
}

export async function sourceDocuments(userId: string, sourceId: string) {
  return db
    .select()
    .from(documents)
    .where(and(eq(documents.userId, userId), eq(documents.sourceId, sourceId)))
    .orderBy(documents.createdAt);
}
