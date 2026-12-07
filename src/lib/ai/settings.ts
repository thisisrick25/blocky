export type AIProviderId = "gemini" | "openai-compatible";

export interface AISettings {
  provider: AIProviderId;
  apiKeys: { gemini?: string; openaiCompatible?: string };
  models: { gemini: string; openaiCompatible: string };
  openaiBaseUrl?: string;
}

export const AI_SETTINGS_STORAGE_KEY = "blocky.ai.settings";
export const LEGACY_GEMINI_KEY_STORAGE = "gemini_api_key";

export const DEFAULT_AI_SETTINGS: AISettings = {
  provider: "gemini",
  apiKeys: {},
  models: { gemini: "gemini-2.5-flash", openaiCompatible: "gpt-4o-mini" },
  openaiBaseUrl: "https://api.openai.com/v1",
};

const PROVIDERS: readonly AIProviderId[] = ["gemini", "openai-compatible"];

function asCleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeProvider(value: unknown): AIProviderId {
  const candidate = asCleanString(value) as AIProviderId | undefined;
  return candidate && PROVIDERS.includes(candidate) ? candidate : DEFAULT_AI_SETTINGS.provider;
}

function normalizeApiKeys(value: unknown): AISettings["apiKeys"] {
  const raw = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const keys: AISettings["apiKeys"] = {};
  const gemini = asCleanString(raw.gemini);
  const openaiCompatible = asCleanString(raw.openaiCompatible);
  if (gemini) keys.gemini = gemini;
  if (openaiCompatible) keys.openaiCompatible = openaiCompatible;
  return keys;
}

function normalizeModels(value: unknown): AISettings["models"] {
  const raw = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  return {
    gemini: asCleanString(raw.gemini) ?? DEFAULT_AI_SETTINGS.models.gemini,
    openaiCompatible: asCleanString(raw.openaiCompatible) ?? DEFAULT_AI_SETTINGS.models.openaiCompatible,
  };
}

export function loadAiSettings(storage: Storage): AISettings {
  let raw: unknown;
  try {
    const stored = storage.getItem(AI_SETTINGS_STORAGE_KEY);
    const legacyKey = storage.getItem(LEGACY_GEMINI_KEY_STORAGE);
    if (stored === null) {
      const migrated = legacyKey ? { apiKeys: { gemini: legacyKey } } : {};
      const settings = normalizeSettings(migrated);
      if (legacyKey) {
        storage.removeItem(LEGACY_GEMINI_KEY_STORAGE);
        saveAiSettings(storage, settings);
      }
      return settings;
    }
    raw = JSON.parse(stored);
  } catch {
    return { ...DEFAULT_AI_SETTINGS, apiKeys: {} };
  }
  const settings = normalizeSettings(raw);
  storage.removeItem(LEGACY_GEMINI_KEY_STORAGE);
  return settings;
}

export function normalizeSettings(raw: unknown): AISettings {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    provider: normalizeProvider(source.provider),
    apiKeys: normalizeApiKeys(source.apiKeys),
    models: normalizeModels(source.models),
    openaiBaseUrl: asCleanString(source.openaiBaseUrl) ?? DEFAULT_AI_SETTINGS.openaiBaseUrl,
  };
}

export function saveAiSettings(storage: Storage, settings: AISettings): void {
  storage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(normalizeSettings(settings)));
}
