import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { accounts, connectors, vendors } from "@/lib/schema";
import { withUser } from "@/lib/api";
import { buildConnector } from "@/lib/connectors/registry";

/**
 * Pulls the chart of accounts and supplier list from the accounting system so
 * the agent can ground its account choices in real codes.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withUser(async (user) => {
    const { id } = await context.params;
    const [row] = await db
      .select()
      .from(connectors)
      .where(and(eq(connectors.id, id), eq(connectors.userId, user.id)))
      .limit(1);
    if (!row) return NextResponse.json({ error: "Connector not found" }, { status: 404 });

    const origin = new URL(request.url).origin;
    const connector = buildConnector(row, origin);
    const [accountList, vendorList] = await Promise.all([
      connector.listAccounts().catch(() => []),
      connector.listVendors().catch(() => []),
    ]);

    if (accountList.length > 0) {
      await db
        .delete(accounts)
        .where(and(eq(accounts.connectorId, id), eq(accounts.userId, user.id)));
      await db.insert(accounts).values(
        accountList.map((a) => ({
          id: crypto.randomUUID(),
          userId: user.id,
          connectorId: id,
          code: a.code,
          name: a.name,
          type: a.type,
          currency: a.currency ?? "SEK",
        })),
      );
    }

    if (vendorList.length > 0) {
      await db
        .delete(vendors)
        .where(and(eq(vendors.connectorId, id), eq(vendors.userId, user.id)));
      await db.insert(vendors).values(
        vendorList.map((v) => ({
          id: crypto.randomUUID(),
          userId: user.id,
          connectorId: id,
          externalId: v.externalId,
          name: v.name,
          orgNumber: v.orgNumber ?? null,
          defaultAccount: v.defaultAccount ?? null,
        })),
      );
    }

    await db
      .update(connectors)
      .set({
        status: "ok",
        statusMessage: `Synkade ${accountList.length} konton och ${vendorList.length} leverantörer`,
        lastCheckedAt: new Date(),
      })
      .where(eq(connectors.id, id));

    return NextResponse.json({ accounts: accountList.length, vendors: vendorList.length });
  });
}
