import type {
  AccountingConnector,
  BookingRequest,
  BookingResult,
  ConnectorAccount,
  ConnectorStatus,
  ConnectorVendor,
} from "./types";
import { ConnectorError, dryRunResult } from "./types";

export interface ConnectorConfig {
  baseUrl?: string;
  apiKey?: string;
  accessToken?: string;
  refreshToken?: string;
  clientId?: string;
  clientSecret?: string;
  organizationNumber?: string;
  /** Allow overriding endpoint paths when a tenant uses a different layout. */
  paths?: Record<string, string>;
  extra?: Record<string, unknown>;
}

export interface HttpConnectorOptions {
  provider: string;
  label: string;
  config: ConnectorConfig;
  defaultBaseUrl: string;
  defaultPaths: Record<string, string>;
  auth: (config: ConnectorConfig) => Record<string, string>;
}

export function resolvePath(
  paths: Record<string, string>,
  overrides: Record<string, string> | undefined,
  key: string,
): string {
  return overrides?.[key] ?? paths[key];
}

async function request<T>(
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; provider: string },
): Promise<T> {
  const { provider, ...rest } = init;
  const res = await fetch(url, rest);
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!res.ok) {
    const message =
      (parsed && typeof parsed === "object" && "message" in parsed
        ? String((parsed as Record<string, unknown>).message)
        : typeof parsed === "string"
          ? parsed.slice(0, 200)
          : res.statusText) || `HTTP ${res.status}`;
    throw new ConnectorError(message, provider, res.status, parsed);
  }
  return parsed as T;
}

/**
 * Shared behaviour for the REST based accounting systems. All of them expose a
 * chart of accounts, a supplier list and an endpoint that creates a bill, so
 * the differences are limited to auth and field naming.
 */
export function createRestConnector(options: HttpConnectorOptions): AccountingConnector {
  const { provider, label, config, defaultBaseUrl, defaultPaths, auth } = options;
  const base = (config.baseUrl || defaultBaseUrl).replace(/\/$/, "");
  const paths = { ...defaultPaths, ...(config.paths ?? {}) };
  const headers = () => ({ "Content-Type": "application/json", ...auth(config) });
  const hasCredentials = Boolean(config.apiKey || config.accessToken);

  const status = async (): Promise<ConnectorStatus> => {
    if (!hasCredentials) {
      return {
        ok: false,
        message: `No credentials for ${label}. Bookings will be simulated until an access token is added.`,
      };
    }
    try {
      await request<unknown>(`${base}${resolvePath(paths, config.paths, "status")}`, {
        method: "GET",
        headers: headers(),
        provider,
      });
      return { ok: true, message: `Connected to ${label}.` };
    } catch (error) {
      return {
        ok: false,
        message:
          error instanceof ConnectorError
            ? `${label} replied with an error: ${error.message}`
            : `Could not reach ${label}: ${(error as Error).message}`,
      };
    }
  };

  const listAccounts = async (): Promise<ConnectorAccount[]> => {
    const data = await request<unknown>(`${base}${resolvePath(paths, config.paths, "accounts")}`, {
      method: "GET",
      headers: headers(),
      provider,
    });
    return normaliseAccounts(data);
  };

  const listVendors = async (): Promise<ConnectorVendor[]> => {
    const data = await request<unknown>(`${base}${resolvePath(paths, config.paths, "vendors")}`, {
      method: "GET",
      headers: headers(),
      provider,
    });
    return normaliseVendors(data);
  };

  const createBooking = async (booking: BookingRequest): Promise<BookingResult> => {
    if (!hasCredentials) return dryRunResult(provider, booking);
    const payload = buildPayload(booking, paths, config);
    const data = await request<unknown>(
      `${base}${resolvePath(paths, config.paths, "createBooking")}`,
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(payload),
        provider,
      },
    );
    const body = (data ?? {}) as Record<string, unknown>;
    const externalId = String(
      body.id ?? body.invoiceId ?? body.documentId ?? body.Number ?? body.number ?? "",
    );
    return {
      externalId: externalId || `unknown-${Date.now()}`,
      externalUrl: typeof body.self === "string" ? body.self : undefined,
      raw: data,
    };
  };

  return { provider, label, status, listAccounts, listVendors, createBooking };
}

function normaliseAccounts(data: unknown): ConnectorAccount[] {
  const rows = Array.isArray(data)
    ? data
    : ((data as Record<string, unknown>)?.accounts as unknown[]) ??
      ((data as Record<string, unknown>)?.Account as unknown[]) ??
      [];
  const list = Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  const out: ConnectorAccount[] = [];
  for (const r of list) {
    const code = String(r.number ?? r.code ?? r.account ?? r.Number ?? r.Account ?? "");
    if (!code) continue;
    out.push({
      code,
      name: String(r.name ?? r.Name ?? r.description ?? ""),
      type: String(r.type ?? r.Type ?? r.accountType ?? "expense").toLowerCase(),
      currency: String(r.currency ?? "SEK"),
    });
  }
  return out;
}

function normaliseVendors(data: unknown): ConnectorVendor[] {
  const rows = Array.isArray(data)
    ? data
    : ((data as Record<string, unknown>)?.suppliers as unknown[]) ??
      ((data as Record<string, unknown>)?.vendors as unknown[]) ??
      [];
  const list = Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  const out: ConnectorVendor[] = [];
  for (const r of list) {
    const externalId = String(r.id ?? r.Id ?? r.supplierId ?? "");
    const name = String(r.name ?? r.Name ?? r.supplierName ?? "");
    if (!externalId || !name) continue;
    const orgNumber = r.orgNumber ? String(r.orgNumber) : undefined;
    const defaultAccount = r.defaultAccount ? String(r.defaultAccount) : undefined;
    out.push({ externalId, name, orgNumber, defaultAccount });
  }
  return out;
}

/**
 * Canonical booking shape sent to every connector. Providers translate it into
 * their own field names through the path map.
 */
function buildPayload(
  request: BookingRequest,
  paths: Record<string, string>,
  config: ConnectorConfig,
): Record<string, unknown> {
  const lines = request.lines.map((line) => ({
    description: line.description,
    amount: line.amountCents / 100,
    vat: line.vatCents / 100,
    vatRate: line.vatRate ?? undefined,
    account: line.account,
    costCenter: line.costCenter ?? undefined,
  }));

  return {
    type: request.type,
    vendor: {
      name: request.vendor.name,
      externalId: request.vendor.externalId,
      orgNumber: request.vendor.orgNumber,
      customerNumber: request.vendor.customerNumber,
    },
    invoiceNumber: request.invoiceNumber,
    date: request.date,
    dueDate: request.dueDate,
    currency: request.currency,
    total: request.totalCents / 100,
    vat: request.vatCents / 100,
    lines,
    reference: request.reference,
    organizationNumber: config.organizationNumber,
    metadata: request.metadata,
    pathHints: paths,
  };
}
