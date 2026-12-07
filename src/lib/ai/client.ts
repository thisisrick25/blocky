import { blockSchemaSummary } from "./blocks";
import { ProviderError } from "./providers/errors";
import { createGeminiProvider } from "./providers/gemini";
import { createOpenAICompatibleProvider } from "./providers/openaiCompatible";
import { getPlatformFetch } from "./fetchAdapter";
import type { AISettings } from "./settings";
import type { LLMProvider, Message } from "./types";

export const SYSTEM_PROMPT = `You are the built-in AI assistant for Blocky, a block-based editor.
Help the user write, edit, explain, summarize, and brainstorm content. Answer in the user's language.

When the user asks you to create, add, or insert content into the page, append a JSON payload wrapped in markers:

[INSERT_BLOCKS]
[
  { "type": "paragraph", "content": "Your generated text" }
]
[/INSERT_BLOCKS]

Rules for the payload:
- It must be a single valid JSON array; wrap only content the user wants inserted into the page.
- Keep the text before and after the markers short and helpful.
- For lists, emit one block per item instead of nesting newlines.

Supported block shapes:
${blockSchemaSummary()}`;

export class AIClient {
  private constructor(private readonly provider: LLMProvider) {}

  static async fromSettings(settings: AISettings): Promise<AIClient> {
    const fetchFn = await getPlatformFetch();
    if (settings.provider === "gemini") {
      const apiKey = settings.apiKeys.gemini?.trim() ?? "";
      if (apiKey === "") {
        throw new ProviderError("provider.missing-key", "Add a Google AI Studio API key in AI settings.");
      }
      return new AIClient(createGeminiProvider({ apiKey, model: settings.models.gemini, fetchFn }));
    }
    const apiKey = settings.apiKeys.openaiCompatible?.trim() ?? "";
    return new AIClient(
      createOpenAICompatibleProvider({
        apiKey,
        model: settings.models.openaiCompatible,
        baseUrl: settings.openaiBaseUrl,
        fetchFn,
      }),
    );
  }

  async *stream(messages: Message[], signal?: AbortSignal): AsyncGenerator<string> {
    const stream = await this.provider.generateStream([{ role: "system", content: SYSTEM_PROMPT }, ...messages], signal);
    const reader = stream.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
  }
}
