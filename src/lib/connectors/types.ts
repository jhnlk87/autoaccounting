export interface ConnectorAccount {
  code: string;
  name: string;
  type: string;
  currency?: string;
}

export interface ConnectorVendor {
  externalId: string;
  name: string;
  orgNumber?: string;
  defaultAccount?: string;
}

export interface BookingLine {
  description: string;
  amountCents: number;
  vatCents: number;
  vatRate?: number;
  account: string;
  costCenter?: string;
}

export interface BookingRequest {
  type: "invoice" | "receipt" | "reminder" | "credit_card";
  vendor: {
    name: string;
    externalId?: string;
    orgNumber?: string;
    customerNumber?: string;
  };
  invoiceNumber?: string;
  date: string;
  dueDate?: string;
  currency: string;
  totalCents: number;
  vatCents: number;
  lines: BookingLine[];
  reference?: string;
  metadata?: Record<string, unknown>;
}

export interface BookingResult {
  externalId: string;
  externalUrl?: string;
  raw?: unknown;
}

export interface ConnectorStatus {
  ok: boolean;
  message: string;
}

export interface AccountingConnector {
  provider: string;
  label: string;
  status(): Promise<ConnectorStatus>;
  listAccounts(): Promise<ConnectorAccount[]>;
  listVendors(): Promise<ConnectorVendor[]>;
  createBooking(request: BookingRequest): Promise<BookingResult>;
}

export class ConnectorError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly status?: number,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = "ConnectorError";
  }
}

/**
 * Sends a booking to a connector. When the connector has no credentials
 * configured it returns a dry-run result so the flow stays testable.
 */
export async function dryRunResult(
  provider: string,
  request: BookingRequest,
): Promise<BookingResult> {
  return {
    externalId: `dry-${provider}-${request.invoiceNumber ?? "no-number"}-${Date.now()}`,
    externalUrl: undefined,
    raw: { dryRun: true, request },
  };
}

export function centsToUnits(cents: number): number {
  return Math.round(cents) / 100;
}

export function formatMoney(cents: number, currency = "SEK"): string {
  return new Intl.NumberFormat("sv-SE", { style: "currency", currency }).format(cents / 100);
}
