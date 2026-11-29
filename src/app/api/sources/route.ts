import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sources } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";

export async function GET() {
  return withUser(async (user) => {
    const rows = await db
      .select()
      .from(sources)
      .where(eq(sources.userId, user.id))
      .orderBy(sources.createdAt);
    return NextResponse.json(rows);
  });
}

const createSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(["folder", "email", "upload", "manual"]),
  description: z.string().optional().nullable(),
  config: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = await parseBody(request, createSchema);
    const id = crypto.randomUUID();
    await db.insert(sources).values({
      id,
      userId: user.id,
      name: body.name,
      kind: body.kind,
      description: body.description ?? null,
      config: body.config,
      enabled: true,
    });
    return NextResponse.json({ id }, { status: 201 });
  });
}
