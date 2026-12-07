import "fake-indexeddb/auto";

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import * as Y from "yjs";
import type { BlockNoteEditor } from "@blocknote/core";

import { DOCUMENT_ID_STORAGE_KEY, getOrCreateDocumentId, isDocumentId } from "@/lib/documents/identity";
import { getDocumentMetadata, setDocumentMetadata } from "@/lib/documents/metadata";
import { createSnapshot, type DocumentSnapshot } from "@/lib/persistence/snapshot";
import {
  openLocalDocumentStore,
  type LocalDocumentStore,
} from "@/lib/persistence/localDocumentStore";
import { saveNativeSnapshot } from "@/lib/persistence/tauriSnapshots";
import { useDocumentSession } from "./useDocumentSession";

const tauriState = vi.hoisted(() => ({
  isTauri: false,
  snapshot: null as DocumentSnapshot | null,
}));

const storeState = vi.hoisted(() => ({ failOpen: false }));

vi.mock("@/lib/persistence/tauriSnapshots", () => ({
  isTauriRuntime: () => tauriState.isTauri,
  loadNativeSnapshot: vi.fn(async () => tauriState.snapshot),
  saveNativeSnapshot: vi.fn(async () => {}),
}));

vi.mock("@/lib/persistence/localDocumentStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/persistence/localDocumentStore")>();
  return {
    ...actual,
    openLocalDocumentStore: vi.fn((...args: Parameters<typeof actual.openLocalDocumentStore>) => {
      if (storeState.failOpen) return Promise.reject(new Error("idb unavailable"));
      return actual.openLocalDocumentStore(...args);
    }),
  };
});

function mockEditor() {
  return {
    document: [],
    blocksToMarkdownLossy: vi.fn(() => "# markdown"),
    insertBlocks: vi.fn(),
    getTextCursorPosition: () => ({ block: { id: "cursor-block" } }),
  } as unknown as BlockNoteEditor;
}

async function renderReadySession() {
  const utils = renderHook(() => useDocumentSession());
  await waitFor(() => expect(utils.result.current.phase).toBe("ready"));
  return utils;
}

afterEach(() => {
  window.localStorage.clear();
  tauriState.isTauri = false;
  tauriState.snapshot = null;
  storeState.failOpen = false;
});

describe("useDocumentSession", () => {
  it("creates a stable document id, reaches ready, and persists edits", async () => {
    const { result } = await renderReadySession();
    const id = result.current.documentId;
    expect(id).not.toBeNull();
    expect(isDocumentId(id)).toBe(true);
    expect(window.localStorage.getItem(DOCUMENT_ID_STORAGE_KEY)).toBe(id);
    expect(result.current.shouldSeed).toBe(true);

    act(() => result.current.registerEditor(mockEditor()));
    await waitFor(() => expect(result.current.saveStatus).toBe("saved"));

    act(() => {
      result.current.doc.getText("test").insert(0, "hello");
    });
    await waitFor(() => expect(result.current.saveStatus).toBe("saving"));
    await waitFor(() => expect(result.current.saveStatus).toBe("saved"));

    const store = await openLocalDocumentStore();
    const stored = await store.load(id!);
    store.close();
    expect(stored).not.toBeNull();
    const restored = new Y.Doc();
    Y.applyUpdate(restored, stored!);
    expect(restored.getText("test").toString()).toBe("hello");
    restored.destroy();
  });

  it("propagates metadata edits and includes them in the saved update", async () => {
    const { result } = await renderReadySession();
    const id = result.current.documentId!;
    act(() => result.current.registerEditor(mockEditor()));
    await waitFor(() => expect(result.current.saveStatus).toBe("saved"));

    act(() => result.current.setDocTitle("My doc"));
    expect(result.current.metadata.title).toBe("My doc");
    act(() => result.current.setEmojicon("🚀"));
    expect(result.current.metadata.emojicon).toBe("🚀");
    await waitFor(() => expect(result.current.saveStatus).toBe("saved"));

    const store = await openLocalDocumentStore();
    const stored = await store.load(id);
    store.close();
    const restored = new Y.Doc();
    Y.applyUpdate(restored, stored!);
    expect(getDocumentMetadata(restored)).toEqual({ title: "My doc", emojicon: "🚀" });
    restored.destroy();
  });

  it("restores a previously saved document instead of seeding", async () => {
    const id = getOrCreateDocumentId(window.localStorage);
    const previous = new Y.Doc();
    previous.getText("test").insert(0, "persisted");
    setDocumentMetadata(previous, "title", "Restored");
    const store = await openLocalDocumentStore();
    await store.save(id, Y.encodeStateAsUpdate(previous));
    store.close();
    previous.destroy();

    const { result } = await renderReadySession();
    expect(result.current.documentId).toBe(id);
    expect(result.current.shouldSeed).toBe(false);
    expect(result.current.doc.getText("test").toString()).toBe("persisted");
    expect(result.current.metadata.title).toBe("Restored");
  });

  it("falls back to the native snapshot when IndexedDB is empty on desktop", async () => {
    const id = getOrCreateDocumentId(window.localStorage);
    const nativeDoc = new Y.Doc();
    nativeDoc.getText("test").insert(0, "from native");
    tauriState.isTauri = true;
    tauriState.snapshot = createSnapshot(id, 0, "markdown", Y.encodeStateAsUpdate(nativeDoc));
    nativeDoc.destroy();

    const { result } = await renderReadySession();
    expect(result.current.doc.getText("test").toString()).toBe("from native");
    expect(result.current.shouldSeed).toBe(false);

    act(() => result.current.registerEditor(mockEditor()));
    await waitFor(() => expect(result.current.saveStatus).toBe("saved"));
    expect(saveNativeSnapshot).toHaveBeenCalled();
  });

  it("surfaces recovery failures without seeding or overwriting data", async () => {
    storeState.failOpen = true;
    const { result } = renderHook(() => useDocumentSession());
    await waitFor(() => expect(result.current.phase).toBe("error"));
    expect(result.current.error).toContain("idb unavailable");
    expect(result.current.shouldSeed).toBe(false);
    expect(result.current.saveStatus).not.toBe("saved");
  });

  it("cleanup stops the coordinator and closes the store", async () => {
    const { result, unmount } = await renderReadySession();
    act(() => result.current.registerEditor(mockEditor()));
    await waitFor(() => expect(result.current.saveStatus).toBe("saved"));

    const openMock = openLocalDocumentStore as unknown as Mock;
    const storePromise = openMock.mock.results[openMock.mock.results.length - 1]
      .value as Promise<LocalDocumentStore>;
    const store = await storePromise;
    const closeSpy = vi.spyOn(store, "close");
    unmount();
    await waitFor(() => expect(closeSpy).toHaveBeenCalled());
  });
});
