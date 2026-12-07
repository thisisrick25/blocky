import type { LLMProvider, Message } from "../types";
import type { ProviderFactoryArgs } from "../fetchAdapter";
import { connectAbort, sseDataChunks } from "./sse";
import { mapHttpError, mapNetworkError, ProviderError } from "./errors";

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";

interface GeminiPart {
  text?: string;
}

interface GeminiChunk {
  candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
}

interface GeminiRequestBody {
  contents: Array<{ role: "user" | "model"; parts: GeminiPart[] }>;
  systemInstruction?: { parts: GeminiPart[] };
}

function toGeminiRequest(messages: Message[]): GeminiRequestBody {
  const contents: GeminiRequestBody["contents"] = [];
  const systemParts: GeminiPart[] = [];
  for (const message of messages) {
    if (message.role === "system") {
      systemParts.push({ text: message.content });
      continue;
    }
    contents.push({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    });
  }
  const body: GeminiRequestBody = { contents };
  if (systemParts.length > 0) {
    body.systemInstruction = { parts: systemParts };
  }
  return body;
}

export function createGeminiProvider({
  apiKey,
  model,
  baseUrl = GEMINI_BASE_URL,
  fetchFn = (...args) => fetch(...args),
}: ProviderFactoryArgs): LLMProvider {
  return {
    name: "gemini",
    async generateStream(messages, signal) {
      try {
        const url = `${baseUrl.replace(/\/+$/, "")}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
        const connect = connectAbort(signal);
        let response: Response;
        try {
          response = await fetchFn(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify(toGeminiRequest(messages)),
            signal: connect.signal,
          });
        } finally {
          connect.done();
        }
        if (!response.ok) {
          throw mapHttpError(response.status, await response.text());
        }
        if (response.body === null) {
          return new ReadableStream<string>({ start: (controller) => controller.close() });
        }
        return new ReadableStream<string>({
          async start(controller) {
            try {
              for await (const data of sseDataChunks(response.body as ReadableStream<Uint8Array>)) {
                if (data === "[DONE]") break;
                let parsed: GeminiChunk;
                try {
                  parsed = JSON.parse(data) as GeminiChunk;
                } catch {
                  continue;
                }
                for (const part of parsed.candidates?.[0]?.content?.parts ?? []) {
                  if (typeof part.text === "string" && part.text.length > 0) {
                    controller.enqueue(part.text);
                  }
                }
              }
              controller.close();
            } catch (error) {
              controller.error(mapNetworkError(error));
            }
          },
          cancel() {
            void response.body?.cancel();
          },
        });
      } catch (error) {
        throw mapNetworkError(error);
      }
    },
  };
}

export { ProviderError };
