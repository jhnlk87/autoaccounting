import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { DbMcpOAuthProvider, type StoredMcpConfig } from "./mcp-oauth";
import {
  ConnectorError,
  type AccountingConnector,
  type BookingRequest,
  type BookingResult,
  type ConnectorAccount,
  type ConnectorStatus,
  type ConnectorVendor,
} from "./types";

export interface McpRuntimeOptions {
  connectorId: string;
  appOrigin: string;
}

function pickTool(
  tools: { name: string; description?: string }[],
  wanted: string[],
  keywords: string[],
): string | null {
  for (const want of wanted) {
    const exact = tools.find((t) => t.name.toLowerCase() === want.toLowerCase());
    if (exact) return exact.name;
  }
  for (const keyword of keywords) {
    const partial = tools.find((t) => t.name.toLowerCase().includes(keyword.toLowerCase()));
    if (partial) return partial.name;
  }
  return null;
}

export function mcpConnector(
  config: StoredMcpConfig,
  runtime?: McpRuntimeOptions,
): AccountingConnector & { authUrl?: string } {
  const url = config.baseUrl?.replace(/\/$/, "") ?? "";

  async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
    if (!url) throw new ConnectorError("Ingen MCP-serveradress angiven.", "mcp");

    const authProvider = runtime
      ? new DbMcpOAuthProvider(runtime.connectorId, runtime.appOrigin, config)
      : undefined;

    const transport = new StreamableHTTPClientTransport(new URL(url), {
      authProvider,
      requestInit: {
        headers: {
          ...(config.headers ?? {}),
          ...(config.apiKey && !config.oauthTokens
            ? { Authorization: `Bearer ${config.apiKey}` }
            : {}),
        },
      },
    });

    const client = new Client({ name: "ledger-bot", version: "1.0.0" });

    try {
      await client.connect(transport);
      return await fn(client);
    } catch (error) {
      if (error instanceof UnauthorizedError && authProvider?.getPendingAuthUrl()) {
        const err = new ConnectorError("Inloggning krävs hos MCP-servern.", "mcp", 401, {
          authUrl: authProvider.getPendingAuthUrl(),
        });
        throw err;
      }
      throw error;
    } finally {
      await client.close().catch(() => {});
    }
  }

  const status = async (): Promise<ConnectorStatus & { authUrl?: string }> => {
    if (!url) return { ok: false, message: "Ingen MCP-serveradress angiven." };
    try {
      const list = await withClient(async (client) => {
        const res = await client.listTools();
        return res.tools;
      });
      return {
        ok: true,
        message: `Ansluten till MCP-server (${list.length} verktyg: ${list.map((t) => t.name).join(", ")})`,
      };
    } catch (error) {
      if (error instanceof ConnectorError && error.status === 401) {
        const authUrl = (error.body as { authUrl?: string } | undefined)?.authUrl;
        return {
          ok: false,
          message: "Inloggning krävs. Klicka på Logga in för att auktorisera.",
          authUrl,
        };
      }
      return {
        ok: false,
        message: `MCP-fel: ${(error as Error).message}`,
      };
    }
  };

  const listAccounts = async (): Promise<ConnectorAccount[]> => {
    return withClient(async (client) => {
      const { tools } = await client.listTools();
      const name =
        config.accountsTool ?? pickTool(tools, ["list_accounts", "get_accounts"], ["account"]);
      if (!name) return [];
      const result = await client.callTool({ name, arguments: {} });
      return parseAccounts(result);
    });
  };

  const listVendors = async (): Promise<ConnectorVendor[]> => {
    return withClient(async (client) => {
      const { tools } = await client.listTools();
      const name =
        config.vendorsTool ??
        pickTool(tools, ["list_vendors", "get_vendors", "list_suppliers"], ["vendor", "supplier"]);
      if (!name) return [];
      const result = await client.callTool({ name, arguments: {} });
      return parseVendors(result);
    });
  };

  const createBooking = async (request: BookingRequest): Promise<BookingResult> => {
    return withClient(async (client) => {
      const { tools } = await client.listTools();
      const name =
        config.createTool ??
        pickTool(
          tools,
          ["create_voucher", "create_supplier_invoice", "create_invoice", "create_bill"],
          ["voucher", "invoice", "bill"],
        );
      if (!name) {
        throw new ConnectorError(
          `MCP-servern saknar bokföringsverktyg (hittade: ${tools.map((t) => t.name).join(", ") || "inga"})`,
          "mcp",
        );
      }
      const result = await client.callTool({
        name,
        arguments: {
          type: request.type,
          vendor: request.vendor,
          invoiceNumber: request.invoiceNumber,
          date: request.date,
          dueDate: request.dueDate,
          currency: request.currency,
          total: request.totalCents / 100,
          vat: request.vatCents / 100,
          lines: request.lines.map((l) => ({
            description: l.description,
            amount: l.amountCents / 100,
            vat: l.vatCents / 100,
            vatRate: l.vatRate,
            account: l.account,
            costCenter: l.costCenter,
          })),
          reference: request.reference,
        },
      });
      return {
        externalId: extractId(result) ?? `mcp-${Date.now()}`,
        raw: result,
      };
    });
  };

  return { provider: "mcp", label: "MCP server", status, listAccounts, listVendors, createBooking };
}

function toolContent(result: unknown): string {
  const r = result as { content?: { type?: string; text?: string }[]; structuredContent?: unknown };
  if (r?.structuredContent) return JSON.stringify(r.structuredContent);
  return (r?.content ?? [])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("\n");
}

function extractId(result: unknown): string | undefined {
  const raw = toolContent(result);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const id = parsed.id ?? parsed.documentId ?? parsed.invoiceId ?? parsed.number;
    return id !== undefined ? String(id) : undefined;
  } catch {
    return undefined;
  }
}

function parseAccounts(result: unknown): ConnectorAccount[] {
  const raw = toolContent(result);
  try {
    const parsed = JSON.parse(raw) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed
      : ((parsed as Record<string, unknown>)?.accounts as unknown[]) ?? [];
    return (rows as Record<string, unknown>[]).map((r) => ({
      code: String(r.number ?? r.code ?? r.account ?? ""),
      name: String(r.name ?? r.description ?? ""),
      type: String(r.type ?? "expense").toLowerCase(),
    }));
  } catch {
    return [];
  }
}

function parseVendors(result: unknown): ConnectorVendor[] {
  const raw = toolContent(result);
  try {
    const parsed = JSON.parse(raw) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed
      : ((parsed as Record<string, unknown>)?.vendors as unknown[]) ?? [];
    return (rows as Record<string, unknown>[]).map((r) => ({
      externalId: String(r.id ?? r.customerId ?? r.number ?? ""),
      name: String(r.name ?? ""),
    }));
  } catch {
    return [];
  }
}
