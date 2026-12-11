import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type SetStateAction,
} from "react";
import { bridge } from "../../bridge";
import { buildContext, pathVersions } from "../../core/context";
import {
  highlightLabel,
  type Board,
  type Highlight,
  type Note,
  type Settings,
} from "../../core/model";
import { appendNote, completedNote } from "../../core/note-operations";
import { providerMessages, type ModelChoice } from "../../core/providers";
import {
  boardProfile,
  profileInstructions,
} from "../../core/response-profiles";
import type { ComposerDraft } from "./types";
import { useChatGPTModels } from "../../model-discovery";
import { errorText } from "../workspace/browser-actions";

import type { Generate } from "../generation/useGeneration";
import type { VersionReference } from "../../core/version-path";
import {
  useReviewDecision,
  type EffortReview,
  type ReviewInput,
} from "../effort-review/useEffortReview";

export function useNoteComposer({
  board,
  settings,
  ready,
  busy,
  inline,
  replyTarget,
  effort,
  generate,
  changeBoard,
  onCreated,
  setError,
}: {
  board: Board | undefined;
  settings: Settings;
  ready: boolean;
  busy: boolean;
  inline: boolean;
  replyTarget?: VersionReference;
  effort: EffortReview;
  generate: Generate;
  changeBoard: (fn: (board: Board) => Board) => void;
  onCreated: (note: Note) => void;
  setError: (error: string) => void;
}) {
  const [modalComposer, setModalComposer] = useState<ComposerDraft | null>(
    null,
  );
  const [modalPrompt, setModalPrompt] = useState("");
  const [inlineDraft, setInlineDraft] = useState<ComposerDraft | null>(null);
  const [inlinePrompt, setInlinePrompt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    const resetModel = (draft: ComposerDraft | null) =>
      draft && {
        ...draft,
        model: settings.model,
        reasoningEffort: settings.reasoningEffort,
        webSearch:
          settings.provider === "chatgpt" && settings.webSearch !== false,
      };
    setInlineDraft(resetModel);
    setModalComposer(resetModel);
  }, [settings.provider, settings.chatgptAccountId]);
  const inlineActive = inline && !modalComposer;
  const composer = inlineActive
    ? (inlineDraft ?? initialDraft())
    : modalComposer;
  const prompt = inlineActive ? inlinePrompt : modalPrompt;
  const setPrompt = inlineActive ? setInlinePrompt : setModalPrompt;
  function setComposer(action: SetStateAction<ComposerDraft | null>) {
    if (inlineActive)
      setInlineDraft((draft) =>
        typeof action === "function" ? action(draft ?? initialDraft()) : action,
      );
    else setModalComposer(action);
  }
  function resetComposer() {
    setModalComposer(null);
    setModalPrompt("");
    setInlineDraft(null);
    setInlinePrompt("");
    review.reset();
  }
  const [localComposerModels, setComposerModels] = useState<ModelChoice[]>([]);
  const [localComposerDiscovering, setComposerDiscovering] = useState(false);
  const composerCatalogue = useChatGPTModels(settings, ready && !!composer);
  const composerModels =
    settings.provider === "chatgpt"
      ? composerCatalogue.choices
      : localComposerModels;
  const composerDiscovering =
    settings.provider === "chatgpt"
      ? composerCatalogue.loading
      : localComposerDiscovering;
  useEffect(() => {
    if (composer && composerCatalogue.error) setError(composerCatalogue.error);
  }, [composerCatalogue.error, !!composer]);
  const [composerReading, setComposerReading] = useState(false);
  const composerModelOptions = new Map<string, string>([
    [settings.model, settings.model || "Provider default"],
  ]);
  if (composer)
    composerModelOptions.set(
      composer.model,
      composer.model || "Provider default",
    );
  for (const choice of composerModels)
    composerModelOptions.set(
      typeof choice === "string" ? choice : choice.id,
      typeof choice === "string" ? choice : choice.name,
    );
  const composerSession = useRef(0);
  function initialDraft(
    highlight?: Highlight,
    newBoard = false,
  ): ComposerDraft {
    return {
      responseProfile: newBoard ? "explore" : boardProfile(board),
      customInstructions: settings.customInstructions,
      highlight,
      model: settings.model,
      reasoningEffort: settings.reasoningEffort,
      webSearch:
        settings.provider === "chatgpt" && settings.webSearch !== false,
      files: [],
    };
  }
  function openComposer(highlight?: Highlight, newBoard = false) {
    composerSession.current += 1;
    setComposerModels([]);
    setComposerDiscovering(false);
    setComposerReading(false);
    review.reset();
    setModalComposer(initialDraft(highlight, newBoard));
  }
  async function discoverComposerModels() {
    if (!composer) return;
    if (settings.provider === "chatgpt") {
      setError("");
      await composerCatalogue.refresh();
      return;
    }
    const session = composerSession.current;
    setComposerDiscovering(true);
    setError("");
    try {
      const choices = await bridge.models({
        ...settings,
        model: composer.model,
        reasoningEffort: composer.reasoningEffort,
      });
      if (session === composerSession.current) setComposerModels(choices);
    } catch (e) {
      if (session === composerSession.current) setError(errorText(e));
    } finally {
      if (session === composerSession.current) setComposerDiscovering(false);
    }
  }
  const source = inlineActive ? replyTarget : modalComposer?.highlight;
  const path =
    board && source
      ? pathVersions(
          board,
          "sourceId" in source ? source.sourceId : source.noteId,
          source.versionId,
        )
      : undefined;
  const question = prompt.trim();
  const input: ReviewInput | undefined =
    board && composer && question
      ? {
          messages: providerMessages(
            buildContext(
              board,
              question,
              source,
              profileInstructions(
                composer.responseProfile,
                composer.customInstructions,
              ),
              composer.files,
            ),
            settings.provider,
            composer.webSearch,
          ),
          settings: {
            ...settings,
            model: composer.model,
            reasoningEffort: composer.reasoningEffort,
            webSearch: composer.webSearch,
          },
          task: {
            action: !source
              ? "root"
              : "sourceId" in source
                ? "highlight"
                : "follow-up",
            prompt: question,
            sources: path ? Object.entries(path) : undefined,
          },
        }
      : undefined;
  const review = useReviewDecision(effort, input);
  async function submitPrompt(event: FormEvent) {
    event.preventDefault();
    if (
      !board ||
      !composer ||
      !input ||
      busy ||
      composerDiscovering ||
      composerReading ||
      review.blocked
    )
      return;
    const snapshot = board;
    if (!source && board.notes.length) {
      setError("Choose a Note to follow up on.");
      return;
    }
    if (review.assessOnSend) {
      review.startAssessment();
      return;
    }
    try {
      review.resetDecision();
      setSubmitting(true);
      const result = await generate(input, "explore", review.submission);
      const n = completedNote(
        snapshot,
        question,
        source,
        composer.files,
        settings.provider,
        result,
        input.messages,
        result.effortReview,
      );
      changeBoard((b) => appendNote(b, n, source));
      if (!inlineActive) setModalComposer(null);
      setPrompt("");
      onCreated(n);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSubmitting(false);
    }
  }
  function branch(h: Highlight) {
    setModalPrompt(`What is ${highlightLabel(h)}?`);
    openComposer(h);
    setError("");
  }

  return {
    composer,
    modalComposer,
    setModalComposer,
    inlineActive,
    submitting,
    resetComposer,
    source,
    review,
    effort,
    setComposer,
    prompt,
    setPrompt,
    openComposer,
    branch,
    submitPrompt,
    composerDiscovering,
    composerReading,
    composerModelOptions,
    discoverComposerModels,
    composerModels,
    setComposerReading,
  };
}
