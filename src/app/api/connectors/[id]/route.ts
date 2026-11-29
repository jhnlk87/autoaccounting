import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { connectors } from "@/lib/schema";
import { handleError, parseBody } from "@/lib/api";
import { buildConnector } from "@/lib/connectors/registry";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await parseBody(
      request,
      z.object({
        name: z.string().min(1).optional(),
        enabled: z.boolean().optional(),
        baseUrl: z.string().nullable().optional(),
        config: z.record(z.string(), z.unknown()).optional(),
      }),
    );
    await db.update(connectors).set(body).where(eq(connectors.id, id));
    const [updated] = await db.select().from(connectors).where(eq(connectors.id, id)).limit(1);
    return NextResponse.json(updated);
  } catch (error) {
    return handleError(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    await db.delete(connectors).where(eq(connectors.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
