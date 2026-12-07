import { describe, expect, it, vi } from "vitest";

import { createGeminiProvider } from "./gemini";

const DOC_MESSAGES = [
  { role: "user" as const, content: "Hello" },
  { role: "assistant" as const, content: "Hi there" },
];

function fakeStreamFetch(chunks: string[], calls?: Array<Record<string, unknown>>) {
  return vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls?.push({ input: String(_input), init: init ?? {} });
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        for (const chunk of chunks) {
          if (init?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
          controller.enqueue(encoder.encode(chunk));
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
        controller.close();
      },
    });
    return new Response(stream, { status: 200 });
  });
}

function fakeStatusFetch(status: number, body: string) {
  return vi.fn(async () => new Response(body, { status }));
}

async function collect(stream: ReadableStream<string>): Promise<string> {
  const reader = stream.getReader();
  let out = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    out += value;
  }
  return out;
}

describe("GeminiProvider", () => {
  it("buffers SSE across chunk boundaries and streams text deltas", async () => {
    const fetchFn = fakeStreamFetch([
      'data: {"candidates":[{"content":{"parts":[{"text":"Hel',
      'lo"}]}}]}\n\ndata: {"candidates":[{"content":{"parts":[{"text":" world"}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"!"}]}}]}\n\n',
    ]);
    const provider = createGeminiProvider({ apiKey: "key-1", model: "gemini-2.5-flash", fetchFn });
    const text = await collect(await provider.generateStream(DOC_MESSAGES));
    expect(text).toBe("Hello world!");
  });

  it("sends the key via header and never in the URL", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const fetchFn = fakeStreamFetch(["data: {}\n\n"], calls);
    const provider = createGeminiProvider({ apiKey: "secret-key", model: "gemini-2.5-flash", fetchFn });
    await collect(await provider.generateStream(DOC_MESSAGES));
    const init = calls[0].init as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("secret-key");
    expect(String(calls[0].input)).not.toContain("secret-key");
    expect(String(calls[0].input)).toContain("alt=sse");
  });

  it("maps user/assistant roles and separates system instruction", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const fetchFn = fakeStreamFetch(["data: {}\n\n"], calls);
    const provider = createGeminiProvider({ apiKey: "k", model: "m", fetchFn });
    await collect(
      await provider.generateStream([
        { role: "system", content: "Be brief." },
        ...DOC_MESSAGES,
      ]),
    );
    const body = JSON.parse(String((calls[0].init as RequestInit).body)) as {
      systemInstruction?: { parts: Array<{ text: string }> };
      contents: Array<{ role: string }>;
    };
    expect(body.systemInstruction?.parts[0].text).toBe("Be brief.");
    expect(body.contents.map((c) => c.role)).toEqual(["user", "model"]);
  });

  it("propagates abort while streaming", async () => {
    const controller = new AbortController();
    const fetchFn = fakeStreamFetch([
      'data: {"candidates":[{"content":{"parts":[{"text":"a"}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"b"}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":"c"}]}}]}\n\n',
    ]);
    const provider = createGeminiProvider({ apiKey: "k", model: "m", fetchFn });
    const stream = await provider.generateStream(DOC_MESSAGES, controller.signal);
    const reader = stream.getReader();
    await reader.read();
    controller.abort();
    await expect(reader.read()).rejects.toMatchObject({ name: "AbortError" });
  });

  it.each([
    [401, '{"error":{"message":"bad key"}}', "provider.invalid-key"],
    [403, "forbidden", "provider.invalid-key"],
    [429, "slow down", "provider.rate-limited"],
    [404, "model missing", "provider.model-or-request"],
    [400, "bad request", "provider.model-or-request"],
    [500, "boom", "provider.http"],
  ])("maps HTTP %i to %s", async (status, body, code) => {
    const provider = createGeminiProvider({
      apiKey: "k",
      model: "m",
      fetchFn: fakeStatusFetch(status, body),
    });
    await expect(provider.generateStream(DOC_MESSAGES).then(collect)).rejects.toMatchObject({ code });
  });

  it("maps network failures to a friendly error", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const provider = createGeminiProvider({ apiKey: "k", model: "m", fetchFn });
    await expect(provider.generateStream(DOC_MESSAGES).then(collect)).rejects.toMatchObject({ code: "provider.network" });
  });

  it("emits nothing for an empty stream", async () => {
    const fetchFn = fakeStreamFetch([]);
    const provider = createGeminiProvider({ apiKey: "k", model: "m", fetchFn });
    expect(await collect(await provider.generateStream(DOC_MESSAGES))).toBe("");
  });
});
