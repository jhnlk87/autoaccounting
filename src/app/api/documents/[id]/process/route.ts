import { NextResponse } from "next/server";
import { withUser } from "@/lib/api";
import { processDocument } from "@/lib/pipeline/process";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const result = await processDocument(user.id, id);
    const status = result.status === "failed" ? 500 : 200;
    return NextResponse.json(result, { status });
  });
}
