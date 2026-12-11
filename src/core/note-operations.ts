import {
  childPosition,
  estimateTokens,
  pathVersions,
  sourceReference,
  takeaway,
  type ConversationSource,
} from "./context";
import {
  uid,
  now,
  type Board,
  type Note,
  type Message,
  type Settings,
} from "./model";
import type { Attachment } from "./research";
import type { GenerationResult } from "./providers";
import type { EffortReviewRecord } from "./effort-review/records";

export function completedNote(
  board: Board,
  question: string,
  source: ConversationSource | undefined,
  files: Attachment[],
  provider: Settings["provider"],
  result: GenerationResult,
  context: Message[],
  effortReview?: EffortReviewRecord,
): Note {
  const ref = source && sourceReference(source);
  const parent = ref
    ? board.notes.find((note) => note.id === ref.noteId)
    : undefined;
  const note: Note = {
    id: uid(),
    prompt: question,
    takeaway: takeaway(result.text),
    createdAt: now(),
    position: parent ? childPosition(board, parent) : { x: 100, y: 180 },
    versions: [
      {
        id: uid(),
        text: result.text,
        createdAt: now(),
        provider,
        model: result.model,
        reasoningEffort: result.reasoningEffort,
        effortReview,
        files: files.length ? files : undefined,
        webResearch: result.webResearch,
        context,
        origin: "generated",
        estimatedTokens: estimateTokens(context),
        usage: result.usage,
        ancestryVersions: ref
          ? pathVersions(board, ref.noteId, ref.versionId)
          : {},
      },
    ],
  };

  return note;
}
export function appendNote(
  board: Board,
  note: Note,
  source?: ConversationSource,
): Board {
  return {
    ...board,
    title:
      !board.notes.length && board.title === "Untitled inquiry"
        ? note.prompt.slice(0, 200)
        : board.title,
    notes: [...board.notes, note],
    edges: source
      ? [
          ...board.edges,
          "sourceId" in source
            ? {
                kind: "highlight",
                id: uid(),
                source: source.sourceId,
                target: note.id,
                highlight: source,
              }
            : {
                kind: "native-continuation",
                id: uid(),
                source: source.noteId,
                target: note.id,
                sourceVersionId: source.versionId,
              },
        ]
      : board.edges,
  };
}
