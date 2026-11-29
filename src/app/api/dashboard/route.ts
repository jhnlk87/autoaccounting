import { desc, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { activityLog, aiProviders, bookings, connectors, documents, sources } from "@/lib/schema";
import { handleError } from "@/lib/api";

export async function GET() {
  try {
    const [counts] = await db
      .select({
        total: sql<number>`count(*)::int`,
        posted: sql<number>`count(*) filter (where status = 'posted')::int`,
        needsReview: sql<number>`count(*) filter (where status = 'needs_review')::int`,
        failed: sql<number>`count(*) filter (where status = 'failed')::int`,
        newDocs: sql<number>`count(*) filter (where status = 'new')::int`,
      })
      .from(documents);

    const [bookingCounts] = await db
      .select({
        total: sql<number>`count(*)::int`,
        posted: sql<number>`count(*) filter (where status = 'posted')::int`,
        failed: sql<number>`count(*) filter (where status = 'failed')::int`,
        pending: sql<number>`count(*) filter (where status = 'pending')::int`,
      })
      .from(bookings);

    const recentDocuments = await db
      .select({
        id: documents.id,
        fileName: documents.fileName,
        vendorName: documents.vendorName,
        totalCents: documents.totalCents,
        currency: documents.currency,
        status: documents.status,
        docType: documents.docType,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .orderBy(desc(documents.createdAt))
      .limit(8);

    const failedBookings = await db
      .select({
        id: bookings.id,
        documentId: bookings.documentId,
        fileName: documents.fileName,
        vendorName: documents.vendorName,
        error: bookings.error,
        attempts: bookings.attempts,
        createdAt: bookings.createdAt,
      })
      .from(bookings)
      .leftJoin(documents, sql`${bookings.documentId} = ${documents.id}`)
      .where(sql`${bookings.status} = 'failed'`)
      .orderBy(desc(bookings.createdAt))
      .limit(10);

    const reviewQueue = await db
      .select({
        id: documents.id,
        fileName: documents.fileName,
        vendorName: documents.vendorName,
        totalCents: documents.totalCents,
        currency: documents.currency,
        status: documents.status,
        confidence: documents.confidence,
        docType: documents.docType,
      })
      .from(documents)
      .where(sql`${documents.status} in ('needs_review', 'failed')`)
      .orderBy(desc(documents.updatedAt))
      .limit(10);

    const activity = await db
      .select()
      .from(activityLog)
      .orderBy(desc(activityLog.createdAt))
      .limit(15);

    const sourceRows = await db.select().from(sources);
    const connectorRows = await db.select().from(connectors);
    const providerRows = await db.select().from(aiProviders);

    const volume = await db
      .select({
        day: sql<string>`to_char(${documents.createdAt}, 'YYYY-MM-DD')`,
        amount: sql<number>`coalesce(sum(${documents.totalCents}), 0)::bigint`,
        count: sql<number>`count(*)::int`,
      })
      .from(documents)
      .where(sql`${documents.createdAt} > now() - interval '30 days'`)
      .groupBy(sql`to_char(${documents.createdAt}, 'YYYY-MM-DD')`)
      .orderBy(sql`to_char(${documents.createdAt}, 'YYYY-MM-DD')`);

    return NextResponse.json({
      documents: counts,
      bookings: bookingCounts,
      recentDocuments,
      failedBookings,
      reviewQueue,
      activity,
      sources: sourceRows.map((s) => ({
        id: s.id,
        name: s.name,
        kind: s.kind,
        enabled: s.enabled,
        lastScanAt: s.lastScanAt,
      })),
      connectors: connectorRows.map((c) => ({
        id: c.id,
        name: c.name,
        provider: c.provider,
        status: c.status,
        statusMessage: c.statusMessage,
        enabled: c.enabled,
      })),
      providers: providerRows.map((p) => ({
        id: p.id,
        label: p.label,
        provider: p.provider,
        model: p.model,
        enabled: p.enabled,
        isDefault: p.isDefault,
      })),
      volume,
    });
  } catch (error) {
    return handleError(error);
  }
}
