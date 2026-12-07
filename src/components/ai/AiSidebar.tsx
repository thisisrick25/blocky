"use client";

import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { LuSparkles, LuSend, LuBot, LuSettings2, LuX, LuCirclePlus, LuSquare } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useState, useEffect } from "react";
import { useAi } from "@/hooks/useAi";
import { useAiSettings } from "@/hooks/useAiSettings";
import type { AIProviderId, AISettings } from "@/lib/ai/settings";
import { parseGeneratedBlocks } from "@/lib/ai/blocks";
import type { PartialBlock } from "@blocknote/core";

interface AiSidebarProps {
  initialContext?: string | null;
  onContextClear?: () => void;
  onInsertBlocks?: (blocks: PartialBlock[]) => void;
  getSelectionContext?: () => string | null;
}

const MODEL_PRESETS: Record<AIProviderId, string[]> = {
  gemini: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
  "openai-compatible": ["gpt-4o-mini", "gpt-4o", "llama3.1"],
};

const PROVIDER_LABELS: Record<AIProviderId, string> = {
  gemini: "Gemini",
  "openai-compatible": "OpenAI-compatible",
};

const QUICK_ACTIONS: Array<{ label: string; prompt: (context: string) => string }> = [
  {
    label: "Improve writing",
    prompt: (context) => `Improve the writing of the following text. Return the improved text only:\n\n${context}`,
  },
  {
    label: "Summarize",
    prompt: (context) => `Summarize the following text:\n\n${context}`,
  },
  {
    label: "Continue writing",
    prompt: (context) => `Continue writing the following text. Continue naturally from where it stops:\n\n${context}`,
  },
];

const INSERT_PATTERN = /\[INSERT_BLOCKS\][\s\S]*?\[\/INSERT_BLOCKS\]/g;

