"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AIClient } from "@/lib/ai/client";
import { ProviderError } from "@/lib/ai/providers/errors";
import type { AISettings } from "@/lib/ai/settings";
import type { Message } from "@/lib/ai/types";

const GREETING = "Hello! I am your AI assistant. How can I help you today?";

export function friendlyAiError(error: unknown): string {
  if (error instanceof ProviderError) return error.message;
  if (error instanceof Error && error.message !== "") return error.message;
  return "Something went wrong. Please try again.";
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function useAi() {
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", content: GREETING }]);
  const [isGenerating, setIsGenerating] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const sendMessage = useCallback(
    async (content: string, settings: AISettings) => {
      if (!content.trim() || abortRef.current !== null) return;

      const controller = new AbortController();
      abortRef.current = controller;

      const userMessage: Message = { role: "user", content };
      const history = [...messages, userMessage];
      setMessages(history);
      setIsGenerating(true);

      try {
        const client = await AIClient.fromSettings(settings);
        const assistantMessage: Message = { role: "assistant", content: "" };
        setMessages([...history, assistantMessage]);

        let accumulatedContent = "";
        for await (const chunk of client.stream(history, controller.signal)) {
          accumulatedContent += chunk;
          setMessages((prev) => {
            const updated = [...prev];
            updated[updated.length - 1] = { ...assistantMessage, content: accumulatedContent };
            return updated;
          });
        }
      } catch (error) {
        if (!isAbortError(error)) {
          setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${friendlyAiError(error)}` }]);
        }
      } finally {
        abortRef.current = null;
        setIsGenerating(false);
      }
    },
    [messages],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  return { messages, sendMessage, stop, isGenerating };
}
