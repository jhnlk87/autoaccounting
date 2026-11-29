import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { documentLines, documents } from "@/lib/schema";
import { withUser } from "@/lib/api";
import { postDocument } from "@/lib/pipeline/process";
import { logActivity } from "@/lib/pipeline/booking-plan";

/**
 * Posts a document that a human has reviewed or corrected. The booking is built
 * from the stored lines, so the edits made in the UI are what gets sent.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const [doc] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.userId, user.id)))
      .limit(1);
    if (!doc) return NextResponse.json({ error: "Document not found" }, { status: 404 });

    const lines = await db.select().from(documentLines).where(eq(documentLines.documentId, id));

    const result = await postDocument(
      user.id,
      id,
      {
        type:
          doc.docType === "receipt"
            ? "receipt"
            : doc.docType === "credit_card" || doc.docType === "statement"
              ? "credit_card"
              : doc.docType === "reminder" || doc.docType === "dunning"
                ? "reminder"
                : "invoice",
        vendorName: doc.vendorName ?? "Okänd leverantör",
        invoiceNumber: doc.invoiceNumber ?? undefined,
        date: doc.invoiceDate ?? new Date().toISOString().slice(0, 10),
        dueDate: doc.dueDate ?? undefined,
        currency: doc.currency ?? "SEK",
        totalCents: doc.totalCents,
        vatCents: doc.vatCents,
        lines: lines.map((line) => ({
          description: line.description,
          amountCents: line.amountCents,
          vatCents: line.vatCents,
          vatRate: line.vatRate ?? undefined,
          account: line.account ?? "",
          costCenter: line.costCenter ?? undefined,
          note: line.note ?? undefined,
        })),
      },
      undefined,
    );

    if (result.status === "posted") {
      await logActivity(
        user.id,
        "success",
        "booked_by_hand",
        `${doc.fileName} bokförd efter granskning`,
        "document",
        id,
      );
    }
    return NextResponse.json(result, { status: result.status === "failed" ? 500 : 200 });
  });
}
