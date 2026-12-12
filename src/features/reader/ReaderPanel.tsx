import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Maximize2,
  Trash2,
  X,
} from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import { ResearchRecord } from "../../components/ResearchInputs";
import { annotateContinuation } from "../../core/chatgpt-import";
import { versionFiles } from "../../core/context";
import {
  edgeLabel,
  highlightLabel,
  type Board,
  type Highlight,
  type InquiryEdge,
  type Note,
  type ResponseVersion,
} from "../../core/model";
import { GenerationRecord } from "./GenerationRecord";
import { HighlightActions } from "./HighlightActions";
import { NoteReader } from "./NoteReader";
import { type RevisionMode } from "./NoteRevision";
import { NoteTitle } from "./NoteTitle";
import { ReaderVersionTools } from "./ReaderVersionTools";
import { ResponseSurface } from "./ResponseSurface";
import type { VersionReference } from "../../core/version-path";

export interface ReaderPanelProps {
  readerWidth: RefObject<number | undefined>;
  readerFocused: boolean;
  setReaderFocused: Dispatch<SetStateAction<boolean>>;
  board: Board | undefined;
  note: Note;
  busy: boolean;
  onDeleteNote: () => void;
  setReaderId: Dispatch<SetStateAction<string | undefined>>;
  setAnchor: Dispatch<SetStateAction<Highlight | undefined>>;
  setHighlight: Dispatch<SetStateAction<Highlight | undefined>>;
  incoming: InquiryEdge | undefined;
  readParent: () => void;
  version: ResponseVersion | undefined;
  readingNote: Note | undefined;
  setRevisionTarget: Dispatch<
    SetStateAction<
      { noteId: string; versionId: string; mode: RevisionMode } | undefined
    >
  >;
  changeBoard: (update: (board: Board) => Board) => void;
  setReaderVersionId: Dispatch<SetStateAction<string | undefined>>;
  read: (id: string, versionId?: string) => void;
  anchor: Highlight | undefined;
  readerSurface: RefObject<HTMLDivElement | null>;
  goSource: (id: string) => void;
  highlight: Highlight | undefined;
  continuationTarget: string;
  setContinuationTarget: Dispatch<SetStateAction<string>>;
  branch: (highlight: Highlight) => void;
  retrospective?: ReactNode;
  onFollowUp: (turn: VersionReference) => void;
  onOpenConversation: (turn: VersionReference) => void;
}
export function ReaderPanel({
  readerWidth,
  readerFocused,
  setReaderFocused,
  board,
  note,
  busy,
  onDeleteNote,
  setReaderId,
  setAnchor,
  setHighlight,
  incoming,
  readParent,
  version,
  readingNote,
  setRevisionTarget,
  changeBoard,
  setReaderVersionId,
  read,
  anchor,
  readerSurface,
  goSource,
  highlight,
  continuationTarget,
  setContinuationTarget,
  branch,
  retrospective,
  onFollowUp,
  onOpenConversation,
}: ReaderPanelProps) {
  const backButton = useRef<HTMLButtonElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!anchor) scroll.current?.scrollTo(0, 0);
  }, [note.id, version?.id]);
  useEffect(() => {
    if (readerFocused) backButton.current?.focus();
  }, [readerFocused, note.id]);
  return (
    <NoteReader
      expanded={readerFocused}
      savedWidth={readerWidth}
      className={`reader colour-${board!.notes.findIndex((n) => n.id === note.id) % 4} ${readerFocused ? "reader-expanded reader-focused" : ""}`}
    >
      <div className="panel-head">
        {readerFocused && (
          <button
            ref={backButton}
            className="back-to-board"
            onClick={() => setReaderFocused(false)}
          >
            <ArrowLeft size={16} /> Back to Board
          </button>
        )}
        <span>
          <BookOpen size={15} /> Note
        </span>
        <button
          hidden={readerFocused}
          aria-label="Delete Note"
          title="Delete Note"
          disabled={busy}
          onClick={onDeleteNote}
        >
          <Trash2 size={17} />
        </button>
        <button
          hidden={readerFocused}
          aria-label="Open in Conversation"
          title="Open in Conversation"
          disabled={busy}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() =>
            version &&
            onOpenConversation({ noteId: note.id, versionId: version.id })
          }
        >
          <Maximize2 size={18} />
        </button>
        <button
          aria-label="Close Note"
          onClick={() => {
            setReaderId(undefined);
            setAnchor(undefined);
            setHighlight(undefined);
          }}
        >
          <X size={18} />
        </button>
      </div>
      <div className="reader-scroll" ref={scroll}>
        {incoming && (
          <button className="parent-link" onClick={readParent}>
            <ArrowLeft size={13} /> From “{edgeLabel(incoming).slice(0, 60)}”
          </button>
        )}
        <NoteTitle
          key={`title-${note.id}-${version!.id}`}
          note={readingNote!}
          busy={busy}
          onEditPrompt={() =>
            setRevisionTarget({
              noteId: note.id,
              versionId: version!.id,
              mode: "prompt",
            })
          }
          onSave={(title) =>
            changeBoard((b) => ({
              ...b,
              notes: b.notes.map((n) =>
                n.id === note.id ? { ...n, title } : n,
              ),
            }))
          }
        />
        <p className="note-meta">
          {version?.origin === "edited"
            ? "Human-edited"
            : version?.origin === "imported"
              ? "Imported from ChatGPT"
              : version?.provider === "demo"
                ? "Synthetic demo"
                : version?.model}
          {note.versions.length > 1 &&
            ` · v${note.versions.findIndex((v) => v.id === version?.id) + 1} of ${note.versions.length}`}
        </p>
        <ResponseSurface
          busy={busy}
          setHighlight={setHighlight}
          setRevisionTarget={setRevisionTarget}
          note={note}
          version={version}
          anchor={anchor}
          readerSurface={readerSurface}
          readingNote={readingNote}
          goSource={goSource}
        />
        <ResearchRecord
          files={version ? versionFiles(version) : []}
          research={
            version?.origin === "generated" ? version.webResearch : undefined
          }
        />
        {anchor && (
          <div className="anchor-info">
            Source Highlight: “{highlightLabel(anchor)}”
          </div>
        )}
        {version && (
          <button
            type="button"
            className="secondary reader-follow-up"
            disabled={busy}
            onClick={() =>
              onFollowUp({ noteId: note.id, versionId: version.id })
            }
          >
            Follow up here
          </button>
        )}
        <details className="reader-tools">
          <summary>Note tools</summary>
          <ReaderVersionTools
            focused={readerFocused}
            onDeleteNote={onDeleteNote}
            version={version}
            busy={busy}
            setReaderVersionId={setReaderVersionId}
            setAnchor={setAnchor}
            setHighlight={setHighlight}
            note={note}
            setRevisionTarget={setRevisionTarget}
            incoming={incoming}
            readParent={readParent}
            board={board}
            read={read}
          />
          <details className="takeaway-controls" key={note.id}>
            <summary>Edit takeaway</summary>
            <label className="takeaway-editor">
              TAKEAWAY{" "}
              <textarea
                aria-label="Edit Takeaway"
                value={note.takeaway}
                onChange={(e) =>
                  changeBoard((b) => ({
                    ...b,
                    notes: b.notes.map((n) =>
                      n.id === note.id ? { ...n, takeaway: e.target.value } : n,
                    ),
                  }))
                }
              />
            </label>
          </details>
          {board!.edges.filter((e) => e.source === note.id).length > 0 && (
            <div className="existing-branches">
              <h3>EXPLORED FROM THIS NOTE</h3>
              {board!.edges
                .filter((e) => e.source === note.id)
                .map((e) => (
                  <div key={e.id}>
                    {e.kind === "native-continuation" ? (
                      <button onClick={() => read(e.source, e.sourceVersionId)}>
                        {edgeLabel(e)}
                      </button>
                    ) : (
                      <button onClick={() => setAnchor(e.highlight)}>
                        “{edgeLabel(e)}”
                      </button>
                    )}
                    {e.kind === "continuation" && e.highlight && (
                      <button
                        disabled={busy}
                        aria-label={`Remove retrospective Highlight for ${board!.notes.find((n) => n.id === e.target)!.prompt}`}
                        onClick={() => {
                          changeBoard((b) => annotateContinuation(b, e.id));
                          setAnchor(undefined);
                          setHighlight(undefined);
                        }}
                      >
                        Remove Highlight
                      </button>
                    )}
                    <button
                      aria-label={`Open branch ${edgeLabel(e)}`}
                      onClick={() => read(e.target)}
                    >
                      <ArrowRight size={14} />
                    </button>
                  </div>
                ))}
            </div>
          )}
          <GenerationRecord
            version={version}
            readingNote={readingNote}
            note={note}
          />
          {retrospective}
        </details>
      </div>
      <HighlightActions
        readerFocused={readerFocused}
        highlight={highlight}
        version={version}
        board={board}
        note={note}
        continuationTarget={continuationTarget}
        setContinuationTarget={setContinuationTarget}
        busy={busy}
        changeBoard={changeBoard}
        setAnchor={setAnchor}
        setHighlight={setHighlight}
        branch={branch}
      />
    </NoteReader>
  );
}
