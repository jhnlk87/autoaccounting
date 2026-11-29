import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sources } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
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
    await db
      .update(sources)
      .set(body)
      .where(and(eq(sources.id, id), eq(sources.userId, user.id)));
    const [updated] = await db.select().from(sources).where(eq(sources.id, id)).limit(1);
    return NextResponse.json(updated);
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    await db.delete(sources).where(and(eq(sources.id, id), eq(sources.userId, user.id)));
    return NextResponse.json({ ok: true });
  });
}
