import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";

export const WELCOME_BLOCKS: PartialBlock[] = [
  {
    type: "paragraph",
    content: "👋 Welcome to Blocky!",
  },
  {
    type: "paragraph",
    content: "",
  },
  {
    type: "paragraph",
    content: "Here are the basics:",
  },
  {
    type: "checkListItem",
    content: "Click anywhere and just start typing",
  },
  {
    type: "checkListItem",
    content: "Hit / to see all the types of content you can add",
  },
  {
    type: "checkListItem",
    content: "Your work saves automatically on this device",
  },
];

export function seedEditorContent(editor: BlockNoteEditor, shouldSeed: boolean): void {
  if (!shouldSeed) return;
  editor.replaceBlocks(
    editor.document.map((block) => block.id),
    WELCOME_BLOCKS,
  );
}
