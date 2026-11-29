import { createRestConnector, type ConnectorConfig } from "./http";
import type { AccountingConnector } from "./types";

/**
 * Fortnox 3 API. The access token is a personal OAuth token that can be pasted
 * in the connector settings.
 */
export function fortnoxConnector(config: ConnectorConfig): AccountingConnector {
  return createRestConnector({
    provider: "fortnox",
    label: "Fortnox",
    config,
    defaultBaseUrl: "https://api.fortnox.se/api/v3",
    defaultPaths: {
      status: "/company",
      accounts: "/account",
      vendors: "/supplier",
      createBooking: "/invoice",
    },
    auth: (cfg) => ({
      Authorization: `Bearer ${cfg.accessToken ?? cfg.apiKey ?? ""}`,
    }),
  });
}

/** Speedledger REST API. */
export function speedledgerConnector(config: ConnectorConfig): AccountingConnector {
  return createRestConnector({
    provider: "speedledger",
    label: "Speedledger",
    config,
    defaultBaseUrl: "https://api.speedledger.se/rest",
    defaultPaths: {
      status: "/company",
      accounts: "/accounts",
      vendors: "/suppliers",
      createBooking: "/bills",
    },
    auth: (cfg) => ({
      Authorization: `Bearer ${cfg.accessToken ?? cfg.apiKey ?? ""}`,
    }),
  });
}

/** Bookio REST API. */
export function bookioConnector(config: ConnectorConfig): AccountingConnector {
  return createRestConnector({
    provider: "bookio",
    label: "Bookio",
    config,
    defaultBaseUrl: "https://api.bookio.se/api/v1",
    defaultPaths: {
      status: "/company",
      accounts: "/accounts",
      vendors: "/suppliers",
      createBooking: "/bills",
    },
    auth: (cfg) => ({
      Authorization: `Bearer ${cfg.accessToken ?? cfg.apiKey ?? ""}`,
    }),
  });
}

/**
 * Visma Spiris. Visma exposes several APIs (eAccounting, Visma ePay, admin
 * and payroll), so the base URL and the endpoint paths are configurable and the
 * default points at the eAccounting style layout.
 */
export function vismaConnector(config: ConnectorConfig): AccountingConnector {
  return createRestConnector({
    provider: "visma",
    label: "Visma Spiris",
    config,
    defaultBaseUrl: "https://eaccountingapi.vismaonline.com/v2",
    defaultPaths: {
      status: "/company",
      accounts: "/accounts",
      vendors: "/suppliers",
      createBooking: "/vouchers",
    },
    auth: (cfg) => ({
      Authorization: `Bearer ${cfg.accessToken ?? cfg.apiKey ?? ""}`,
    }),
  });
}
