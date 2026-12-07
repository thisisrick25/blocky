import { beforeEach, describe, expect, it } from "vitest";

import {
  AI_SETTINGS_STORAGE_KEY,
  DEFAULT_AI_SETTINGS,
  loadAiSettings,
  saveAiSettings,
  type AISettings,
} from "./settings";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

describe("AI settings store", () => {
  let storage: Storage;

  beforeEach(() => {
    storage = memoryStorage();
  });

  it("returns defaults when nothing is stored", () => {
    expect(loadAiSettings(storage)).toEqual(DEFAULT_AI_SETTINGS);
  });

  it("round-trips saved settings", () => {
    const settings: AISettings = {
      provider: "openai-compatible",
      apiKeys: { openaiCompatible: "sk-test" },
      models: { gemini: "gemini-2.5-flash", openaiCompatible: "llama3" },
      openaiBaseUrl: "http://localhost:11434/v1",
    };
    saveAiSettings(storage, settings);
    expect(loadAiSettings(storage)).toEqual(settings);
  });

  it("repairs corrupt JSON back to defaults", () => {
    storage.setItem(AI_SETTINGS_STORAGE_KEY, "{not json");
    expect(loadAiSettings(storage)).toEqual(DEFAULT_AI_SETTINGS);
  });

  it("repairs an unknown provider and missing fields", () => {
    storage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({ provider: "mystery", apiKeys: null, models: "nope" }),
    );
    const loaded = loadAiSettings(storage);
    expect(loaded.provider).toBe("gemini");
    expect(loaded.models).toEqual(DEFAULT_AI_SETTINGS.models);
    expect(loaded.apiKeys).toEqual({});
  });

  it("migrates the legacy gemini_api_key entry", () => {
    storage.setItem("gemini_api_key", "legacy-key");
    const loaded = loadAiSettings(storage);
    expect(loaded.apiKeys.gemini).toBe("legacy-key");
    expect(storage.getItem("gemini_api_key")).toBeNull();
    expect(storage.getItem(AI_SETTINGS_STORAGE_KEY)).not.toBeNull();
  });

  it("does not migrate an empty legacy key", () => {
    storage.setItem("gemini_api_key", "");
    expect(loadAiSettings(storage).apiKeys.gemini).toBeUndefined();
  });

  it("trims string fields and drops unknown keys", () => {
    storage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        provider: " openai-compatible ",
        apiKeys: { openaiCompatible: " sk-test ", evil: "x" },
        models: { gemini: " gemini-2.5-flash ", openaiCompatible: " gpt-4o-mini " },
        openaiBaseUrl: " https://api.openai.com/v1 ",
      }),
    );
    const loaded = loadAiSettings(storage);
    expect(loaded.provider).toBe("openai-compatible");
    expect(loaded.apiKeys).toEqual({ openaiCompatible: "sk-test" });
    expect(loaded.models).toEqual({ gemini: "gemini-2.5-flash", openaiCompatible: "gpt-4o-mini" });
    expect(loaded.openaiBaseUrl).toBe("https://api.openai.com/v1");
  });

  it("serializes via saveAiSettings", () => {
    saveAiSettings(storage, DEFAULT_AI_SETTINGS);
    expect(JSON.parse(storage.getItem(AI_SETTINGS_STORAGE_KEY)!)).toMatchObject({
      provider: "gemini",
    });
  });
});
