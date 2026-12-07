import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAi } from "./useAi";
import { ProviderError } from "@/lib/ai/providers/errors";
import { DEFAULT_AI_SETTINGS, type AISettings } from "@/lib/ai/settings";
import type { Message } from "@/lib/ai/types";

const mocks = vi.hoisted(() => {
  return {
    fromSettings: vi.fn(),
  };
});

vi.mock("@/lib/ai/client", () => ({
  AIClient: { fromSettings: mocks.fromSettings },
}));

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
  } satisfies Storage;
}

const SETTINGS: AISettings = { ...DEFAULT_AI_SETTINGS, provider: "gemini", apiKeys: { gemini: "k" } };

function streamFrom(chunks: string[], signal?: AbortSignal) {
  async function* generate(): AsyncGenerator<string> {
    for (const chunk of chunks) {
      if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
      yield chunk;
    }
  }
  return generate();
}

function fakeClient(stream: (signal?: AbortSignal) => AsyncGenerator<string>) {
  return { stream: (messages: Message[], signal?: AbortSignal) => stream(signal) };
}

beforeEach(() => {
  mocks.fromSettings.mockReset();
  mocks.fromSettings.mockResolvedValue(fakeClient((signal) => streamFrom(["Hello", " world"], signal)));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useAi", () => {
  it("streams chunks into the assistant message", async () => {
    const { result } = renderHook(() => useAi());
    await act(async () => {
      await result.current.sendMessage("hi", SETTINGS);
    });
    expect(result.current.messages).toHaveLength(3);
    expect(result.current.messages[1]).toEqual({ role: "user", content: "hi" });
    expect(result.current.messages[2]).toEqual({ role: "assistant", content: "Hello world" });
    expect(result.current.isGenerating).toBe(false);
  });

  it("ignores sends while a stream is running", async () => {
    const { result } = renderHook(() => useAi());
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mocks.fromSettings.mockResolvedValue(
      fakeClient((signal) =>
        (async function* () {
          await gate;
          if (signal?.aborted) throw new DOMException("aborted", "AbortError");
          yield "late";
        })(),
      ),
    );
    await act(async () => {
      void result.current.sendMessage("first", SETTINGS);
    });
    await act(async () => {
      await result.current.sendMessage("second", SETTINGS);
    });
    release();
    await waitFor(() => expect(result.current.isGenerating).toBe(false));
    const userMessages = result.current.messages.filter((message) => message.role === "user");
    expect(userMessages).toHaveLength(1);
    expect(userMessages[0].content).toBe("first");
  });

  it("stop() aborts the stream and keeps partial content without an error bubble", async () => {
    const { result } = renderHook(() => useAi());
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mocks.fromSettings.mockResolvedValue(
      fakeClient((signal) =>
        (async function* () {
          yield "Hello";
          await gate;
          if (signal?.aborted) throw new DOMException("aborted", "AbortError");
          yield " world";
        })(),
      ),
    );
    await act(async () => {
      void result.current.sendMessage("write", SETTINGS);
    });
    await waitFor(() => expect(result.current.messages[2]?.content).toBe("Hello"));
    await act(async () => {
      result.current.stop();
    });
    release();
    await waitFor(() => expect(result.current.isGenerating).toBe(false));
    const last = result.current.messages[result.current.messages.length - 1];
    expect(last.role).toBe("assistant");
    expect(last.content).toBe("Hello");
    expect(last.content).not.toContain("Error");
  });

  it("maps ProviderError messages into the conversation", async () => {
    mocks.fromSettings.mockRejectedValue(new ProviderError("provider.invalid-key", "Your API key was rejected."));
    const { result } = renderHook(() => useAi());
    await act(async () => {
      await result.current.sendMessage("hi", SETTINGS);
    });
    const last = result.current.messages[result.current.messages.length - 1];
    expect(last.content).toContain("Your API key was rejected.");
    expect(result.current.isGenerating).toBe(false);
  });

  it("falls back to a generic message for unknown failures", async () => {
    mocks.fromSettings.mockRejectedValue("boom");
    const { result } = renderHook(() => useAi());
    await act(async () => {
      await result.current.sendMessage("hi", SETTINGS);
    });
    expect(result.current.messages[result.current.messages.length - 1].content).toContain("Something went wrong");
  });
});

describe("useAiSettings storage contract", () => {
  it("uses loadAiSettings semantics through the hook", async () => {
    const storage = memoryStorage();
    storage.setItem(
      "blocky.ai.settings",
      JSON.stringify({ provider: "openai-compatible", apiKeys: { openaiCompatible: "o" }, models: {} }),
    );
    const { loadAiSettings } = await import("@/lib/ai/settings");
    const loaded = loadAiSettings(storage);
    expect(loaded.provider).toBe("openai-compatible");
    expect(loaded.apiKeys.openaiCompatible).toBe("o");
    expect(loaded.models.gemini).toBe(DEFAULT_AI_SETTINGS.models.gemini);
  });
});
