import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import {
  getDocumentMetadata,
  observeDocumentMetadata,
  setDocumentMetadata,
} from "./metadata";

describe("document metadata", () => {
  it("returns empty defaults for a fresh doc", () => {
    expect(getDocumentMetadata(new Y.Doc())).toEqual({ title: "", emojicon: "" });
  });
  it("writes and reads values through the Yjs map", () => {
    const doc = new Y.Doc();
    setDocumentMetadata(doc, "title", "Plan");
    setDocumentMetadata(doc, "emojicon", "📘");
    expect(getDocumentMetadata(doc)).toEqual({ title: "Plan", emojicon: "📘" });
  });
  it("notifies observers on changes and stops on unsubscribe", () => {
    const doc = new Y.Doc();
    const spy = vi.fn();
    const unsub = observeDocumentMetadata(doc, spy);
    setDocumentMetadata(doc, "title", "Plan");
    expect(spy).toHaveBeenLastCalledWith({ title: "Plan", emojicon: "" });
    unsub();
    setDocumentMetadata(doc, "title", "Changed");
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
