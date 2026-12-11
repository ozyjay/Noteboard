import { expect, test, type Page } from "@playwright/test";
import { exampleBoard } from "../../src/core/example";
import type {
  AssessmentRequest,
  AssessorSettings,
  ModelAssessment,
} from "../../src/core/effort-review/task-assessment";
import { defaults, type Settings } from "../../src/core/model";
import type { GenerationRequest } from "../../src/core/providers";

async function openConversation(
  page: Page,
  assessor: AssessorSettings,
  mode: "advisory" | "required",
) {
  const settings: Settings = {
    ...defaults,
    provider: "chatgpt",
    chatgptAccountId: "account",
    model: "answer",
    effortReviewMode: mode,
    effortAssessor: assessor,
  };
  await page.addInitScript(
    ({ board, settings }) => {
      let complete: (result: ModelAssessment) => void;
      let fail: (reason: Error) => void;
      const append = (key: string, event: unknown) => {
        const values = JSON.parse(localStorage.getItem(key) ?? "[]");
        localStorage.setItem(key, JSON.stringify([...values, event]));
      };
      window.addEventListener("assessment-completed", () =>
        complete({
          provider: settings.effortAssessor!.provider,
          model: "classifier",
          taskType: "explain",
          rationale: "The intended deliverable is an explanation.",
        }),
      );
      window.addEventListener("assessment-failed", () =>
        fail(new Error("Assessment timed out")),
      );
      window.inquiry = {
        listBoards: async () => [board],
        saveBoard: async () => {},
        deleteBoard: async () => {},
        getSettings: async () => settings,
        saveSettings: async () => {},
        chatgptAccounts: async () => [
          {
            id: "account",
            label: "Example account",
            connected: true,
            planEnabled: true,
          },
        ],
        chatgptSignIn: async () => [],
        chatgptCancelSignIn: async () => {},
        chatgptSignOut: async () => ({ revoked: true }),
        chatgptUsage: async () => {},
        models: async () => [
          {
            id: "answer",
            name: "Answer model",
            defaultReasoningEffort: "low",
            reasoningEfforts: ["low", "medium", "high"].map((effort) => ({
              effort,
            })),
          },
        ],
        assessTask: (request) => {
          append("test.assessments", request);
          return new Promise((resolve, reject) => {
            complete = resolve;
            fail = reject;
          });
        },
        generate: async (request) => {
          append("test.answers", request);
          const outcome = localStorage.getItem("test.answerOutcome");
          localStorage.removeItem("test.answerOutcome");
          if (outcome === "fail") throw new Error("Temporary answer failure");
          if (outcome === "hold") {
            await new Promise<void>((resolve) => {
              window.addEventListener("answer-completed", () => resolve(), {
                once: true,
              });
            });
          }
          return { model: "answer", text: "Synthetic answer." };
        },
        cancel: async (id) => append("test.cancellations", id),
        onDelta: () => () => {},
      };
    },
    { board: exampleBoard(), settings },
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  const log = <T>(name: string): Promise<T[]> =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "[]"), name);
  return {
    prompt: page.getByLabel("Your question"),
    review: page.getByRole("region", { name: "EffortReview" }),
    assess: page.getByRole("button", {
      name:
        assessor.provider === "chatgpt"
          ? "Assess with ChatGPT"
          : "Assess with Ollama",
      exact: true,
    }),
    send: page.getByRole("button", { name: "Send", exact: true }),
    taskType: page.getByRole("combobox", { name: "Task type", exact: true }),
    assessments: () => log<AssessmentRequest>("test.assessments"),
    answers: () => log<GenerationRequest>("test.answers"),
    cancellations: () => log<string>("test.cancellations"),
  };
}

