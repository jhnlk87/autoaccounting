import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bookings, documents } from "@/lib/schema";
import { withUser } from "@/lib/api";

export async function GET(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const rows = await db
      .select({
        id: bookings.id,
        documentId: bookings.documentId,
        fileName: documents.fileName,
        vendorName: documents.vendorName,
        status: bookings.status,
        error: bookings.error,
        attempts: bookings.attempts,
        externalId: bookings.externalId,
        createdAt: bookings.createdAt,
      })
      .from(bookings)
      .leftJoin(documents, eq(bookings.documentId, documents.id))
      .where(eq(bookings.userId, user.id))
      .orderBy(desc(bookings.createdAt))
      .limit(100);

    const filtered = status && status !== "all" ? rows.filter((r) => r.status === status) : rows;
    return NextResponse.json(filtered);
  });
}
