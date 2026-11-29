import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  accounts,
  activityLog,
  bookings,
  bookingAttempts,
  documentLines,
  documents,
  knowledge,
  vendors,
} from "@/lib/schema";

export interface BookingPlanLine {
  description: string;
  amountCents: number;
  vatCents: number;
  vatRate?: number;
  account: string;
  costCenter?: string;
  note?: string;
}

export interface BookingPlan {
  type: "invoice" | "receipt" | "reminder" | "credit_card";
  vendorName: string;
  invoiceNumber?: string;
  date: string;
  dueDate?: string;
  currency: string;
  totalCents: number;
  vatCents: number;
  lines: BookingPlanLine[];
  reference?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Applies the rules a human has taught the agent. A rule can be scoped to a
 * vendor (matched loosely on the name), a document type, or both, and it can
 * pin an account, a cost centre or rewrite the description of a line.
 */
export function applyLearnedRules(
  plan: BookingPlan,
  rules: {
    vendorPattern?: string | null;
    docType?: string | null;
    account?: string | null;
    costCenter?: string | null;
    body: string;
  }[],
): { plan: BookingPlan; applied: string[] } {
  const applied: string[] = [];
  let result: BookingPlan = { ...plan, lines: plan.lines.map((l) => ({ ...l })) };

  for (const rule of rules) {
    const vendorMatches =
      !rule.vendorPattern ||
      result.vendorName.toLowerCase().includes(rule.vendorPattern.toLowerCase());
    const typeMatches = !rule.docType || rule.docType === result.type;
    if (!vendorMatches || !typeMatches) continue;

    if (rule.account) {
      const pattern = extractDescriptionPattern(rule.body);
      let touched = false;
      result.lines = result.lines.map((line) => {
        if (pattern && !pattern.test(line.description)) return line;
        touched = true;
        return { ...line, account: rule.account as string };
      });
      if (touched) {
        applied.push(`${rule.vendorPattern ?? "any vendor"}: account ${rule.account}`);
      }
    }
    if (rule.costCenter) {
      result.lines = result.lines.map((line) => ({ ...line, costCenter: rule.costCenter as string }));
      applied.push(`${rule.vendorPattern ?? "any vendor"}: cost centre ${rule.costCenter}`);
    }
  }

  return { plan: result, applied };
}

function extractDescriptionPattern(body: string): RegExp | null {
  const match = /line (?:description|text|matching)[^:"']*[:=]\s*["']?([^"'\n]+)["']?/i.exec(body);
  if (!match) return null;
  const value = match[1].trim();
  if (!value || value === "*" || value === "all") return null;
  try {
    return new RegExp(value, "i");
  } catch {
    return null;
  }
}

/** Fetches the learned rules that apply to a vendor and document type. */
export async function rulesFor(
  userId: string,
  vendorName: string,
  docType: string,
): Promise<
  { vendorPattern?: string | null; docType?: string | null; account?: string | null; costCenter?: string | null; body: string }[]
> {
  const rows = await db
    .select()
    .from(knowledge)
    .where(and(eq(knowledge.userId, userId), eq(knowledge.kind, "rule")));  return rows
    .filter((row) => {
      if (row.docType && row.docType !== docType) return false;
      if (!row.vendorPattern) return true;
      return vendorName.toLowerCase().includes(row.vendorPattern.toLowerCase());
    })
    .map((row) => ({
      vendorPattern: row.vendorPattern,
      docType: row.docType,
      account: row.account,
      costCenter: row.costCenter,
      body: row.body,
    }));
}

export async function logActivity(
  userId: string,
  level: "info" | "warn" | "error" | "success",
  action: string,
  message: string,
  entityType?: string,
  entityId?: string,
  details?: Record<string, unknown>,
): Promise<void> {
  await db.insert(activityLog).values({
    id: crypto.randomUUID(),
    userId,
    level,
    action,
    message,
    entityType: entityType ?? null,
    entityId: entityId ?? null,
    details: details ?? null,
  });
}
