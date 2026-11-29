import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { bookingAttempts } from "@/lib/schema";
import { handleError } from "@/lib/api";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const rows = await db
      .select()
      .from(bookingAttempts)
      .where(eq(bookingAttempts.bookingId, id))
      .orderBy(bookingAttempts.createdAt);
    return NextResponse.json(rows);
  } catch (error) {
    return handleError(error);
  }
}
