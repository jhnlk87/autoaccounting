import { readFile } from "node:fs/promises";
import { chat, parseJson, type ChatMessage, type ProviderConfig } from "@/lib/ai/providers";
import { retrieve, recordHit } from "@/lib/ai/rag";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { accounts, knowledge, type Knowledge } from "@/lib/schema";
import { extractionSchema, type Extraction } from "./types";

export interface ExtractOptions {
  userId: string;
  provider: ProviderConfig;
  filePath: string;
  mimeType: string;
  fileName: string;
  extractedText?: string;
  accountList?: { code: string; name: string; type: string }[];
  signal?: AbortSignal;
}

export interface ExtractionOutcome {
  extraction: Extraction;
  knowledgeUsed: Knowledge[];
  raw: string;
  textUsed: string;
}

function mimeToKind(mimeType: string): "pdf" | "image" | "text" {
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.startsWith("image/")) return "image";
  return "text";
}

export async function extractPdfText(filePath: string): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const buffer = await readFile(filePath);
  const doc = await getDocumentProxy(new Uint8Array(buffer));
  const result = await extractText(doc, { mergePages: true });
  return typeof result === "string" ? result : result.text;
}

function knowledgeBlock(items: Knowledge[]): string {
  if (items.length === 0) return "No specific rules were found for this vendor or document type.";
  return items
    .map(
      (item, index) =>
        `[${index + 1}] (${item.kind}) ${item.title}: ${item.body}${
          item.account ? ` Use account ${item.account}.` : ""
        }`,
    )
    .join("\n");
}

function accountsBlock(list: { code: string; name: string; type: string }[]): string {
  if (list.length === 0) return "No chart of accounts was loaded; use the codes printed on the document.";
  return list
    .map((a) => `${a.code} ${a.name} (${a.type})`)
    .join("\n");
}

const SYSTEM_PROMPT = `You are an accounting assistant for a Nordic bookkeeping firm.
You read invoices, receipts, dunning/reminder letters and credit card statements and turn them into
structured accounting data. You always answer with a single JSON object and nothing else.

Rules:
- Amounts are plain numbers in the document currency, without separators. Never convert currency.
- "total" is the amount to pay, including VAT. "vat" is the VAT portion of that total.
- "lines" must contain one entry per accounting line, even when a single description covers several
  lines on the document. Keep the original order.
- For each line, give the expense or income account code. Prefer the codes from the chart of accounts.
  If the document itself prints a cost account (cost centre, project, dimension), report it in
  "costCenter".
- Never invent a line that is not on the document. If a total cannot be tied to the lines, keep the
  document total in "total" and add a warning.
- For a dunning/reminder letter: documentType is "reminder" or "dunning", put the original invoice
  number and amount in the "reminder" object, and do not create accounting lines.
- For a credit card statement: documentType is "credit_card", put the card number, period, previous and
  new balance, fees and interest in the "creditCard" object, and create one line per transaction, each
  with its own account. Interest and fees use different accounts than purchases.
- Use "confidence" between 0 and 100 for how sure you are. Below 70 means a human should review.
- Put anything unusual, missing or contradictory in "warnings".
- If the accounting rules provided below apply, follow them exactly.`;

export async function extractDocument(options: ExtractOptions): Promise<ExtractionOutcome> {
  const kind = mimeToKind(options.mimeType);
  let text = options.extractedText ?? "";
  if (!text && kind === "pdf") {
    try {
      text = await extractPdfText(options.filePath);
    } catch {
      text = "";
    }
  }

  const accountList =
    options.accountList ??
    (await db
      .select({ code: accounts.code, name: accounts.name, type: accounts.type })
      .from(accounts)
      .where(eq(accounts.userId, options.userId)));

  const vendorHint = options.fileName;
  const relevant = await retrieve({
    userId: options.userId,
    text: `${vendorHint}\n${text.slice(0, 4000)}`,
    limit: 8,
  });
  await recordHit(options.userId, relevant.map((k) => k.id));

  const messages: ChatMessage[] = [
    { role: "system", parts: [{ type: "text", text: SYSTEM_PROMPT }] },
    {
      role: "user",
      parts: [{ type: "text", text: buildUserPrompt(text, relevant, accountList) }],
    },
  ];

  if (kind === "image") {
    const { readFile: read } = await import("node:fs/promises");
    const buffer = await read(options.filePath);
    messages[1].parts.push({
      type: "image",
      mimeType: options.mimeType,
      base64: buffer.toString("base64"),
    });
  }

  const raw = await chat(options.provider, messages, { json: true, temperature: 0.05 });
  const parsed = parseJson<unknown>(raw);
  const extraction = extractionSchema.parse(parsed);

  return { extraction, knowledgeUsed: relevant, raw, textUsed: text };
}

function buildUserPrompt(
  text: string,
  relevant: Knowledge[],
  accountList: { code: string; name: string; type: string }[],
): string {
  const parts: string[] = [];
  parts.push(`Document text:\n"""\n${text.slice(0, 12000) || "(no text layer - read the image)"}\n"""`);
  parts.push(`Known accounting rules:\n${knowledgeBlock(relevant)}`);
  parts.push(`Chart of accounts:\n${accountsBlock(accountList)}`);
  parts.push(
    `Answer with this JSON shape:\n${JSON.stringify(
      {
        documentType: "invoice | receipt | reminder | dunning | credit_card | statement | unknown",
        vendor: { name: "", orgNumber: "", customerNumber: "" },
        invoiceNumber: "",
        invoiceDate: "YYYY-MM-DD",
        dueDate: "YYYY-MM-DD",
        currency: "SEK",
        total: 0,
        vat: 0,
        net: 0,
        bankAccount: "",
        ocrReference: "",
        lines: [
          {
            description: "",
            quantity: "",
            amount: 0,
            vatRate: 0,
            vat: 0,
            account: "",
            costCenter: "",
            note: "",
          },
        ],
        reminder: {
          originalInvoiceNumber: "",
          originalInvoiceDate: "YYYY-MM-DD",
          originalTotal: 0,
          reminderLevel: 0,
          lateFee: 0,
        },
        creditCard: {
          cardNumber: "",
          statementPeriod: "",
          dueDate: "YYYY-MM-DD",
          previousBalance: 0,
          newBalance: 0,
          fees: 0,
          interest: 0,
        },
        confidence: 0,
        warnings: [],
        needsHumanReview: false,
        reasoning: "",
      },
      null,
      2,
    )}`,
  );
  return parts.join("\n\n");
}

export { knowledge };
