import { auth } from "@modelcontextprotocol/sdk/client/auth.js";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { DbMcpOAuthProvider, type StoredMcpConfig } from "@/lib/connectors/mcp-oauth";
import { connectors } from "@/lib/schema";
import { getCurrentUser } from "@/lib/session";

/**
 * OAuth redirect target for MCP servers. The user returns here from the
 * authorisation page, so the connector must belong to the signed-in account.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error");

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.redirect(
      `${url.origin}/auth/sign-in?redirectTo=${encodeURIComponent(url.pathname + url.search)}`,
    );
  }

  if (oauthError) {
    return NextResponse.redirect(
      `${url.origin}/connectors?oauthError=${encodeURIComponent(oauthError)}`,
    );
  }
  if (!code) {
    return NextResponse.redirect(`${url.origin}/connectors?oauthError=missing_code`);
  }

  const [row] = await db
    .select()
    .from(connectors)
    .where(and(eq(connectors.id, id), eq(connectors.userId, user.id)))
    .limit(1);
  if (!row || !row.baseUrl) {
    return NextResponse.redirect(`${url.origin}/connectors?oauthError=connector_not_found`);
  }

  const config = row.config as StoredMcpConfig;
  const provider = new DbMcpOAuthProvider(id, url.origin, config);

  try {
    const result = await auth(provider, {
      serverUrl: row.baseUrl,
      authorizationCode: code,
    });

    if (result === "AUTHORIZED") {
      await db
        .update(connectors)
        .set({
          status: "ok",
          statusMessage: "Inloggad via OAuth. Klicka på Testa anslutning för att verifiera.",
          lastCheckedAt: new Date(),
        })
        .where(eq(connectors.id, id));
    }
    return NextResponse.redirect(`${url.origin}/connectors`);
  } catch (error) {
    const msg = (error as Error).message;
    await db
      .update(connectors)
      .set({ status: "error", statusMessage: `OAuth-fel: ${msg}` })
      .where(eq(connectors.id, id));
    return NextResponse.redirect(
      `${url.origin}/connectors?oauthError=${encodeURIComponent(msg)}`,
    );
  }
}
