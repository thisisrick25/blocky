import React from "react";
import { DocEmojicon } from "@/components/ui/DocEmojicon";
import type { SaveStatus } from "@/lib/persistence/saveCoordinator";

interface DocNavbarProps {
  docTitle: string;
  emojicon?: string;
  saveStatus: SaveStatus;
  saveError?: string | null;
}

const STATUS_PRESENTATION: Record<SaveStatus, { label: string; dotClassName: string }> = {
  saving: { label: "Saving…", dotClassName: "bg-[#cb912f]/80" },
  saved: { label: "Saved locally", dotClassName: "bg-[#05a357]/80" },
  error: { label: "Save failed", dotClassName: "bg-[#eb5757]/80" },
};

export function DocNavbar({ docTitle, emojicon, saveStatus, saveError }: DocNavbarProps) {
  const presentation = STATUS_PRESENTATION[saveStatus];
  const tooltip = saveStatus === "error" ? saveError || "Save failed" : presentation.label;

  return (
    <div className="flex h-11 items-center justify-between bg-white px-4 sticky top-0 z-10 w-full">
      {/* Left Corner Container */}
      <div className="flex items-center">
        <div className="flex items-center gap-2 text-sm hover:bg-[#efefed] px-2 py-1 rounded-[4px] transition-colors cursor-pointer w-fit leading-none select-none">
          {emojicon && (
            <div className="w-4 h-4 flex items-center justify-center shrink-0">
              <DocEmojicon emojicon={emojicon} className="w-full h-full" />
            </div>
          )}
          <span className="flex items-center leading-none">{docTitle || "Untitled"}</span>
        </div>
      </div>

      {/* Right Corner Container */}
      <div className="flex items-center gap-4">
        <div
          role="status"
          className="flex items-center gap-2 px-2 py-0.5"
          title={tooltip}
        >
          <div className={`w-1.5 h-1.5 rounded-full ${presentation.dotClassName}`} />
          <span className="text-[11px] text-[#37352f]/40 font-medium">
            {presentation.label}
          </span>
        </div>
      </div>
    </div>
  );
}
