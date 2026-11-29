import { z } from "zod";
import {
  ConnectorError,
  type AccountingConnector,
  type BookingRequest,
  type BookingResult,
  type ConnectorAccount,
  type ConnectorStatus,
  type ConnectorVendor,
} from "./types";

const MCP_VERSION = "2024-11-05";

export interface McpConfig {
  baseUrl?: string;
  apiKey?: string;
  accessToken?: string;
  headers?: Record<string, string>;
  /** Tool name to use for creating a bill. Auto-detected when omitted. */
  createTool?: string;
  /** Tool name to use for listing accounts. */
  accountsTool?: string;
  /** Tool name to use for listing vendors. */
  vendorsTool?: string;
}

interface JsonRpcResponse<T> {
  jsonrpc: string;
  id: number | string;
  result?: T;
  error?: { code: number; message: string; data?: unknown };
}

async function rpc<T>(
  url: string,
  method: string,
  params: unknown,
  headers: Record<string, string>,
  sessionId?: string,
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: `${method}-${Date.now()}`, method, params }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new ConnectorError(
      `MCP server replied ${res.status}: ${text.slice(0, 200)}`,
      "mcp",
      res.status,
    );
  }
  const parsed = parseRpcBody(text);
  const body = parsed as JsonRpcResponse<T>;
  if (body.error) {
    throw new ConnectorError(body.error.message, "mcp", body.error.code, body.error.data);
  }
  return body.result as T;
}

function parseRpcBody(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) return JSON.parse(trimmed);
  // Streamable HTTP may answer with server sent events.
  const lines = trimmed.split("\n");
  for (const line of lines) {
    if (line.startsWith("data:")) {
      return JSON.parse(line.slice(5).trim());
    }
  }
  return JSON.parse(trimmed);
}

const toolListSchema = z.object({
  tools: z.array(
    z.object({
      name: z.string(),
      description: z.string().optional(),
      inputSchema: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
});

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

export function mcpConnector(config: McpConfig): AccountingConnector {
  const url = config.baseUrl?.replace(/\/$/, "") ?? "";
  const headers: Record<string, string> = {
    ...(config.headers ?? {}),
  };
  if (config.apiKey || config.accessToken) {
    headers.Authorization = `Bearer ${config.accessToken ?? config.apiKey}`;
  }

  let sessionId: string | undefined;

  async function ensureSession(): Promise<void> {
    if (sessionId) return;
    if (!url) return;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "init",
        method: "initialize",
        params: {
          protocolVersion: MCP_VERSION,
          capabilities: {},
          clientInfo: { name: "ledger-bot", version: "1.0.0" },
        },
      }),
    });
    sessionId = res.headers.get("mcp-session-id") ?? undefined;
    await res.text().catch(() => "");
  }

  async function tools(): Promise<{ name: string; description?: string }[]> {
    await ensureSession();
    const result = await rpc<unknown>(url, "tools/list", {}, headers, sessionId);
    return toolListSchema.parse(result).tools;
  }

  async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    await ensureSession();
    return rpc<unknown>(
      url,
      "tools/call",
      { name, arguments: args },
      headers,
      sessionId,
    );
  }

  const status = async (): Promise<ConnectorStatus> => {
    if (!url) return { ok: false, message: "No MCP server URL configured." };
    try {
      const list = await tools();
      return { ok: true, message: `MCP server reachable, ${list.length} tools available.` };
    } catch (error) {
      return {
        ok: false,
        message: `MCP server error: ${(error as Error).message}`,
      };
    }
  };

  const listAccounts = async (): Promise<ConnectorAccount[]> => {
    const list = await tools();
    const name = config.accountsTool ?? pickTool(list, ["list_accounts", "get_accounts"], ["account"]);
    if (!name) return [];
    const result = await callTool(name, {});
    return parseAccounts(result);
  };

  const listVendors = async (): Promise<ConnectorVendor[]> => {
    const list = await tools();
    const name =
      config.vendorsTool ?? pickTool(list, ["list_vendors", "get_vendors", "list_suppliers"], ["vendor", "supplier"]);
    if (!name) return [];
    const result = await callTool(name, {});
    return parseVendors(result);
  };

  const createBooking = async (request: BookingRequest): Promise<BookingResult> => {
    const list = await tools();
    const name =
      config.createTool ??
      pickTool(
        list,
        ["create_invoice", "create_bill", "post_invoice", "create_accounting_document"],
        ["create_invoice", "create_bill", "post_invoice"],
      );
    if (!name) {
      throw new ConnectorError(
        `The MCP server exposes no invoice tool (found: ${list.map((t) => t.name).join(", ") || "none"})`,
        "mcp",
      );
    }
    const result = await callTool(name, {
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
    });
    return {
      externalId: extractId(result) ?? `mcp-${Date.now()}`,
      raw: result,
    };
  };

  return { provider: "mcp", label: "MCP server", status, listAccounts, listVendors, createBooking };
}

function toolContent(result: unknown): string {
  const r = result as { content?: { type?: string; text?: string }[]; structuredContent?: unknown };
  if (r?.structuredContent) return JSON.stringify(r.structuredContent);
  const text = (r?.content ?? [])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("\n");
  return text;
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
