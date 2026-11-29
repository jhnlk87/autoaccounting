import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { connectors, type Connector } from "@/lib/schema";
import { mcpConnector } from "./mcp";
import { bookioConnector, fortnoxConnector, speedledgerConnector, vismaConnector } from "./rest";
import type { AccountingConnector } from "./types";
import type { ConnectorConfig } from "./http";

export const providerLabels: Record<string, string> = {
  fortnox: "Fortnox",
  speedledger: "Speedledger",
  bookio: "Bookio",
  visma: "Visma Spiris",
  mcp: "MCP server",
};

export function buildConnector(row: Connector, appOrigin?: string): AccountingConnector {
  const config = row.config as ConnectorConfig;
  switch (row.provider) {
    case "fortnox":
      return fortnoxConnector(config);
    case "speedledger":
      return speedledgerConnector(config);
    case "bookio":
      return bookioConnector(config);
    case "visma":
      return vismaConnector(config);
    case "mcp":
      return mcpConnector(config, {
        connectorId: row.id,
        appOrigin: appOrigin ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
      });
    default:
      throw new Error(`Unknown connector provider: ${row.provider}`);
  }
}


export async function getConnectors(userId: string): Promise<Connector[]> {
  return db.select().from(connectors).where(eq(connectors.userId, userId));
}

export async function getConnector(userId: string, id: string): Promise<Connector | null> {
  const [row] = await db
    .select()
    .from(connectors)
    .where(and(eq(connectors.userId, userId), eq(connectors.id, id)))
    .limit(1);
  return row ?? null;
}
