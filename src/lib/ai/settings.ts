import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/schema";
import type { ProviderConfig } from "./providers";

export async function listProviderConfigs(userId: string): Promise<ProviderConfig[]> {
  const rows = await db
    .select()
    .from(aiProviders)
    .where(eq(aiProviders.userId, userId));
  return rows.map(toConfig);
}

export async function getDefaultProvider(userId: string): Promise<ProviderConfig | null> {
  const [preferred] = await db
    .select()
    .from(aiProviders)
    .where(
      and(
        eq(aiProviders.userId, userId),
        eq(aiProviders.enabled, true),
        eq(aiProviders.isDefault, true),
      ),
    )
    .limit(1);
  if (preferred) return toConfig(preferred);

  const [fallback] = await db
    .select()
    .from(aiProviders)
    .where(and(eq(aiProviders.userId, userId), eq(aiProviders.enabled, true)))
    .limit(1);
  return fallback ? toConfig(fallback) : null;
}

/**
 * Picks the provider used for a job: an explicit id, otherwise the default one.
 * Returns null when no provider is configured, which the caller must handle.
 */
export async function resolveProvider(
  userId: string,
  providerId?: string | null,
): Promise<ProviderConfig | null> {
  if (providerId) {
    const [row] = await db
      .select()
      .from(aiProviders)
      .where(
        and(
          eq(aiProviders.userId, userId),
          eq(aiProviders.id, providerId),
          eq(aiProviders.enabled, true),
        ),
      )
      .limit(1);
    return row ? toConfig(row) : null;
  }
  return getDefaultProvider(userId);
}

function toConfig(row: typeof aiProviders.$inferSelect): ProviderConfig {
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
