import { useEffect } from "react";
import type { Highlight } from "../../core/model";
import { findHighlightRange } from "../../core/selection";
import type { useReader } from "./useReader";

export function findReaderHighlightRange(root: HTMLElement, anchor: Highlight) {
  const exact = findHighlightRange(root, anchor);
  if (exact) return exact;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const start = node.data.indexOf(anchor.text);
    if (start < 0) continue;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + anchor.text.length);
    return range;
  }
}

export function useReaderHighlight({
  readerId,
  anchor,
  note,
  version,
  readerSurface,
  highlight,
  composerOpen,
  revisionTarget,
  setHighlight,
  active,
}: Pick<
  ReturnType<typeof useReader>,
  | "readerId"
  | "anchor"
  | "note"
  | "version"
  | "readerSurface"
  | "highlight"
  | "revisionTarget"
  | "setHighlight"
> & { composerOpen: boolean; active: boolean }) {
  useEffect(() => {
    if (!active) return;
    setHighlight(undefined);
    if (!anchor || !note || !readerSurface.current) return;
    const range = findReaderHighlightRange(readerSurface.current, anchor);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    if (range) {
      selection?.addRange(range);
      range.startContainer.parentElement?.scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
    }
  }, [active, readerId, anchor, note, version?.id]);
  useEffect(() => {
    if (!active || !highlight || composerOpen || revisionTarget) return;
    const clearDeselectedHighlight = () => {
      const root = readerSurface.current;
      const selection = window.getSelection();
      if (
        !root ||
        !selection ||
        selection.rangeCount !== 1 ||
        selection.isCollapsed ||
        !selection.toString().trim() ||
        !root.contains(selection.anchorNode) ||
        !root.contains(selection.focusNode)
      )
        setHighlight(undefined);
    };
    clearDeselectedHighlight();
    document.addEventListener("selectionchange", clearDeselectedHighlight);
    return () =>
      document.removeEventListener("selectionchange", clearDeselectedHighlight);
  }, [
    Boolean(highlight),
    active,
    composerOpen,
    Boolean(revisionTarget),
    readerId,
    version?.id,
  ]);
}
