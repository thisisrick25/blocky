export type Message = {
  role: "user" | "assistant" | "system";
  content: string;
};

export interface LLMProvider {
  name: string;
  generateStream(messages: Message[], signal?: AbortSignal): Promise<ReadableStream<string>>;
}
