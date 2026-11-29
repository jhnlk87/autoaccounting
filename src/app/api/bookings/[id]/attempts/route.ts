import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bookingAttempts, bookings } from "@/lib/schema";
import { withUser } from "@/lib/api";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const [booking] = await db
      .select({ id: bookings.id })
      .from(bookings)
      .where(and(eq(bookings.id, id), eq(bookings.userId, user.id)))
      .limit(1);
    if (!booking) return NextResponse.json({ error: "Bokföringen hittades inte" }, { status: 404 });

    const rows = await db
      .select()
      .from(bookingAttempts)
      .where(eq(bookingAttempts.bookingId, id))
      .orderBy(bookingAttempts.createdAt);
    return NextResponse.json(rows);
  });
}
