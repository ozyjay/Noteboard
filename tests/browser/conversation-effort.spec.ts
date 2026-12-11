import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  defaults,
  newBoard,
  type Board,
  type Note,
} from "../../src/core/model";
import { exampleBoard } from "../../src/core/example";
import type { GenerationRequest } from "../../src/core/providers";

test("Conversation outline browsing keeps the reply target, and explicit follow-ups survive reopening", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  const canvas = page.locator(".exploration");
  await expect(canvas).toHaveCSS("opacity", "0");
  const composer = page.getByRole("region", { name: "Conversation composer" });
  const prompt = composer.getByLabel("Your question");
  const send = composer.getByRole("button", { name: "Send", exact: true });
  const followUps = page
    .getByRole("region", { name: "Conversation", exact: true })
    .getByRole("button", { name: "Follow up here", exact: true });
  await expect(followUps).toHaveCount(0);
  await prompt.fill("Explain a second turn about apples");
  await send.click();
  const reply = page.locator(".conversation-reply-target");
  await expect(reply).toContainText("apples");
  const outline = page.getByRole("navigation", {
    name: "Active conversation path",
  });
  await expect(outline.getByRole("button")).toHaveCount(2);
  await expect(followUps).toHaveCount(1);
  await outline.getByRole("button").first().click();
  await expect(reply).toContainText("apples");
  const first = page.locator(".conversation-turn").first();
  await expect(first.locator(".conversation-question")).toBeFocused();
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await expect(canvas).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  await expect(reply).toContainText("apples");
  await expect(outline.getByRole("button").first()).toHaveAttribute(
    "aria-current",
    "location",
  );
  const earlierFollowUp = first.getByRole("button", { name: "Follow up here" });
  await earlierFollowUp.click();
  await expect(outline.getByRole("button")).toHaveCount(1);
  await expect(reply).toContainText("How do complex systems work?");
  await expect(followUps).toHaveCount(0);
  await expect(prompt).toBeFocused();
  await prompt.fill("Explain a different turn about pears");
  await send.click();
  await expect(reply).toContainText("pears");
  await expect(followUps).toHaveCount(1);
  await expect(earlierFollowUp).toBeVisible();
  await page
    .locator(".conversation-turn")
    .last()
    .getByRole("button", { name: "Bookmark", exact: true })
    .click();
  await expect(
    page.getByRole("navigation", { name: "Bookmarks" }),
  ).toContainText("pears");
  await page.getByRole("button", { name: "Previous branch" }).click();
  await expect(reply).toContainText("apples");
  const read = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem("inquiry.boards")!)[0] as Board,
    );
  await expect
    .poll(
      async () =>
        (await read()).notes.filter((note) => /apples|pears/.test(note.prompt))
          .length,
    )
    .toBe(2);
  const board = await read();
  const [apples, pears] = board.notes.filter((note) =>
    /apples|pears/.test(note.prompt),
  );
  expect(board.edges.find(({ target }) => target === pears.id)).toMatchObject({
    kind: "native-continuation",
    source: board.notes[0].id,
  });
  expect(pears.versions[0].context).not.toEqual(
    expect.arrayContaining(apples.versions[0].context!.slice(-1)),
  );
  await page.reload();
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  await page.getByLabel("Search this Board").fill("pears");
  await page
    .getByRole("region", { name: "Search results" })
    .getByRole("button", { name: /pears/ })
    .click();
  await expect(reply).toContainText("pears");
  await page
    .locator(".conversation-turn")
    .last()
    .getByRole("button", { name: "Locate on Board" })
    .click();
  await expect(
    page.getByRole("button", { name: "Board", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".reader")).toContainText("pears");
});

