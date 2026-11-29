import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sources } from "@/lib/schema";
import { handleError } from "@/lib/api";
import { scanFolder, scanMailbox } from "@/lib/sources";
import { logActivity } from "@/lib/pipeline/booking-plan";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const [source] = await db.select().from(sources).where(eq(sources.id, id)).limit(1);
    if (!source) return NextResponse.json({ error: "Source not found" }, { status: 404 });

    const result =
      source.kind === "folder" ? await scanFolder(source) : await scanMailbox(source);

    await logActivity(
      result.errors.length > 0 ? "warn" : "info",
      "scan",
      `${source.name}: ${result.added} new documents`,
      "source",
      source.id,
      { ...result },
    );

    return NextResponse.json(result);
  } catch (error) {
    return handleError(error);
  }
}
