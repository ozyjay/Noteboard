import type { Board, Settings } from "../../core/model";
import { appendRevision } from "../../core/revisions";
import type { Generate } from "../generation/useGeneration";
import { NoteRevision } from "./NoteRevision";
import type { useReader } from "./useReader";
import type { EffortReview } from "../effort-review/useEffortReview";
import type { VersionReference } from "../../core/version-path";

export function RevisionDialog({
  board,
  settings,
  busy,
  generate,
  effort,
  onSaved,
  onCancel,
  reader,
  changeBoard,
  setError,
}: {
  board: Board | undefined;
  settings: Settings;
  busy: boolean;
  generate: Generate;
  effort: EffortReview;
  onSaved: (turn: VersionReference) => void;
  onCancel: () => void;
  reader: ReturnType<typeof useReader>;
  changeBoard: (fn: (board: Board) => Board) => void;
  setError: (error: string) => void;
}) {
  const target = reader.revisionTarget;
  if (!target || !board) return null;
  return (
    <NoteRevision
      key={`${target.noteId}:${target.versionId}:${target.mode}`}
      board={board}
      note={board.notes.find((note) => note.id === target.noteId)!}
      versionId={target.versionId}
      mode={target.mode}
      settings={settings}
      busy={busy}
      generate={generate}
      effort={effort}
      onSave={(version) => {
        // Validate before closing the draft; errors leave it available for retry.
        appendRevision(board, target.noteId, version);
        changeBoard((current) =>
          appendRevision(current, target.noteId, version),
        );
        reader.setReaderVersionId(version.id);
        reader.setAnchor(undefined);
        reader.setHighlight(undefined);
        setError("");
        reader.setRevisionTarget(undefined);
        onSaved({ noteId: target.noteId, versionId: version.id });
      }}
      onClose={() => reader.setRevisionTarget(undefined)}
      onCancel={onCancel}
    />
  );
}
