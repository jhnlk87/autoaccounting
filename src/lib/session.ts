import { headers } from "next/headers";
import { auth } from "./auth";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

/**
 * Reads the signed-in user from the request cookie. Returns null when there
 * is no valid session.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    image: session.user.image ?? null,
  };
}

export class UnauthorizedError extends Error {
  constructor(message = "Du måste vara inloggad för att göra det här.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * Returns the current user or throws. Used by API routes and server actions
 * that must never run for a signed-out visitor.
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}
