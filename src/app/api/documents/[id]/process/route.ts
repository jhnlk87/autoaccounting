import { NextResponse } from "next/server";
import { handleError } from "@/lib/api";
import { processDocument } from "@/lib/pipeline/process";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const result = await processDocument(id);
    const status = result.status === "failed" ? 500 : 200;
    return NextResponse.json(result, { status });
  } catch (error) {
    return handleError(error);
  }
}
