import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { connectors } from "@/lib/schema";
import { parseBody, withUser } from "@/lib/api";
import { providerLabels } from "@/lib/connectors/registry";

export async function GET() {
  return withUser(async (user) => {
    const rows = await db
      .select()
      .from(connectors)
      .where(eq(connectors.userId, user.id))
      .orderBy(connectors.createdAt);
    return NextResponse.json(
      rows.map((row) => ({
        ...row,
        providerLabel: providerLabels[row.provider] ?? row.provider,
        hasCredentials: Boolean(
          (row.config as Record<string, unknown>)?.apiKey ||
            (row.config as Record<string, unknown>)?.accessToken ||
            (row.config as Record<string, unknown>)?.baseUrl,
        ),
      })),
    );
  });
}

const createSchema = z.object({
  name: z.string().min(1),
  provider: z.enum(["fortnox", "speedledger", "bookio", "visma", "mcp"]),
  baseUrl: z.string().optional().nullable(),
  config: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = await parseBody(request, createSchema);
    const id = crypto.randomUUID();
    await db.insert(connectors).values({
      id,
      userId: user.id,
      name: body.name,
      provider: body.provider,
      baseUrl: body.baseUrl ?? null,
      config: body.config,
      enabled: true,
      status: "unknown",
      statusMessage: "Inte kontrollerad ännu",
    });
    return NextResponse.json({ id }, { status: 201 });
  });
}
