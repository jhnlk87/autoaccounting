import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";

export async function GET() {
  return withUser(async (user) => {
    const rows = await db
      .select()
      .from(aiProviders)
      .where(eq(aiProviders.userId, user.id))
      .orderBy(aiProviders.createdAt);
    return NextResponse.json(
      rows.map((row) => ({
        id: row.id,
        provider: row.provider,
        label: row.label,
        baseUrl: row.baseUrl,
        model: row.model,
        embeddingModel: row.embeddingModel,
        enabled: row.enabled,
        isDefault: row.isDefault,
        hasKey: Boolean(row.apiKey),
      })),
    );
  });
}

const createSchema = z.object({
  provider: z.enum(["openai", "anthropic", "openrouter", "ollama", "custom"]),
  label: z.string().min(1),
  baseUrl: z.string().optional().nullable(),
  model: z.string().min(1),
  apiKey: z.string().optional().nullable(),
  embeddingModel: z.string().optional().nullable(),
  isDefault: z.boolean().optional(),
});

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = await parseBody(request, createSchema);
    const id = crypto.randomUUID();
    const existing = await db
      .select({ id: aiProviders.id })
      .from(aiProviders)
      .where(eq(aiProviders.userId, user.id));
    const isDefault = body.isDefault ?? existing.length === 0;
    if (isDefault) {
      await db
        .update(aiProviders)
        .set({ isDefault: false })
        .where(eq(aiProviders.userId, user.id));
    }
    await db.insert(aiProviders).values({
      id,
      userId: user.id,
      provider: body.provider,
      label: body.label,
      baseUrl: body.baseUrl ?? null,
      model: body.model,
      apiKey: body.apiKey ?? null,
      embeddingModel: body.embeddingModel ?? null,
      enabled: true,
      isDefault,
    });
    return NextResponse.json({ id }, { status: 201 });
  });
}
