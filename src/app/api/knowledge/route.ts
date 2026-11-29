import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { knowledge } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";
import { embedKnowledge } from "@/lib/ai/rag";

export async function GET(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind");
    const rows = await db
      .select()
      .from(knowledge)
      .where(eq(knowledge.userId, user.id))
      .orderBy(desc(knowledge.createdAt))
      .limit(200);
    const filtered = kind && kind !== "all" ? rows.filter((r) => r.kind === kind) : rows;
    return NextResponse.json(
      filtered.map(({ embedding, ...row }) => ({ ...row, hasEmbedding: Boolean(embedding) })),
    );
  });
}

const createSchema = z.object({
  kind: z.enum(["rule", "vendor_rule", "correction", "example", "account_map"]),
  title: z.string().min(1),
  body: z.string().min(1),
  vendorPattern: z.string().optional().nullable(),
  account: z.string().optional().nullable(),
  costCenter: z.string().optional().nullable(),
  docType: z.string().optional().nullable(),
  tags: z.array(z.string()).default([]),
  sourceDocumentId: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = await parseBody(request, createSchema);
    const id = crypto.randomUUID();
    await db.insert(knowledge).values({
      id,
      userId: user.id,
      kind: body.kind,
      title: body.title,
      body: body.body,
      vendorPattern: body.vendorPattern ?? null,
      account: body.account ?? null,
      costCenter: body.costCenter ?? null,
      docType: body.docType ?? null,
      tags: body.tags,
      sourceDocumentId: body.sourceDocumentId ?? null,
    });
    await embedKnowledge(user.id, id);
    const [created] = await db.select().from(knowledge).where(eq(knowledge.id, id)).limit(1);
    return NextResponse.json(created, { status: 201 });
  });
}
