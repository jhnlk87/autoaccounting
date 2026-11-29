import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { documents, knowledge } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";
import { embedKnowledge } from "@/lib/ai/rag";
import { logActivity } from "@/lib/pipeline/booking-plan";

const schema = z.object({
  documentId: z.string().min(1),
  /** What the agent got wrong, in the words of the reviewer. */
  feedback: z.string().min(3),
  /** Optional account the reviewer says should have been used. */
  account: z.string().optional().nullable(),
  costCenter: z.string().optional().nullable(),
  vendorPattern: z.string().optional().nullable(),
  docType: z.string().optional().nullable(),
  kind: z.enum(["rule", "vendor_rule", "correction", "example", "account_map"]).default("correction"),
});

/**
 * Saves a human correction as a piece of knowledge. The next extraction runs
 * retrieve these rules and feeds them to the model.
 */
export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = await parseBody(request, schema);
    const [doc] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, body.documentId), eq(documents.userId, user.id)))
      .limit(1);
    if (!doc) {
      return NextResponse.json({ error: "Dokumentet hittades inte" }, { status: 404 });
    }

    const title = body.vendorPattern
      ? `${body.vendorPattern}: ${body.feedback.slice(0, 80)}`
      : `${doc.fileName}: ${body.feedback.slice(0, 80)}`;

    const id = crypto.randomUUID();
    await db.insert(knowledge).values({
      id,
      userId: user.id,
      kind: body.kind,
      title,
      body: body.feedback,
      vendorPattern: body.vendorPattern ?? doc.vendorName ?? null,
      account: body.account ?? null,
      costCenter: body.costCenter ?? null,
      docType: body.docType ?? doc.docType ?? null,
      tags: [body.kind],
      sourceDocumentId: body.documentId,
    });
    await embedKnowledge(user.id, id);

    await logActivity(
      user.id,
      "success",
      "knowledge_saved",
      `Lärde sig från ${doc.fileName}`,
      "knowledge",
      id,
    );

    const [created] = await db.select().from(knowledge).where(eq(knowledge.id, id)).limit(1);
    return NextResponse.json(created, { status: 201 });
  });
}
