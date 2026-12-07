import { describe, expect, it } from "vitest";

import { parseGeneratedBlocks } from "./blocks";

function wrapped(json: unknown): string {
  return `Here you go.\n[INSERT_BLOCKS]\n${JSON.stringify(json)}\n[/INSERT_BLOCKS]\nLet me know.`;
}

describe("parseGeneratedBlocks", () => {
  it("extracts valid blocks from surrounding prose", () => {
    const blocks = parseGeneratedBlocks(
      wrapped([
        { type: "paragraph", content: "Hello" },
        { type: "heading", props: { level: 2 }, content: "Title" },
        { type: "bulletListItem", content: "Item" },
      ]),
    );
    expect(blocks).toEqual([
      { type: "paragraph", content: "Hello" },
      { type: "heading", props: { level: 2 }, content: "Title" },
      { type: "bulletListItem", content: "Item" },
    ]);
  });

  it("clamps heading levels into 1-3", () => {
    const blocks = parseGeneratedBlocks(
      wrapped([
        { type: "heading", props: { level: 0 }, content: "A" },
        { type: "heading", props: { level: 9 }, content: "B" },
        { type: "heading", content: "C" },
      ]),
    );
    expect(blocks).toEqual([
      { type: "heading", props: { level: 1 }, content: "A" },
      { type: "heading", props: { level: 3 }, content: "B" },
      { type: "heading", props: { level: 1 }, content: "C" },
    ]);
  });

  it("drops unknown block types but keeps valid ones", () => {
    const blocks = parseGeneratedBlocks(
      wrapped([
        { type: "paragraph", content: "Keep" },
        { type: "iframe", props: { url: "https://x" } },
        "not a block",
        null,
      ]),
    );
    expect(blocks).toEqual([{ type: "paragraph", content: "Keep" }]);
  });

  it("coerces text content and props", () => {
    const blocks = parseGeneratedBlocks(
      wrapped([
        { type: "paragraph", content: [{ type: "text", text: "Joined" }, { type: "text", text: " runs" }] },
        { type: "paragraph", content: 42 },
        { type: "checkListItem", props: { checked: "yes" }, content: "Task" },
        { type: "checkListItem", props: { checked: true }, content: "Done" },
        { type: "codeBlock", props: { language: "ts" }, content: "const x = 1;" },
      ]),
    );
    expect(blocks).toEqual([
      { type: "paragraph", content: "Joined runs" },
      { type: "paragraph", content: "42" },
      { type: "checkListItem", props: { checked: false }, content: "Task" },
      { type: "checkListItem", props: { checked: true }, content: "Done" },
      { type: "codeBlock", props: { language: "ts" }, content: "const x = 1;" },
    ]);
  });

  it("keeps quotes, validates image urls, defaults code language", () => {
    const blocks = parseGeneratedBlocks(
      wrapped([
        { type: "quote", content: "Wise words" },
        { type: "image", props: { url: "https://example.com/a.png", caption: "Cap" } },
        { type: "image", props: { url: "javascript:alert(1)" } },
        { type: "image", props: { url: "ftp://x" } },
        { type: "codeBlock", content: "plain" },
      ]),
    );
    expect(blocks).toEqual([
      { type: "quote", content: "Wise words" },
      { type: "image", props: { url: "https://example.com/a.png", caption: "Cap" } },
      { type: "codeBlock", props: { language: "text" }, content: "plain" },
    ]);
  });

  it("normalizes table rows from both accepted shapes", () => {
    const blocks = parseGeneratedBlocks(
      wrapped([
        { type: "table", content: { type: "tableContent", rows: [["a", "b"], ["c", "d"]] } },
        { type: "table", content: { type: "tableContent", rows: [{ cells: ["x", null] }] } },
        { type: "table", content: { type: "tableContent", rows: "nope" } },
        { type: "table", content: { type: "tableContent", rows: [] } },
      ]),
    );
    expect(blocks).toEqual([
      {
        type: "table",
        content: { type: "tableContent", rows: [{ cells: ["a", "b"] }, { cells: ["c", "d"] }] },
      },
      { type: "table", content: { type: "tableContent", rows: [{ cells: ["x", ""] }] } },
    ]);
  });

  it("caps the result at 50 blocks", () => {
    const many = Array.from({ length: 55 }, () => ({ type: "paragraph", content: "p" }));
    const blocks = parseGeneratedBlocks(wrapped(many));
    expect(blocks).toHaveLength(50);
  });

  it("rejects payloads over 20KB", () => {
    const big = [{ type: "paragraph", content: "x".repeat(25_000) }];
    expect(parseGeneratedBlocks(wrapped(big))).toBeNull();
  });

  it("returns null for missing markers, bad JSON, or non-array payloads", () => {
    expect(parseGeneratedBlocks("no markers here")).toBeNull();
    expect(parseGeneratedBlocks("[INSERT_BLOCKS]\n{not json}\n[/INSERT_BLOCKS]")).toBeNull();
    expect(parseGeneratedBlocks("[INSERT_BLOCKS]\n42\n[/INSERT_BLOCKS]")).toBeNull();
    expect(parseGeneratedBlocks("[INSERT_BLOCKS]\n\n[/INSERT_BLOCKS]")).toBeNull();
  });

  it("returns an empty array when every entry is invalid", () => {
    const blocks = parseGeneratedBlocks(wrapped([{ type: "mystery" }, "junk"]));
    expect(blocks).toEqual([]);
  });
});
