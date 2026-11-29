import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const body = await parseBody(
      request,
      z.object({
        label: z.string().min(1).optional(),
        baseUrl: z.string().nullable().optional(),
        model: z.string().min(1).optional(),
        apiKey: z.string().nullable().optional(),
        embeddingModel: z.string().nullable().optional(),
        enabled: z.boolean().optional(),
        isDefault: z.boolean().optional(),
      }),
    );
    if (body.isDefault) {
      await db
        .update(aiProviders)
        .set({ isDefault: false })
        .where(eq(aiProviders.userId, user.id));
    }
    await db
      .update(aiProviders)
      .set(body)
      .where(and(eq(aiProviders.id, id), eq(aiProviders.userId, user.id)));
    const [updated] = await db.select().from(aiProviders).where(eq(aiProviders.id, id)).limit(1);
    return NextResponse.json({ ...updated, apiKey: undefined, hasKey: Boolean(updated?.apiKey) });
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    await db
      .delete(aiProviders)
      .where(and(eq(aiProviders.id, id), eq(aiProviders.userId, user.id)));
    return NextResponse.json({ ok: true });
  });
}
