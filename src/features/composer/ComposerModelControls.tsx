import type { Dispatch, SetStateAction } from "react";
import { ThinkingEffort } from "../../components/ThinkingEffort";
import type { Settings } from "../../core/model";
import type { ModelChoice } from "../../core/providers";
import type { ComposerDraft } from "./types";

export function ComposerModelControls({
  settings,
  composer,
  setComposer,
  busy,
  composerDiscovering,
  composerModelOptions,
  discoverComposerModels,
  composerModels,
  recommendedOverride,
}: {
  settings: Settings;
  composer: ComposerDraft;
  setComposer: Dispatch<SetStateAction<ComposerDraft | null>>;
  busy: boolean;
  composerDiscovering: boolean;
  composerModelOptions: Map<string, string>;
  discoverComposerModels: () => Promise<void>;
  composerModels: ModelChoice[];
  recommendedOverride?: Settings["reasoningEffort"];
}) {
  if (settings.provider === "demo") return null;
  return (
    <>
      <div className="revision-model">
        <label>
          Model
          <select
            aria-label="Note model"
            value={composer.model}
            disabled={busy || composerDiscovering}
            onChange={(event) =>
              setComposer(
                (current) =>
                  current && {
                    ...current,
                    model: event.target.value,
                    reasoningEffort: undefined,
                  },
              )
            }
          >
            {[...composerModelOptions].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="secondary"
          disabled={busy || composerDiscovering}
          onClick={() => void discoverComposerModels()}
        >
          {composerDiscovering
            ? "Discovering…"
            : settings.provider === "chatgpt"
              ? "Refresh models"
              : "Discover models"}
        </button>
      </div>
      {settings.provider === "chatgpt" && (
        <ThinkingEffort
          ariaLabel="Note thinking effort"
          choices={composerModels}
          model={composer.model}
          value={composer.reasoningEffort}
          recommendedOverride={recommendedOverride}
          disabled={busy || composerDiscovering}
          onChange={(reasoningEffort) =>
            setComposer(
              (current) =>
                current && {
                  ...current,
                  reasoningEffort,
                },
            )
          }
        />
      )}
      <p className="muted">
        Applies to this Note only. Saved provider settings stay the same.
        {settings.provider === "chatgpt" &&
          " Higher thinking effort can take longer and use more of your plan. Supported levels vary by model."}
      </p>
    </>
  );
}
