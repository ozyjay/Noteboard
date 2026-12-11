import { expect, it, vi } from "vitest";
import { assessTask } from "../electron/effort-assessment";
import { assessEffort } from "../src/core/effort-review/assess";
import {
  assessorIdentity,
  type AssessorSettings,
} from "../src/core/effort-review/task-assessment";
import { defaults, type Settings } from "../src/core/model";
import type { Provider } from "../src/core/providers";

const model = {
  id: "answer",
  name: "Answer model",
  defaultReasoningEffort: "low",
  reasoningEfforts: [
    { effort: "low" },
    { effort: "medium" },
    { effort: "high" },
  ],
};

it.each([
  [
    "Can Lean be used to work on set-theoretic graph traversal, or single-source-shortest paths algortihm proofs?",
    "medium",
  ],
  ["Can I use Lean to prove a shortest-path invariant?", "medium"],
  ["Could you outline a formalisation of graph traversal?", "medium"],
  ["Explain how to verify a proof in Lean", "medium"],
  ["Can you use Lean to prove the shortest-path invariant?", "high"],
  ["Could you produce a machine-checked proof of this invariant?", "high"],
  ["Could you document the findings?", "low"],
])("classifies the requested deliverable in %s", (prompt, level) => {
  expect(
    assessEffort(
      "required",
      { provider: "chatgpt" },
      model,
      { action: "root", prompt },
      [],
    ).recommended,
  ).toBe(level);
});

it("keeps mixed work distinct from a capability problem and uses a human task choice as evidence", () => {
  const task = {
    action: "root" as const,
    prompt: "Can Lean be used here? Please produce the proof.",
  };
  const settings = { provider: "chatgpt" as const };
  expect(assessEffort("required", settings, model, task, []).uncertainty).toBe(
    "task",
  );
  expect(
    assessEffort("required", settings, undefined, task, [], undefined, {
      source: "human",
      taskType: "verify",
    }).uncertainty,
  ).toBe("capability");
  expect(
    assessEffort("required", settings, model, task, [], undefined, {
      source: "human",
      taskType: "verify",
    }),
  ).toMatchObject({ recommended: "high", status: "insufficient" });
});

function setup(assessor: AssessorSettings) {
  const settings: Settings = {
    ...defaults,
    provider: "chatgpt",
    model: "answer",
    chatgptAccountId: "account",
    reasoningEffort: "high",
    webSearch: true,
    customInstructions: "Private response preferences",
    effortAssessor: assessor,
  };
  const request = {
    id: crypto.randomUUID(),
    action: "follow-up" as const,
    prompt: "Clarify this",
    assessorIdentity: assessorIdentity(assessor, settings.chatgptAccountId),
  };
  const generate = vi.fn<Provider["generate"]>();
  const providerFor = vi.fn((): Provider => ({
    id: assessor.provider,
    capabilities: {
      streaming: true,
      modelDiscovery: true,
      authentication: "none",
    },
    models: async () => [],
    generate,
  }));
  return { request, settings, providerFor, generate };
}

it.each([
  {
    provider: "ollama",
    model: "local-assessor",
    endpoint: "http://127.0.0.1:11434",
  },
  { provider: "chatgpt", model: "plan-assessor" },
] satisfies AssessorSettings[])(
  "uses the selected $provider assessor with only the current authored task",
  async (assessor) => {
    const { request, settings, providerFor, generate } = setup(assessor);
    generate.mockResolvedValueOnce({
      model: assessor.model,
      text: '{"taskType":"explain","rationale":"The task asks for an explanation."}',
    });
    await expect(
      assessTask(request, settings, providerFor, new AbortController()),
    ).resolves.toMatchObject({
      provider: assessor.provider,
      model: assessor.model,
      taskType: "explain",
    });
    const sent = generate.mock.calls[0][0];
    expect(sent.settings).toMatchObject({
      model: assessor.model,
      provider: assessor.provider,
      webSearch: false,
    });
    expect(sent.settings.reasoningEffort).toBeUndefined();
    expect(sent.messages).toHaveLength(2);
    expect(sent.messages[0].role).toBe(
      assessor.provider === "chatgpt" ? "developer" : "system",
    );
    expect(sent.messages[0].content).not.toContain(settings.customInstructions);
    expect(JSON.parse(sent.messages[1].content)).toEqual({
      action: request.action,
      prompt: request.prompt,
    });
  },
);

it("rejects stale configuration, malformed output, and cancelled or timed out work", async () => {
  const { request, settings, providerFor, generate } = setup({
    provider: "chatgpt",
    model: "plan-assessor",
  });
  await expect(
    assessTask(
      { ...request, assessorIdentity: "stale" },
      settings,
      providerFor,
      new AbortController(),
    ),
  ).rejects.toThrow("settings changed");
  expect(providerFor).not.toHaveBeenCalled();
  generate.mockResolvedValueOnce({
    model: "plan-assessor",
    text: '{"taskType":"everywhere","rationale":"Invalid"}',
  });
  await expect(
    assessTask(request, settings, providerFor, new AbortController()),
  ).rejects.toThrow("valid task assessment");
  generate.mockImplementation(async (_request, _onDelta, signal) => {
    await new Promise<void>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
    });
    throw new Error("No result expected");
  });
  const controller = new AbortController();
  const cancelled = assessTask(request, settings, providerFor, controller);
  controller.abort();
  await expect(cancelled).rejects.toThrow("Assessment cancelled");
  const timer = new AbortController();
  const clock = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValueOnce(timer.signal);
  try {
    const timedOut = assessTask(
      request,
      settings,
      providerFor,
      new AbortController(),
    );
    timer.abort();
    await expect(timedOut).rejects.toThrow("timed out");
    expect(clock).toHaveBeenCalledWith(30000);
  } finally {
    clock.mockRestore();
  }
});
