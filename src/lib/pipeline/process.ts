import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { resolveProvider } from "@/lib/ai/settings";
import {
  bookings,
  bookingAttempts,
  connectors,
  documentLines,
  documents,
  vendors,
  type Connector,
} from "@/lib/schema";
import { buildConnector } from "@/lib/connectors/registry";
import { extractDocument } from "./extract";
import { applyLearnedRules, logActivity, rulesFor, type BookingPlan, type BookingPlanLine } from "./booking-plan";
import { toCents, type Extraction } from "./types";

export interface ProcessResult {
  documentId: string;
  status: string;
  message: string;
  extraction?: Extraction;
  bookingId?: string;
}

const AUTO_POST_MIN_CONFIDENCE = 70;

function docTypeToBookingType(docType: string): BookingPlan["type"] {
  switch (docType) {
    case "receipt":
      return "receipt";
    case "reminder":
    case "dunning":
      return "reminder";
    case "credit_card":
    case "statement":
      return "credit_card";
    default:
      return "invoice";
  }
}

function linesFromExtraction(extraction: Extraction, planType: BookingPlan["type"]): BookingPlanLine[] {
  if (planType === "reminder") return [];

  const lines = extraction.lines.map((line, index) => {
    const amountCents = toCents(line.amount);
    const vatCents = toCents(line.vat);
    return {
      description: line.description || `Rad ${index + 1}`,
      amountCents: amountCents - vatCents,
      vatCents,
      vatRate: line.vatRate ?? undefined,
      account: line.account ?? "",
      costCenter: line.costCenter ?? undefined,
      note: line.note ?? undefined,
    };
  });

  if (lines.length > 0) return lines;

  // Fall back to a single line for documents that carry only a total.
  const total = toCents(extraction.total);
  const vat = toCents(extraction.vat);
  return [
    {
      description: extraction.invoiceNumber
        ? `Faktura ${extraction.invoiceNumber}`
        : "Kvitto",
      amountCents: total - vat,
      vatCents: vat,
      account: "",
    },
  ];
}

async function findVendor(
  userId: string,
  extraction: Extraction,
): Promise<{ externalId?: string; name: string }> {
  const name = extraction.vendor?.name?.trim() ?? "";
  if (!name) return { name: "Okänd leverantör" };

  const rows = await db.select().from(vendors).where(eq(vendors.userId, userId));
  const match = rows.find((v) => {
    const candidate = v.name.toLowerCase();
    const target = name.toLowerCase();
    return candidate.includes(target) || target.includes(candidate);
  });
  return { name, externalId: match?.externalId ?? undefined };
}

export async function processDocument(
  userId: string,
  documentId: string,
): Promise<ProcessResult> {
  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.userId, userId)))
    .limit(1);
  if (!doc) {
    return { documentId, status: "failed", message: "Document not found" };
  }

  const provider = await resolveProvider(userId);
  if (!provider) {
    await db
      .update(documents)
      .set({ status: "failed", error: "No AI provider configured", updatedAt: new Date() })
      .where(eq(documents.id, documentId));
    return {
      documentId,
      status: "failed",
      message: "No AI provider configured. Add one under Settings before processing.",
    };
  }

  await db
    .update(documents)
    .set({ status: "extracting", error: null, updatedAt: new Date() })
    .where(eq(documents.id, documentId));

  let extraction: Extraction;
  try {
    const outcome = await extractDocument({
      userId,
      provider,
      filePath: doc.storagePath,
      mimeType: doc.mimeType,
      fileName: doc.fileName,
    });
    extraction = outcome.extraction;
  } catch (error) {
    const message = (error as Error).message;
    await db
      .update(documents)
      .set({ status: "failed", error: message, updatedAt: new Date() })
      .where(eq(documents.id, documentId));
    await logActivity(userId, "error", "extract_failed", message, "document", documentId);
    return { documentId, status: "failed", message };
  }

  await db.delete(documentLines).where(eq(documentLines.documentId, documentId));
  const lines = linesFromExtraction(extraction, docTypeToBookingType(extraction.documentType));
  if (lines.length > 0) {
    await db.insert(documentLines).values(
      lines.map((line, index) => ({
        id: crypto.randomUUID(),
        documentId,
        position: index,
        description: line.description,
        quantity: null,
        amountCents: line.amountCents,
        vatRate: line.vatRate ?? null,
        vatCents: line.vatCents,
        account: line.account || null,
        costCenter: line.costCenter ?? null,
        note: line.note ?? null,
        confidence: extraction.confidence,
      })),
    );
  }

  const vendor = await findVendor(userId, extraction);
  const plan: BookingPlan = {
    type: docTypeToBookingType(extraction.documentType),
    vendorName: vendor.name,
    invoiceNumber: extraction.invoiceNumber ?? undefined,
    date: extraction.invoiceDate ?? new Date().toISOString().slice(0, 10),
    dueDate: extraction.dueDate ?? undefined,
    currency: extraction.currency ?? "SEK",
    totalCents: toCents(extraction.total),
    vatCents: toCents(extraction.vat),
    lines,
    reference: extraction.ocrReference ?? undefined,
  };

  const rules = await rulesFor(userId, vendor.name, extraction.documentType);
  const { plan: finalPlan, applied } = applyLearnedRules(plan, rules);

  await db
    .update(documents)
    .set({
      status: "extracted",
      docType: extraction.documentType,
      vendorName: vendor.name,
      invoiceNumber: extraction.invoiceNumber ?? null,
      invoiceDate: extraction.invoiceDate ?? null,
      dueDate: extraction.dueDate ?? null,
      currency: extraction.currency ?? "SEK",
      totalCents: finalPlan.totalCents,
      vatCents: finalPlan.vatCents,
      confidence: extraction.confidence,
      extraction: {
        raw: extraction,
        appliedRules: applied,
        warnings: extraction.warnings,
      },
      updatedAt: new Date(),
    })
    .where(eq(documents.id, documentId));

  if (extraction.needsHumanReview || extraction.confidence < AUTO_POST_MIN_CONFIDENCE) {
    await db
      .update(documents)
      .set({ status: "needs_review", updatedAt: new Date() })
      .where(eq(documents.id, documentId));
    await logActivity(
      userId,
      "warn",
      "needs_review",
      `${doc.fileName} was read with ${extraction.confidence}% confidence and needs a look`,
      "document",
      documentId,
    );
    return {
      documentId,
      status: "needs_review",
      message: "Read the document and flagged it for review.",
      extraction,
    };
  }

  return postDocument(userId, documentId, finalPlan, extraction);
}

