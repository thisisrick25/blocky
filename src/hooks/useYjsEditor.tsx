"use client";

import * as Y from "yjs";
import {
  useCreateBlockNote,
  getDefaultReactSlashMenuItems,
} from "@blocknote/react";
import { LuSparkles } from "react-icons/lu";

const LOCAL_USER = { name: "You", color: "#68cef8" };

export function useYjsEditor(doc: Y.Doc, onAskAi?: (context: string) => void) {
  const editor = useCreateBlockNote({
    collaboration: {
      fragment: doc.getXmlFragment("blocknote"),
      user: LOCAL_USER,
    },
  });

  const insertAiCommand = {
    title: "Ask AI",
    onItemClick: () => {
      if (onAskAi) {
        const block = editor.getTextCursorPosition().block;
        onAskAi(JSON.stringify(block));
      }
    },
    aliases: ["ai", "gpt", "sparkles"],
    group: "AI",
    icon: <LuSparkles className="w-4 h-4 text-purple-500" />,
    subtext: "Ask the AI assistant about this block.",
  };

  return {
    editor,
    slashMenuItems: [...getDefaultReactSlashMenuItems(editor), insertAiCommand],
  };
}
