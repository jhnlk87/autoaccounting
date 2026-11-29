import { relations, sql } from "drizzle-orm";
import { user } from "./auth-schema";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** Where a document came from. */
export const sources = pgTable(
  "sources",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull(), // folder | email | upload | manual
    description: text("description"),
    enabled: boolean("enabled").notNull().default(true),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    lastScanAt: timestamp("last_scan_at", { withTimezone: true }),
    lastScanSummary: text("last_scan_summary"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sources_kind_idx").on(t.kind)],
);

export type Source = typeof sources.$inferSelect;
export type NewSource = typeof sources.$inferInsert;

export const documents = pgTable(
  "documents",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    sourceId: text("source_id").references(() => sources.id, { onDelete: "set null" }),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    storagePath: text("storage_path").notNull(),
    checksum: text("checksum").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    status: text("status").notNull().default("new"), // new | extracting | extracted | posted | failed | needs_review
    docType: text("doc_type"), // invoice | receipt | reminder | dunning | credit_card | statement
    vendorName: text("vendor_name"),
    vendorId: text("vendor_id"),
    invoiceNumber: text("invoice_number"),
    invoiceDate: text("invoice_date"),
    dueDate: text("due_date"),
    currency: text("currency").notNull().default("SEK"),
    totalCents: bigint("total_cents", { mode: "number" }).notNull().default(0),
    vatCents: bigint("vat_cents", { mode: "number" }).notNull().default(0),
    confidence: integer("confidence").notNull().default(0),
    extraction: jsonb("extraction").$type<Record<string, unknown>>(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("documents_status_idx").on(t.status),
    index("documents_source_idx").on(t.sourceId),
    index("documents_checksum_idx").on(t.checksum),
  ],
);

export type DocumentRow = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;

export const documentLines = pgTable(
  "document_lines",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    quantity: text("quantity"),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull().default(0),
    vatRate: integer("vat_rate"),
    vatCents: bigint("vat_cents", { mode: "number" }).notNull().default(0),
    account: text("account"),
    costCenter: text("cost_center"),
    accountOverride: text("account_override"),
    note: text("note"),
    confidence: integer("confidence").notNull().default(0),
  },
  (t) => [index("document_lines_doc_idx").on(t.documentId)],
);

export type DocumentLine = typeof documentLines.$inferSelect;
export type NewDocumentLine = typeof documentLines.$inferInsert;

export const connectors = pgTable(
  "connectors",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    provider: text("provider").notNull(), // fortnox | speedledger | bookio | visma | mcp
    baseUrl: text("base_url"),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    enabled: boolean("enabled").notNull().default(true),
    status: text("status").notNull().default("unknown"), // unknown | ok | error | not_configured
    statusMessage: text("status_message"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("connectors_provider_idx").on(t.provider)],
);

export type Connector = typeof connectors.$inferSelect;
export type NewConnector = typeof connectors.$inferInsert;

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    connectorId: text("connector_id").references(() => connectors.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull(), // asset | liability | income | expense | vat
    currency: text("currency").notNull().default("SEK"),
    isDefault: boolean("is_default").notNull().default(false),
  },
  (t) => [index("accounts_connector_idx").on(t.connectorId)],
);

export type Account = typeof accounts.$inferSelect;

export const vendors = pgTable(
  "vendors",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    connectorId: text("connector_id").references(() => connectors.id, { onDelete: "cascade" }),
    externalId: text("external_id"),
    name: text("name").notNull(),
    orgNumber: text("org_number"),
    defaultAccount: text("default_account"),
    defaultCostCenter: text("default_cost_center"),
  },
  (t) => [index("vendors_connector_idx").on(t.connectorId)],
);

export type Vendor = typeof vendors.$inferSelect;

export const bookings = pgTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    connectorId: text("connector_id").references(() => connectors.id, { onDelete: "set null" }),
    status: text("status").notNull().default("pending"), // pending | posted | failed | needs_review | skipped
    externalId: text("external_id"),
    externalUrl: text("external_url"),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull().default(0),
    requestPayload: jsonb("request_payload").$type<Record<string, unknown>>(),
    responsePayload: jsonb("response_payload").$type<Record<string, unknown>>(),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("bookings_status_idx").on(t.status),
    index("bookings_document_idx").on(t.documentId),
  ],
);

export type Booking = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;

/** Attempts on a booking, kept for the failure history in the dashboard. */
export const bookingAttempts = pgTable(
  "booking_attempts",
  {
    id: text("id").primaryKey(),
    bookingId: text("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    attempt: integer("attempt").notNull().default(1),
    ok: boolean("ok").notNull().default(false),
    message: text("message"),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("booking_attempts_booking_idx").on(t.bookingId)],
);

export type BookingAttempt = typeof bookingAttempts.$inferSelect;

/** Everything the agent learned, both explicit rules and corrections from humans. */
export const knowledge = pgTable(
  "knowledge",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // rule | vendor_rule | correction | example | account_map
    title: text("title").notNull(),
    body: text("body").notNull(),
    vendorPattern: text("vendor_pattern"),
    account: text("account"),
    costCenter: text("cost_center"),
    docType: text("doc_type"),
    tags: text("tags").array().notNull().default(sql`ARRAY[]::text[]`),
    sourceDocumentId: text("source_document_id").references(() => documents.id, {
      onDelete: "set null",
    }),
    embedding: jsonb("embedding").$type<number[]>(),
    hits: integer("hits").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("knowledge_kind_idx").on(t.kind)],
);

export type Knowledge = typeof knowledge.$inferSelect;
export type NewKnowledge = typeof knowledge.$inferInsert;

export const aiProviders = pgTable(
  "ai_providers",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(), // openai | anthropic | openrouter | ollama | custom
    label: text("label").notNull(),
    baseUrl: text("base_url"),
    model: text("model").notNull(),
    apiKey: text("api_key"),
    embeddingModel: text("embedding_model"),
    enabled: boolean("enabled").notNull().default(true),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ai_providers_provider_model_idx").on(t.provider, t.model)],
);

export type AiProvider = typeof aiProviders.$inferSelect;
export type NewAiProvider = typeof aiProviders.$inferInsert;

export const activityLog = pgTable(
  "activity_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    level: text("level").notNull().default("info"), // info | warn | error | success
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    message: text("message").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_log_created_idx").on(t.createdAt)],
);

export type ActivityLog = typeof activityLog.$inferSelect;

export const documentsRelations = relations(documents, ({ one, many }) => ({
  source: one(sources, { fields: [documents.sourceId], references: [sources.id] }),
  lines: many(documentLines),
  bookings: many(bookings),
}));

export const sourcesRelations = relations(sources, ({ many }) => ({
  documents: many(documents),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  document: one(documents, { fields: [bookings.documentId], references: [documents.id] }),
  connector: one(connectors, { fields: [bookings.connectorId], references: [connectors.id] }),
  attempts: many(bookingAttempts),
}));

export const connectorsRelations = relations(connectors, ({ many }) => ({
  accounts: many(accounts),
  vendors: many(vendors),
  bookings: many(bookings),
}));

export type DocumentWithLines = DocumentRow & { lines: DocumentLine[] };
