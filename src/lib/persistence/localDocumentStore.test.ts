import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { openLocalDocumentStore } from "./localDocumentStore";

const ID = "0b9e6c1e-7c3a-4f2b-9d1a-2f3e4d5c6b7a";

describe("openLocalDocumentStore", () => {
  it("returns null before any save", async () => {
    const store = await openLocalDocumentStore(new IDBFactory());
    expect(await store.load(ID)).toBeNull();
    store.close();
  });

  it("round-trips an update and reopens from the same factory", async () => {
    const factory = new IDBFactory();
    const bytes = new Uint8Array([1, 2, 3, 250]);
    const first = await openLocalDocumentStore(factory);
    await first.save(ID, bytes);
    first.close();

    const second = await openLocalDocumentStore(factory);
    expect(await second.load(ID)).toEqual(bytes);
    second.close();
  });

  it("persists Yjs content and metadata across store recreation", async () => {
    const factory = new IDBFactory();
    const doc = new Y.Doc();
    doc.getMap<string>("metadata").set("title", "Plan");
    doc.getXmlFragment("blocknote").insert(0, [new Y.XmlText("hello")]);
    const update = Y.encodeStateAsUpdate(doc);

    const writer = await openLocalDocumentStore(factory);
    await writer.save(ID, update);
    writer.close();

    const restored = new Y.Doc();
    const reader = await openLocalDocumentStore(factory);
    const stored = await reader.load(ID);
    reader.close();
    if (!stored) throw new Error("expected stored update");
    Y.applyUpdate(restored, stored);

    expect(restored.getMap<string>("metadata").get("title")).toBe("Plan");
    expect(restored.getXmlFragment("blocknote").toString()).toContain("hello");
  });
});
