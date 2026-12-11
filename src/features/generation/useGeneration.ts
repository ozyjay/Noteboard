import { useRef, useState } from "react";
import { bridge } from "../../bridge";
import { assertBudget } from "../../core/context";
import { uid } from "../../core/model";
import { validateRequestFeatures } from "../../core/providers";
import {
  GenerationProgressSchema,
  type GenerationActivity,
} from "../../core/generation-progress";
import {
  recordReview,
  reviewBlocked,
  reviewChoice,
  type EffortReview,
  type ReviewDecision,
  type ReviewInput,
} from "../effort-review/useEffortReview";
import type { EffortReviewRecord } from "../../core/effort-review/records";

export interface GenerationPreview {
  activity: GenerationActivity | "sending";
  text: string;
  startedAt: number;
  stopping: boolean;
}

export type Generate = (
  input: ReviewInput,
  purpose: "explore" | "synthesis",
  decision?: ReviewDecision,
) => Promise<
  Awaited<ReturnType<typeof bridge.generate>> & {
    effortReview: EffortReviewRecord;
  }
>;

export function useGeneration(
  effort: EffortReview,
  setError: (error: string) => void,
) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<GenerationPreview>();
  const generation = useRef<string | undefined>(undefined),
    cancelled = useRef(false);
  const generate: Generate = async (input, purpose, decision) => {
    if (generation.current) throw new Error("A request is already running.");
    if (effort.saving)
      throw new Error("Wait for the effort policy to finish saving.");
    const preview = effort.inspect(input);
    const choice = reviewChoice(preview, decision);
    if (reviewBlocked(preview, choice))
      throw new Error("Resolve EffortReview before sending this request.");
    const { messages, settings } = input;
    const requestSettings = {
      ...settings,
      reasoningEffort:
        settings.provider === "chatgpt"
          ? choice === "apply"
            ? preview.assessment.recommended
            : settings.reasoningEffort
          : undefined,
      webSearch: settings.provider === "chatgpt" && settings.webSearch === true,
    };
    validateRequestFeatures({
      id: "preflight",
      messages,
      settings: requestSettings,
      purpose,
    });
    assertBudget(messages, requestSettings.contextLimit);
    const effortReview = recordReview(
      input,
      preview,
      choice ?? (preview.mode === "off" ? "off" : "proceeded"),
      requestSettings.reasoningEffort,
    );
    const id = uid();
    generation.current = id;
    cancelled.current = false;
    setBusy(true);
    setProgress({
      activity: "sending",
      text: "",
      startedAt: Date.now(),
      stopping: false,
    });
    setError("");
    const unsubscribeDelta = bridge.onDelta((event) => {
      if (
        event.id !== generation.current ||
        cancelled.current ||
        typeof event.text !== "string"
      )
        return;
      setProgress(
        (current) =>
          current && {
            ...current,
            activity: "writing",
            text: current.text + event.text,
          },
      );
    });
    const unsubscribeProgress = bridge.onProgress?.((event) => {
      const parsed = GenerationProgressSchema.safeParse(event);
      if (
        !parsed.success ||
        parsed.data.id !== generation.current ||
        cancelled.current
      )
        return;
      setProgress(
        (current) => current && { ...current, activity: parsed.data.activity },
      );
    });
    try {
      const result = await bridge.generate({
        id,
        messages,
        settings: requestSettings,
        purpose,
      });
      if (cancelled.current)
        throw new Error(
          "Generation cancelled. No Note or document was created.",
        );
      return {
        ...result,
        reasoningEffort: requestSettings.reasoningEffort,
        effortReview,
      };
    } finally {
      unsubscribeDelta();
      unsubscribeProgress?.();
      generation.current = undefined;
      setBusy(false);
      setProgress(undefined);
    }
  };

  function cancelGeneration() {
    cancelled.current = true;
    setProgress((current) => current && { ...current, stopping: true });
    if (generation.current) void bridge.cancel(generation.current);
  }
  return { busy, progress, generate, cancelGeneration };
}
