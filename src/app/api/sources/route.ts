import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { sources } from "@/lib/schema";
import { handleError, parseBody } from "@/lib/api";

export async function GET() {
  try {
    return NextResponse.json(await db.select().from(sources).orderBy(sources.createdAt));
  } catch (error) {
    return handleError(error);
  }
}

const createSchema = z.object({
  name: z.string().min(1),
  kind: z.enum(["folder", "email", "upload", "manual"]),
  description: z.string().optional().nullable(),
  config: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(request: Request) {
  try {
    const body = await parseBody(request, createSchema);
    const id = crypto.randomUUID();
    await db.insert(sources).values({
      id,
      name: body.name,
      kind: body.kind,
      description: body.description ?? null,
      config: body.config,
      enabled: true,
    });
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
