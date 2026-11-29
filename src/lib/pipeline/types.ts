import { z } from "zod";

export const extractedLineSchema = z.object({
  description: z.string().default(""),
  quantity: z.string().optional().nullable(),
  amount: z.number().default(0),
  vatRate: z.number().optional().nullable(),
  vat: z.number().optional().nullable(),
  account: z.string().optional().nullable(),
  costCenter: z.string().optional().nullable(),
  note: z.string().optional().nullable(),
});

export const extractionSchema = z.object({
  documentType: z
    .enum(["invoice", "receipt", "reminder", "dunning", "credit_card", "statement", "unknown"])
    .default("unknown"),
  vendor: z
    .object({
      name: z.string().default(""),
      orgNumber: z.string().optional().nullable(),
      customerNumber: z.string().optional().nullable(),
    })
    .default({ name: "" }),
  invoiceNumber: z.string().optional().nullable(),
  invoiceDate: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  currency: z.string().default("SEK"),
  total: z.number().default(0),
  vat: z.number().default(0),
  net: z.number().optional().nullable(),
  bankAccount: z.string().optional().nullable(),
  ocrReference: z.string().optional().nullable(),
  lines: z.array(extractedLineSchema).default([]),
  /** For reminders and dunning letters: what is actually being asked for. */
  reminder: z
    .object({
      originalInvoiceNumber: z.string().optional().nullable(),
      originalInvoiceDate: z.string().optional().nullable(),
      originalTotal: z.number().optional().nullable(),
      reminderLevel: z.number().optional().nullable(),
      lateFee: z.number().optional().nullable(),
    })
    .optional()
    .nullable(),
  /** For credit card statements: which accounting rule applies to the card. */
  creditCard: z
    .object({
      cardNumber: z.string().optional().nullable(),
      statementPeriod: z.string().optional().nullable(),
      dueDate: z.string().optional().nullable(),
      previousBalance: z.number().optional().nullable(),
      newBalance: z.number().optional().nullable(),
      fees: z.number().optional().nullable(),
      interest: z.number().optional().nullable(),
    })
    .optional()
    .nullable(),
  confidence: z.number().min(0).max(100).default(50),
  warnings: z.array(z.string()).default([]),
  needsHumanReview: z.boolean().default(false),
  reasoning: z.string().optional().nullable(),
});

export type Extraction = z.infer<typeof extractionSchema>;
export type ExtractedLine = z.infer<typeof extractedLineSchema>;

export function toCents(value: number | null | undefined): number {
  if (!Number.isFinite(value ?? 0)) return 0;
  return Math.round((value as number) * 100);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
