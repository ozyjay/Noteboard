import type { ModelMetadata } from "../model-catalogue";
import type { Message, Settings } from "../model";
import type { EffortAssessment, ReasoningEffort, ReviewMode } from "./records";

export const policyVersion = "1";
export const assessorVersion = "deterministic-1";
export type ReviewAction =
  | "root"
  | "follow-up"
  | "highlight"
  | "revision"
  | "sanity-check"
  | "synthesis";

export interface ReviewTask {
  action: ReviewAction;
  prompt: string;
  sources?: readonly (readonly [string, string])[];
}

const ranks: Partial<Record<ReasoningEffort, number>> = {
  none: 0,
  minimal: 1,
  low: 2,
  medium: 3,
  high: 4,
  xhigh: 5,
};

function classify(task: ReviewTask, messages: Message[]) {
  const prompt = task.prompt
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s*>.*$/gm, " ")
    .trim()
    .replace(/^please\s+/i, "");
  if (!prompt || /^(?:do not|don't|never)\b/i.test(prompt)) return;
  if (/\b(?:and then|as well as|while also)\b|[;]\s*\w/i.test(prompt)) return;
  if (
    /^(?:formally verify|verify (?:the |this )?(?:validity|proof|correctness)|prove\b|audit\b|sanity[- ]check\b|check (?:the |this )?(?:proof|calculations?))/i.test(
      prompt,
    )
  )
    return {
      level: "high",
      rationale: "The request calls for explicit verification or proof.",
    } as const;
  if (
    /^(?:summari[sz]e|reformat|document|copy|transcribe|format)\b/i.test(
      prompt,
    ) &&
    !/\b(?:verify|audit|prove|evaluate|assess|analyse|analyze|check|design|recommend|decide)\b/i.test(
      prompt,
    )
  )
    return {
      level: "low",
      rationale:
        "The request is limited to organising or documenting existing material.",
    } as const;
  if (
    /^(?:explain|describe|what\s+(?:is|are|does)|why\b|how\b)/i.test(prompt) &&
    !/\b(?:verify|audit|prove|evaluate|assess|formal)\b/i.test(prompt)
  )
    return {
      level: "medium",
      rationale: "The request asks for an explanation.",
    } as const;
  if (task.action === "synthesis" && prompt === "Integrated explanation")
    return {
      level: "medium",
      rationale: "The task is to explain the selected source material.",
    } as const;
  // A short dependent instruction may explicitly repeat the last task. Do not
  // read quoted passages or assistant responses as directions to the assessor.
  if (/^(?:do the same|same again)[.!]?$/i.test(prompt)) {
    const users = messages.filter((message) => message.role === "user");
    const earlier = users.at(-2)?.content;
    if (earlier && !/^(?:do the same|same again)[.!]?$/i.test(earlier.trim()))
      return classify({ ...task, prompt: earlier }, []);
  }
}

export function assessEffort(
  mode: ReviewMode,
  settings: Pick<Settings, "provider" | "reasoningEffort">,
  model: ModelMetadata | undefined,
  task: ReviewTask,
  messages: Message[],
  unavailable?: string,
): EffortAssessment {
  const advertisedDefault = model?.defaultReasoningEffort;
  if (mode === "off")
    return {
      status: "off",
      rationale: "EffortReview is off.",
      advertisedDefault,
    };
  if (
    settings.provider !== "chatgpt" ||
    (!unavailable && model?.reasoningEfforts?.length === 0)
  )
    return {
      status: "inapplicable",
      rationale: "This provider or model has no effort controls.",
      advertisedDefault,
    };
  const uncertain = (
    rationale: string,
    recommended?: ReasoningEffort,
  ): EffortAssessment => ({
    status: "uncertain",
    rationale,
    advertisedDefault,
    recommended,
  });
  if (unavailable || !model?.reasoningEfforts)
    return uncertain(
      unavailable ??
        "Effort capabilities are unknown. Refresh the model catalogue or select a model.",
    );
  const classified = classify(task, messages);
  if (!classified)
    return uncertain(
      "The local rules could not classify this task. Clarify the request or change the review policy.",
    );
  const selected = settings.reasoningEffort ?? advertisedDefault;
  const advertised = (level: string) =>
    model.reasoningEfforts!.some((entry) => entry.effort === level);
  const recommended = advertised(classified.level)
    ? classified.level
    : undefined;
  const selectedRank =
    selected && Object.hasOwn(ranks, selected)
      ? ranks[selected as ReasoningEffort]
      : undefined;
  if (!selected || !advertised(selected) || selectedRank === undefined)
    return uncertain(
      "The selected effort cannot be compared. Choose a supported level.",
      recommended,
    );
  if (selectedRank < ranks[classified.level]! && !recommended)
    return uncertain(
      "The model does not advertise the level recommended by this policy.",
    );
  return {
    status:
      selectedRank < ranks[classified.level]! ? "insufficient" : "sufficient",
    rationale: classified.rationale,
    recommended,
    advertisedDefault,
  };
}
