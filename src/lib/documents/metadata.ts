import type * as Y from "yjs";

export interface DocumentMetadata {
  title: string;
  emojicon: string;
}

const METADATA_MAP = "metadata";

function mapOf(doc: Y.Doc): Y.Map<string> {
  return doc.getMap<string>(METADATA_MAP);
}

export function getDocumentMetadata(doc: Y.Doc): DocumentMetadata {
  const map = mapOf(doc);
  return {
    title: map.get("title") ?? "",
    emojicon: map.get("emojicon") ?? "",
  };
}

export function setDocumentMetadata(
  doc: Y.Doc,
  key: keyof DocumentMetadata,
  value: string,
): void {
  mapOf(doc).set(key, value);
}

export function observeDocumentMetadata(
  doc: Y.Doc,
  callback: (metadata: DocumentMetadata) => void,
): () => void {
  const observer = () => callback(getDocumentMetadata(doc));
  mapOf(doc).observe(observer);
  return () => mapOf(doc).unobserve(observer);
}
