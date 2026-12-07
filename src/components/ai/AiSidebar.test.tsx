import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AiSidebar } from "./AiSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import type { PartialBlock } from "@blocknote/core";

const aiState = vi.hoisted(() => ({
  messages: [] as Array<{ role: "user" | "assistant" | "system"; content: string }>,
  isGenerating: false,
  sendMessage: vi.fn(),
  stop: vi.fn(),
}));

vi.mock("@/hooks/useAi", () => ({
  useAi: () => ({
    messages: aiState.messages,
    isGenerating: aiState.isGenerating,
    sendMessage: aiState.sendMessage,
    stop: aiState.stop,
  }),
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
    removeItem: (key: string) => map.delete(key),
    setItem: (key: string, value: string) => map.set(key, value),
  };
}

const PARAGRAPH_BLOCK = [{ type: "paragraph", content: [{ type: "text", text: "Generated" }] }];

function renderSidebar(props: Partial<Parameters<typeof AiSidebar>[0]> = {}) {
  return render(
    <SidebarProvider>
      <AiSidebar
        initialContext={null}
        onContextClear={vi.fn()}
        onInsertBlocks={vi.fn()}
        {...props}
      />
    </SidebarProvider>,
  );
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", { value: memoryStorage(), configurable: true });
  aiState.messages = [];
  aiState.isGenerating = false;
  aiState.sendMessage.mockReset();
  aiState.stop.mockReset();
});

function seedSettings(overrides: Record<string, unknown> = {}) {
  window.localStorage.setItem(
    "blocky.ai.settings",
    JSON.stringify({ provider: "gemini", apiKeys: { gemini: "test-key" }, ...overrides }),
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AiSidebar", () => {
  it("sends the typed message with current settings", () => {
    seedSettings();
    renderSidebar();
    const input = screen.getByPlaceholderText("Ask AI...");
    fireEvent.change(input, { target: { value: "Write a haiku" } });
    fireEvent.click(screen.getByTitle("Send"));
    expect(aiState.sendMessage).toHaveBeenCalledTimes(1);
    expect(aiState.sendMessage.mock.calls[0][0]).toBe("Write a haiku");
    expect(aiState.sendMessage.mock.calls[0][1]).toMatchObject({ provider: "gemini" });
  });

  it("opens settings instead of sending when the gemini key is missing", () => {
    renderSidebar();
    const input = screen.getByPlaceholderText("Ask AI...");
    fireEvent.change(input, { target: { value: "hello" } });
    fireEvent.click(screen.getByTitle("Send"));
    expect(aiState.sendMessage).not.toHaveBeenCalled();
    expect(screen.getByText("AI settings")).toBeInTheDocument();
  });

  it("saves provider settings and removes the stored key", () => {
    renderSidebar();
    fireEvent.click(screen.getByTitle("AI settings"));
    fireEvent.click(screen.getByRole("button", { name: "OpenAI-compatible" }));
    expect(screen.getByPlaceholderText("https://api.openai.com/v1")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("sk-..."), { target: { value: "  sk-test  " } });
    fireEvent.change(screen.getByPlaceholderText("Model name"), { target: { value: "llama3.1" } });
    fireEvent.change(screen.getByPlaceholderText("https://api.openai.com/v1"), {
      target: { value: "http://localhost:11434/v1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const stored = JSON.parse(window.localStorage.getItem("blocky.ai.settings") ?? "{}");
    expect(stored.provider).toBe("openai-compatible");
    expect(stored.apiKeys.openaiCompatible).toBe("sk-test");
    expect(stored.models.openaiCompatible).toBe("llama3.1");
    expect(stored.openaiBaseUrl).toBe("http://localhost:11434/v1");

    fireEvent.click(screen.getByTitle("AI settings"));
    fireEvent.click(screen.getByRole("button", { name: "Remove key" }));
    const after = JSON.parse(window.localStorage.getItem("blocky.ai.settings") ?? "{}");
    expect(after.apiKeys.openaiCompatible ?? "").toBe("");
  });

  it("offers a validated insert button for generated blocks", () => {
    const onInsertBlocks = vi.fn();
    aiState.messages = [
      {
        role: "assistant",
        content: 'Here you go.\n[INSERT_BLOCKS]\n' + JSON.stringify(PARAGRAPH_BLOCK) + "\n[/INSERT_BLOCKS]",
      },
    ];
    renderSidebar({ onInsertBlocks });
    fireEvent.click(screen.getByRole("button", { name: /Insert into Page/i }));
    expect(onInsertBlocks).toHaveBeenCalledTimes(1);
    expect(onInsertBlocks.mock.calls[0][0][0].type).toBe("paragraph");
  });

  it("shows no insert button when the model returns invalid block JSON", () => {
    const onInsertBlocks = vi.fn();
    aiState.messages = [
      { role: "assistant", content: "[INSERT_BLOCKS]\n{not json}\n[/INSERT_BLOCKS]" },
    ];
    renderSidebar({ onInsertBlocks });
    expect(screen.queryByRole("button", { name: /Insert into Page/i })).not.toBeInTheDocument();
    expect(onInsertBlocks).not.toHaveBeenCalled();
  });

  it("shows a stop button while generating and calls stop()", () => {
    aiState.isGenerating = true;
    renderSidebar();
    fireEvent.click(screen.getByTitle("Stop"));
    expect(aiState.stop).toHaveBeenCalledTimes(1);
  });

  it("offers quick actions that embed the attached context", async () => {
    aiState.sendMessage.mockResolvedValue(undefined);
    renderSidebar({ initialContext: "Selected text goes here" });
    fireEvent.click(screen.getByRole("button", { name: "Summarize" }));
    await waitFor(() => expect(aiState.sendMessage).toHaveBeenCalledTimes(1));
    expect(aiState.sendMessage.mock.calls[0][0]).toContain("Selected text goes here");
  });

  it("prefers fresh selection context over the attached block context", async () => {
    aiState.sendMessage.mockResolvedValue(undefined);
    renderSidebar({
      initialContext: "Old block",
      getSelectionContext: () => "Fresh selection",
    });
    fireEvent.click(screen.getByRole("button", { name: "Improve writing" }));
    await waitFor(() => expect(aiState.sendMessage).toHaveBeenCalledTimes(1));
    expect(aiState.sendMessage.mock.calls[0][0]).toContain("Fresh selection");
    expect(aiState.sendMessage.mock.calls[0][0]).not.toContain("Old block");
  });

  it("skips quick actions when no selection is available", () => {
    aiState.sendMessage.mockResolvedValue(undefined);
    renderSidebar({
      initialContext: "Old block",
      getSelectionContext: () => null,
    });
    fireEvent.click(screen.getByRole("button", { name: "Summarize" }));
    expect(aiState.sendMessage).not.toHaveBeenCalled();
  });
});
