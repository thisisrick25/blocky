# System Agents - Blocky Editor (Implementation Status)

This document reflects the current state of the logical agents in the Blocky Editor.

## 1. The Editor Agent (UI/UX)
- **Status:** **Implemented** using `@blocknote/react` and `@blocknote/mantine`.
- **Customization:** Integrated with a custom AI sidebar and a document workspace shell (AppSidebar, navbar, header).
- **Seeding:** Fresh documents are seeded once with Blocky welcome content; restored documents are never overwritten.

## 2. The CRDT Agent (State & History)
- **Status:** **Implemented** using `yjs`.
- **Collaboration:** Deliberately disabled in this slice. `y-webrtc` remains a dependency for a later opt-in collaboration slice; no provider is instantiated.
- **Local Persistence:** Full-state snapshots via a custom IndexedDB store (`blocky-local-documents`) with write acknowledgment.

## 3. The Persistence Agent (Local Storage)
- **Status:** **Implemented.** SQL plugin removed; no `tauri-plugin-fs` dependency.
- **Live saves:** A save coordinator serializes saves per document, captures a consistent Yjs revision, writes acknowledged full state to IndexedDB, then (desktop only) a schema-versioned JSON snapshot (Markdown + base64 Yjs update) via the `save_document_snapshot` Tauri command into `AppData/documents/<uuid>/snapshot.json`, written atomically.
- **Restore:** On load, IndexedDB state is applied; on desktop, if IndexedDB is empty, the native snapshot is restored. Recovery failure surfaces an error state and never overwrites content.
- **Status indicator:** The navbar save indicator is honest: `Saving…` / `Saved locally` / `Save failed` (with error detail).
- **Metadata:** Title and emojicon live in the Y.Doc (`metadata` Y.Map) and persist with it.

## 4. The Git Sync Agent (Version Control)
- **Status:** **Experimental plumbing only** in Rust (`git2-rs`).
- **Features:** Command skeletons for `git_init`, `git_commit` (caller-supplied author), and `git_push` (local SSH agent). No UI workflow invokes them yet; treat as non-functional for users.

## 5. The AI Orchestrator (Intelligence)
- **Status:** **Implemented** with BYOK providers: Gemini and any OpenAI-compatible endpoint (OpenAI, OpenRouter, Groq, Ollama via custom base URL).
- **Keys:** Stored in `localStorage` (`blocky.ai.settings`), sent only via auth headers (`x-goog-api-key` / `Bearer`), never in URLs. Legacy `gemini_api_key` values are migrated automatically.
- **Hardening:** SSE cross-chunk buffering, request abort/stop, 30s connect timeout, mapped friendly errors (`src/lib/ai/providers/`).
- **Block generation:** Model output is validated by a whitelist parser (`src/lib/ai/blocks.ts`) before insertion; invalid blocks are coerced or dropped.
- **Selection actions:** Improve writing / Summarize / Continue writing operate on the current editor selection (`getSelectionCutBlocks`).
- **Desktop:** `@tauri-apps/plugin-http` fetch adapter; Rust `tauri-plugin-http` with `https://**` + localhost scope.
- **Integration:** Slash command in the editor triggers the AI sidebar with block context; validated generated blocks are inserted via the document session.

## 6. The Collaboration Agent (P2P)
- **Status:** **Not active.** `y-webrtc` code was removed from the runtime; re-enabling requires an opt-in room design (no default public signaling rooms).
