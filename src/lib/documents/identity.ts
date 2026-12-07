export const DOCUMENT_ID_STORAGE_KEY = "blocky.active-document-id";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isDocumentId(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function getOrCreateDocumentId(
  storage: Pick<Storage, "getItem" | "setItem">,
  createId: () => string = () => crypto.randomUUID(),
): string {
  const stored = storage.getItem(DOCUMENT_ID_STORAGE_KEY);
  if (isDocumentId(stored)) return stored;
  const id = createId();
  if (!isDocumentId(id)) throw new Error("Generated document id is not a UUID");
  storage.setItem(DOCUMENT_ID_STORAGE_KEY, id);
  return id;
}
