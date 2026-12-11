import { useEffect, useRef, useState } from "react";
import { thinkingEffortLabel } from "../../components/ThinkingEffort";
import {
  TaskTypeSchema,
  taskTypes,
} from "../../core/effort-review/task-assessment";
import {
  ReviewModeSchema,
  type ReviewMode,
} from "../../core/effort-review/records";
import {
  reviewBlocked,
  type EffortReview,
  type useReviewDecision,
} from "./useEffortReview";

export const modeLabel: Record<ReviewMode, string> = {
  off: "Off",
  advisory: "Advisory",
  required: "Review required",
};

export function ReviewModeHelp() {
  return (
    <p className="muted">
      Advisory gives a recommendation without requiring a decision. Review
      required pauses sending when effort is too low or the review is
      inconclusive.
    </p>
  );
}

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
  busy = false,
}: {
  review: ReturnType<typeof useReviewDecision>;
  effort: EffortReview;
  busy?: boolean;
}) {
  const [choosingTask, setChoosingTask] = useState(false);
  const taskPicker = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (choosingTask) taskPicker.current?.focus();
  }, [choosingTask]);
  const { preview, choice, choose, assessorName } = review;
  if (!preview || preview.mode === "off") return null;
  const { assessment } = preview;
  const recommendation = assessment.recommended;
  const needsReview =
    !review.assessOnSend && !review.assessing && reviewBlocked(preview, choice);
  const showTaskType =
    review.taskType ||
    (review.offerTaskType && !recommendation) ||
    (choosingTask && recommendation);
  const recommendationLabel = thinkingEffortLabel(recommendation);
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
        {recommendation &&
          choice !== "apply" &&
          ` Recommended effort: ${recommendationLabel}.`}
        {review.assessOnSend &&
          ` Assess with ${assessorName} first, or choose the task type yourself.`}
        {review.assessing && ` Assessing with ${assessorName}…`}
        {review.assessmentError && ` ${review.assessmentError}`}
        {review.retryAssessment &&
          preview.mode === "advisory" &&
          " You can send using the current effort."}
        {needsReview &&
          (assessment.status === "insufficient"
            ? " Choose an effort before sending."
            : review.offerTaskType
              ? " Choose a task type to continue."
              : " Resolve the issue above to continue.")}
        {choice === "apply" &&
          ` The request will use ${recommendationLabel} (recommended).`}
        {choice === "keep" &&
          ` The request will use ${thinkingEffortLabel(review.selectedEffort)}.`}
      </p>
      {showTaskType ? (
        <label className="effort-task-type">
          Task type
          <select
            ref={taskPicker}
            value={review.taskType ?? ""}
            disabled={busy}
            onChange={(event) => {
              const value = event.target.value;
              review.chooseTask(
                value ? TaskTypeSchema.parse(value) : undefined,
              );
              if (!value) setChoosingTask(false);
            }}
          >
            <option value="">Use automatic assessment</option>
            {TaskTypeSchema.options.map((type) => (
              <option key={type} value={type}>
                {taskTypes[type].label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        recommendation && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => setChoosingTask(true)}
          >
            Change task type
          </button>
        )
      )}
      {review.assessing && (
        <button
          type="button"
          className="secondary"
          onClick={review.cancelAssessment}
        >
          Cancel assessment
        </button>
      )}
      {review.retryAssessment && !review.assessing && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={review.retryAssessment}
        >
          Retry assessment
        </button>
      )}
      {recommendation &&
        (preview.mode === "advisory" || assessment.status !== "uncertain") && (
          <div className="effort-actions">
            <button
              type="button"
              className="secondary"
              aria-pressed={choice === "keep"}
              disabled={busy}
              onClick={() => choose("keep")}
            >
              {review.selectedEffort
                ? `Keep ${thinkingEffortLabel(review.selectedEffort)}`
                : "Keep model default"}
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={choice === "apply"}
              disabled={busy}
              onClick={() => choose("apply")}
            >
              Use {recommendationLabel}
            </button>
            {choice && (
              <button
                type="button"
                disabled={busy}
                onClick={review.resetDecision}
              >
                Clear decision
              </button>
            )}
          </div>
        )}
      {needsReview && (
        <details className="effort-board-policy">
          <summary>Change Board policy</summary>
          <ReviewModePicker
            label="Board effort policy"
            inherit
            value={effort.override}
            onChange={effort.setBoardMode}
            disabled={busy || effort.saving}
          />
          <p className="muted small">
            Applies to this request and future requests on this Board.
          </p>
        </details>
      )}
    </section>
  );
}
