import { useState } from "react";
import {
  assessEffort,
  assessorVersion,
  policyVersion,
  type ReviewTask,
} from "../../core/effort-review/assess";
import type {
  EffortAssessment,
  EffortReviewRecord,
  ReviewMode,
} from "../../core/effort-review/records";
import { now, type Board, type Message, type Settings } from "../../core/model";
import { useChatGPTModels } from "../../model-discovery";

export function boardReviewMode(settings: Settings, boardId?: string) {
  const modes = settings.boardEffortReviewModes;
  return boardId && modes && Object.hasOwn(modes, boardId)
    ? modes[boardId]
    : undefined;
}

export interface ReviewInput {
  messages: Message[];
  settings: Settings;
  task: ReviewTask;
}

interface ReviewPreview {
  mode: ReviewMode;
  assessment: EffortAssessment;
  key: () => string;
}

type ReviewChoice = "keep" | "apply";
export interface ReviewDecision {
  key: string;
  choice: ReviewChoice;
}

export function useEffortReview(
  settings: Settings,
  board: Board | undefined,
  ready: boolean,
  saving: boolean,
  setBoardMode: (mode: ReviewMode | undefined) => void,
) {
  const override = boardReviewMode(settings, board?.id);
  const mode = override ?? settings.effortReviewMode ?? "off";
  const catalogue = useChatGPTModels(settings, ready && mode !== "off");
  function inspect(input: ReviewInput, policy = mode): ReviewPreview {
    const request = input.settings;
    const metadata =
      request.chatgptAccountId === settings.chatgptAccountId
        ? catalogue.choices.find(
            (choice) =>
              typeof choice !== "string" && choice.id === request.model,
          )
        : undefined;
    const model = typeof metadata === "object" ? metadata : undefined;
    const unavailable = catalogue.loading
      ? "Checking advertised effort levels."
      : catalogue.error
        ? "The model catalogue could not be refreshed."
        : undefined;
    const assessment = assessEffort(
      policy,
      request,
      model,
      input.task,
      input.messages,
      unavailable,
    );
    return {
      mode: policy,
      assessment,
      key: () =>
        JSON.stringify([
          board?.id,
          policy,
          policyVersion,
          assessorVersion,
          catalogue.revision,
          request.provider,
          request.chatgptAccountId,
          request.endpoint,
          request.model,
          request.reasoningEffort,
          request.webSearch,
          request.contextLimit,
          input.task,
          input.messages,
          model,
          assessment,
        ]),
    };
  }
  return { mode, override, inspect, saving, setBoardMode };
}

export type EffortReview = ReturnType<typeof useEffortReview>;

export function reviewBlocked(preview: ReviewPreview, choice?: ReviewChoice) {
  return (
    preview.mode === "required" &&
    (preview.assessment.status === "uncertain" ||
      (preview.assessment.status === "insufficient" && !choice))
  );
}

export function reviewChoice(
  preview: ReviewPreview,
  decision?: ReviewDecision,
) {
  if (preview.mode === "off" || preview.assessment.status === "inapplicable")
    return;
  if (!decision || decision.key !== preview.key()) return;
  if (decision.choice === "apply" && !preview.assessment.recommended) return;
  return decision.choice;
}

export function useReviewDecision(effort: EffortReview, input?: ReviewInput) {
  const [decision, setDecision] = useState<ReviewDecision>();
  const preview = input && effort.inspect(input);
  const choice = preview && decision && reviewChoice(preview, decision);
  if (decision && !choice) setDecision(undefined);
  return {
    preview,
    choice,
    decision: choice ? decision : undefined,
    blocked:
      effort.saving || (preview ? reviewBlocked(preview, choice) : false),
    choose: (next: ReviewChoice) =>
      preview && setDecision({ key: preview.key(), choice: next }),
    reset: () => setDecision(undefined),
  };
}

export function recordReview(
  input: ReviewInput,
  preview: ReviewPreview,
  decision: EffortReviewRecord["decision"],
  requested?: Settings["reasoningEffort"],
): EffortReviewRecord {
  return {
    ...preview.assessment,
    mode: preview.mode,
    selected: input.settings.reasoningEffort ?? null,
    selectedModel: input.settings.model,
    provider: input.settings.provider,
    requested,
    decision,
    policyVersion,
    assessorVersion,
    assessedAt: now(),
  };
}
