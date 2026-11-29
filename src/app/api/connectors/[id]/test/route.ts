import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { connectors } from "@/lib/schema";
import { withUser } from "@/lib/api";
import { buildConnector } from "@/lib/connectors/registry";

/** Checks the credentials against the accounting system and stores the result. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const [row] = await db
      .select()
      .from(connectors)
      .where(and(eq(connectors.id, id), eq(connectors.userId, user.id)))
      .limit(1);
    if (!row) return NextResponse.json({ error: "Connector not found" }, { status: 404 });

    const origin = new URL(request.url).origin;
    let status: { ok: boolean; message: string; authUrl?: string } = {
      ok: false,
      message: "Kunde inte nå bokföringssystemet",
    };
    try {
      status = await buildConnector(row, origin).status();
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
  });
}
