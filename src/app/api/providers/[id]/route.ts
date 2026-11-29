import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/schema";
import { handleError, parseBody } from "@/lib/api";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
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
      await db.update(aiProviders).set({ isDefault: false });
    }
    await db.update(aiProviders).set(body).where(eq(aiProviders.id, id));
    const [updated] = await db.select().from(aiProviders).where(eq(aiProviders.id, id)).limit(1);
    return NextResponse.json({ ...updated, apiKey: undefined, hasKey: Boolean(updated?.apiKey) });
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise< { id: string }> }) {
  try {
    const { id } = await context.params;
    await db.delete(aiProviders).where(eq(aiProviders.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
