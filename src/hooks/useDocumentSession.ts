"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";

import { getOrCreateDocumentId } from "@/lib/documents/identity";
import {
  getDocumentMetadata,
  observeDocumentMetadata,
  setDocumentMetadata,
  type DocumentMetadata,
} from "@/lib/documents/metadata";
import {
  openLocalDocumentStore,
  type LocalDocumentStore,
} from "@/lib/persistence/localDocumentStore";
import { SaveCoordinator, type SaveStatus } from "@/lib/persistence/saveCoordinator";
import {
  isTauriRuntime,
  loadNativeSnapshot,
  saveNativeSnapshot,
} from "@/lib/persistence/tauriSnapshots";

export type DocumentSessionPhase = "loading" | "ready" | "error";

interface ActiveSession {
  coordinator: SaveCoordinator;
  started: boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useDocumentSession() {
  const [phase, setPhase] = useState<DocumentSessionPhase>("loading");
  const [doc, setDoc] = useState(() => new Y.Doc());
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [shouldSeed, setShouldSeed] = useState(false);
  const [metadata, setMetadata] = useState<DocumentMetadata>({ title: "", emojicon: "" });
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saving");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editorRef = useRef<BlockNoteEditor | null>(null);
  const sessionRef = useRef<ActiveSession | null>(null);
  const docRef = useRef<Y.Doc | null>(null);

  useEffect(() => {
    let cancelled = false;
    let teardown: (() => void) | null = null;

    const initialize = async () => {
      let store: LocalDocumentStore | null = null;
      const sessionDoc = new Y.Doc();
      const dispose = () => {
        store?.close();
        sessionDoc.destroy();
      };
      try {
        const id = getOrCreateDocumentId(window.localStorage);
        store = await openLocalDocumentStore();
        const activeStore = store;
        const storedUpdate = await activeStore.load(id);
        let restoredNative = false;
        if (storedUpdate) {
          Y.applyUpdate(sessionDoc, storedUpdate);
        } else if (isTauriRuntime()) {
          const nativeSnapshot = await loadNativeSnapshot(id);
          if (nativeSnapshot) {
            Y.applyUpdate(sessionDoc, nativeSnapshot.yjsUpdate);
            restoredNative = true;
          }
        }
        if (cancelled) {
          dispose();
          return;
        }

        let revision = 0;
        const coordinator = new SaveCoordinator({
          documentId: id,
          getRevision: () => revision,
          captureMarkdown: () => {
            const editor = editorRef.current;
            return editor ? editor.blocksToMarkdownLossy(editor.document) : "";
          },
          encodeUpdate: () => Y.encodeStateAsUpdate(sessionDoc),
          saveLocal: (update) => activeStore.save(id, update),
          ...(isTauriRuntime() ? { saveNative: saveNativeSnapshot } : {}),
          onStatus: (status, statusError) => {
            if (cancelled) return;
            setSaveStatus(status);
            setSaveError(status === "error" ? errorMessage(statusError) : null);
          },
        });
        const handleUpdate = () => {
          revision += 1;
          coordinator.schedule();
        };
        sessionDoc.on("update", handleUpdate);
        const unobserveMetadata = observeDocumentMetadata(sessionDoc, (next) => {
          if (!cancelled) setMetadata(next);
        });

        sessionRef.current = { coordinator, started: false };
        docRef.current = sessionDoc;
        teardown = () => {
          sessionDoc.off("update", handleUpdate);
          unobserveMetadata();
          sessionRef.current = null;
          docRef.current = null;
          editorRef.current = null;
          void coordinator.stop().finally(() => {
            activeStore.close();
            sessionDoc.destroy();
          });
        };
        setDoc(sessionDoc);
        setDocumentId(id);
        setShouldSeed(!storedUpdate && !restoredNative);
        setMetadata(getDocumentMetadata(sessionDoc));
        setPhase("ready");
      } catch (initError) {
        dispose();
        if (!cancelled) {
          setError(errorMessage(initError));
          setPhase("error");
        }
      }
    };
    void initialize();

    return () => {
      cancelled = true;
      teardown?.();
    };
  }, []);

  const registerEditor = useCallback((editor: BlockNoteEditor) => {
    editorRef.current = editor;
    const session = sessionRef.current;
    if (session && !session.started) {
      session.started = true;
      session.coordinator.start();
    }
  }, []);

  const setDocTitle = useCallback((title: string) => {
    const activeDoc = docRef.current;
    if (activeDoc) setDocumentMetadata(activeDoc, "title", title);
  }, []);

  const setEmojicon = useCallback((emojicon: string) => {
    const activeDoc = docRef.current;
    if (activeDoc) setDocumentMetadata(activeDoc, "emojicon", emojicon);
  }, []);

  const insertBlocks = useCallback((blocks: PartialBlock[]) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.insertBlocks(blocks, editor.getTextCursorPosition().block, "after");
  }, []);

  return {
    phase,
    doc,
    documentId,
    shouldSeed,
    metadata,
    saveStatus,
    saveError,
    error,
    setDocTitle,
    setEmojicon,
    registerEditor,
    insertBlocks,
  };
}
