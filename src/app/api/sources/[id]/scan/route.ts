import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sources } from "@/lib/schema";
import { withUser } from "@/lib/api";
import { scanFolder, scanMailbox } from "@/lib/sources";
import { logActivity } from "@/lib/pipeline/booking-plan";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const [source] = await db
      .select()
      .from(sources)
      .where(and(eq(sources.id, id), eq(sources.userId, user.id)))
      .limit(1);
    if (!source) return NextResponse.json({ error: "Source not found" }, { status: 404 });

    const result =
      source.kind === "folder"
        ? await scanFolder(user.id, source)
        : await scanMailbox(user.id, source);

    await logActivity(
      user.id,
      result.errors.length > 0 ? "warn" : "info",
      "scan",
      `${source.name}: ${result.added} nya dokument`,
      "source",
      source.id,
      { ...result },
    );

    return NextResponse.json(result);
  });
}
