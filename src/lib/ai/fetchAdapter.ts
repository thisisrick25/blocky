import { isTauriRuntime } from "@/lib/persistence/tauriSnapshots";

export type PlatformFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface ProviderFactoryArgs {
  apiKey: string;
  model: string;
  baseUrl?: string;
  fetchFn?: PlatformFetch;
}

export async function getPlatformFetch(): Promise<PlatformFetch> {
  if (!isTauriRuntime()) {
    return (...args) => fetch(...args);
  }
  const plugin = (await import("@tauri-apps/plugin-http")) as { fetch: PlatformFetch };
  return plugin.fetch;
}
