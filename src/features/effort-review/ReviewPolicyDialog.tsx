import type { Board } from "../../core/model";
import { modeLabel, ReviewModePicker } from "./EffortReviewControls";
import type { EffortReview } from "./useEffortReview";

export function ReviewPolicyDialog({
  board,
  effort,
  close,
}: {
  board: Board;
  effort: EffortReview;
  close: () => void;
}) {
  const suggestion = board.effortReviewSuggestion;
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="EffortReview policy"
      >
        <h2>EffortReview policy</h2>
        <p className="muted">
          Current policy for this Board: {modeLabel[effort.mode]}.
        </p>
        <ReviewModePicker
          label="Board effort policy"
          inherit
          value={effort.override}
          onChange={effort.setBoardMode}
          disabled={effort.saving}
        />
        {suggestion && !effort.override && (
          <p>
            Imported suggestion: {modeLabel[suggestion]}.{" "}
            <button
              type="button"
              className="secondary"
              disabled={effort.saving}
              onClick={() => effort.setBoardMode(suggestion)}
            >
              Activate suggestion
            </button>
          </p>
        )}
        <p className="muted small">
          Advisory offers recommendations before sending. Review required pauses
          send when an effort decision or assessment is needed.
        </p>
        <div className="modal-actions">
          <button
            className="primary"
            type="button"
            disabled={effort.saving}
            onClick={close}
          >
            Done
          </button>
        </div>
      </section>
    </div>
  );
}