test("required review gates inference and stale decisions, then saves the request and decision separately", async ({
  page,
}) => {
  await page.addInitScript(
    ({ board, settings }) => {
      window.inquiry = {
        listBoards: async () =>
          JSON.parse(
            localStorage.getItem("test.board") || JSON.stringify([board]),
          ),
        saveBoard: async (board) => {
          localStorage.setItem("test.board", JSON.stringify([board]));
        },
        deleteBoard: async () => {},
        getSettings: async () => settings,
        saveSettings: async () => {},
        chatgptAccounts: async () => [
          {
            id: "account",
            label: "Test account",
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
            id: "mock-model",
            name: "Mock model",
            defaultReasoningEffort: "low",
            reasoningEfforts: [
              { effort: "low" },
              { effort: "medium" },
              { effort: "high" },
            ],
          },
          { id: "no-effort", name: "No effort controls", reasoningEfforts: [] },
        ],
        generate: async (request) => {
          const requests = JSON.parse(
            localStorage.getItem("test.requests") || "[]",
          );
          localStorage.setItem(
            "test.requests",
            JSON.stringify([...requests, request]),
          );
          return {
            text: "A synthetic test answer.",
            model: request.settings.model,
          };
        },
        cancel: async () => {},
        onDelta: () => () => {},
      };
    },
    {
      board: exampleBoard(),
      settings: {
        ...defaults,
        provider: "chatgpt" as const,
        model: "mock-model",
        chatgptAccountId: "account",
        reasoningEffort: "low" as const,
        effortReviewMode: "required" as const,
      },
    },
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  const prompt = page.getByLabel("Your question");
  const send = page.getByRole("button", { name: "Send", exact: true });
  const requests = () =>
    page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("test.requests") || "[]",
        ) as GenerationRequest[],
    );
  await prompt.fill("Formally verify the proposition");
  await expect(send).toBeDisabled();
  await expect(
    page.getByRole("region", { name: "EffortReview" }),
  ).toContainText("Recommended effort: High");
  await prompt.press("Enter");
  expect(await requests()).toHaveLength(0);
  const requestOptions = page.locator(
    ".conversation-request-options > summary",
  );
  await expect(requestOptions).toHaveText("Request options · Mock model · Low");
  await page.getByRole("button", { name: "Use High" }).click();
  await expect(requestOptions).toHaveText(
    "Request options · Mock model · High (recommended)",
  );
  await requestOptions.click();
  await expect(page.getByLabel("Note thinking effort")).toHaveValue("low");
  await expect(
    page.getByText(
      "Selected effort is Low. This request will use High from the review.",
    ),
  ).toBeVisible();
  await requestOptions.click();
  await page.getByRole("button", { name: "Clear decision" }).click();
  await expect(send).toBeDisabled();
  await expect(requestOptions).toHaveText("Request options · Mock model · Low");
  await page.getByRole("button", { name: "Use High" }).click();
  await expect(send).toBeEnabled();
  await prompt.fill("Formally verify the other proposition");
  await expect(send).toBeDisabled();
  await expect(requestOptions).toHaveText("Request options · Mock model · Low");
  await prompt.fill("Formally verify the proposition");
  await expect(send).toBeDisabled();
  await prompt.fill("Make it better");
  await expect(send).toBeDisabled();
  await expect(
    page.getByRole("region", { name: "EffortReview" }),
  ).toContainText("could not classify");
  await prompt.fill("Formally verify the proposition");
  await page.getByRole("button", { name: "Use High" }).click();
  await send.click();
  await expect.poll(async () => (await requests()).length).toBe(1);
  expect((await requests())[0].settings.reasoningEffort).toBe("high");
  const record = page
    .locator(".conversation-turn")
    .last()
    .locator(".effort-history summary");
  await expect(record).toHaveText("Requested effort · High");
  await record.click();
  await expect(
    page.locator(".conversation-turn").last().locator(".effort-history"),
  ).toContainText("Applied recommendation");
  await expect(
    page.locator(".conversation-turn").last().locator(".effort-history"),
  ).toContainText("Selected effortLow");
  await prompt.fill("An unclassified follow-up");
  await requestOptions.click();
  await page.getByLabel("Note model").selectOption("no-effort");
  await expect(
    page.getByRole("region", { name: "EffortReview" }),
  ).toContainText("Review inapplicable");
  await send.click();
  await expect.poll(async () => (await requests()).length).toBe(2);
  await page.getByRole("button", { name: "Consolidate", exact: true }).click();
  const synthesis = page.getByRole("dialog", { name: "Consolidate Notes" });
  const create = synthesis.getByRole("button", { name: "Create artefact" });
  await expect(create).toBeDisabled();
  await expect(
    synthesis.getByRole("region", { name: "EffortReview" }),
  ).toContainText("Recommended effort: Medium");
  expect(await requests()).toHaveLength(2);
  await synthesis.getByRole("button", { name: "Keep Low" }).click();
  await create.click();
  await expect.poll(async () => (await requests()).length).toBe(3);
  expect((await requests())[2]).toMatchObject({
    purpose: "synthesis",
    settings: { model: "mock-model" },
  });
});

