import { describe, expect, it } from "vitest";
import {
  DOCUMENT_ID_STORAGE_KEY,
  getOrCreateDocumentId,
  isDocumentId,
} from "./identity";

const KNOWN_ID = "6f9619ff-8b86-d011-b42d-00c04fc964ff";
const OTHER_ID = "0b9e6c1e-7c3a-4f2b-9d1a-2f3e4d5c6b7a";

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

describe("isDocumentId", () => {
  it("accepts canonical lowercase UUIDs", () => {
    expect(isDocumentId(OTHER_ID)).toBe(true);
  });
  it("rejects non-UUID strings and non-strings", () => {
    expect(isDocumentId("not-a-uuid")).toBe(false);
    expect(isDocumentId("../escape")).toBe(false);
    expect(isDocumentId(123)).toBe(false);
    expect(isDocumentId(null)).toBe(false);
  });
});

describe("getOrCreateDocumentId", () => {
  it("returns and reuses an existing valid id", () => {
    const storage = memoryStorage({ [DOCUMENT_ID_STORAGE_KEY]: OTHER_ID });
    expect(getOrCreateDocumentId(storage)).toBe(OTHER_ID);
    expect(getOrCreateDocumentId(storage)).toBe(OTHER_ID);
  });
  it("generates and persists a new id when none is stored", () => {
    const storage = memoryStorage();
    const id = getOrCreateDocumentId(storage, () => KNOWN_ID);
    expect(id).toBe(KNOWN_ID);
    expect(storage.getItem(DOCUMENT_ID_STORAGE_KEY)).toBe(KNOWN_ID);
  });
  it("replaces an invalid stored id without reading legacy data", () => {
    const storage = memoryStorage({ [DOCUMENT_ID_STORAGE_KEY]: "../../etc" });
    const id = getOrCreateDocumentId(storage, () => KNOWN_ID);
    expect(id).toBe(KNOWN_ID);
    expect(storage.getItem(DOCUMENT_ID_STORAGE_KEY)).toBe(KNOWN_ID);
  });
});
