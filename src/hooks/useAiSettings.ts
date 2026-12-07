"use client";

import { useCallback, useState } from "react";

import { loadAiSettings, saveAiSettings, type AISettings } from "@/lib/ai/settings";

export function useAiSettings() {
  const [settings, setSettings] = useState<AISettings>(() => loadAiSettings(window.localStorage));

  const saveSettings = useCallback((next: AISettings) => {
    saveAiSettings(window.localStorage, next);
    setSettings(next);
  }, []);

  return { settings, saveSettings };
}
