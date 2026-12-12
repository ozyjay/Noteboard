import { useEffect, useSyncExternalStore } from "react";
import { bridge } from "./bridge";
import { type Settings } from "./core/model";
import { type ModelChoice } from "./core/providers";

type Catalogue = {
  choices: ModelChoice[];
  loading: boolean;
  error?: string;
  revision: number;
};
const catalogues = new Map<string, Catalogue>();
const listeners = new Set<() => void>();
const empty: Catalogue = { choices: [], loading: false, revision: 0 };
let revision = 0;
const notify = () => listeners.forEach((listener) => listener());

export function invalidateChatGPTModels(accountId: string) {
  catalogues.delete(accountId);
  notify();
}

export function retryEmptyChatGPTModels(accountId: string) {
  const catalogue = catalogues.get(accountId);
  if (catalogue && !catalogue.loading && !catalogue.choices.length)
    invalidateChatGPTModels(accountId);
}

async function load(
  settings: Settings,
  { refresh = false, retryEmpty = false } = {},
) {
  const id = settings.chatgptAccountId;
  if (!id || settings.provider !== "chatgpt") return;
  const previous = catalogues.get(id);
  if (
    previous?.loading ||
    (previous && !refresh && (!retryEmpty || previous.choices.length))
  )
    return;
  const pending: Catalogue = {
    choices: previous?.choices || [],
    loading: true,
    revision: ++revision,
  };
  catalogues.set(id, pending);
  notify();
  try {
    const choices = await bridge.models(settings, refresh);
    if (catalogues.get(id) === pending)
      catalogues.set(id, { choices, loading: false, revision: ++revision });
  } catch (error) {
    if (catalogues.get(id) === pending)
      catalogues.set(id, {
        choices: pending.choices,
        loading: false,
        revision: ++revision,
        error: error instanceof Error ? error.message : String(error),
      });
  }
  notify();
}

// Shared UI cache; the desktop bridge also persists catalogues per account.
export function useChatGPTModels(settings: Settings, enabled: boolean) {
  const id =
    settings.provider === "chatgpt" ? settings.chatgptAccountId : undefined;
  const catalogue = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => (id && catalogues.get(id)) || empty,
  );
  useEffect(() => {
    // An earlier lookup may have found a locked vault with no saved catalogue.
    if (enabled && id) void load(settings, { retryEmpty: true });
  }, [enabled, id]);
  useEffect(() => {
    if (enabled && id && catalogue === empty) void load(settings);
  }, [enabled, id, catalogue]);
  return { ...catalogue, refresh: () => load(settings, { refresh: true }) };
}
