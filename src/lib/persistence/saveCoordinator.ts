import { createSnapshot, type DocumentSnapshot } from "./snapshot";

export type SaveStatus = "saving" | "saved" | "error";

export interface SaveCoordinatorOptions {
  documentId: string;
  getRevision(): number;
  captureMarkdown(): string | Promise<string>;
  encodeUpdate(): Uint8Array;
  saveLocal(update: Uint8Array): Promise<void>;
  saveNative?(snapshot: DocumentSnapshot): Promise<void>;
  onStatus(status: SaveStatus, error?: unknown): void;
  debounceMs?: number;
}

export class SaveCoordinator {
  private readonly options: SaveCoordinatorOptions;
  private readonly debounceMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private queued = false;
  private accepting = false;

  constructor(options: SaveCoordinatorOptions) {
    this.options = options;
    this.debounceMs = options.debounceMs ?? 400;
  }

  start(): void {
    this.accepting = true;
    void this.flush();
  }

  schedule(): void {
    if (!this.accepting) return;
    this.queued = true;
    if (this.running !== null || this.timer !== null) return;
    this.options.onStatus("saving");
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.debounceMs);
  }

  async flush(): Promise<void> {
    if (this.running !== null) {
      this.queued = true;
      try {
        await this.running;
      } catch {
        return;
      }
      return;
    }
    const run = this.runLoop();
    this.running = run;
    try {
      await run;
    } finally {
      if (this.running === run) this.running = null;
    }
  }

  async stop(): Promise<void> {
    this.accepting = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
      this.queued = true;
    }
    if (this.running !== null) {
      try {
        await this.running;
      } catch {
        return;
      }
      return;
    }
    if (this.queued) {
      await this.flush();
    }
  }

  private async runLoop(): Promise<void> {
    let retry = true;
    while (retry || this.queued) {
      retry = false;
      this.queued = false;
      this.options.onStatus("saving");
      let saved: boolean;
      try {
        saved = await this.performSave();
      } catch (error) {
        this.queued = true;
        this.options.onStatus("error", error);
        return;
      }
      if (!saved) {
        retry = true;
        continue;
      }
      if (!this.queued) this.options.onStatus("saved");
    }
  }

  private async performSave(): Promise<boolean> {
    const { documentId, getRevision, captureMarkdown, encodeUpdate, saveLocal, saveNative } = this.options;
    const revision = getRevision();
    const markdown = await captureMarkdown();
    if (getRevision() !== revision) return false;
    const update = encodeUpdate();
    if (getRevision() !== revision) return false;
    await saveLocal(update);
    if (saveNative) {
      const snapshot = createSnapshot(documentId, revision, markdown, update);
      await saveNative(snapshot);
    }
    if (getRevision() !== revision) return false;
    return true;
  }
}
