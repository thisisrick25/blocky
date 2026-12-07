import { describe, expect, it, vi } from "vitest";

import { createOpenAICompatibleProvider } from "./openaiCompatible";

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

describe("OpenAI-compatible provider", () => {
  it("buffers SSE across chunk boundaries and streams delta content", async () => {
    const fetchFn = fakeStreamFetch([
      'data: {"choices":[{"delta":{"content":"Hel',
      'lo"}}]}\n\ndata: {"choices":[{"delta":{"content":" world"}}]}\n\n',
      'data: {"choices":[{"delta":{}}]}\n\n',
    ]);
    const provider = createOpenAICompatibleProvider({ apiKey: "sk-1", model: "gpt-4o-mini", fetchFn });
    const text = await collect(await provider.generateStream(DOC_MESSAGES));
    expect(text).toBe("Hello world");
  });

  it("posts to baseUrl/chat/completions with a Bearer header", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const fetchFn = fakeStreamFetch(["data: {}\n\n"], calls);
    const provider = createOpenAICompatibleProvider({
      apiKey: "sk-secret",
      model: "gpt-4o-mini",
      baseUrl: "https://api.openai.com/v1",
      fetchFn,
    });
    await collect(await provider.generateStream(DOC_MESSAGES));
    const init = calls[0].init as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-secret");
    expect(String(calls[0].input)).toBe("https://api.openai.com/v1/chat/completions");
    const body = JSON.parse(String(init.body)) as { model: string; stream: boolean; messages: unknown[] };
    expect(body.model).toBe("gpt-4o-mini");
    expect(body.stream).toBe(true);
    expect(body.messages).toHaveLength(2);
  });

  it("defaults the baseUrl to the OpenAI API", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const fetchFn = fakeStreamFetch(["data: {}\n\n"], calls);
    const provider = createOpenAICompatibleProvider({ apiKey: "k", model: "m", fetchFn });
    await collect(await provider.generateStream(DOC_MESSAGES));
    expect(String(calls[0].input)).toBe("https://api.openai.com/v1/chat/completions");
  });

  it("strips trailing slashes from custom baseUrls", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const fetchFn = fakeStreamFetch(["data: {}\n\n"], calls);
    const provider = createOpenAICompatibleProvider({
      apiKey: "k",
      model: "m",
      baseUrl: "http://localhost:11434/v1/",
      fetchFn,
    });
    await collect(await provider.generateStream(DOC_MESSAGES));
    expect(String(calls[0].input)).toBe("http://localhost:11434/v1/chat/completions");
  });

  it("passes system messages through with their role", async () => {
    const calls: Array<Record<string, unknown>> = [];
    const fetchFn = fakeStreamFetch(["data: {}\n\n"], calls);
    const provider = createOpenAICompatibleProvider({ apiKey: "k", model: "m", fetchFn });
    await collect(
      await provider.generateStream([{ role: "system", content: "Be brief." }, ...DOC_MESSAGES]),
    );
    const body = JSON.parse(String((calls[0].init as RequestInit).body)) as {
      messages: Array<{ role: string }>;
    };
    expect(body.messages.map((m) => m.role)).toEqual(["system", "user", "assistant"]);
  });

  it("propagates abort while streaming", async () => {
    const controller = new AbortController();
    const fetchFn = fakeStreamFetch([
      'data: {"choices":[{"delta":{"content":"a"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"b"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"c"}}]}\n\n',
    ]);
    const provider = createOpenAICompatibleProvider({ apiKey: "k", model: "m", fetchFn });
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
    const provider = createOpenAICompatibleProvider({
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
    const provider = createOpenAICompatibleProvider({ apiKey: "k", model: "m", fetchFn });
    await expect(provider.generateStream(DOC_MESSAGES).then(collect)).rejects.toMatchObject({ code: "provider.network" });
  });

  it("emits nothing for an empty stream", async () => {
    const fetchFn = fakeStreamFetch([]);
    const provider = createOpenAICompatibleProvider({ apiKey: "k", model: "m", fetchFn });
    expect(await collect(await provider.generateStream(DOC_MESSAGES))).toBe("");
  });
});
