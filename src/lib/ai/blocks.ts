import type { PartialBlock } from "@blocknote/core";

const INSERT_PATTERN = /\[INSERT_BLOCKS\]([\s\S]*?)\[\/INSERT_BLOCKS\]/;
const MAX_BLOCKS = 50;
const MAX_JSON_BYTES = 20 * 1024;

type UnknownBlock = {
  type?: unknown;
  props?: unknown;
  content?: unknown;
};

type UnknownTableContent = {
  type?: unknown;
  rows?: unknown;
};

type UnknownTableRow = {
  cells?: unknown;
};

function coerceText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((run) => {
        if (typeof run === "string") return run;
        if (run !== null && typeof run === "object" && typeof (run as { text?: unknown }).text === "string") {
          return (run as { text: string }).text;
        }
        return "";
      })
      .join("");
  }
  if (typeof content === "number" || typeof content === "boolean") return String(content);
  return "";
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeTableContent(content: unknown): { type: "tableContent"; rows: { cells: string[] }[] } | null {
  const raw = (content ?? null) !== null && typeof content === "object" ? (content as UnknownTableContent) : null;
  if (raw === null || raw.type !== "tableContent" || !Array.isArray(raw.rows) || raw.rows.length === 0) {
    return null;
  }
  const rows = raw.rows.map((row): { cells: string[] } | null => {
    let cells: unknown[];
    if (Array.isArray(row)) {
      cells = row;
    } else if (row !== null && typeof row === "object" && Array.isArray((row as UnknownTableRow).cells)) {
      cells = (row as UnknownTableRow).cells as unknown[];
    } else {
      return null;
    }
    return {
      cells: cells.map((cell) => (typeof cell === "string" ? cell : cell === null || cell === undefined ? "" : String(cell))),
    };
  });
  if (rows.some((row) => row === null)) return null;
  return { type: "tableContent", rows: rows as { cells: string[] }[] };
}

function normalizeBlock(entry: unknown): PartialBlock | null {
  if (entry === null || typeof entry !== "object") return null;
  const { type, props, content } = entry as UnknownBlock;
  if (typeof type !== "string") return null;

  switch (type) {
    case "paragraph":
    case "bulletListItem":
    case "numberedListItem":
    case "quote":
      return { type, content: coerceText(content) };
    case "heading": {
      const level = (props ?? null) !== null && typeof props === "object" ? (props as { level?: unknown }).level : undefined;
      const safeLevel =
        typeof level === "number" && Number.isFinite(level) ? Math.min(3, Math.max(1, Math.round(level))) : 1;
      return { type: "heading", props: { level: safeLevel }, content: coerceText(content) };
    }
    case "checkListItem": {
      const checked =
        (props ?? null) !== null && typeof props === "object" ? (props as { checked?: unknown }).checked === true : false;
      return { type: "checkListItem", props: { checked }, content: coerceText(content) };
    }
    case "codeBlock": {
      const language =
        (props ?? null) !== null && typeof props === "object" && typeof (props as { language?: unknown }).language === "string"
          ? (props as { language: string }).language.trim() || "text"
          : "text";
      return { type: "codeBlock", props: { language }, content: coerceText(content) };
    }
    case "image": {
      const url =
        (props ?? null) !== null && typeof props === "object" ? (props as { url?: unknown }).url : undefined;
      if (typeof url !== "string" || !isHttpUrl(url)) return null;
      const caption =
        (props ?? null) !== null && typeof props === "object" && typeof (props as { caption?: unknown }).caption === "string"
          ? (props as { caption: string }).caption
          : undefined;
      const imageProps: Record<string, unknown> = { url };
      if (caption !== undefined) imageProps.caption = caption;
      return { type: "image", props: imageProps };
    }
    case "table": {
      const tableContent = normalizeTableContent(content);
      if (tableContent === null) return null;
      return { type: "table", content: tableContent };
    }
    default:
      return null;
  }
}

export function parseGeneratedBlocks(modelContent: string): PartialBlock[] | null {
  const match = INSERT_PATTERN.exec(modelContent);
  if (match === null) return null;
  const json = match[1].trim();
  if (json === "") return null;
  if (new TextEncoder().encode(json).byteLength > MAX_JSON_BYTES) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;

  const blocks: PartialBlock[] = [];
  for (const entry of parsed.slice(0, MAX_BLOCKS)) {
    const block = normalizeBlock(entry);
    if (block !== null) blocks.push(block);
  }
  return blocks;
}

export const GENERATED_BLOCK_TYPES = [
  "paragraph",
  "heading",
  "bulletListItem",
  "numberedListItem",
  "checkListItem",
  "quote",
  "codeBlock",
  "table",
  "image",
] as const;

export function blockSchemaSummary(): string {  return [
    '- paragraph: {"type":"paragraph","content":"text"}',
    '- heading: {"type":"heading","props":{"level":1-3},"content":"text"}',
    '- bulletListItem / numberedListItem: {"type":"bulletListItem","content":"text"}',
    '- checkListItem: {"type":"checkListItem","props":{"checked":false},"content":"text"}',
    '- quote: {"type":"quote","content":"text"}',
    '- codeBlock: {"type":"codeBlock","props":{"language":"ts"},"content":"code"}',
    '- table: {"type":"table","content":{"type":"tableContent","rows":[{"cells":["a","b"]}]}}',
    '- image: {"type":"image","props":{"url":"https://..."}}',
  ].join("\n");
}
