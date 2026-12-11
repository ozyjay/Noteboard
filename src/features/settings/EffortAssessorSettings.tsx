import { useState } from "react";
import { bridge } from "../../bridge";
import type { AssessorSettings } from "../../core/effort-review/task-assessment";
import type { Settings } from "../../core/model";
import type { ModelChoice } from "../../core/providers";
import { useChatGPTModels } from "../../model-discovery";
import { errorText } from "../workspace/browser-actions";

export function EffortAssessorSettings({
  settings,
  disabled,
  onChange,
}: {
  settings: Settings;
  disabled: boolean;
  onChange: (assessor: AssessorSettings | undefined) => void;
}) {
  const assessor = settings.effortAssessor;
  const catalogue = useChatGPTModels(
    { ...settings, provider: "chatgpt" },
    assessor?.provider === "chatgpt",
  );
  const [localModels, setLocalModels] = useState<ModelChoice[]>([]);
  const [localError, setLocalError] = useState("");
  const [loading, setLoading] = useState(false);
  const [endpointQueried, setEndpointQueried] = useState("");
  const options =
    assessor?.provider === "chatgpt"
      ? catalogue.choices
      : assessor?.endpoint === endpointQueried
        ? localModels
        : [];
  const modelOptions = options.map((entry) =>
    typeof entry === "string" ? { id: entry, name: entry } : entry,
  );
  const busy = assessor?.provider === "chatgpt" ? catalogue.loading : loading;

  async function discover() {
    if (assessor?.provider !== "ollama") return;
    setLoading(true);
    setLocalError("");
    setLocalModels([]);
    setEndpointQueried("");
    try {
      const result = await bridge.models({
        ...settings,
        provider: "ollama",
        endpoint: assessor.endpoint,
        model: assessor.model,
      });
      setEndpointQueried(assessor.endpoint);
      setLocalModels(result);
    } catch (error) {
      setLocalError(errorText(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-label="Model-assisted effort assessment">
      <label>
        Effort assessor
        <select
          value={assessor?.provider ?? "off"}
          disabled={disabled || busy}
          onChange={(event) => {
            setLocalError("");
            const provider = event.target.value;
            if (provider === "ollama")
              onChange({
                provider,
                model: "",
                endpoint: "http://127.0.0.1:11434",
              });
            else if (provider === "chatgpt") onChange({ provider, model: "" });
            else onChange(undefined);
          }}
        >
          <option value="off">Off</option>
          <option value="ollama">Ollama</option>
          <option value="chatgpt">ChatGPT</option>
        </select>
      </label>
      {assessor && (
        <>
          <p className="muted small">
            {assessor.provider === "chatgpt"
              ? "When the rules are unsure, Assess with ChatGPT shares your current prompt and request type in a separate call. The assessor uses its model’s default thinking effort and may use your plan allowance."
              : "When the rules are unsure, Assess with Ollama sends your current prompt and request type to the selected local model."}
          </p>
          {assessor.provider === "ollama" && (
            <label>
              Ollama assessor address
              <input
                required
                value={assessor.endpoint}
                disabled={disabled || loading}
                onChange={(event) =>
                  onChange({ ...assessor, endpoint: event.target.value })
                }
              />
            </label>
          )}
          {assessor.provider === "ollama" ? (
            <label>
              Assessor model
              <input
                list="local-effort-assessor-models"
                required
                maxLength={100}
                value={assessor.model}
                disabled={disabled || loading}
                onChange={(event) =>
                  onChange({ ...assessor, model: event.target.value })
                }
              />
              <datalist id="local-effort-assessor-models">
                {modelOptions.map(({ id }) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
            </label>
          ) : (
            <label>
              Assessor model
              <select
                required
                value={assessor.model}
                disabled={disabled || busy}
                onChange={(event) =>
                  onChange({ ...assessor, model: event.target.value })
                }
              >
                <option value="">Select a ChatGPT model</option>
                {assessor.model &&
                  !modelOptions.some(({ id }) => id === assessor.model) && (
                    <option value={assessor.model}>{assessor.model}</option>
                  )}
                {modelOptions.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="secondary"
            disabled={disabled || busy}
            onClick={() =>
              void (assessor.provider === "ollama"
                ? discover()
                : catalogue.refresh())
            }
          >
            {assessor.provider === "ollama"
              ? "Discover assessor models"
              : "Refresh assessor models"}
          </button>
          {(assessor.provider === "ollama" ? localError : catalogue.error) && (
            <p role="alert" className="form-error">
              {assessor.provider === "ollama" ? localError : catalogue.error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
