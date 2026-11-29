import { z } from "zod";

export type ProviderKind = "openai" | "anthropic" | "openrouter" | "ollama" | "custom";

export interface ProviderConfig {
  id: string;
  provider: ProviderKind;
  label: string;
  baseUrl?: string | null;
  model: string;
  apiKey?: string | null;
  embeddingModel?: string | null;
}

export type ChatPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64: string };

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  parts: ChatPart[];
}

export function textMessage(role: ChatMessage["role"], text: string): ChatMessage {
  return { role, parts: [{ type: "text", text }] };
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
  signal?: AbortSignal;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly provider: string,
    readonly status?: number,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

async function readError(res: Response): Promise<string> {
  const raw = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const err = parsed.error as Record<string, unknown> | undefined;
    if (err && typeof err.message === "string") return err.message;
    if (typeof parsed.message === "string") return parsed.message;
  } catch {
    /* fall through */
  }
  return raw.slice(0, 400) || res.statusText;
}

function stripDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = /^data:([^;]+);base64,([\s\S]*)$/.exec(dataUrl);
  if (!match) return { mimeType: "image/jpeg", base64: dataUrl };
  return { mimeType: match[1], base64: match[2] };
}

function partsToPlainText(message: ChatMessage): string {
  return message.parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("\n");
}

async function openAiCompatibleChat(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions,
): Promise<string> {
  const base = (config.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
  const payloadMessages = messages.map((m) => ({
    role: m.role,
    content: m.parts.map((part) => {
      if (part.type === "text") return { type: "text", text: part.text };
      return {
        type: "image_url",
        image_url: { url: `data:${part.mimeType};base64,${part.base64}` },
      };
    }),
  }));

  const body: Record<string, unknown> = {
    model: config.model,
    messages: payloadMessages,
    temperature: options.temperature ?? 0.1,
  };
  if (options.maxTokens) body.max_tokens = options.maxTokens;
  if (options.json) body.response_format = { type: "json_object" };

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  if (config.provider === "openrouter") {
    headers["HTTP-Referer"] = "https://localhost";
    headers["X-Title"] = "Ledger Bot";
  }

  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: options.signal,
  });
  if (!res.ok) throw new ProviderError(await readError(res), config.provider, res.status);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content ?? "";
}

async function anthropicChat(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions,
): Promise<string> {
  const base = (config.baseUrl || "https://api.anthropic.com/v1").replace(/\/$/, "");
  const system = messages
    .filter((m) => m.role === "system")
    .map(partsToPlainText)
    .join("\n\n");

  const payload = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role,
      content: m.parts.map((part) => {
        if (part.type === "text") return { type: "text", text: part.text };
        return {
          type: "image",
          source: { type: "base64", media_type: part.mimeType, data: part.base64 },
        };
      }),
    }));

  const body: Record<string, unknown> = {
    model: config.model,
    max_tokens: options.maxTokens ?? 4096,
    temperature: options.temperature ?? 0.1,
    messages: payload,
  };
  if (system) body.system = system;

  const res = await fetch(`${base}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey ?? "",
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
    signal: options.signal,
  });
  if (!res.ok) throw new ProviderError(await readError(res), config.provider, res.status);
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  return (data.content ?? [])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("");
}

async function ollamaChat(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions,
): Promise<string> {
  const base = (config.baseUrl || "http://127.0.0.1:11434").replace(/\/$/, "");
  const body: Record<string, unknown> = {
    model: config.model,
    stream: false,
    messages: messages.map((m) => ({
      role: m.role,
      content: partsToPlainText(m),
      images: m.parts
        .filter((p): p is { type: "image"; mimeType: string; base64: string } => p.type === "image")
        .map((p) => p.base64),
    })),
    options: { temperature: options.temperature ?? 0.1 },
  };
  if (options.json) body.format = "json";

  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: options.signal,
  });
  if (!res.ok) throw new ProviderError(await readError(res), config.provider,res.status);
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content ?? "";
}

export async function chat(
  config: ProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions = {},
): Promise<string> {
  if (config.provider === "anthropic") return anthropicChat(config, messages, options);
  if (config.provider === "ollama") return ollamaChat(config, messages, options);
  return openAiCompatibleChat(config, messages, options);
}

export async function embed(
  config: ProviderConfig,
  texts: string[],
): Promise<number[][] | null> {
  if (texts.length === 0) return [];
  if (config.provider === "anthropic") return null;
  const base = (config.baseUrl || defaultBase(config.provider)).replace(/\/$/, "");

  if (config.provider === "ollama") {
    const res = await fetch(`${base}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.embeddingModel || config.model,
        input: texts,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { embeddings?: number[][] };
    return data.embeddings ?? null;
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  const res = await fetch(`${base}/embeddings`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.embeddingModel || "text-embedding-3-small",
      input: texts,
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { data?: { embedding: number[] }[] };
  if (!data.data) return null;
  return data.data.map((d) => d.embedding);
}

function defaultBase(provider: ProviderKind): string {
  if (provider === "openrouter") return "https://openrouter.ai/api/v1";
  if (provider === "ollama") return "http://127.0.0.1:11434";
  return "https://api.openai.com/v1";
}

export function defaultModel(provider: ProviderKind): string {
  switch (provider) {
    case "anthropic":
      return "claude-sonnet-4-5";
    case "ollama":
      return "llama3.2-vision";
    case "openrouter":
      return "anthropic/claude-sonnet-4.5";
    case "custom":
      return "gpt-4o-mini";
    default:
      return "gpt-4o";
  }
}

/** Pulls a JSON object out of a model answer, tolerating fences and stray prose. */
export function parseJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();

  const candidates = [cleaned];
  const start = cleaned.indexOf("{");
  if (start >= 0) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < cleaned.length; i += 1) {
      const ch = cleaned[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') inString = !inString;
      if (inString) continue;
      if (ch === "{") depth += 1;
      if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          candidates.push(cleaned.slice(start, i + 1));
          break;
        }
      }
    }
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      continue;
    }
  }
  throw new Error("The model did not return valid JSON");
}

export const providerKinds: ProviderKind[] = [
  "openai",
  "anthropic",
  "openrouter",
  "ollama",
  "custom",
];

export const providerLabels: Record<ProviderKind, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  openrouter: "OpenRouter",
  ollama: "Ollama (local)",
  custom: "OpenAI-compatible endpoint",
};

export function providerNeedsKey(provider: ProviderKind): boolean {
  return provider === "openai" || provider === "anthropic" || provider === "openrouter";
}

export const providerConfigSchema = z.object({
  provider: z.enum(["openai", "anthropic", "openrouter", "ollama", "custom"]),
  label: z.string().min(1),
  baseUrl: z.string().optional().nullable(),
  model: z.string().min(1),
  apiKey: z.string().optional().nullable(),
  embeddingModel: z.string().optional().nullable(),
});
