import { invoke } from "@tauri-apps/api/core";
import type { DocumentSnapshot } from "./snapshot";
import { parseSnapshot, serializeSnapshot } from "./snapshot";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: Record<string, unknown>;
  }
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && window.__TAURI_INTERNALS__ !== undefined;
}

export async function loadNativeSnapshot(
  documentId: string,
): Promise<DocumentSnapshot | null> {
  const json = await invoke<string | null>("load_document_snapshot", { documentId });
  return json === null ? null : parseSnapshot(json, documentId);
}

export async function saveNativeSnapshot(snapshot: DocumentSnapshot): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke("save_document_snapshot", {
    documentId: snapshot.documentId,
    snapshotJson: serializeSnapshot(snapshot),
  });
}
