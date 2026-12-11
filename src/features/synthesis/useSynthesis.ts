import { useState, type FormEvent } from "react";
import { buildContext } from "../../core/context";
import { appendDocumentRevision } from "../../core/document-operations";
import {
  now,
  response,
  uid,
  type Artefact,
  type Board,
  type ReasoningEffort,
  type Settings,
} from "../../core/model";
import { providerMessages } from "../../core/providers";
import {
  journey,
  selectMaterial,
  synthesisContext,
} from "../../core/synthesis";
import { errorText } from "../workspace/browser-actions";

import type { Generate } from "../generation/useGeneration";
import {
  useReviewDecision,
  type EffortReview,
  type ReviewInput,
} from "../effort-review/useEffortReview";
import type { EffortReviewRecord } from "../../core/effort-review/records";
import { useChatGPTModels } from "../../model-discovery";

export function useSynthesis({
  board,
  settings,
  busy,
  selected,
  readerId,
  generate,
  effort,
  changeBoard,
  setMode,
  setError,
}: {
  board: Board | undefined;
  settings: Settings;
  busy: boolean;
  selected: string[];
  readerId: string | undefined;
  generate: Generate;
  effort: EffortReview;
  changeBoard: (fn: (board: Board) => Board) => void;
  setMode: (mode: "explore" | "synthesis") => void;
  setError: (error: string) => void;
}) {
  const [synthOpen, setSynthOpen] = useState(false);
  const [model, setModel] = useState(settings.model);
  const [effortLevel, setEffortLevel] = useState(settings.reasoningEffort);
  const [scope, setScope] = useState<"board" | "branch" | "selected">("board"),
    [format, setFormat] = useState<Artefact["format"]>("explanation"),
    [structure, setStructure] = useState("Study notes");
  const [activeArtefact, setActiveArtefact] = useState<string>(),
    [documentText, setDocumentText] = useState(""),
    [editing, setEditing] = useState(false),
    [documentDirty, setDocumentDirty] = useState(false);
  const artefact = board?.artefacts.find((a) => a.id === activeArtefact);
  const catalogue = useChatGPTModels(
    settings,
    synthOpen && format !== "journey",
  );
  function selectedMaterial(source: Board) {
    return selectMaterial(
      source,
      scope,
      selected.length ? selected : readerId ? [readerId] : [],
    );
  }
  function prepare(source: Board, ids: string[]): ReviewInput {
    return {
      messages: providerMessages(
        synthesisContext(
          source,
          ids,
          format,
          structure,
          settings.customInstructions,
        ),
        settings.provider,
      ),
      settings: {
        ...settings,
        model,
        reasoningEffort: effortLevel,
        webSearch: false,
      },
      task: {
        action: "synthesis",
        prompt: format === "explanation" ? "Integrated explanation" : structure,
        sources: ids.map((id) => [
          id,
          response(source.notes.find((n) => n.id === id)!).id,
        ]),
      },
    };
  }
  let input: ReviewInput | undefined;
  if (effort.mode !== "off" && synthOpen && board && format !== "journey") {
    try {
      input = prepare(board, selectedMaterial(board));
    } catch {
      // Submission reports missing source Notes in the dialogue.
    }
  }
  const review = useReviewDecision(effort, input);
  async function consolidate(event: FormEvent) {
    event.preventDefault();
    if (
      !board ||
      busy ||
      review.blocked ||
      (format !== "journey" && catalogue.loading)
    )
      return;
    try {
      const ids = selectedMaterial(board);
      let text: string,
        model: string,
        reasoningEffort: ReasoningEffort | undefined,
        effortReview: EffortReviewRecord | undefined,
        provider: "demo" | "ollama" | "chatgpt" | "human",
        context: ReturnType<typeof buildContext> = [];
      if (format === "journey") {
        text = journey(board, ids);
        model = "verbatim";
        provider = "human";
      } else {
        const request = prepare(board, ids);
        context = request.messages;
        if (review.assessOnSend) {
          review.startAssessment();
          return;
        }
        review.resetDecision();
        const result = await generate(request, "synthesis", review.submission);
        text = result.text;
        model = result.model;
        reasoningEffort = result.reasoningEffort;
        effortReview = result.effortReview;
        provider = settings.provider;
      }
      preserveDraft();
      const a: Artefact = {
        id: uid(),
        title:
          format === "journey"
            ? "Learning journey"
            : format === "explanation"
              ? "Integrated explanation"
              : structure,
        format,
        noteIds: ids,
        sourceVersions: Object.fromEntries(
          ids.map((id) => [
            id,
            response(board.notes.find((n) => n.id === id)!).id,
          ]),
        ),
        versions: [
          {
            id: uid(),
            text,
            createdAt: now(),
            kind: "generated",
            provider,
            model,
            reasoningEffort,
            effortReview,
            context,
          },
        ],
      };
      changeBoard((b) => ({ ...b, artefacts: [...b.artefacts, a] }));
      setActiveArtefact(a.id);
      setDocumentText(text);
      setEditing(false);
      setDocumentDirty(false);
      setMode("synthesis");
      setSynthOpen(false);
    } catch (e) {
      setError(errorText(e));
    }
  }
  function saveDocument() {
    if (!artefact || !documentDirty) return;
    changeBoard((b) => appendDocumentRevision(b, artefact.id, documentText));
    setDocumentDirty(false);
  }
  function openDocument(a: Artefact) {
    preserveDraft();
    setActiveArtefact(a.id);
    setDocumentText(a.versions.at(-1)!.text);
    setEditing(false);
    setDocumentDirty(false);
    setMode("synthesis");
  }
  function preserveDraft() {
    if (documentDirty && artefact) saveDocument();
  }

  function withDocumentDraft(board: Board): Board {
    return documentDirty && artefact
      ? appendDocumentRevision(board, artefact.id, documentText)
      : board;
  }
  function resetDocument() {
    setActiveArtefact(undefined);
    setDocumentText("");
    setDocumentDirty(false);
  }
  function openConsolidation() {
    setScope(selected.length ? "selected" : "board");
    setModel(settings.model);
    setEffortLevel(settings.reasoningEffort);
    review.reset();
    setSynthOpen(true);
  }
  return {
    effort,
    review,
    model,
    effortLevel,
    setEffortLevel,
    catalogue,
    changeModel: (next: string) => {
      setModel(next);
      setEffortLevel(undefined);
    },
    synthOpen,
    setSynthOpen,
    openConsolidation,
    withDocumentDraft,
    resetDocument,
    scope,
    setScope,
    format,
    setFormat,
    structure,
    setStructure,
    activeArtefact,
    setActiveArtefact,
    artefact,
    documentText,
    setDocumentText,
    editing,
    setEditing,
    documentDirty,
    setDocumentDirty,
    consolidate,
    saveDocument,
    openDocument,
    preserveDraft,
  };
}
