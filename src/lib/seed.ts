import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "./db";
import {
  accounts,
  activityLog,
  aiProviders,
  bookings,
  bookingAttempts,
  connectors,
  documentLines,
  documents,
  knowledge,
  sources,
  vendors,
} from "./schema";

async function main() {
  console.log("Seeding demo data…");

  await db.delete(bookingAttempts);
  await db.delete(bookings);
  await db.delete(documentLines);
  await db.delete(documents);
  await db.delete(activityLog);
  await db.delete(knowledge);
  await db.delete(vendors);
  await db.delete(accounts);
  await db.delete(connectors);
  await db.delete(sources);
  await db.delete(aiProviders);

  const openai = {
    id: crypto.randomUUID(),
    provider: "openai",
    label: "OpenAI",
    baseUrl: null,
    model: "gpt-4o",
    apiKey: null,
    embeddingModel: "text-embedding-3-small",
    enabled: true,
    isDefault: true,
  };
  const ollama = {
    id: crypto.randomUUID(),
    provider: "ollama",
    label: "Ollama (lokal)",
    baseUrl: "http://127.0.0.1:11434",
    model: "llama3.2-vision",
    apiKey: null,
    embeddingModel: null,
    enabled: true,
    isDefault: false,
  };
  await db.insert(aiProviders).values([openai, ollama]);

  const folderSource = {
    id: crypto.randomUUID(),
    name: "Fakturor inkommande",
    kind: "folder",
    description: "Mapp där fakturor hämtas ifrån",
    enabled: true,
    config: { path: `${process.cwd()}/data/inbox` },
    lastScanAt: new Date(),
    lastScanSummary: "0 nya, 0 redan kända",
  };
  const mailSource = {
    id: crypto.randomUUID(),
    name: "Ekonomi@postkontot",
    kind: "email",
    description: "Bilaga i inkorgen",
    enabled: true,
    config: { host: "imap.example.com", user: "ekonomi@foretag.se", folder: "INBOX" },
    lastScanAt: new Date(),
    lastScanSummary: "0 nya, 0 redan kända",
  };
  await db.insert(sources).values([folderSource, mailSource]);

  const fortnox = {
    id: crypto.randomUUID(),
    name: "Fortnox huvudkontoret",
    provider: "fortnox",
    baseUrl: null,
    config: { accessToken: "" },
    enabled: true,
    status: "not_configured",
    statusMessage: "Ingen access token angiven. Bokföringar simuleras tills vidare.",
    lastCheckedAt: new Date(),
    createdAt: new Date(),
  };
  const mcp = {
    id: crypto.randomUUID(),
    name: "Speedledger via MCP",
    provider: "mcp",
    baseUrl: "https://mcp.speedledger.example/mcp",
    config: {},
    enabled: false,
    status: "unknown",
    statusMessage: "Inte kontrollerad",
    lastCheckedAt: null,
    createdAt: new Date(),
  };
  await db.insert(connectors).values([fortnox, mcp]);

  const accountRows = [
    { code: "5410", name: "Förbrukningsinventarier", type: "expense" },
    { code: "5611", name: "Drivmedel, personbilar", type: "expense" },
    { code: "5910", name: "Representation, avdragsgill", type: "expense" },
    { code: "6110", name: "Kontorsmateriel", type: "expense" },
    { code: "6212", name: "Mobiltelefon", type: "expense" },
    { code: "6310", name: "Hyra, kontor", type: "expense" },
    { code: "6540", name: "IT-tjänster", type: "expense" },
    { code: "6570", name: "Bankkostnader", type: "expense" },
    { code: "6990", name: "Övriga externa kostnader", type: "expense" },
    { code: "7690", name: "Övriga externa kostnader, ej avdragsgilla", type: "expense" },
    { code: "8310", name: "Räntekostnader", type: "finance" },
  ].map((a) => ({
    id: crypto.randomUUID(),
    connectorId: fortnox.id,
    code: a.code,
    name: a.name,
    type: a.type,
    currency: "SEK",
    isDefault: false,
  }));
  await db.insert(accounts).values(accountRows);

  await db.insert(vendors).values([
    {
      id: crypto.randomUUID(),
      connectorId: fortnox.id,
      externalId: "501",
      name: "Fastighets AB",
      orgNumber: "5561234567",
      defaultAccount: "6310",
      defaultCostCenter: "401",
    },
    {
      id: crypto.randomUUID(),
      connectorId: fortnox.id,
      externalId: "502",
      name: "Telia Sverige AB",
      orgNumber: "5569876543",
      defaultAccount: "6212",
      defaultCostCenter: null,
    },
  ]);

  await db.insert(knowledge).values([
    {
      id: crypto.randomUUID(),
      kind: "vendor_rule",
      title: "Fastighets AB: hyra ska på kontoställe 401",
      body: "Hyreskostnader från Fastighets AB bokförs på konto 6310 med kostnadsställe 401.",
      vendorPattern: "Fastighets",
      account: "6310",
      costCenter: "401",
      docType: "invoice",
      tags: ["rule", "hyra"],
      sourceDocumentId: null,
      embedding: null,
      hits: 3,
      createdAt: new Date(),
    },
    {
      id: crypto.randomUUID(),
      kind: "rule",
      title: "Bensin: drivmedel på 5611",
      body: "Drivmedel bokförs på konto 5611. Bensinstationer som Shell och Circle K hanteras på samma sätt oavsett underleverantör.",
      vendorPattern: null,
      account: "5611",
      costCenter: null,
      docType: null,
      tags: ["rule", "drivmedel"],
      sourceDocumentId: null,
      embedding: null,
      hits: 1,
      createdAt: new Date(),
    },
    {
      id: crypto.randomUUID(),
      kind: "rule",
      title: "Betalningsavgifter: bankkostnader",
      body: "Avgifter för betalningar och felaktiga överföringar bokförs på 6570, inte på 6990.",
      vendorPattern: null,
      account: "6570",
      costCenter: null,
      docType: null,
      tags: ["rule", "bank"],
      sourceDocumentId: null,
      embedding: null,
      hits: 0,
      createdAt: new Date(),
    },
    {
      id: crypto.randomUUID(),
      kind: "rule",
      title: "Kreditkort: ränta och avgifter har egna konton",
      body:
        "På kreditkortskningar bokförs ränta på 8310, årsavgifter på 6570 och själva köpen på respektive kostnadskonto. Varje rad på kontostatementet ska bli en egen bokföringsrad.",
      vendorPattern: null,
      account: null,
      costCenter: null,
      docType: "credit_card",
      tags: ["rule", "kreditkort"],
      sourceDocumentId: null,
      embedding: null,
      hits: 0,
      createdAt: new Date(),
    },
    {
      id: crypto.randomUUID(),
      kind: "rule",
      title: "Påminnelser bokförs inte som nya fakturor",
      body:
        "En påminnelse eller en betalningspåminnelse är inte en ny faktura. Hämta ursprungligt fakturanummer och belopp från brevet, men skapa inga bokföringsrader.",
      vendorPattern: null,
      account: null,
      costCenter: null,
      docType: "reminder",
      tags: ["rule", "påminnelse"],
      sourceDocumentId: null,
      embedding: null,
      hits: 0,
      createdAt: new Date(),
    },
  ]);

  const demoDocs = [
    {
      fileName: "faktura-fastighets-2026-03.pdf",
      vendorName: "Fastighets AB",
      invoiceNumber: "F-2041",
      invoiceDate: "2026-03-01",
      dueDate: "2026-03-31",
      docType: "invoice",
      status: "posted",
      totalCents: 1250000,
      vatCents: 238100,
      confidence: 92,
      lines: [
        { description: "Hyra kontor mars 2026", amountCents: 1011900, vatCents: 238100, account: "6310", costCenter: "401" },
      ],
    },
    {
      fileName: "kvitton-shell-2026-03-12.jpg",
      vendorName: "Shell",
      invoiceNumber: null,
      invoiceDate: "2026-03-12",
      dueDate: null,
      docType: "receipt",
      status: "needs_review",
      totalCents: 84900,
      vatCents: 16131,
      confidence: 61,
      lines: [
        { description: "Bensin 46,2 liter", amountCents: 68769, vatCents: 16131, account: null, costCenter: null },
      ],
    },
    {
      fileName: "kreditkortstatement-nordcard-mars.pdf",
      vendorName: "Nordcard",
      invoiceNumber: null,
      invoiceDate: "2026-03-25",
      dueDate: "2026-04-15",
      docType: "credit_card",
      status: "failed",
      totalCents: 459000,
      vatCents: 87210,
      confidence: 78,
      error: "Fortnox svarade 422: Account 5410 is closed for postings",
      lines: [
        { description: "Kontorsmateriel", amountCents: 259700, vatCents: 49343, account: "6110", costCenter: null },
        { description: "Ränta", amountCents: 4500, vatCents: 0, account: "8310", costCenter: null },
      ],
    },
    {
      fileName: "paminnelse-faktura-1024.pdf",
      vendorName: "Telia Sverige AB",
      invoiceNumber: "1024",
      invoiceDate: "2026-02-01",
      dueDate: "2026-02-21",
      docType: "reminder",
      status: "new",
      totalCents: 49900,
      vatCents: 9500,
      confidence: 74,
      lines: [],
    },
  ];

  const documentIds: string[] = [];
  for (const doc of demoDocs) {
    const id = crypto.randomUUID();
    documentIds.push(id);
    await db.insert(documents).values({
      id,
      sourceId: doc.fileName.includes("paminnelse") ? mailSource.id : folderSource.id,
      fileName: doc.fileName,
      mimeType: doc.fileName.endsWith(".jpg") ? "image/jpeg" : "application/pdf",
      storagePath: `${process.cwd()}/data/documents/demo-${doc.fileName}`,
      checksum: `demo-${id}`,
      sizeBytes: 120000,
      status: doc.status,
      docType: doc.docType,
      vendorName: doc.vendorName,
      invoiceNumber: doc.invoiceNumber,
      invoiceDate: doc.invoiceDate,
      dueDate: doc.dueDate,
      currency: "SEK",
      totalCents: doc.totalCents,
      vatCents: doc.vatCents,
      confidence: doc.confidence,
      extraction: { raw: { demo: true }, appliedRules: [], warnings: [] },
      error: doc.error ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    if (doc.lines.length > 0) {
      await db.insert(documentLines).values(
        doc.lines.map((line, index) => ({
          id: crypto.randomUUID(),
          documentId: id,
          position: index,
          description: line.description,
          quantity: null,
          amountCents: line.amountCents,
          vatRate: 25,
          vatCents: line.vatCents,
          account: line.account,
          costCenter: line.costCenter,
          note: null,
          confidence: doc.confidence,
        })),
      );
    }
  }

  const bookingRows = [
    {
      documentId: documentIds[0],
      connectorId: fortnox.id,
      status: "posted",
      externalId: "INV-2041",
      amountCents: 1250000,
      attempts: 1,
    },
    {
      documentId: documentIds[2],
      connectorId: fortnox.id,
      status: "failed",
      externalId: null,
      amountCents: 459000,
      attempts: 2,
      error: "Fortnox svarade 422: Account 5410 is closed for postings",
    },
  ];
  for (const row of bookingRows) {
    const id = crypto.randomUUID();
    await db.insert(bookings).values({
      id,
      documentId: row.documentId,
      connectorId: row.connectorId,
      status: row.status,
      externalId: row.externalId,
      externalUrl: row.externalId ? `https://app.fortnox.se/invoice/${row.externalId}` : null,
      amountCents: row.amountCents,
      requestPayload: { demo: true },
      responsePayload: null,
      error: row.error ?? null,
      attempts: row.attempts,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.insert(bookingAttempts).values({
      id: crypto.randomUUID(),
      bookingId: id,
      attempt: 1,
      ok: row.status === "posted",
      message: row.error ?? "Bokförd som INV-2041",
      payload: null,
      createdAt: new Date(),
    });
  }

  await db.insert(activityLog).values([
    {
      id: crypto.randomUUID(),
      level: "success",
      action: "booked",
      message: "Fastighets AB F-2041 bokförd till Fortnox",
      entityType: "document",
      entityId: documentIds[0],
      details: null,
      createdAt: new Date(),
    },
    {
      id: crypto.randomUUID(),
      level: "error",
      action: "booking_failed",
      message: "Kreditkortstatement Nordcard kunde inte bokföras",
      entityType: "document",
      entityId: documentIds[2],
      details: null,
      createdAt: new Date(),
    },
    {
      id: crypto.randomUUID(),
      level: "warn",
      action: "needs_review",
      message: "Shell-kvitto lästes med 61% säkerhet och behöver granskas",
      entityType: "document",
      entityId: documentIds[1],
      details: null,
      createdAt: new Date(),
    },
  ]);

  console.log("Klart.");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
