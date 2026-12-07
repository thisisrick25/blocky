import { describe, expect, it, vi } from "vitest";
import type { BlockNoteEditor } from "@blocknote/core";

import { seedEditorContent, WELCOME_BLOCKS } from "./welcomeContent";

function mockEditor() {
  return {
    document: [{ id: "default-block" }],
    replaceBlocks: vi.fn(),
  } as unknown as BlockNoteEditor;
}

describe("welcome content", () => {
  it("contains Blocky branding and no Notion copy", () => {
    const serialized = JSON.stringify(WELCOME_BLOCKS);
    expect(serialized).toContain("Blocky");
    expect(serialized).not.toMatch(/notion/i);
  });

  it("replaces the collaboration default block when seeding", () => {
    const editor = mockEditor();
    seedEditorContent(editor, true);
    expect(editor.replaceBlocks).toHaveBeenCalledTimes(1);
    expect(editor.replaceBlocks).toHaveBeenCalledWith(["default-block"], WELCOME_BLOCKS);
  });

  it("does nothing when shouldSeed is false", () => {
    const editor = mockEditor();
    seedEditorContent(editor, false);
    expect(editor.replaceBlocks).not.toHaveBeenCalled();
  });
});
