import { useState } from "react";
import type { EffortReviewRecord } from "../../core/effort-review/records";
import { versionPath } from "../../core/context";
import {
  uid,
  versionPrompt,
  type Board,
  type Message,
  type Note,
  type ResponseVersion,
  type Settings,
} from "../../core/model";
import { useChatGPTModels } from "../../model-discovery";
import {
  ThinkingEffort,
  thinkingEffortLabel,
} from "../../components/ThinkingEffort";
import { modeLabel } from "./EffortReviewControls";
import { recordReview, type EffortReview } from "./useEffortReview";

export function EffortHistory({ review }: { review: EffortReviewRecord }) {
  return (
    <details className="effort-history">
      <summary>
        {review.provider === "chatgpt" && review.decision !== "retrospective"
          ? `Requested effort · ${thinkingEffortLabel(review.requested)}`
          : `Effort record · ${modeLabel[review.mode]}`}
      </summary>
      <dl>
        <dt>Provider and selected model</dt>
        <dd>
          {review.provider} · {review.selectedModel || "Provider default"}
        </dd>
        <dt>Selected effort</dt>
        <dd>{thinkingEffortLabel(review.selected ?? undefined)}</dd>
        <dt>Advertised default</dt>
        <dd>
          {review.advertisedDefault
            ? thinkingEffortLabel(review.advertisedDefault)
            : "Unknown"}
        </dd>
        <dt>Recommendation</dt>
        <dd>
          {review.recommended
            ? thinkingEffortLabel(review.recommended)
            : "None recorded"}
        </dd>
        <dt>Decision</dt>
        <dd>
          {
            {
              off: "Review off",
              proceeded: "Proceeded with selection",
              keep: "Kept selection",
              apply: "Applied recommendation",
              retrospective: "Retrospective assessment",
            }[review.decision]
          }
        </dd>
        <dt>Rationale</dt>
        <dd>{review.rationale}</dd>
        <dt>Policy and method</dt>
        <dd>
          {modeLabel[review.mode]} · Policy v{review.policyVersion} ·{" "}
          {review.assessorVersion}
        </dd>
        <dt>Assessed</dt>
        <dd>{new Date(review.assessedAt).toLocaleString("en-AU")}</dd>
      </dl>
    </details>
  );
}

export function RetrospectiveEffort({
  board,
  note,
  version,
  settings,
  effort,
  busy,
  changeBoard,
}: {
  board: Board;
  note: Note;
  version: ResponseVersion;
  settings: Settings;
  effort: EffortReview;
  busy: boolean;
  changeBoard: (update: (board: Board) => Board) => void;
}) {
  const [open, setOpen] = useState(false);
  const [modelOverride, setModel] = useState<string>();
  const [level, setLevel] = useState<Settings["reasoningEffort"]>(
    settings.reasoningEffort,
  );
  const catalogue = useChatGPTModels(settings, open);
  const model = modelOverride ?? settings.model;
  const choices = catalogue.choices;
  const previous =
    board.retrospectiveReviews?.filter(
      (item) => item.noteId === note.id && item.versionId === version.id,
    ) ?? [];
  function assess() {
    const path = versionPath(board, note.id, version.id);
    const visible: Message[] = path
      .slice(0, -1)
      .flatMap(({ note, version }) => [
        { role: "user", content: versionPrompt(note, version) },
        { role: "assistant", content: version.text },
      ]);
    const written = versionPrompt(note, version);
    visible.push({ role: "user", content: written });
    const messages = version.origin === "generated" ? version.context : visible;
    const final = messages.findLast(
      (message) => message.role === "user",
    )?.content;
    const prompt = final && !final.endsWith(written) ? final : written;
    const input = {
      messages,
      settings: { ...settings, model, reasoningEffort: level },
      task: {
        action: "revision" as const,
        prompt,
        sources: path.map(
          ({ note, version }) => [note.id, version.id] as const,
        ),
      },
    };
    const basis =
      version.origin === "generated"
        ? ("recorded-request" as const)
        : ("visible-conversation" as const);
    const entry = {
      id: uid(),
      noteId: note.id,
      versionId: version.id,
      basis,
      review: recordReview(
        input,
        effort.inspect(input, "advisory"),
        "retrospective",
      ),
    };
    changeBoard((current) => ({
      ...current,
      retrospectiveReviews: [...(current.retrospectiveReviews ?? []), entry],
    }));
  }
  return (
    <details
      className="retrospective-effort"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        Retrospective effort review
        {previous.length ? ` · ${previous.length}` : ""}
      </summary>
      {open && (
        <>
          <p className="muted small">
            {version.origin === "generated"
              ? "Assess the recorded request using today’s catalogue and policy."
              : "Assess the visible conversation. The original request and effort are unknown."}
          </p>
          {settings.provider === "chatgpt" && (
            <>
              <label>
                Assessment model
                <select
                  value={model}
                  disabled={busy || catalogue.loading}
                  onChange={(event) => {
                    setModel(event.target.value);
                    setLevel(undefined);
                  }}
                >
                  {!choices.some(
                    (choice) =>
                      (typeof choice === "string" ? choice : choice.id) ===
                      model,
                  ) && (
                    <option value={model}>{model || "Provider default"}</option>
                  )}
                  {choices.map((choice) =>
                    typeof choice === "string" ? (
                      <option key={choice} value={choice}>
                        {choice}
                      </option>
                    ) : (
                      <option key={choice.id} value={choice.id}>
                        {choice.name}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <ThinkingEffort
                choices={choices}
                model={model}
                value={level}
                onChange={setLevel}
                disabled={busy || catalogue.loading}
                ariaLabel="Assessment thinking effort"
              />
              {catalogue.error && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void catalogue.refresh()}
                >
                  Refresh models
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="secondary"
            disabled={busy || catalogue.loading}
            onClick={assess}
          >
            Assess and save
          </button>
          {previous.map((entry) => (
            <div key={entry.id}>
              <small>
                {entry.basis === "recorded-request"
                  ? "Recorded request"
                  : "Visible conversation"}
              </small>
              <EffortHistory review={entry.review} />
            </div>
          ))}
        </>
      )}
    </details>
  );
}
