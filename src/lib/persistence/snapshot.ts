import { isDocumentId } from "../documents/identity";

export const SNAPSHOT_SCHEMA_VERSION = 1 as const;
export const MAX_SNAPSHOT_BYTES = 25 * 1024 * 1024;

export class SnapshotFormatError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "SnapshotFormatError";
  }
}

export interface DocumentSnapshot {
  schemaVersion: typeof SNAPSHOT_SCHEMA_VERSION;
  documentId: string;
  savedAt: string;
  revision: number;
  markdown: string;
  yjsUpdate: Uint8Array;
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array {
  if (!BASE64_PATTERN.test(value) || value.length % 4 !== 0) {
    throw new SnapshotFormatError("snapshot.invalid-update", "yjsUpdate is not valid base64");
  }
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function assertRevision(revision: unknown, code: string): void {
  if (typeof revision !== "number" || !Number.isInteger(revision) || revision < 0) {
    throw new SnapshotFormatError(code, "revision must be a non-negative integer");
  }
}

export function createSnapshot(
  documentId: string,
  revision: number,
  markdown: string,
  yjsUpdate: Uint8Array,
): DocumentSnapshot {
  if (!isDocumentId(documentId)) {
    throw new SnapshotFormatError("snapshot.invalid-id", "documentId must be a UUID");
  }
  assertRevision(revision, "snapshot.invalid-revision");
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    documentId,
    savedAt: new Date().toISOString(),
    revision,
    markdown,
    yjsUpdate,
  };
}

export function serializeSnapshot(snapshot: DocumentSnapshot): string {
  if (snapshot.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    throw new SnapshotFormatError("snapshot.invalid-version", "Unsupported snapshot schemaVersion");
  }
  if (!isDocumentId(snapshot.documentId)) {
    throw new SnapshotFormatError("snapshot.invalid-id", "documentId must be a UUID");
  }
  assertRevision(snapshot.revision, "snapshot.invalid-revision");
  if (typeof snapshot.markdown !== "string") {
    throw new SnapshotFormatError("snapshot.invalid-markdown", "markdown must be a string");
  }
  const json = JSON.stringify({
    schemaVersion: snapshot.schemaVersion,
    documentId: snapshot.documentId,
    savedAt: snapshot.savedAt,
    revision: snapshot.revision,
    markdown: snapshot.markdown,
    yjsUpdate: encodeBase64(snapshot.yjsUpdate),
  });
  if (new TextEncoder().encode(json).byteLength > MAX_SNAPSHOT_BYTES) {
    throw new SnapshotFormatError("snapshot.too-large", "Snapshot exceeds the size limit");
  }
  return json;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseSnapshot(json: string, expectedDocumentId: string): DocumentSnapshot {
  if (new TextEncoder().encode(json).byteLength > MAX_SNAPSHOT_BYTES) {
    throw new SnapshotFormatError("snapshot.too-large", "Snapshot exceeds the size limit");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new SnapshotFormatError("snapshot.invalid-json", "Snapshot is not valid JSON");
  }
  if (!isRecord(raw)) {
    throw new SnapshotFormatError("snapshot.invalid-json", "Snapshot is not a JSON object");
  }
  if (raw.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    throw new SnapshotFormatError("snapshot.invalid-version", "Unsupported snapshot schemaVersion");
  }
  if (raw.documentId !== expectedDocumentId || !isDocumentId(expectedDocumentId)) {
    throw new SnapshotFormatError("snapshot.id-mismatch", "Snapshot documentId does not match");
  }
  const savedAt = typeof raw.savedAt === "string" ? new Date(raw.savedAt) : null;
  if (savedAt === null || Number.isNaN(savedAt.getTime()) || savedAt.toISOString() !== raw.savedAt) {
    throw new SnapshotFormatError("snapshot.invalid-saved-at", "savedAt must be an ISO timestamp");
  }
  assertRevision(raw.revision, "snapshot.invalid-revision");
  if (typeof raw.markdown !== "string") {
    throw new SnapshotFormatError("snapshot.invalid-markdown", "markdown must be a string");
  }
  if (typeof raw.yjsUpdate !== "string" || raw.yjsUpdate.length === 0) {
    throw new SnapshotFormatError("snapshot.invalid-update", "yjsUpdate must be non-empty base64");
  }
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    documentId: expectedDocumentId,
    savedAt: raw.savedAt,
    revision: raw.revision as number,
    markdown: raw.markdown,
    yjsUpdate: decodeBase64(raw.yjsUpdate),
  };
}