test("an imported effort policy is inactive until the recipient applies it", async ({
  page,
}) => {
  const source = {
    ...exampleBoard(),
    title: "Shared inquiry",
    effortReviewSuggestion: "required",
  };
  await page.goto("/");
  await page.locator('input[accept="application/json,.json"]').setInputFiles({
    name: "board.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(source)),
  });
  await expect(
    page.getByRole("heading", { name: "Shared inquiry (imported)" }),
  ).toBeVisible();
  const more = page.getByRole("button", { name: "More", exact: true });
  await more.click();
  await page.getByRole("menuitem", { name: "EffortReview policy" }).click();
  const policy = page.getByRole("dialog", { name: "EffortReview policy" });
  await expect(policy).toContainText("Current policy for this Board: Off");
  await expect(policy).toContainText("Imported suggestion: Review required");
  await policy.getByRole("button", { name: "Activate suggestion" }).click();
  await expect(policy).toContainText(
    "Current policy for this Board: Review required",
  );
  await policy.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  await page.getByLabel("Your question").fill("Explain why this is relevant");
  await expect(
    page.getByRole("region", { name: "EffortReview" }),
  ).toContainText("Review inapplicable");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".conversation-reply-target")).toContainText(
    "why this is relevant",
  );
  const turn = page.locator(".conversation-turn").last();
  await turn.getByText("Retrospective effort review", { exact: true }).click();
  await turn.getByRole("button", { name: "Assess and save" }).click();
  await expect(turn.getByText("Retrospective effort review · 1")).toBeVisible();
  await more.click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export Board" }).click();
  const exported = JSON.parse(
    await readFile((await (await downloaded).path())!, "utf8"),
  ) as Board;
  expect(exported.effortReviewSuggestion).toBe("required");
  expect(exported.retrospectiveReviews).toHaveLength(1);
  expect(exported.notes.at(-1)?.versions).toHaveLength(1);
  expect(JSON.stringify(exported)).not.toContain("boardEffortReviewModes");
});

test("long Conversation paths keep the same reading turn after switching views", async ({
  page,
}) => {
  const renderErrors: string[] = [];
  page.on("pageerror", (error) => renderErrors.push(error.message));
  const board = newBoard("Long conversation");
  const pins: Record<string, string> = {};
  for (let i = 1; i <= 140; i++) {
    const noteId = `note-${i}`;
    const versionId = `version-${i}`;
    const note: Note = {
      id: noteId,
      prompt: `Topic ${i}`,
      takeaway: `Topic ${i}`,
      createdAt: board.createdAt,
      position: { x: (i % 12) * 400, y: Math.floor(i / 12) * 350 },
      versions: [
        {
          id: versionId,
          origin: "generated",
          provider: "demo",
          model: "synthetic-demo",
          createdAt: board.createdAt,
          context: [],
          estimatedTokens: 0,
          ancestryVersions: { ...pins },
          text:
            i % 2
              ? "Short scripted answer."
              : "Longer scripted answer. ".repeat(30),
        },
      ],
    };
    board.notes.push(note);
    if (i > 1)
      board.edges.push({
        kind: "native-continuation",
        id: `edge-${i}`,
        source: `note-${i - 1}`,
        target: noteId,
        sourceVersionId: `version-${i - 1}`,
      });
    pins[noteId] = versionId;
  }
  await page.addInitScript((fixture) => {
    if (!localStorage.getItem("inquiry.boards"))
      localStorage.setItem("inquiry.boards", JSON.stringify([fixture]));
  }, board);
  await page.goto("/");
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  const outline = page.getByRole("navigation", {
    name: "Active conversation path",
  });
  await expect(outline.getByRole("button")).toHaveCount(140);
  await outline.getByRole("button", { name: "Topic 70", exact: true }).click();
  const heading = page.getByRole("heading", { name: "Topic 70", exact: true });
  await expect(heading).toBeInViewport();
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  await expect(heading).toBeInViewport();
  await expect(page.locator(".conversation-reply-target")).toContainText(
    "Topic 140",
  );
  expect(renderErrors).not.toContainEqual(
    expect.stringContaining("Maximum update depth"),
  );
});
