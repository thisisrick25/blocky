"use client";

import { useCallback, useRef, useState } from "react";
import type { BlockNoteEditor } from "@blocknote/core";

import { SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AiSidebar } from "@/components/ai/AiSidebar";
import { DocNavbar } from "@/components/layout/DocNavbar";
import { DocHeader } from "@/components/document/DocHeader";
import Editor from "@/components/Editor";
import { useDocumentSession } from "@/hooks/useDocumentSession";

export default function DocumentWorkspace() {
  const session = useDocumentSession();
  const [aiContext, setAiContext] = useState<string | null>(null);
  const [isEmojiconPickerOpen, setIsEmojiconPickerOpen] = useState(false);
  const editorRef = useRef<BlockNoteEditor | null>(null);

  const getSelectionContext = useCallback((): string | null => {
    const editor = editorRef.current;
    if (!editor) return null;
    try {
      const cut = editor.getSelectionCutBlocks();
      const selected = cut?.blocks ?? [];
      const blocks = selected.length > 0 ? selected : [editor.getTextCursorPosition().block];
      if (blocks.length === 0) return null;
      const markdown = editor.blocksToMarkdownLossy(
        blocks as Parameters<typeof editor.blocksToMarkdownLossy>[0],
      );
      return markdown.trim().length > 0 ? markdown : null;
    } catch {
      return null;
    }
  }, []);

  if (session.phase === "loading") {
    return (
      <div className="flex h-screen items-center justify-center bg-white text-sm text-[#37352f]/50">
        Loading local document…
      </div>
    );
  }

  if (session.phase === "error") {
    return (
      <div
        role="alert"
        className="flex h-screen flex-col items-center justify-center gap-4 bg-white text-sm text-[#37352f]/70"
      >
        <p>{session.error ?? "Could not open the local document."}</p>
        <button
          className="rounded-md bg-[#37352f] px-3 py-1.5 text-white transition-colors hover:bg-[#37352f]/80"
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
      </div>
    );
  }

  const emojicon = session.metadata.emojicon;

  return (
    <>
      <AppSidebar emojicon={emojicon || "lu:LuFileText"} docTitle={session.metadata.title} />
      <SidebarInset className="flex flex-col flex-1 overflow-hidden bg-white">
        <DocNavbar
          docTitle={session.metadata.title}
          emojicon={emojicon || "lu:LuFileText"}
          saveStatus={session.saveStatus}
          saveError={session.saveError}
        />
        <div className="flex-1 overflow-auto bg-white flex flex-col">
          <DocHeader
            docTitle={session.metadata.title}
            setDocTitle={session.setDocTitle}
            emojicon={emojicon}
            setEmojicon={session.setEmojicon}
            isEmojiconPickerOpen={isEmojiconPickerOpen}
            setIsEmojiconPickerOpen={setIsEmojiconPickerOpen}
          />
          <Editor
            doc={session.doc}
            shouldSeed={session.shouldSeed}
            onAskAi={(ctx) => setAiContext(ctx)}
            onEditorReady={(editor) => {
              editorRef.current = editor;
              session.registerEditor(editor);
            }}
          />
        </div>
      </SidebarInset>
      <AiSidebar
        initialContext={aiContext}
        onContextClear={() => setAiContext(null)}
        onInsertBlocks={session.insertBlocks}
        getSelectionContext={getSelectionContext}
      />
    </>
  );
}
