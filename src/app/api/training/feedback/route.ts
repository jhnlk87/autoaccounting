import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { documents, knowledge } from "@/lib/schema";
import { handleError, parseBody } from "@/lib/api";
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
  try {
    const body = await parseBody(request, schema);
    const [doc] = await db.select().from(documents).where(eq(documents.id, body.documentId)).limit(1);

    const title = body.vendorPattern
      ? `${body.vendorPattern}: ${body.feedback.slice(0, 80)}`
      : `${doc?.fileName ?? "Document"}: ${body.feedback.slice(0, 80)}`;

    const id = crypto.randomUUID();
    await db.insert(knowledge).values({
      id,
      kind: body.kind,
      title,
      body: body.feedback,
      vendorPattern: body.vendorPattern ?? doc?.vendorName ?? null,
      account: body.account ?? null,
      costCenter: body.costCenter ?? null,
      docType: body.docType ?? doc?.docType ?? null,
      tags: [body.kind],
      sourceDocumentId: body.documentId,
    });
    await embedKnowledge(id);

    await logActivity(
      "success",
      "knowledge_saved",
      `Learned from ${doc?.fileName ?? body.documentId}`,
      "knowledge",
      id,
    );

    const [created] = await db.select().from(knowledge).where(eq(knowledge.id, id)).limit(1);
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
