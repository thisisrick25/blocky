import { beforeEach, describe, expect, it, vi } from "vitest";

import { AIClient, SYSTEM_PROMPT } from "./client";
import { ProviderError } from "./providers/errors";
import { DEFAULT_AI_SETTINGS, type AISettings } from "./settings";
import type { LLMProvider, Message } from "./types";

const mocks = vi.hoisted(() => {
  const captured: { gemini: unknown[]; openai: unknown[] } = { gemini: [], openai: [] };
  const fakeProvider: LLMProvider = {
    name: "fake",
    generateStream: async (messages, signal) => {
      void messages;
      void signal;
      return new ReadableStream<string>({
        start(controller) {
          controller.enqueue("chunk");
          controller.close();
        },
      });
    },
  };
  return {
    captured,
    fakeProvider,
    createGeminiProvider: vi.fn((args: unknown) => {
      captured.gemini.push(args);
      return fakeProvider;
    }),
    createOpenAICompatibleProvider: vi.fn((args: unknown) => {
      captured.openai.push(args);
      return fakeProvider;
    }),
    getPlatformFetch: vi.fn(async () => Object.assign(async () => new Response(), { mock: "fetch" })),
  };
});

vi.mock("./providers/gemini", () => ({ createGeminiProvider: mocks.createGeminiProvider }));
vi.mock("./providers/openaiCompatible", () => ({ createOpenAICompatibleProvider: mocks.createOpenAICompatibleProvider }));
vi.mock("./fetchAdapter", () => ({ getPlatformFetch: mocks.getPlatformFetch }));

const MESSAGES: Message[] = [{ role: "user", content: "hi" }];

function geminiSettings(overrides: Partial<AISettings> = {}): AISettings {
  return {
    ...DEFAULT_AI_SETTINGS,
    provider: "gemini",
    apiKeys: { gemini: "g-key" },
    ...overrides,
  };
}

beforeEach(() => {
  mocks.captured.gemini.length = 0;
  mocks.captured.openai.length = 0;
  mocks.createGeminiProvider.mockClear();
  mocks.createOpenAICompatibleProvider.mockClear();
});

describe("AIClient", () => {
  it("builds the Gemini provider from settings", async () => {
    const client = await AIClient.fromSettings(geminiSettings());
    expect(mocks.createGeminiProvider).toHaveBeenCalledTimes(1);
    expect(mocks.createGeminiProvider.mock.calls[0][0]).toMatchObject({ apiKey: "g-key", model: "gemini-2.5-flash" });
    expect(mocks.createOpenAICompatibleProvider).not.toHaveBeenCalled();
    const chunks: string[] = [];
    for await (const chunk of client.stream(MESSAGES)) chunks.push(chunk);
    expect(chunks).toEqual(["chunk"]);
  });

  it("builds the OpenAI-compatible provider with baseUrl from settings", async () => {
    await AIClient.fromSettings({
      ...DEFAULT_AI_SETTINGS,
      provider: "openai-compatible",
      apiKeys: { openaiCompatible: "o-key" },
      models: { gemini: "gemini-2.5-flash", openaiCompatible: "llama3" },
      openaiBaseUrl: "http://localhost:11434/v1",
    });
    expect(mocks.createOpenAICompatibleProvider).toHaveBeenCalledTimes(1);
    expect(mocks.createOpenAICompatibleProvider.mock.calls[0][0]).toMatchObject({
      apiKey: "o-key",
      model: "llama3",
      baseUrl: "http://localhost:11434/v1",
    });
  });

  it("allows the OpenAI-compatible provider without a key (local servers)", async () => {
    await AIClient.fromSettings({
      ...DEFAULT_AI_SETTINGS,
      provider: "openai-compatible",
      apiKeys: {},
    });
    expect(mocks.createOpenAICompatibleProvider).toHaveBeenCalledTimes(1);
  });

  it("rejects Gemini without a key with a friendly error", async () => {
    await expect(AIClient.fromSettings({ ...DEFAULT_AI_SETTINGS, provider: "gemini", apiKeys: {} })).rejects.toMatchObject({
      code: "provider.missing-key",
    });
  });

  it("prepends the system prompt and forwards the abort signal", async () => {
    const seen: Message[][] = [];
    const signals: (AbortSignal | undefined)[] = [];
    mocks.createGeminiProvider.mockImplementationOnce(
      () =>
        ({
          name: "fake",
          generateStream: async (messages: Message[], signal?: AbortSignal) => {
            seen.push(messages);
            signals.push(signal);
            return new ReadableStream<string>({ start(c) { c.close(); } });
          },
        }) as LLMProvider,
    );
    const controller = new AbortController();
    const client = await AIClient.fromSettings(geminiSettings());
    for await (const _ of client.stream(MESSAGES, controller.signal)) {
      void _;
    }
    expect(seen[0][0]).toEqual({ role: "system", content: SYSTEM_PROMPT });
    expect(seen[0][1]).toEqual(MESSAGES[0]);
    expect(signals[0]).toBe(controller.signal);
  });

  it("documents the full block schema in the system prompt", () => {
    expect(SYSTEM_PROMPT).toContain("[INSERT_BLOCKS]");
    expect(SYSTEM_PROMPT).toContain("tableContent");
    expect(SYSTEM_PROMPT).toContain("checkListItem");
  });

  it("surfaces missing-key errors as ProviderError", () => {
    expect(new ProviderError("provider.missing-key", "msg").code).toBe("provider.missing-key");
  });
});
