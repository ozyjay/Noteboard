import { ArrowUpRight, GitBranch, LoaderCircle, Square, X } from "lucide-react";
import {
  useId,
  type Dispatch,
  type FormEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import { bridge } from "../../bridge";
import { ResearchInputs } from "../../components/ResearchInputs";
import { ComposerModelControls } from "./ComposerModelControls";
import { ResponseProfilePicker } from "../../components/ResponseProfilePicker";
import { profileInstructions } from "../../core/response-profiles";
import { MAX_CUSTOM_INSTRUCTIONS } from "../../core/instructions";
import {
  ancestry,
  buildContext,
  estimateTokens,
  sourceReference,
  versionFiles,
  versionPath,
  type ConversationSource,
} from "../../core/context";
import {
  highlightLabel,
  versionPrompt,
  type Board,
  type Settings,
} from "../../core/model";
import { type ModelChoice } from "../../core/providers";
import { errorText } from "../workspace/browser-actions";
import { type ComposerDraft } from "./types";
import { GenerationView } from "../generation/GenerationView";
import { type GenerationPreview } from "../generation/useGeneration";
import { EffortReviewControls } from "../effort-review/EffortReviewControls";
import type {
  EffortReview,
  useReviewDecision,
} from "../effort-review/useEffortReview";

interface Props {
  composer: ComposerDraft;
  busy: boolean;
  setComposer: Dispatch<SetStateAction<ComposerDraft | null>>;
  submitPrompt: (event: FormEvent) => Promise<void>;
  prompt: string;
  setPrompt: Dispatch<SetStateAction<string>>;
  settings: Settings;
  composerDiscovering: boolean;
  composerModelOptions: Map<string, string>;
  discoverComposerModels: () => Promise<void>;
  composerModels: ModelChoice[];
  board: Board | undefined;
  setError: Dispatch<SetStateAction<string>>;
  setComposerReading: Dispatch<SetStateAction<boolean>>;
  error: string;
  onCancel: () => void;
  composerReading: boolean;
  progress?: GenerationPreview;
  inline?: boolean;
  source?: ConversationSource;
  review: ReturnType<typeof useReviewDecision>;
  effort: EffortReview;
}
export function NoteComposer({
  composer,
  busy,
  setComposer,
  submitPrompt,
  prompt,
  setPrompt,
  settings,
  composerDiscovering,
  composerModelOptions,
  discoverComposerModels,
  composerModels,
  board,
  setError,
  setComposerReading,
  error,
  onCancel,
  composerReading,
  progress,
  inline = false,
  source,
  review,
  effort,
}: Props) {
  const hintId = useId();
  const ref = source && sourceReference(source);
  const path =
    board && ref ? versionPath(board, ref.noteId, ref.versionId) : [];
  const target = path.at(-1);
  if (busy && progress)
    return (
      <GenerationView
        question={prompt.trim()}
        progress={progress}
        synthetic={settings.provider === "demo"}
        onCancel={onCancel}
        inline={inline}
      />
    );
  return (
    <ComposerFrame
      inline={inline}
      title={composer.highlight ? "Explore a passage" : "Start an inquiry"}
    >
      {!inline && (
        <>
          <div className="panel-head">
            <span>
              <GitBranch size={16} />
              {composer.highlight ? "FOLLOW A NEW THREAD" : "START AN INQUIRY"}
            </span>
            <button
              aria-label="Close composer"
              disabled={busy}
              onClick={() => {
                setComposer(null);
              }}
            >
              <X size={18} />
            </button>
          </div>
          <h2>
            {composer.highlight
              ? "What would you like to explore?"
              : "Begin with a question."}
          </h2>
          {composer.highlight && (
            <blockquote>{highlightLabel(composer.highlight)}</blockquote>
          )}
        </>
      )}
      <form onSubmit={submitPrompt}>
        {inline && target && (
          <p
            className="conversation-reply-target"
            title={versionPrompt(target.note, target.version)}
          >
            Replying to{" "}
            <strong>
              {target.note.title ?? versionPrompt(target.note, target.version)}
            </strong>
            {" · v"}
            {target.note.versions.indexOf(target.version) + 1}
          </p>
        )}
        <label className="request-prompt">
          Your question
          <textarea
            autoFocus={!inline}
            required
            maxLength={30000}
            value={prompt}
            disabled={busy}
            onChange={(e) => setPrompt(e.target.value)}
            aria-describedby={hintId}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.nativeEvent.keyCode !== 229
              ) {
                e.preventDefault();
                if (!e.repeat && !busy && !review.blocked && prompt.trim())
                  e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="What are you curious about?"
          />
        </label>
        <p id={hintId} className="muted keyboard-hint">
          Enter to send · Shift+Enter for a new line
        </p>
        <RequestOptions
          inline={inline}
          label={
            settings.provider === "demo"
              ? "Synthetic demo"
              : [
                  composer.model || "Provider default",
                  composer.reasoningEffort || "Model default",
                ].join(" · ")
          }
        >
          <ResponseProfilePicker
            value={composer.responseProfile}
            disabled={busy}
            onChange={(responseProfile) =>
              setComposer(
                (current) => current && { ...current, responseProfile },
              )
            }
          />
          <p className="muted small">
            For this Note only. Change the Board response profile above the
            canvas to set its default.
            {settings.provider === "demo" &&
              " Demo responses are scripted and do not follow profiles."}
          </p>
          <details>
            <summary>Customise instructions for this Note</summary>
            <label>
              Request instructions
              <textarea
                rows={6}
                maxLength={MAX_CUSTOM_INSTRUCTIONS}
                disabled={busy}
                value={profileInstructions(
                  composer.responseProfile,
                  composer.customInstructions,
                )}
                onChange={(event) =>
                  setComposer(
                    (current) =>
                      current && {
                        ...current,
                        responseProfile: "custom",
                        customInstructions: event.target.value,
                      },
                  )
                }
              />
            </label>
            <p className="muted small">
              Editing switches this request to Custom. Saved instructions and
              earlier responses stay unchanged.
            </p>
          </details>
          <ComposerModelControls
            {...{
              settings,
              composer,
              setComposer,
              busy,
              composerDiscovering,
              composerModelOptions,
              discoverComposerModels,
              composerModels,
            }}
          />
          {ref &&
            board &&
            ancestry(board, ref.noteId).length >= settings.depthReminder && (
              <p className="reminder">
                This branch will reach {ancestry(board, ref.noteId).length}{" "}
                steps. Consider consolidating when you are ready; you can
                continue exploring.
              </p>
            )}
          <div className="composer-meta">
            <span>
              {settings.provider === "demo" ? "Synthetic demo" : composer.model}{" "}
              {settings.provider === "chatgpt" && composer.reasoningEffort
                ? `· ${composer.reasoningEffort} thinking `
                : ""}
              · ~
              {board
                ? estimateTokens(
                    buildContext(
                      board,
                      prompt,
                      source,
                      profileInstructions(
                        composer.responseProfile,
                        composer.customInstructions,
                      ),
                      composer.files,
                    ),
                  ).toLocaleString()
                : 0}{" "}
              context tokens
            </span>
            {settings.provider === "chatgpt" ? (
              <span>
                Using ChatGPT plan ·{" "}
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    void bridge
                      .chatgptUsage()
                      .catch((e) => setError(errorText(e)))
                  }
                >
                  Manage usage
                </button>
              </span>
            ) : (
              <span>History stays complete</span>
            )}
          </div>
          {settings.provider === "chatgpt" && (
            <ResearchInputs
              files={composer.files}
              existing={path.flatMap(({ version }) => versionFiles(version))}
              onChange={(files) =>
                setComposer((current) => current && { ...current, files })
              }
              webSearch={composer.webSearch}
              onSearchChange={(webSearch) =>
                setComposer((current) => current && { ...current, webSearch })
              }
              disabled={busy || composerDiscovering}
              onLoading={setComposerReading}
            />
          )}
          {settings.provider !== "chatgpt" && composer.files.length > 0 && (
            <p className="muted small">
              Attachments require ChatGPT:{" "}
              {composer.files.map(({ name }) => name).join(", ")}.{" "}
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() =>
                  setComposer((current) => current && { ...current, files: [] })
                }
              >
                Remove attachments
              </button>
            </p>
          )}
        </RequestOptions>
        <EffortReviewControls effort={effort} review={review} />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {busy && (
          <div className="generation-progress" role="status">
            <LoaderCircle className="spin" size={18} aria-hidden="true" />
            Generating your response…
          </div>
        )}
        <div className="modal-actions">
          {busy ? (
            <button
              type="button"
              className="secondary"
              data-modal-focus
              onClick={onCancel}
            >
              <Square size={13} /> Cancel generation
            </button>
          ) : (
            !inline && (
              <button
                type="button"
                className="secondary"
                onClick={() => setComposer(null)}
              >
                Cancel
              </button>
            )
          )}
          <button
            className="primary"
            disabled={
              busy ||
              composerDiscovering ||
              composerReading ||
              !prompt.trim() ||
              review.blocked
            }
          >
            {busy ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <ArrowUpRight size={16} />
            )}{" "}
            {busy
              ? "Exploring…"
              : review.assessOnSend
                ? "Assess task"
                : inline
                  ? "Send"
                  : composer.highlight
                    ? "Create branch"
                    : "Ask & explore"}
          </button>
        </div>
      </form>
    </ComposerFrame>
  );
}

function RequestOptions({
  inline,
  label,
  children,
}: {
  inline: boolean;
  label: string;
  children: ReactNode;
}) {
  return inline ? (
    <details className="conversation-request-options">
      <summary>Request options · {label}</summary>
      {children}
    </details>
  ) : (
    children
  );
}

function ComposerFrame({
  inline,
  title,
  children,
}: {
  inline: boolean;
  title: string;
  children: ReactNode;
}) {
  return inline ? (
    <section
      className="conversation-composer"
      aria-label="Conversation composer"
    >
      {children}
    </section>
  ) : (
    <div className="modal-backdrop">
      <section
        className="modal composer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        {children}
      </section>
    </div>
  );
}