export function AiSidebar({ initialContext, onContextClear, onInsertBlocks, getSelectionContext }: AiSidebarProps) {
  const [input, setInput] = useState("");
  const { messages, sendMessage, isGenerating, stop } = useAi();
  const { settings, saveSettings } = useAiSettings();
  const [showSettings, setShowSettings] = useState(false);
  const [draft, setDraft] = useState<AISettings>(settings);

  const geminiKeyMissing =
    settings.provider === "gemini" && !(settings.apiKeys.gemini ?? "").trim();

  useEffect(() => {
    if (initialContext) {
      setInput(`Explain this block: ${initialContext}`);
    }
  }, [initialContext]);

  const toggleSettings = () => {
    if (!showSettings) setDraft(settings);
    setShowSettings(!showSettings);
  };

  const handleSend = () => {
    if (isGenerating) return;
    if (geminiKeyMissing) {
      setDraft(settings);
      setShowSettings(true);
      return;
    }
    const text = input.trim();
    if (!text) return;
    sendMessage(text, settings);
    setInput("");
    if (onContextClear) onContextClear();
  };

  const handleSaveSettings = () => {
    saveSettings(draft);
    setShowSettings(false);
  };

  const handleRemoveKey = () => {
    const next: AISettings =
      draft.provider === "gemini"
        ? { ...draft, apiKeys: { ...draft.apiKeys, gemini: "" } }
        : { ...draft, apiKeys: { ...draft.apiKeys, openaiCompatible: "" } };
    setDraft(next);
    saveSettings(next);
  };

  const sendQuickAction = (buildPrompt: (context: string) => string) => {
    if (isGenerating) return;
    const context = getSelectionContext ? getSelectionContext() : initialContext ?? null;
    if (!context) return;
    sendMessage(buildPrompt(context), settings);
    setInput("");
    if (onContextClear) onContextClear();
  };

  return (
    <Sidebar side="right" variant="sidebar" className="border-l border-[#f1f1ef] bg-[#fbfbfa]">
      <SidebarHeader className="p-4 flex flex-row items-center justify-between mt-2">
        <div className="flex items-center gap-2">
          <LuSparkles className="w-5 h-5 text-purple-500" />
          <span className="font-medium text-sm text-[#37352f]">Ask AI</span>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-[#efefed]" onClick={toggleSettings} title="AI settings">
            <LuSettings2 className="w-4 h-4 text-[#37352f]/60" />
          </Button>
        </div>
      </SidebarHeader>
      <SidebarContent className="flex flex-col h-full overflow-hidden bg-[#fbfbfa]">
        {showSettings ? (
          <div className="p-6 space-y-5">
            <h3 className="text-sm font-medium text-[#37352f]">AI settings</h3>
            <div className="space-y-2">
              <label className="text-[10px] uppercase font-bold text-[#37352f]/40 tracking-wider">Provider</label>
              <div className="flex gap-2">
                {(Object.keys(PROVIDER_LABELS) as AIProviderId[]).map((providerId) => (
                  <Button
                    key={providerId}
                    type="button"
                    variant={draft.provider === providerId ? "default" : "secondary"}
                    size="sm"
                    className={`h-7 text-xs shadow-none rounded-[4px] ${
                      draft.provider === providerId
                        ? "bg-[#2383e2] hover:bg-[#1a65b0] text-white"
                        : "bg-[#f1f1ef] text-[#37352f] hover:bg-[#efefed]"
                    }`}
                    onClick={() => setDraft({ ...draft, provider: providerId })}
                  >
                    {PROVIDER_LABELS[providerId]}
                  </Button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] uppercase font-bold text-[#37352f]/40 tracking-wider">
                {draft.provider === "gemini" ? "Google AI Studio API key" : "API key (empty for local servers)"}
              </label>
              <Input
                type="password"
                placeholder={draft.provider === "gemini" ? "Paste your key here..." : "sk-..."}
                className="bg-white border-[#f1f1ef] focus:border-purple-300 transition-all text-sm rounded-[4px]"
                value={draft.provider === "gemini" ? (draft.apiKeys.gemini ?? "") : (draft.apiKeys.openaiCompatible ?? "")}
                onChange={(e) =>
                  setDraft(
                    draft.provider === "gemini"
                      ? { ...draft, apiKeys: { ...draft.apiKeys, gemini: e.target.value } }
                      : { ...draft, apiKeys: { ...draft.apiKeys, openaiCompatible: e.target.value } },
                  )
                }
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] uppercase font-bold text-[#37352f]/40 tracking-wider">Model</label>
              <Input
                list="blocky-model-presets"
                placeholder="Model name"
                className="bg-white border-[#f1f1ef] focus:border-purple-300 transition-all text-sm rounded-[4px]"
                value={draft.provider === "gemini" ? draft.models.gemini : draft.models.openaiCompatible}
                onChange={(e) =>
                  setDraft(
                    draft.provider === "gemini"
                      ? { ...draft, models: { ...draft.models, gemini: e.target.value } }
                      : { ...draft, models: { ...draft.models, openaiCompatible: e.target.value } },
                  )
                }
              />
              <datalist id="blocky-model-presets">
                {MODEL_PRESETS[draft.provider].map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>
            {draft.provider === "openai-compatible" && (
              <div className="space-y-2">
                <label className="text-[10px] uppercase font-bold text-[#37352f]/40 tracking-wider">Base URL</label>
                <Input
                  placeholder="https://api.openai.com/v1"
                  className="bg-white border-[#f1f1ef] focus:border-purple-300 transition-all text-sm rounded-[4px]"
                  value={draft.openaiBaseUrl ?? ""}
                  onChange={(e) => setDraft({ ...draft, openaiBaseUrl: e.target.value })}
                />
              </div>
            )}
            <div className="flex gap-2">
              <Button className="flex-1 bg-[#2383e2] hover:bg-[#1a65b0] text-white shadow-none rounded-[4px] h-8 text-sm font-medium" onClick={handleSaveSettings}>
                Save
              </Button>
              <Button variant="secondary" className="bg-[#f1f1ef] hover:bg-[#efefed] text-[#37352f] shadow-none rounded-[4px] h-8 text-sm font-medium" onClick={handleRemoveKey}>
                Remove key
              </Button>
            </div>
            <div className="p-3 bg-[#f1f1ef]/50 rounded-[4px]">
              <p className="text-[11px] leading-relaxed text-[#37352f]/60">
                Your keys stay on this device and are sent only to the provider you configure, directly from your browser or desktop app.
              </p>
            </div>
          </div>
        ) : (
          <>
            <ScrollArea className="flex-1 p-4">
              <div className="space-y-6">
                {messages.map((msg, i) => {
                  const blocks = msg.role === "assistant" ? parseGeneratedBlocks(msg.content) : null;
                  const cleanContent = msg.content.replace(INSERT_PATTERN, "");

                  return (
                    <div key={i} className={`flex gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                      <div className={`w-6 h-6 rounded-[3px] flex items-center justify-center shrink-0 ${msg.role === 'assistant' ? 'bg-[#fbfbfa] text-[#37352f]/80' : 'bg-[#e1e1e1] text-[#37352f]'}`}>
                        {msg.role === 'assistant' ? <LuBot className="w-3.5 h-3.5" /> : <div className="text-[10px] font-bold">ME</div>}
                      </div>
                      <div className="flex flex-col gap-1 max-w-[85%] mt-0.5">
                        <div className={`text-[14px] leading-relaxed text-[#37352f]`}>
                          {cleanContent || (isGenerating && i === messages.length - 1 ? <div className="flex gap-1.5 py-1 animate-pulse"><div className="w-1.5 h-1.5 bg-[#37352f]/40 rounded-full"></div><div className="w-1.5 h-1.5 bg-[#37352f]/40 rounded-full"></div><div className="w-1.5 h-1.5 bg-[#37352f]/40 rounded-full"></div></div> : '')}
                        </div>
                        {blocks && blocks.length > 0 && !isGenerating && (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="w-fit flex items-center gap-2 bg-[#f1f1ef] text-[#37352f] hover:bg-[#efefed] rounded-[4px] h-7 text-xs shadow-none border-none mt-1"
                            onClick={() => onInsertBlocks?.(blocks)}
                          >
                            <LuCirclePlus className="w-3.5 h-3.5" />
                            Insert into Page
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
            <div className="p-3 bg-[#fbfbfa] border-t border-[#f1f1ef] space-y-2 z-10 relative">
              {initialContext && !isGenerating && (
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_ACTIONS.map((action) => (
                    <Button
                      key={action.label}
                      variant="secondary"
                      size="sm"
                      className="h-7 text-xs shadow-none rounded-[4px] bg-[#f1f1ef] text-[#37352f] hover:bg-[#efefed] border-none"
                      onClick={() => sendQuickAction(action.prompt)}
                    >
                      {action.label}
                    </Button>
                  ))}
                </div>
              )}
              {initialContext && (
                <div className="flex items-center justify-between p-2 bg-[#f1f1ef] rounded-[4px] border border-[#e1e1e1] text-[11px] text-[#37352f]/60">
                  <span className="truncate flex-1 font-medium">Context: Selection attached</span>
                  <Button variant="ghost" size="icon" className="h-4 w-4 hover:bg-[#e1e1e1]" onClick={onContextClear}>
                    <LuX className="w-3 h-3" />
                  </Button>
                </div>
              )}
              <div className="flex gap-2 bg-white p-1 rounded-[4px] border border-[#e1e1e1] focus-within:border-[#2383e2] shadow-sm transition-all">
                <Input
                  placeholder="Ask AI..."
                  className="border-0 bg-transparent focus-visible:ring-0 shadow-none text-[13px] h-7 px-2"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  disabled={isGenerating}
                />
                {isGenerating ? (
                  <Button
                    size="icon"
                    title="Stop"
                    onClick={() => stop()}
                    className="shrink-0 rounded-[3px] h-7 w-7 shadow-none bg-[#eb5757] hover:bg-[#d04545] text-white"
                  >
                    <LuSquare className="w-3 h-3" />
                  </Button>
                ) : (
                  <Button
                    size="icon"
                    title="Send"
                    onClick={handleSend}
                    className={`shrink-0 rounded-[3px] h-7 w-7 shadow-none transition-all ${input.trim() ? 'bg-[#2383e2] hover:bg-[#1a65b0] text-white scale-100 opacity-100' : 'bg-[#f1f1ef] text-[#37352f]/30 hover:bg-[#f1f1ef]'}`}
                    disabled={!input.trim()}
                  >
                    <LuSend className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </SidebarContent>
    </Sidebar>
  );
}
