import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { createSnapshot } from "./snapshot";
import { isTauriRuntime, loadNativeSnapshot, saveNativeSnapshot } from "./tauriSnapshots";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const ID = "0f0e0d0c-0b0a-0908-0706-050403020100";

function desktopWindow(): void {
  (globalThis as Record<string, unknown>).window = {
    __TAURI_INTERNALS__: {},
  } as unknown as Window;
}

function browserWindow(): void {
  (globalThis as Record<string, unknown>).window = {} as unknown as Window;
}

beforeEach(() => {
  vi.mocked(invoke).mockReset();
  desktopWindow();
});

describe("isTauriRuntime", () => {
  it("is true when __TAURI_INTERNALS__ exists", () => {
    desktopWindow();
    expect(isTauriRuntime()).toBe(true);
  });

  it("is false in the browser", () => {
    browserWindow();
    expect(isTauriRuntime()).toBe(false);
  });
});

describe("loadNativeSnapshot", () => {
  it("returns null when the native side has no snapshot", async () => {
    vi.mocked(invoke).mockResolvedValue(null);
    await expect(loadNativeSnapshot(ID)).resolves.toBeNull();
    expect(invoke).toHaveBeenCalledWith("load_document_snapshot", { documentId: ID });
  });

  it("parses the returned JSON into a snapshot", async () => {
    const snapshot = createSnapshot(ID, 2, "# Native", new Uint8Array([4, 5]));
    vi.mocked(invoke).mockResolvedValue(
      JSON.stringify({
        schemaVersion: snapshot.schemaVersion,
        documentId: ID,
        savedAt: snapshot.savedAt,
        revision: 2,
        markdown: "# Native",
        yjsUpdate: "BAU=",
      }),
    );
    const loaded = await loadNativeSnapshot(ID);
    expect(loaded).toEqual(snapshot);
  });

  it("propagates invoke errors", async () => {
    vi.mocked(invoke).mockRejectedValue(new Error("disk gone"));
    await expect(loadNativeSnapshot(ID)).rejects.toThrow("disk gone");
  });
});

describe("saveNativeSnapshot", () => {
  it("sends the serialized snapshot JSON", async () => {
    vi.mocked(invoke).mockResolvedValue(undefined);
    const snapshot = createSnapshot(ID, 5, "# Save", new Uint8Array([7]));
    await saveNativeSnapshot(snapshot);
    expect(invoke).toHaveBeenCalledTimes(1);
    const [command, args] = vi.mocked(invoke).mock.calls[0];
    expect(command).toBe("save_document_snapshot");
    expect(args).toMatchObject({ documentId: ID });
    expect(JSON.parse((args as { snapshotJson: string }).snapshotJson)).toMatchObject({
      documentId: ID,
      revision: 5,
    });
  });

  it("does not invoke anything in browser mode", async () => {
    browserWindow();
    vi.mocked(invoke).mockClear();
    const snapshot = createSnapshot(ID, 1, "", new Uint8Array([1]));
    await expect(saveNativeSnapshot(snapshot)).resolves.toBeUndefined();
    expect(invoke).not.toHaveBeenCalled();
  });
});
