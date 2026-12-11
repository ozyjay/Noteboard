import { Bookmark, GitBranch, MapPin } from "lucide-react";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ResearchRecord } from "../../components/ResearchInputs";
import { versionFiles, versionResearch } from "../../core/context";
import {
  noteAtVersion,
  versionPrompt,
  type Highlight,
  type Note,
  type ResponseVersion,
} from "../../core/model";
import type { VersionReference } from "../../core/version-path";
import type { ReaderPanelProps } from "../reader/ReaderPanel";
import { ResponseSurface } from "../reader/ResponseSurface";
import { findReaderHighlightRange } from "../reader/useReaderHighlight";
import { EffortHistory } from "../effort-review/EffortHistory";
import { turnKey } from "./useConversation";

interface Props {
  note: Note;
  version: ResponseVersion;
  busy: boolean;
  isReplyTarget: boolean;
  entryHighlight?: Highlight;
  checked: boolean;
  bookmarked: boolean;
  jump: (turn: VersionReference) => void;
  follow: (turn: VersionReference) => void;
  locate: (turn: VersionReference) => void;
  bookmark: (turn: VersionReference) => void;
  choose: (id: string) => void;
  branch: (highlight: Highlight) => void;
  goSource: (id: string) => void;
  markReading: (turn: VersionReference) => void;
  setRevisionTarget: ReaderPanelProps["setRevisionTarget"];
  retrospective?: ReactNode;
}

export const ConversationTurn = memo(function ConversationTurn({
  note,
  version,
  busy,
  isReplyTarget,
  entryHighlight,
  checked,
  bookmarked,
  jump,
  follow,
  locate,
  bookmark,
  choose,
  branch,
  goSource,
  markReading,
  setRevisionTarget,
  retrospective,
}: Props) {
  const [highlight, setHighlight] = useState<Highlight>();
  const readerSurface = useRef<HTMLDivElement>(null);
  const readingNote = useMemo(
    () => noteAtVersion(note, version.id),
    [note, version.id],
  );
  const turn = { noteId: note.id, versionId: version.id };
  const prompt = versionPrompt(note, version);
  useEffect(() => {
    const root = readerSurface.current;
    const selection = window.getSelection();
    if (!root || !selection || !entryHighlight) return;
    const range = findReaderHighlightRange(root, entryHighlight);
    if (!range) return;
    selection.removeAllRanges();
    selection.addRange(range);
    range.startContainer.parentElement?.scrollIntoView({ block: "nearest" });
    setHighlight(entryHighlight);
  }, [entryHighlight]);
  useEffect(() => {
    if (!highlight) return;
    function clearSelection() {
      const selection = window.getSelection();
      const root = readerSurface.current;
      if (
        !root ||
        !selection ||
        selection.isCollapsed ||
        !root.contains(selection.anchorNode) ||
        !root.contains(selection.focusNode)
      )
        setHighlight(undefined);
    }
    document.addEventListener("selectionchange", clearSelection);
    return () =>
      document.removeEventListener("selectionchange", clearSelection);
  }, [highlight]);
  return (
    <article
      className="conversation-turn"
      data-turn={turnKey(turn)}
      onFocusCapture={() => markReading(turn)}
    >
      <div className="conversation-turn-header">
        {note.title && <span>{note.title}</span>}
        <div>
          <button
            type="button"
            disabled={busy}
            aria-pressed={bookmarked}
            onClick={() => bookmark(turn)}
          >
            <Bookmark size={15} /> {bookmarked ? "Bookmarked" : "Bookmark"}
          </button>
          <button type="button" disabled={busy} onClick={() => locate(turn)}>
            <MapPin size={15} /> Locate on Board
          </button>
        </div>
      </div>
      <h2 className="conversation-question" tabIndex={-1}>
        {prompt}
      </h2>
      <div className="conversation-turn-meta">
        <span>
          {version.provider === "demo"
            ? "Synthetic demo"
            : version.origin === "edited"
              ? "Human-edited"
              : version.provider}
          {version.provider !== "demo" &&
            version.origin !== "edited" &&
            ` · ${version.model ?? "Unknown model"}`}
          {version.origin === "generated" &&
            ` · Requested effort: ${version.reasoningEffort ?? (version.effortReview ? "Model default" : "Unknown")}`}
          {version.origin === "imported" &&
            " · Imported · Original effort unknown"}
        </span>
        <label>
          {isReplyTarget ? "Version" : "Pinned version"}
          <select
            aria-label={`Version for ${note.title ?? prompt}`}
            value={version.id}
            disabled={busy}
            onChange={(event) =>
              jump({ noteId: note.id, versionId: event.target.value })
            }
          >
            {note.versions.map((entry, i) => (
              <option key={entry.id} value={entry.id}>
                v{i + 1}
                {entry.id === version.id && !isReplyTarget ? " · Pinned" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ResponseSurface
        {...{
          busy,
          setHighlight,
          setRevisionTarget,
          note,
          version,
          readerSurface,
          readingNote,
          goSource,
        }}
        anchor={undefined}
      />
      <ResearchRecord
        files={versionFiles(version)}
        research={versionResearch(version)}
      />
      <div className="conversation-turn-actions">
        {!isReplyTarget && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => follow(turn)}
          >
            Follow up here
          </button>
        )}
        {highlight && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              branch(highlight);
              setHighlight(undefined);
            }}
          >
            <GitBranch size={15} /> Explore this passage
          </button>
        )}
        <label>
          <input
            type="checkbox"
            checked={checked}
            disabled={busy}
            onChange={() => choose(note.id)}
          />{" "}
          Select for synthesis
        </label>
      </div>
      {version.origin === "generated" && version.effortReview && (
        <EffortHistory review={version.effortReview} />
      )}
      {retrospective}
    </article>
  );
});
