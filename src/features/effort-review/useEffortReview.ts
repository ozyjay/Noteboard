import { useState } from "react";
import {
  assessEffort,
  assessorVersion,
  policyVersion,
  type EffortEvaluation,
  type ReviewTask,
} from "../../core/effort-review/assess";
import type {
  EffortReviewRecord,
  ReviewMode,
} from "../../core/effort-review/records";
import { now, type Board, type Message, type Settings } from "../../core/model";
import { useChatGPTModels } from "../../model-discovery";
import {
  assessorIdentity,
  type TaskInterpretation,
  type TaskType,
} from "../../core/effort-review/task-assessment";
import { useModelAssessment } from "./useModelAssessment";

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
  assessment: EffortEvaluation;
  method: string;
  interpretation?: BoundInterpretation;
  baseKey: () => string;
  key: () => string;
}

type ReviewChoice = "keep" | "apply";
interface ReviewDecision {
  key: string;
  choice: ReviewChoice;
}
interface BoundInterpretation {
  key: string;
  value: TaskInterpretation;
}
export interface ReviewSubmission {
  interpretation?: BoundInterpretation;
  decision?: ReviewDecision;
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
  function inspect(
    input: ReviewInput,
    policy = mode,
    candidate?: BoundInterpretation,
  ): ReviewPreview {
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
    const baseKey = () =>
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
        request.effortAssessor,
        input.task,
        input.messages,
        model,
        unavailable,
      ]);
    const interpretation =
      candidate && candidate.key === baseKey() ? candidate : undefined;
    const assessment = assessEffort(
      policy,
      request,
      model,
      input.task,
      input.messages,
      unavailable,
      interpretation?.value,
    );
    const value = interpretation?.value;
    const method =
      value?.source === "human"
        ? "user-intent-1"
        : value?.source === "model"
          ? value.result.provider + "-assessor-1"
          : assessorVersion;
    return {
      mode: policy,
      assessment,
      method,
      interpretation,
      baseKey,
      key: () => JSON.stringify([baseKey(), value, assessment]),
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

export function requestedEffort(
  settings: Pick<Settings, "provider" | "reasoningEffort">,
  recommendation?: Settings["reasoningEffort"],
  choice?: ReviewChoice,
) {
  if (settings.provider !== "chatgpt") return;
  return choice === "apply" ? recommendation : settings.reasoningEffort;
}

export function useReviewDecision(effort: EffortReview, input?: ReviewInput) {
  const [decision, setDecision] = useState<ReviewDecision>();
  const [manual, setManual] = useState<BoundInterpretation>();
  const base = input && effort.inspect(input);
  const model = useModelAssessment(base?.baseKey);
  const selectedTask =
    manual && manual.key === base?.baseKey() ? manual : undefined;
  if (manual && !selectedTask) setManual(undefined);
  const modelResult = model.attempt?.result;
  const interpretation: BoundInterpretation | undefined =
    selectedTask ??
    (modelResult &&
      model.attempt && {
        key: model.attempt.key,
        value: { source: "model", result: modelResult },
      });
  const preview =
    input &&
    (interpretation
      ? effort.inspect(input, effort.mode, interpretation)
      : base);
  const choice = preview && decision && reviewChoice(preview, decision);
  if (decision && !choice) setDecision(undefined);
  const assessor = input?.settings.effortAssessor;
  const canAssess = Boolean(
    model.available &&
    assessor &&
    !selectedTask &&
    base?.assessment.uncertainty === "task",
  );
  const assessOnSend =
    canAssess && !model.attempt && !model.running && !effort.saving;
  const assessorName = assessor?.provider === "ollama" ? "Ollama" : "ChatGPT";
  function startAssessment() {
    if (
      !input ||
      !base ||
      !assessor ||
      !canAssess ||
      model.running ||
      effort.saving
    )
      return;
    setDecision(undefined);
    void model.start(
      {
        action: input.task.action,
        prompt: input.task.prompt,
        assessorIdentity: assessorIdentity(
          assessor,
          input.settings.chatgptAccountId,
        ),
      },
      base.baseKey(),
    );
  }
  function chooseTask(taskType: TaskType | undefined) {
    model.reset();
    setDecision(undefined);
    setManual(
      taskType && base
        ? { key: base.baseKey(), value: { source: "human", taskType } }
        : undefined,
    );
  }
  const submission: ReviewSubmission = {
    interpretation,
    decision: choice ? decision : undefined,
  };
  return {
    preview,
    choice,
    selectedEffort: input?.settings.reasoningEffort,
    recommendedOverride:
      input && choice === "apply"
        ? requestedEffort(
            input.settings,
            preview?.assessment.recommended,
            choice,
          )
        : undefined,
    submission,
    offerTaskType: base?.assessment.uncertainty === "task",
    taskType:
      selectedTask?.value.source === "human"
        ? selectedTask.value.taskType
        : undefined,
    chooseTask,
    assessorName,
    assessOnSend,
    assessmentAction: model.running
      ? "Assessing…"
      : assessOnSend
        ? `Assess with ${assessorName}`
        : undefined,
    assessing: model.running,
    assessmentError: model.attempt?.error,
    retryAssessment:
      canAssess &&
      model.attempt &&
      (model.attempt.error || modelResult?.taskType === "uncertain")
        ? startAssessment
        : undefined,
    startAssessment,
    cancelAssessment: () => model.cancel(),
    blocked:
      effort.saving ||
      model.running ||
      (!assessOnSend && (preview ? reviewBlocked(preview, choice) : false)),
    choose: (next: ReviewChoice) =>
      preview && setDecision({ key: preview.key(), choice: next }),
    resetDecision: () => setDecision(undefined),
    reset: () => {
      setDecision(undefined);
      setManual(undefined);
      model.reset();
    },
  };
}

export function recordReview(
  input: ReviewInput,
  preview: ReviewPreview,
  decision: EffortReviewRecord["decision"],
  requested?: Settings["reasoningEffort"],
): EffortReviewRecord {
  const { status, recommended, advertisedDefault, rationale } =
    preview.assessment;
  return {
    status,
    recommended,
    advertisedDefault,
    rationale,
    mode: preview.mode,
    selected: input.settings.reasoningEffort ?? null,
    selectedModel: input.settings.model,
    provider: input.settings.provider,
    requested,
    decision,
    policyVersion,
    assessorVersion: preview.method,
    assessedAt: now(),
  };
}
