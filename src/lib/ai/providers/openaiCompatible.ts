import type { LLMProvider, Message } from "../types";
import type { ProviderFactoryArgs } from "../fetchAdapter";
import { connectAbort, sseDataChunks } from "./sse";
import { mapHttpError, mapNetworkError, ProviderError } from "./errors";

const OPENAI_BASE_URL = "https://api.openai.com/v1";

type OpenAICompatibleFactoryArgs = ProviderFactoryArgs;

interface ChatChunk {
  choices?: Array<{ delta?: { content?: string } }>;
}

function toChatRequest(model: string, messages: Message[]) {
  return {
    model,
    stream: true,
    messages: messages.map((message) => ({ role: message.role, content: message.content })),
  };
}

export function createOpenAICompatibleProvider({
  apiKey,
  model,
  baseUrl = OPENAI_BASE_URL,
  fetchFn = (...args) => fetch(...args),
}: OpenAICompatibleFactoryArgs): LLMProvider {
  return {
    name: "openai-compatible",
    async generateStream(messages, signal) {
      try {
        const url = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
        const connect = connectAbort(signal);
        let response: Response;
        try {
          response = await fetchFn(url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(toChatRequest(model, messages)),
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
                let parsed: ChatChunk;
                try {
                  parsed = JSON.parse(data) as ChatChunk;
                } catch {
                  continue;
                }
                const delta = parsed.choices?.[0]?.delta?.content;
                if (typeof delta === "string" && delta.length > 0) {
                  controller.enqueue(delta);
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
