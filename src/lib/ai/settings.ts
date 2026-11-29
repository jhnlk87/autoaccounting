import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/schema";
import type { ProviderConfig } from "./providers";

export async function listProviderConfigs(): Promise<ProviderConfig[]> {
  const rows = await db.select().from(aiProviders);
  return rows.map((row) => ({
    id: row.id,
    provider: row.provider as ProviderConfig["provider"],
    label: row.label,
    baseUrl: row.baseUrl,
    model: row.model,
    apiKey: row.apiKey,
    embeddingModel: row.embeddingModel,
  }));
}

export async function getDefaultProvider(): Promise<ProviderConfig | null> {
  const [preferred] = await db
    .select()
    .from(aiProviders)
    .where(and(eq(aiProviders.enabled, true), eq(aiProviders.isDefault, true)))
    .limit(1);
  if (preferred) {
    return {
      id: preferred.id,
      provider: preferred.provider as ProviderConfig["provider"],
      label: preferred.label,
      baseUrl: preferred.baseUrl,
      model: preferred.model,
      apiKey: preferred.apiKey,
      embeddingModel: preferred.embeddingModel,
    };
  }
  const [fallback] = await db
    .select()
    .from(aiProviders)
    .where(eq(aiProviders.enabled, true))
    .limit(1);
  if (!fallback) return null;
  return {
    id: fallback.id,
    provider: fallback.provider as ProviderConfig["provider"],
    label: fallback.label,
    baseUrl: fallback.baseUrl,
    model: fallback.model,
    apiKey: fallback.apiKey,
    embeddingModel: fallback.embeddingModel,
  };
}

/**
 * Picks the provider used for a job: an explicit id, otherwise the default one.
 * Returns null when no provider is configured, which the caller must handle.
 */
export async function resolveProvider(providerId?: string | null): Promise<ProviderConfig | null> {
  if (providerId) {
    const [row] = await db
      .select()
      .from(aiProviders)
      .where(and(eq(aiProviders.id, providerId), eq(aiProviders.enabled, true)))
      .limit(1);
    if (!row) return null;
    return {
      id: row.id,
      provider: row.provider as ProviderConfig["provider"],
      label: row.label,
      baseUrl: row.baseUrl,
      model: row.model,
      apiKey: row.apiKey,
      embeddingModel: row.embeddingModel,
    };
  }
  return getDefaultProvider();
}
