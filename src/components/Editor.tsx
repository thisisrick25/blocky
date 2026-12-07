"use client";

import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useYjsEditor } from "@/hooks/useYjsEditor";
import { useEffect, useRef } from "react";
import type * as Y from "yjs";
import { BlockNoteEditor, filterSuggestionItems } from "@blocknote/core";
import { SuggestionMenuController } from "@blocknote/react";
import { seedEditorContent } from "@/lib/documents/welcomeContent";

interface EditorProps {
  doc: Y.Doc;
  shouldSeed: boolean;
  onAskAi?: (context: string) => void;
  onEditorReady?: (editor: BlockNoteEditor) => void;
}

export default function Editor({ doc, shouldSeed, onAskAi, onEditorReady }: EditorProps) {
  const { editor, slashMenuItems } = useYjsEditor(doc, onAskAi);
  const seededRef = useRef(false);

  useEffect(() => {
    if (!seededRef.current) {
      seededRef.current = true;
      seedEditorContent(editor, shouldSeed);
    }
    onEditorReady?.(editor);
  }, [editor, shouldSeed, onEditorReady]);

  return (
    <div
      className="w-full max-w-[800px] mx-auto px-4 sm:px-24 pb-8 md:pb-16 pt-0 bg-white cursor-text"
      onClick={() => editor?.focus()}
    >
      <div className="w-full pb-[30vh]">
        {/* We use a wrapper to ensure BlockNote perfectly matches the global styles */}
        <div className="prose-notion">
          <BlockNoteView editor={editor} theme="light" slashMenu={false}>
            <SuggestionMenuController
              triggerCharacter={"/"}
              getItems={async (query) =>
                filterSuggestionItems(slashMenuItems, query)
              }
            />
          </BlockNoteView>
        </div>
      </div>
    </div>
  );
}
