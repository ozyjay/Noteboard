import {
  ReviewModeSchema,
  type ReviewMode,
} from "../../core/effort-review/records";
import type { EffortReview, useReviewDecision } from "./useEffortReview";

export const modeLabel: Record<ReviewMode, string> = {
  off: "Off",
  advisory: "Advisory",
  required: "Review required",
};

export function ReviewModePicker({
  label,
  value,
  onChange,
  inherit = false,
  disabled = false,
}: {
  label: string;
  value?: ReviewMode;
  onChange: (value: ReviewMode | undefined) => void;
  inherit?: boolean;
  disabled?: boolean;
}) {
  return (
    <label>
      {label}
      <select
        value={value ?? ""}
        disabled={disabled}
        onChange={(event) =>
          onChange(
            event.target.value
              ? ReviewModeSchema.parse(event.target.value)
              : undefined,
          )
        }
      >
        {inherit && <option value="">Use workspace default</option>}
        {ReviewModeSchema.options.map((mode) => (
          <option key={mode} value={mode}>
            {modeLabel[mode]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function EffortReviewControls({
  review,
  effort,
}: {
  review: ReturnType<typeof useReviewDecision>;
  effort: EffortReview;
}) {
  const { preview, choice, choose, reset, blocked } = review;
  if (!preview || preview.mode === "off") return null;
  const { assessment } = preview;
  const recommendation = assessment.recommended;
  const awaitingChoice = assessment.status === "insufficient" && !choice;
  return (
    <section className="effort-review" aria-label="EffortReview">
      <strong>
        EffortReview ·{" "}
        {assessment.status === "inapplicable"
          ? "Review inapplicable"
          : modeLabel[preview.mode]}
      </strong>
      <p role="status">
        {assessment.rationale}
        {recommendation && ` Recommended effort: ${recommendation}.`}
        {blocked &&
          (awaitingChoice
            ? " Choose how to proceed before sending."
            : " Send is paused until this request can be assessed.")}
        {choice === "apply" && ` The request will use ${recommendation}.`}
        {choice === "keep" && " The request will use the current selection."}
      </p>
      {recommendation &&
        (preview.mode === "advisory" || assessment.status !== "uncertain") && (
          <div className="effort-actions">
            <button
              type="button"
              className="secondary"
              aria-pressed={choice === "keep"}
              onClick={() => choose("keep")}
            >
              Keep current
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={choice === "apply"}
              onClick={() => choose("apply")}
            >
              Apply recommendation
            </button>
            {(choice || awaitingChoice) && (
              <button type="button" onClick={reset}>
                Cancel review decision
              </button>
            )}
          </div>
        )}
      {blocked && (
        <ReviewModePicker
          label="Board effort policy"
          inherit
          value={effort.override}
          onChange={effort.setBoardMode}
          disabled={effort.saving}
        />
      )}
    </section>
  );
}
