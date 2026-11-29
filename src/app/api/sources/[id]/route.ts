import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sources } from "@/lib/schema";
import { handleError, parseBody } from "@/lib/api";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await parseBody(
      request,
      z.object({
        name: z.string().min(1).optional(),
        description: z.string().nullable().optional(),
        enabled: z.boolean().optional(),
        config: z.record(z.string(), z.unknown()).optional(),
      }),
    );
    await db.update(sources).set(body).where(eq(sources.id, id));
    const [updated] = await db.select().from(sources).where(eq(sources.id, id)).limit(1);
    return NextResponse.json(updated);
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    await db.delete(sources).where(eq(sources.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
