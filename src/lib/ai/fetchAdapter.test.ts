import { beforeEach, describe, expect, it, vi } from "vitest";

const tauriState = vi.hoisted(() => ({ isTauri: false }));
const httpState = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@/lib/persistence/tauriSnapshots", () => ({
  isTauriRuntime: () => tauriState.isTauri,
}));

vi.mock("@tauri-apps/plugin-http", () => ({
  fetch: httpState.fetch,
}));

import { getPlatformFetch } from "./fetchAdapter";

describe("getPlatformFetch", () => {
  beforeEach(() => {
    tauriState.isTauri = false;
    httpState.fetch = vi.fn();
  });

  it("delegates to the native fetch in the browser", async () => {
    const nativeFetch = vi.fn(async () => "ok" as unknown as Response);
    vi.stubGlobal("fetch", nativeFetch);
    const fetchFn = await getPlatformFetch();
    const result = await fetchFn("https://example.com" as RequestInfo);
    expect(result).toBe("ok");
    expect(nativeFetch).toHaveBeenCalledWith("https://example.com");
    vi.unstubAllGlobals();
  });

  it("returns the Tauri plugin fetch on desktop", async () => {
    tauriState.isTauri = true;
    const tauriFetch = vi.fn();
    httpState.fetch = tauriFetch;
    const fetchFn = await getPlatformFetch();
    expect(fetchFn).toBe(tauriFetch);
  });
});