export async function postDocument(
  userId: string,
  documentId: string,
  plan: BookingPlan,
  extraction?: Extraction,
): Promise<ProcessResult> {
  const target = await pickConnector(userId);
  if (!target) {
    await db
      .update(documents)
      .set({ status: "needs_review", error: "No accounting connector enabled", updatedAt: new Date() })
      .where(eq(documents.id, documentId));
    return {
      documentId,
      status: "needs_review",
      message: "No accounting connector is enabled. Connect Fortnox, Speedledger, Bookio or Visma first.",
      extraction,
    };
  }

  const bookingId = crypto.randomUUID();
  await db.insert(bookings).values({
    id: bookingId,
    userId,
    documentId,
    connectorId: target.id,
    status: "pending",
    amountCents: plan.totalCents,
    requestPayload: plan as unknown as Record<string, unknown>,
  });

  const connector = buildConnector(target);
  try {
    const result = await connector.createBooking({
      type: plan.type,
      vendor: { name: plan.vendorName },
      invoiceNumber: plan.invoiceNumber,
      date: plan.date,
      dueDate: plan.dueDate,
      currency: plan.currency,
      totalCents: plan.totalCents,
      vatCents: plan.vatCents,
      lines: plan.lines.map((l) => ({
        description: l.description,
        amountCents: l.amountCents,
        vatCents: l.vatCents,
        vatRate: l.vatRate,
        account: l.account,
        costCenter: l.costCenter,
      })),
      reference: plan.reference,
      metadata: plan.metadata,
    });

    await db
      .update(bookings)
      .set({
        status: "posted",
        externalId: result.externalId,
        externalUrl: result.externalUrl ?? null,
        responsePayload: (result.raw ?? null) as Record<string, unknown> | null,
        attempts: 1,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, bookingId));
    await db.insert(bookingAttempts).values({
      id: crypto.randomUUID(),
      bookingId,
      attempt: 1,
      ok: true,
      message: `Posted as ${result.externalId}`,
    });
    await db
      .update(documents)
      .set({ status: "posted", error: null, updatedAt: new Date() })
      .where(eq(documents.id, documentId));
    await logActivity(
      userId,
      "success",
      "booked",
      `${plan.vendorName} ${plan.invoiceNumber ?? ""} posted to ${target.name}`,
      "document",
      documentId,
      { bookingId },
    );
    return {
      documentId,
      status: "posted",
      message: `Posted to ${target.name}.`,
      bookingId,
      extraction,
    };
  } catch (error) {
    const message = (error as Error).message;
    await db
      .update(bookings)
      .set({
        status: "failed",
        error: message,
        attempts: 1,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, bookingId));
    await db.insert(bookingAttempts).values({
      id: crypto.randomUUID(),
      bookingId,
      attempt: 1,
      ok: false,
      message,
    });
    await db
      .update(documents)
      .set({ status: "failed", error: message, updatedAt: new Date() })
      .where(eq(documents.id, documentId));
    await logActivity(userId, "error", "booking_failed", message, "document", documentId, {
      bookingId,
    });
    return { documentId, status: "failed", message, bookingId, extraction };
  }
}

/** The connector that receives new bookings. */
async function pickConnector(userId: string): Promise<Connector | null> {
  const rows = await db
    .select()
    .from(connectors)
    .where(and(eq(connectors.userId, userId), eq(connectors.enabled, true)));
  if (rows.length === 0) return null;
  const withStatus = rows.find((r) => r.status === "ok");
  return withStatus ?? rows[0];
}
