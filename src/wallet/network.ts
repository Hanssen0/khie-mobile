import { ClientPublicMainnet, ClientPublicTestnet, type Client } from "@ckb-ccc/core";

import { LocalizedError } from "../errors";
import { KhieClientCache } from "./khieClientCache";
import type { Network } from "./types";

export type NetworkRpcUrls = Record<Network, string>;

export const DEFAULT_NETWORK_RPC_URLS: NetworkRpcUrls = {
  mainnet: "wss://mainnet.ckb.dev/ws",
  testnet: "wss://testnet.ckb.dev/ws",
};

export function isRpcUrl(value: string): boolean {
  try {
    const protocol = new URL(value.trim()).protocol;
    return protocol === "https:" || protocol === "wss:";
  } catch {
    return false;
  }
}

export function clientForNetwork(
  network: Network,
  url = DEFAULT_NETWORK_RPC_URLS[network],
): Client {
  const normalizedUrl = url.trim();
  if (!isRpcUrl(normalizedUrl)) {
    throw new LocalizedError(
      "invalidRpcUrl",
      `Invalid ${network} RPC URL`,
    );
  }

  const cache = new KhieClientCache();
  const config = normalizedUrl === DEFAULT_NETWORK_RPC_URLS[network]
    ? { cache }
    : { cache, url: normalizedUrl, fallbacks: [] };
  return network === "mainnet"
    ? new ClientPublicMainnet(config)
    : new ClientPublicTestnet(config);
}

export function networkFromId(networkId: string): Network {
  if (networkId === "ckb-mainnet") {
    return "mainnet";
  }
  if (networkId === "ckb-testnet") {
    return "testnet";
  }
  throw new LocalizedError(
    "unsupportedNetwork",
    `Unsupported network: ${networkId}`,
    { network: networkId },
  );
}