for (const assessor of [
  {
    provider: "ollama",
    model: "classifier",
    endpoint: "http://127.0.0.1:11434",
  },
  { provider: "chatgpt", model: "classifier" },
] satisfies AssessorSettings[]) {
  test(`${assessor.provider} assesses separately and rejects stale results before inference`, async ({
    page,
  }) => {
    const {
      prompt,
      review,
      send,
      assess,
      taskType,
      assessments,
      answers,
      cancellations,
    } = await openConversation(page, assessor, "required");
    await prompt.fill("Can Lean be used to prove shortest-path invariants?");
    await expect(review).toContainText("Recommended effort: Medium");
    await review.getByRole("button", { name: "Change task type" }).click();
    await taskType.selectOption("verify");
    await expect(review).toContainText("Recommended effort: High");
    await taskType.selectOption("");
    await expect(review).toContainText("Recommended effort: Medium");
    expect(await assessments()).toHaveLength(0);
    await prompt.fill("Help with this first question");
    await expect(assess).toBeEnabled();
    await expect(prompt).toHaveAccessibleDescription(
      `Enter to assess with ${assessor.provider === "chatgpt" ? "ChatGPT" : "Ollama"} · Shift+Enter for a new line`,
    );
    await prompt.press("Enter");
    await expect(review).toContainText("Assessing with");
    expect(await answers()).toHaveLength(0);
    const [first] = await assessments();
    expect(first).toMatchObject({
      action: "follow-up",
      prompt: "Help with this first question",
    });
    expect(first).not.toHaveProperty("messages");
    await prompt.fill("Help with the current question");
    await expect.poll(cancellations).toContain(first.id);
    await page.evaluate(() =>
      window.dispatchEvent(new Event("assessment-completed")),
    );
    await expect(assess).toBeEnabled();
    await assess.click();
    await expect.poll(assessments).toHaveLength(2);
    await page.evaluate(() =>
      window.dispatchEvent(new Event("assessment-completed")),
    );
    await expect(review).toContainText("Recommended effort: Medium");
    await expect(send).toBeDisabled();
    await review.getByRole("button", { name: "Use Medium" }).click();
    expect(await answers()).toHaveLength(0);
    await send.click();
    await expect.poll(answers).toHaveLength(1);
    const [answer] = await answers();
    expect(answer.messages.at(-1)?.content).toBe(
      "Help with the current question",
    );
    expect(answer.settings.reasoningEffort).toBe("medium");
    expect(await assessments()).toHaveLength(2);
    const history = page
      .locator(".conversation-turn")
      .last()
      .locator(".effort-history");
    await history.locator("summary").click();
    await expect(history).toContainText(assessor.provider + "-assessor-1");
  });
}

test("a failed advisory assessment offers retry and a separate Send using the selected effort", async ({
  page,
}) => {
  const { prompt, review, assess, send, assessments, answers } =
    await openConversation(
      page,
      { provider: "chatgpt", model: "classifier" },
      "advisory",
    );
  await prompt.fill("Help with this question");
  await assess.click();
  await expect.poll(assessments).toHaveLength(1);
  await page.evaluate(() =>
    window.dispatchEvent(new Event("assessment-failed")),
  );
  await expect(review).toContainText("Assessment timed out");
  await expect(
    review.getByRole("button", { name: "Retry assessment" }),
  ).toBeEnabled();
  expect(await answers()).toHaveLength(0);
  await send.click();
  await expect.poll(answers).toHaveLength(1);
  expect(await assessments()).toHaveLength(1);
  expect((await answers())[0].settings.reasoningEffort).toBeUndefined();
});

test("an applied effort remains selected after an answer fails or is cancelled", async ({
  page,
}) => {
  const { prompt, review, send, answers } = await openConversation(
    page,
    { provider: "chatgpt", model: "classifier" },
    "required",
  );
  const alert = page
    .getByRole("region", { name: "Conversation composer" })
    .getByRole("alert");
  await page.setViewportSize({ width: 740, height: 850 });
  await prompt.fill("Explain shortest-path invariants.");
  const useMedium = review.getByRole("button", { name: "Use Medium" });
  await useMedium.click();
  const requestOptions = page.getByText(
    "Request options · Answer model · Medium (recommended)",
    { exact: true },
  );
  await expect(requestOptions).toBeVisible();
  await expect(page.locator(".conversation-composer")).toHaveJSProperty(
    "scrollWidth",
    await page
      .locator(".conversation-composer")
      .evaluate((element) => element.clientWidth),
  );

  await page.evaluate(() => localStorage.setItem("test.answerOutcome", "fail"));
  await send.click();
  await expect(alert).toContainText("Temporary answer failure");
  await expect(requestOptions).toBeVisible();
  await expect(useMedium).toHaveAttribute("aria-pressed", "true");
  await expect(send).toBeEnabled();

  await page.evaluate(() => localStorage.setItem("test.answerOutcome", "hold"));
  await send.click();
  await page
    .getByRole("region", { name: "Generating Note" })
    .getByRole("button", { name: "Stop", exact: true })
    .click();
  await page.evaluate(() =>
    window.dispatchEvent(new Event("answer-completed")),
  );
  await expect(alert).toContainText("Generation cancelled");
  await expect(requestOptions).toBeVisible();
  await expect(useMedium).toHaveAttribute("aria-pressed", "true");

  await send.click();
  await expect(
    page.getByText("Requested effort · Medium", { exact: true }),
  ).toBeVisible();
  expect(
    (await answers()).map(({ settings }) => settings.reasoningEffort),
  ).toEqual(["medium", "medium", "medium"]);
});
