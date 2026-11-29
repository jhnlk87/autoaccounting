import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { knowledge, type Knowledge } from "@/lib/schema";
import { embed } from "./providers";
import { resolveProvider } from "./settings";

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9åäöüéèüåäöØ-ÿ\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

export function lexicalScore(query: string, text: string): number {
  const q = new Set(tokenize(query));
  if (q.size === 0) return 0;
  const t = tokenize(text);
  if (t.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const token of t) counts.set(token, (counts.get(token) ?? 0) + 1);
  let hits = 0;
  for (const token of q) if (counts.has(token)) hits += 1;
  return hits / q.size;
}

export function cosine(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export interface RetrievalQuery {
  userId: string;
  text: string;
  vendor?: string | null;
  docType?: string | null;
  limit?: number;
}

/**
 * Mixed retrieval: semantic similarity when the provider can embed, lexical
 * scoring otherwise. Rules about the same vendor always outrank generic ones.
 */
export async function retrieve(query: RetrievalQuery): Promise<Knowledge[]> {
  const rows = await db
    .select()
    .from(knowledge)
    .where(eq(knowledge.userId, query.userId));
  if (rows.length === 0) return [];

  const limit = query.limit ?? 8;
  let semantic: number[] | null = null;
  const provider = await resolveProvider(query.userId);
  if (provider) {
    try {
      const vectors = await embed(provider, [query.text]);
      semantic = vectors?.[0] ?? null;
    } catch {
      semantic = null;
    }
  }

  const scored = rows.map((row) => {
    let score = lexicalScore(query.text, `${row.title} ${row.body} ${row.tags.join(" ")}`);
    if (semantic && row.embedding) {
      score = Math.max(score, cosine(semantic, row.embedding));
    }
    if (query.vendor && row.vendorPattern) {
      const v = query.vendor.toLowerCase();
      const pattern = row.vendorPattern.toLowerCase();
      if (v.includes(pattern) || pattern.includes(v)) score += 0.5;
    }
    if (query.docType && row.docType === query.docType) score += 0.15;
    if (row.kind === "rule" || row.kind === "vendor_rule") score += 0.05;
    return { row, score };
  });

  return scored
    .filter((s) => s.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.row);
}

/** Attaches an embedding to a knowledge row so later retrievals can use it. */
export async function embedKnowledge(userId: string, id: string): Promise<void> {
  const [row] = await db
    .select()
    .from(knowledge)
    .where(and(eq(knowledge.id, id), eq(knowledge.userId, userId)))
    .limit(1);
  if (!row) return;
  const provider = await resolveProvider(userId);
  if (!provider) return;
  try {
    const vectors = await embed(provider, [`${row.title}\n${row.body}`]);
    const vector = vectors?.[0];
    if (!vector) return;
    await db.update(knowledge).set({ embedding: vector }).where(eq(knowledge.id, id));
  } catch {
    /* embeddings are best-effort */
  }
}

export async function recordHit(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db
    .update(knowledge)
    .set({ hits: sql`${knowledge.hits} + 1` })
    .where(and(eq(knowledge.userId, userId), sql`${knowledge.id} = ANY(${ids})`));
}

export async function recentKnowledge(userId: string, limit = 50): Promise<Knowledge[]> {
  return db
    .select()
    .from(knowledge)
    .where(eq(knowledge.userId, userId))
    .orderBy(desc(knowledge.createdAt))
    .limit(limit);
}
