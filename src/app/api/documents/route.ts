import { desc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { documentLines, documents } from "@/lib/schema";
import { handleError, parseBody } from "@/lib/api";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const limit = Number(url.searchParams.get("limit") ?? 100);

    const rows = await db
      .select()
      .from(documents)
      .orderBy(desc(documents.createdAt))
      .limit(limit);

    const filtered = status && status !== "all" ? rows.filter((d) => d.status === status) : rows;
    const ids = filtered.map((d) => d.id);
    const lines = ids.length
      ? await db.select().from(documentLines).where(inArray(documentLines.documentId, ids))
      : [];

    return NextResponse.json(
      filtered.map((doc) => ({
        ...doc,
        lines: lines.filter((l) => l.documentId === doc.id),
      })),
    );
  } catch (error) {
    return handleError(error);
  }
}

const createSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  storagePath: z.string().min(1),
  checksum: z.string().min(1),
  sizeBytes: z.number().int().nonnegative().default(0),
  sourceId: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  try {
    const body = await parseBody(request, createSchema);
    const [existing] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.checksum, body.checksum))
      .limit(1);
    if (existing) {
      return NextResponse.json({ id: existing.id, duplicate: true }, { status: 200 });
    }
    const id = crypto.randomUUID();
    await db.insert(documents).values({
      id,
      fileName: body.fileName,
      mimeType: body.mimeType,
      storagePath: body.storagePath,
      checksum: body.checksum,
      sizeBytes: body.sizeBytes,
      sourceId: body.sourceId ?? null,
      status: "new",
    });
    return NextResponse.json({ id, duplicate: false }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
