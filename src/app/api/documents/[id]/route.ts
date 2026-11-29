import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { bookings, documentLines, documents } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const [doc] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.userId, user.id)))
      .limit(1);
    if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });
    const lines = await db.select().from(documentLines).where(eq(documentLines.documentId, id));
    const docBookings = await db
      .select()
      .from(bookings)
      .where(eq(bookings.documentId, id))
      .orderBy(bookings.createdAt);
    return NextResponse.json({ ...doc, lines, bookings: docBookings });
  });
}

const patchSchema = z.object({
  status: z.enum(["new", "extracting", "extracted", "posted", "failed", "needs_review"]).optional(),
  error: z.string().nullable().optional(),
  docType: z.string().nullable().optional(),
  vendorName: z.string().nullable().optional(),
  invoiceNumber: z.string().nullable().optional(),
  invoiceDate: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  currency: z.string().nullable().optional(),
  totalCents: z.number().int().optional(),
  vatCents: z.number().int().optional(),
  lines: z
    .array(
      z.object({
        id: z.string().optional(),
        description: z.string(),
        amountCents: z.number().int(),
        vatCents: z.number().int().default(0),
        vatRate: z.number().nullable().optional(),
        account: z.string().nullable().optional(),
        costCenter: z.string().nullable().optional(),
        note: z.string().nullable().optional(),
      }),
    )
    .optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const body = await parseBody(request, patchSchema);

    const [existing] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.userId, user.id)))
      .limit(1);
    if (!existing) return NextResponse.json({ error: "Document not found" }, { status: 404 });

    const { lines, ...documentFields } = body;
    const update: Record<string, unknown> = { ...documentFields, updatedAt: new Date() };

    if (lines) {
      await db.delete(documentLines).where(eq(documentLines.documentId, id));
      if (lines.length > 0) {
        await db.insert(documentLines).values(
          lines.map((line, index) => ({
            id: line.id ?? crypto.randomUUID(),
            documentId: id,
            position: index,
            description: line.description,
            quantity: null,
            amountCents: line.amountCents,
            vatCents: line.vatCents,
            vatRate: line.vatRate ?? null,
            account: line.account ?? null,
            costCenter: line.costCenter ?? null,
            note: line.note ?? null,
            confidence: 100,
          })),
        );
      }
    }

    await db.update(documents).set(update).where(eq(documents.id, id));
    const [updated] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
    return NextResponse.json(updated);
  });
}
