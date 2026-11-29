import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/schema";
import { handleError, parseBody } from "@/lib/api";

export async function GET() {
  try {
    const rows = await db.select().from(aiProviders).orderBy(aiProviders.createdAt);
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
  } catch (error) {
    return handleError(error);
  }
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
  try {
    const body = await parseBody(request, createSchema);
    const id = crypto.randomUUID();
    const existing = await db.select({ id: aiProviders.id }).from(aiProviders);
    const isDefault = body.isDefault ?? existing.length === 0;
    if (isDefault) {
      await db.update(aiProviders).set({ isDefault: false });
    }
    await db.insert(aiProviders).values({
      id,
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
  } catch (error) {
    return handleError(error);
  }
}
