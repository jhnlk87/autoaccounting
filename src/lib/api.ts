import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError, type CurrentUser } from "./session";

export function ok<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function fail(message: string, status = 400, details?: unknown): NextResponse {
  return NextResponse.json({ error: message, details: details ?? null }, { status });
}

export function fromZod(error: z.ZodError): NextResponse {
  const first = error.issues[0];
  return fail(first ? `${first.path.join(".")}: ${first.message}` : "Invalid input", 422, error.issues);
}

/** Wraps a route handler so unexpected errors become a friendly message. */
export async function route<T>(
  handler: () => Promise<T>,
  fallbackMessage = "Something went wrong",
): Promise<NextResponse> {
  try {
    return ok(await handler());
  } catch (error) {
    const message = error instanceof Error ? error.message : fallbackMessage;
    return fail(message, 500);
  }
}

export async function parseBody<T extends z.ZodTypeAny>(
  request: Request,
  schema: T,
): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ApiError("The request body is not valid JSON", 400);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ApiError(parsed.error.issues[0]?.message ?? "Invalid input", 422);
  return parsed.data;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function handleError(error: unknown): NextResponse {
  if (error instanceof UnauthorizedError) return fail(error.message, 401);
  if (error instanceof ApiError) return fail(error.message, error.status);
  const message = error instanceof Error ? error.message : "Something went wrong";
  return fail(message, 500);
}

/**
 * Runs a route handler for the signed-in user only. Signed-out callers get a
 * 401 with a message they can act on.
 */
export async function withUser(
  handler: (user: CurrentUser) => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    const user = await requireUser();
    return await handler(user);
  } catch (error) {
    return handleError(error);
  }
}

