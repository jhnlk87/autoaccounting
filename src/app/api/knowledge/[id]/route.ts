import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { knowledge } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const body = await parseBody(
      request,
      z.object({
        title: z.string().min(1).optional(),
        body: z.string().min(1).optional(),
        kind: z.enum(["rule", "vendor_rule", "correction", "example", "account_map"]).optional(),
        vendorPattern: z.string().nullable().optional(),
        account: z.string().nullable().optional(),
        costCenter: z.string().nullable().optional(),
        docType: z.string().nullable().optional(),
        tags: z.array(z.string()).optional(),
      }),
    );
    await db
      .update(knowledge)
      .set(body)
      .where(and(eq(knowledge.id, id), eq(knowledge.userId, user.id)));
    const [updated] = await db.select().from(knowledge).where(eq(knowledge.id, id)).limit(1);
    return NextResponse.json(updated);
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    await db.delete(knowledge).where(and(eq(knowledge.id, id), eq(knowledge.userId, user.id)));
    return NextResponse.json({ ok: true });
  });
}
