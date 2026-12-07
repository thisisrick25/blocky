import { afterEach, describe, expect, it, vi } from "vitest";

import { SaveCoordinator, type SaveCoordinatorOptions, type SaveStatus } from "./saveCoordinator";
import type { DocumentSnapshot } from "./snapshot";

const DOCUMENT_ID = "01890a5d-ac96-774b-bcce-b302099a8057";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function createHarness(overrides: Partial<SaveCoordinatorOptions> = {}) {
  const state = { revision: 0 };
  const statuses: SaveStatus[] = [];
  const errors: unknown[] = [];
  const saveLocal = vi.fn(async (_update: Uint8Array) => {});
  const coordinator = new SaveCoordinator({
    documentId: DOCUMENT_ID,
    getRevision: () => state.revision,
    captureMarkdown: async () => `markdown-${state.revision}`,
    encodeUpdate: () => new Uint8Array([state.revision % 256]),
    saveLocal,
    onStatus: (status, error) => {
      statuses.push(status);
      if (status === "error") errors.push(error);
    },
    ...overrides,
  });
  return {
    coordinator,
    statuses,
    errors,
    saveLocal: (overrides.saveLocal ?? saveLocal) as typeof saveLocal,
    setRevision: (value: number) => {
      state.revision = value;
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("SaveCoordinator", () => {
  it("start() performs an initial save and emits saved", async () => {
    const harness = createHarness();
    harness.coordinator.start();
    await vi.waitFor(() => expect(harness.statuses).toEqual(["saving", "saved"]));
    expect(harness.saveLocal).toHaveBeenCalledTimes(1);
  });

  it("serializes concurrent flushes so writes never overlap", async () => {
    const gate = deferred<void>();
    let active = 0;
    let maxActive = 0;
    const saveLocal = vi.fn(async (_update: Uint8Array) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await gate.promise;
      active -= 1;
    });
    const harness = createHarness({ saveLocal });
    void harness.coordinator.flush();
    const second = harness.coordinator.flush();
    gate.resolve();
    await second;
    expect(maxActive).toBe(1);
    expect(harness.saveLocal).toHaveBeenCalledTimes(2);
    expect(harness.statuses).toEqual(["saving", "saving", "saved"]);
  });

  it("performs a trailing save when the revision changes mid-flight", async () => {
    const gate = deferred<void>();
    const saveLocal = vi.fn(async (_update: Uint8Array) => {
      await gate.promise;
    });
    const harness = createHarness({ saveLocal });
    void harness.coordinator.flush();
    await vi.waitFor(() => expect(harness.saveLocal).toHaveBeenCalledTimes(1));
    harness.setRevision(1);
    harness.coordinator.schedule();
    gate.resolve();
    await vi.waitFor(() => expect(harness.statuses).toEqual(["saving", "saving", "saved"]));
    expect(harness.saveLocal).toHaveBeenCalledTimes(2);
    expect(harness.saveLocal.mock.calls[1][0]).toEqual(new Uint8Array([1]));
  });

  it("retries with a fresh capture when edits arrive during markdown capture", async () => {
    const gate = deferred<void>();
    const captureMarkdown = vi.fn(async () => {
      if (captureMarkdown.mock.calls.length === 1) await gate.promise;
      return "markdown-late";
    });
    const harness = createHarness({ captureMarkdown });
    void harness.coordinator.flush();
    await vi.waitFor(() => expect(captureMarkdown).toHaveBeenCalledTimes(1));
    harness.setRevision(1);
    gate.resolve();
    await vi.waitFor(() => expect(harness.statuses).toEqual(["saving", "saving", "saved"]));
    expect(captureMarkdown).toHaveBeenCalledTimes(2);
    expect(harness.saveLocal).toHaveBeenCalledTimes(1);
    expect(harness.saveLocal.mock.calls[0][0]).toEqual(new Uint8Array([1]));
  });

  it("emits error when the local save fails and recovers on the next flush", async () => {
    const failure = new Error("idb down");
    const saveLocal = vi.fn(async (_update: Uint8Array) => {}).mockRejectedValueOnce(failure);
    const harness = createHarness({ saveLocal });
    await expect(harness.coordinator.flush()).resolves.toBeUndefined();
    expect(harness.statuses).toEqual(["saving", "error"]);
    expect(harness.errors[0]).toBe(failure);
    await harness.coordinator.flush();
    expect(harness.statuses).toEqual(["saving", "error", "saving", "saved"]);
  });

  it("emits error when only the native save fails while local succeeded", async () => {
    const failure = new Error("native write failed");
    const saveNative = vi.fn(async (_snapshot: DocumentSnapshot) => {}).mockRejectedValue(failure);
    const harness = createHarness({ saveNative });
    await harness.coordinator.flush();
    expect(harness.saveLocal).toHaveBeenCalledTimes(1);
    expect(harness.statuses).toEqual(["saving", "error"]);
    expect(harness.errors[0]).toBe(failure);
    expect(saveNative.mock.calls[0][0]).toMatchObject({
      schemaVersion: 1,
      documentId: DOCUMENT_ID,
      revision: 0,
      markdown: "markdown-0",
    });
  });

  it("emits saved after the local ack when no native adapter is configured", async () => {
    const harness = createHarness();
    await harness.coordinator.flush();
    expect(harness.statuses).toEqual(["saving", "saved"]);
  });

  it("coalesces schedule calls into a single debounced save", async () => {
    vi.useFakeTimers();
    const harness = createHarness();
    harness.coordinator.start();
    await vi.advanceTimersByTimeAsync(1);
    expect(harness.statuses).toEqual(["saving", "saved"]);
    harness.setRevision(1);
    harness.coordinator.schedule();
    harness.coordinator.schedule();
    harness.coordinator.schedule();
    await vi.advanceTimersByTimeAsync(50);
    expect(harness.saveLocal).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(400);
    expect(harness.saveLocal).toHaveBeenCalledTimes(2);
    expect(harness.statuses[harness.statuses.length - 1]).toBe("saved");
  });

  it("stop() flushes pending work and stops accepting schedules", async () => {
    vi.useFakeTimers();
    const harness = createHarness();
    harness.coordinator.start();
    await vi.advanceTimersByTimeAsync(1);
    harness.setRevision(1);
    harness.coordinator.schedule();
    await harness.coordinator.stop();
    expect(harness.saveLocal).toHaveBeenCalledTimes(2);
    expect(harness.statuses[harness.statuses.length - 1]).toBe("saved");
    harness.setRevision(2);
    harness.coordinator.schedule();
    await vi.advanceTimersByTimeAsync(1000);
    expect(harness.saveLocal).toHaveBeenCalledTimes(2);
  });
});
