import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bookings, bookingAttempts, connectors, documentLines, documents } from "@/lib/schema";
import { withUser } from "@/lib/api";
import { buildConnector } from "@/lib/connectors/registry";
import { logActivity } from "@/lib/pipeline/booking-plan";

/** Sends a failed booking again, keeping the attempt history. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const [booking] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.userId, user.id)))
      .limit(1);
    if (!booking) return NextResponse.json({ error: "Bokföringen hittades inte" }, { status: 404 });

    const [doc] = await db.select().from(documents).where(eq(documents.id, booking.documentId)).limit(1);
    const lines = await db
      .select()
      .from(documentLines)
      .where(eq(documentLines.documentId, booking.documentId));
    const [connectorRow] = await db
      .select()
      .from(connectors)
      .where(and(eq(connectors.id, booking.connectorId ?? ""), eq(connectors.userId, user.id)))
      .limit(1);

    if (!connectorRow) {
      return NextResponse.json({ error: "Bokföringskopplingen saknas" }, { status: 400 });
    }

    const attempt = booking.attempts + 1;
    const origin = new URL(request.url).origin;
    const connector = buildConnector(connectorRow, origin);

    try {
      const result = await connector.createBooking({
        type:
          doc?.docType === "receipt"
            ? "receipt"
            : doc?.docType === "credit_card" || doc?.docType === "statement"
              ? "credit_card"
              : doc?.docType === "reminder" || doc?.docType === "dunning"
                ? "reminder"
                : "invoice",
        vendor: { name: doc?.vendorName ?? "Okänd leverantör" },
        invoiceNumber: doc?.invoiceNumber ?? undefined,
        date: doc?.invoiceDate ?? new Date().toISOString().slice(0, 10),
        dueDate: doc?.dueDate ?? undefined,
        currency: doc?.currency ?? "SEK",
        totalCents: doc?.totalCents ?? 0,
        vatCents: doc?.vatCents ?? 0,
        lines: lines.map((line) => ({
          description: line.description,
          amountCents: line.amountCents,
          vatCents: line.vatCents,
          vatRate: line.vatRate ?? undefined,
          account: line.account ?? "",
          costCenter: line.costCenter ?? undefined,
        })),
      });

      await db
        .update(bookings)
        .set({
          status: "posted",
          externalId: result.externalId,
          externalUrl: result.externalUrl ?? null,
          responsePayload: (result.raw ?? null) as Record<string, unknown> | null,
          error: null,
          attempts: attempt,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, id));
      await db.insert(bookingAttempts).values({
        id: crypto.randomUUID(),
        bookingId: id,
        attempt,
        ok: true,
        message: `Bokförd som ${result.externalId}`,
      });
      await db
        .update(documents)
        .set({ status: "posted", error: null, updatedAt: new Date() })
        .where(eq(documents.id, booking.documentId));
      await logActivity(
        user.id,
        "success",
        "retry_booked",
        `${doc?.fileName ?? id} bokförd`,
        "document",
        booking.documentId,
      );

      return NextResponse.json({ message: `Bokförd som ${result.externalId}` });
    } catch (error) {
      const message = (error as Error).message;
      await db
        .update(bookings)
        .set({ status: "failed", error: message, attempts: attempt, updatedAt: new Date() })
        .where(eq(bookings.id, id));
      await db.insert(bookingAttempts).values({
        id: crypto.randomUUID(),
        bookingId: id,
        attempt,
        ok: false,
        message,
      });
      return NextResponse.json({ error: message }, { status: 502 });
    }
  });
}
