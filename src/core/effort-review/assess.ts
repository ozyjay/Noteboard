import type { ModelMetadata } from "../model-catalogue";
import type { Message, Settings } from "../model";
import type { EffortAssessment, ReasoningEffort, ReviewMode } from "./records";

import {
  taskTypes,
  type ReviewAction,
  type TaskInterpretation,
} from "./task-assessment";

export const policyVersion = "2";
export const assessorVersion = "deterministic-2";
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
  const feasibility =
    /^(?:can|could|would)\s+(?:(?:i|we)\s+use\b|(?!you\b)[^?\n]+?\s+(?:be used|support|handle)\b)|^is\s+[^?\n]+?\s+suitable\s+for\b|^is it possible to\b/i.test(
      prompt,
    );
  const explanation =
    /^(?:(?:can|could|would) you\s+)?(?:explain|describe|outline)\b|^(?:what\s+(?:is|are|does)|why|how)\b/i.test(
      prompt,
    );
  if (feasibility || explanation) {
    if (
      /[.!?]\s*(?:please\s+|(?:can|could|would) you\s+)?(?:prove|verify|audit|write|implement|produce|check)\b|\band\s+(?:also\s+)?(?:prove|verify|audit|write|implement|produce|check)\b/i.test(
        prompt,
      )
    )
      return;
    return {
      level: "medium",
      rationale: feasibility
        ? "The request asks about feasibility."
        : "The request asks for an explanation or an outline.",
    } as const;
  }
  const action = prompt.replace(/^(?:can|could|would) you\s+/i, "");
  if (
    /^(?:formally verify|verify\b|prove\b|audit\b|sanity[- ]check\b|check (?:the |this )?(?:proof|calculations?)|(?:write|produce|formalise|formalize|develop)\b[^?\n]{0,150}\bproof\b|use\b[^?\n]{0,100}\bto prove\b)/i.test(
      action,
    )
  )
    return {
      level: "high",
      rationale: "The request calls for explicit verification or proof.",
    } as const;
  if (
    /^(?:summari[sz]e|reformat|document|copy|transcribe|format)\b/i.test(
      action,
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

function assessorLabel(
  result: Extract<TaskInterpretation, { source: "model" }>["result"],
) {
  return (
    (result.provider === "ollama" ? "Ollama" : "ChatGPT") +
    " (" +
    result.model +
    ")"
  );
}

function assessTaskType(
  task: ReviewTask,
  messages: Message[],
  interpretation?: TaskInterpretation,
) {
  if (!interpretation) return classify(task, messages);
  if (interpretation.source === "human") {
    const { level, label } = taskTypes[interpretation.taskType];
    return { level, rationale: "You selected “" + label + "”." };
  }
  const { taskType, rationale } = interpretation.result;
  if (taskType === "uncertain") return;
  return {
    level: taskTypes[taskType].level,
    rationale:
      assessorLabel(interpretation.result) + " assessed the task. " + rationale,
  };
}

export type EffortEvaluation = EffortAssessment & {
  uncertainty?: "task" | "capability";
};

export function assessEffort(
  mode: ReviewMode,
  settings: Pick<Settings, "provider" | "reasoningEffort">,
  model: ModelMetadata | undefined,
  task: ReviewTask,
  messages: Message[],
  unavailable?: string,
  interpretation?: TaskInterpretation,
): EffortEvaluation {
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
    uncertainty: EffortEvaluation["uncertainty"] = "capability",
  ): EffortEvaluation => ({
    status: "uncertain",
    uncertainty,
    rationale,
    advertisedDefault,
    recommended,
  });
  if (unavailable || !model?.reasoningEfforts)
    return uncertain(
      unavailable ??
        "Effort capabilities are unknown. Refresh the model catalogue or select a model.",
    );
  const classified = assessTaskType(task, messages, interpretation);
  const selected = settings.reasoningEffort ?? advertisedDefault;
  const advertised = (level: string) =>
    model.reasoningEfforts!.some((entry) => entry.effort === level);
  const recommended =
    classified && advertised(classified.level) ? classified.level : undefined;
  const selectedRank =
    selected && Object.hasOwn(ranks, selected)
      ? ranks[selected as ReasoningEffort]
      : undefined;
  if (!selected || !advertised(selected) || selectedRank === undefined)
    return uncertain(
      "The selected effort cannot be compared. Choose a supported level.",
      recommended,
    );
  if (!classified) {
    const result =
      interpretation?.source === "model" ? interpretation.result : undefined;
    return uncertain(
      result
        ? assessorLabel(result) +
            " could not classify this task. " +
            result.rationale
        : "The local rules could not classify this task.",
      undefined,
      "task",
    );
  }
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
