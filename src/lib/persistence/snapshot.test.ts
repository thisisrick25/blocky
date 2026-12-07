import { describe, expect, it } from "vitest";
import {
  MAX_SNAPSHOT_BYTES,
  SNAPSHOT_SCHEMA_VERSION,
  SnapshotFormatError,
  createSnapshot,
  parseSnapshot,
  serializeSnapshot,
} from "./snapshot";

const ID = "0f0e0d0c-0b0a-0908-0706-050403020100";

function validJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    documentId: ID,
    savedAt: "2026-12-07T00:00:00.000Z",
    revision: 3,
    markdown: "# Hello\n",
    yjsUpdate: "AQID",
    ...overrides,
  });
}

describe("createSnapshot", () => {
  it("builds a snapshot with the current schema version", () => {
    const update = new Uint8Array([1, 2, 3]);
    const snapshot = createSnapshot(ID, 3, "# Hello", update);
    expect(snapshot.schemaVersion).toBe(SNAPSHOT_SCHEMA_VERSION);
    expect(snapshot.documentId).toBe(ID);
    expect(snapshot.revision).toBe(3);
    expect(snapshot.markdown).toBe("# Hello");
    expect(snapshot.yjsUpdate).toBe(update);
    expect(typeof snapshot.savedAt).toBe("string");
    expect(() => new Date(snapshot.savedAt).toISOString()).not.toThrow();
  });

  it("rejects an invalid document id", () => {
    expect(() => createSnapshot("not-a-uuid", 0, "", new Uint8Array())).toThrow(
      SnapshotFormatError,
    );
  });

  it("rejects a non-integer or negative revision", () => {
    expect(() => createSnapshot(ID, 1.5, "", new Uint8Array())).toThrow(
      SnapshotFormatError,
    );
    expect(() => createSnapshot(ID, -1, "", new Uint8Array())).toThrow(
      SnapshotFormatError,
    );
  });
});

describe("serializeSnapshot", () => {
  it("round-trips through parseSnapshot", () => {
    const snapshot = createSnapshot(
      ID,
      7,
      "# Round trip",
      new Uint8Array([9, 8, 7, 6]),
    );
    const parsed = parseSnapshot(serializeSnapshot(snapshot), ID);
    expect(parsed).toEqual(snapshot);
    expect(parsed.yjsUpdate).toBeInstanceOf(Uint8Array);
  });

  it("rejects a serialized payload over the size limit", () => {
    const snapshot = createSnapshot(
      ID,
      0,
      "x".repeat(MAX_SNAPSHOT_BYTES + 1),
      new Uint8Array([1]),
    );
    expect(() => serializeSnapshot(snapshot)).toThrow(SnapshotFormatError);
  });
});

describe("parseSnapshot", () => {
  it("accepts a valid payload", () => {
    const parsed = parseSnapshot(validJson(), ID);
    expect(parsed.revision).toBe(3);
    expect(parsed.markdown).toBe("# Hello\n");
    expect(Array.from(parsed.yjsUpdate)).toEqual([1, 2, 3]);
  });

  it("rejects invalid JSON", () => {
    expect(() => parseSnapshot("{not json", ID)).toThrow(SnapshotFormatError);
  });

  it("rejects a document id mismatch", () => {
    expect(() => parseSnapshot(validJson(), "11111111-1111-1111-1111-111111111111")).toThrow(
      SnapshotFormatError,
    );
  });

  it("rejects an unsupported schema version", () => {
    expect(() => parseSnapshot(validJson({ schemaVersion: 2 }), ID)).toThrow(
      SnapshotFormatError,
    );
  });

  it("rejects a non-ISO savedAt", () => {
    expect(() => parseSnapshot(validJson({ savedAt: "yesterday" }), ID)).toThrow(
      SnapshotFormatError,
    );
  });

  it("rejects a non-integer revision", () => {
    expect(() => parseSnapshot(validJson({ revision: "3" }), ID)).toThrow(
      SnapshotFormatError,
    );
    expect(() => parseSnapshot(validJson({ revision: 3.5 }), ID)).toThrow(
      SnapshotFormatError,
    );
  });

  it("rejects a non-string markdown", () => {
    expect(() => parseSnapshot(validJson({ markdown: 42 }), ID)).toThrow(
      SnapshotFormatError,
    );
  });

  it("rejects an empty yjsUpdate", () => {
    expect(() => parseSnapshot(validJson({ yjsUpdate: "" }), ID)).toThrow(
      SnapshotFormatError,
    );
  });

  it("rejects invalid base64 in yjsUpdate", () => {
    expect(() => parseSnapshot(validJson({ yjsUpdate: "!!!" }), ID)).toThrow(
      SnapshotFormatError,
    );
  });
});
