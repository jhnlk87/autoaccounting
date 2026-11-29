import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { documents } from "@/lib/schema";
import { handleError } from "@/lib/api";
import { mimeFor, storeFile } from "@/lib/storage";

const maxSize = 20 * 1024 * 1024;

/**
 * Receives a receipt photographed with the phone scanner or uploaded by hand.
 */
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file was uploaded" }, { status: 400 });
    }
    if (file.size > maxSize) {
      return NextResponse.json({ error: "The file is larger than 20 MB" }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileName = form.get("fileName")?.toString() || file.name || "receipt";
    const mimeType = form.get("mimeType")?.toString() || file.type || mimeFor(fileName);
    const sourceId = form.get("sourceId")?.toString() || null;

    const stored = await storeFile(fileName, buffer, mimeType);

    const [existing] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.checksum, stored.checksum))
      .limit(1);
    if (existing) {
      return NextResponse.json({ id: existing.id, duplicate: true });
    }

    const id = crypto.randomUUID();
    await db.insert(documents).values({
      id,
      sourceId,
      fileName,
      mimeType,
      storagePath: stored.path,
      checksum: stored.checksum,
      sizeBytes: stored.sizeBytes,
      status: "new",
    });
    return NextResponse.json({ id, duplicate: false }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
