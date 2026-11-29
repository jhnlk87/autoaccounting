import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { connectors } from "@/lib/schema";
import { handleError } from "@/lib/api";
import { buildConnector } from "@/lib/connectors/registry";

/** Checks the credentials against the accounting system and stores the result. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const [row] = await db.select().from(connectors).where(eq(connectors.id, id)).limit(1);
    if (!row) return NextResponse.json({ error: "Connector not found" }, { status: 404 });

    let status = { ok: false, message: "Could not reach the accounting system" };
    try {
      status = await buildConnector(row).status();
    } catch (error) {
      status = { ok: false, message: (error as Error).message };
    }

    await db
      .update(connectors)
      .set({
        status: status.ok ? "ok" : "error",
        statusMessage: status.message,
        lastCheckedAt: new Date(),
      })
      .where(eq(connectors.id, id));

    return NextResponse.json(status);
  } catch (error) {
    return handleError(error);
  }
}
