import type { ClipboardEvent, DragEvent } from "react";

/**
 * Props for a textarea that refuses pasted or dropped text. The `paste` event covers
 * keyboard shortcuts, the context menu and mobile paste bars. `onBlocked` gets the kind of attempt.
 */
export function noPaste(onBlocked: (kind: "paste" | "drop") => void) {
  return {
    onPaste: (e: ClipboardEvent) => {
      e.preventDefault();
      onBlocked("paste");
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      onBlocked("drop");
    },
  };
}
