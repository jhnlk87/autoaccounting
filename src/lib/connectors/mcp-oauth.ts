import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { connectors } from "@/lib/schema";

export interface StoredMcpConfig {
  baseUrl?: string;
  apiKey?: string;
  accessToken?: string;
  headers?: Record<string, string>;
  oauthClientInfo?: OAuthClientInformationMixed;
  oauthTokens?: OAuthTokens;
  oauthCodeVerifier?: string;
  pendingAuthUrl?: string;
  createTool?: string;
  accountsTool?: string;
  vendorsTool?: string;
}

export class DbMcpOAuthProvider implements OAuthClientProvider {
  private config: StoredMcpConfig;

  constructor(
    private connectorId: string,
    private appOrigin: string,
    initialConfig: StoredMcpConfig,
  ) {
    this.config = { ...initialConfig };
  }

  get redirectUrl(): string {
    return `${this.appOrigin}/api/connectors/${this.connectorId}/callback`;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "Ledger Bot (autoaccounting)",
      redirect_uris: [this.redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    return this.config.oauthClientInfo;
  }

  async saveClientInformation(info: OAuthClientInformationMixed): Promise<void> {
    this.config.oauthClientInfo = info;
    await this.persist();
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    return this.config.oauthTokens;
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    this.config.oauthTokens = tokens;
    this.config.accessToken = tokens.access_token;
    this.config.pendingAuthUrl = undefined;
    await this.persist();
  }

  async redirectToAuthorization(authorizationUrl: URL): Promise<void> {
    // Vi är på servern, så vi sparar URL:en i databasen och skickar den till frontend
    this.config.pendingAuthUrl = authorizationUrl.toString();
    await this.persist();
  }

  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    this.config.oauthCodeVerifier = codeVerifier;
    await this.persist();
  }

  async codeVerifier(): Promise<string> {
    if (!this.config.oauthCodeVerifier) {
      throw new Error("Saknar OAuth code_verifier i databasen");
    }
    return this.config.oauthCodeVerifier;
  }

  getPendingAuthUrl(): string | undefined {
    return this.config.pendingAuthUrl;
  }

  private async persist(): Promise<void> {
    await db
      .update(connectors)
      .set({ config: this.config as Record<string, unknown> })
      .where(eq(connectors.id, this.connectorId));
  }
}
