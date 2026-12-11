import { test, expect } from "@playwright/test";

test("Note reader resizes by dragging and keyboard and keeps its width after Conversation", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "How do complex systems work?", exact: true })
    .click();
  const reader = page.locator(".reader");
  const handle = page.getByRole("separator", { name: "Resize Note reader" });
  const source = await page.locator(".reader-response").textContent();
  const original = (await reader.boundingBox())!;
  const workspace = (await page.locator(".exploration").boundingBox())!;
  expect(original.width).toBeCloseTo(
    Math.min(640, Math.max(420, workspace.width * 0.4)),
    0,
  );
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x - 180, grip.y + grip.height / 2, { steps: 8 });
  await page.mouse.up();
  const wider = (await reader.boundingBox())!.width;
  expect(wider).toBeGreaterThan(original.width + 170);
  await expect(reader).not.toHaveClass(/reader-resizing/);
  await expect(page.locator(".reader-response")).toHaveText(source!);
  await handle.focus();
  await handle.press("ArrowRight");
  expect((await reader.boundingBox())!.width).toBe(wider - 32);
  const resized = (await reader.boundingBox())!.width;
  await page.getByRole("button", { name: "Hide sidebar" }).click();
  await expect
    .poll(async () => (await reader.boundingBox())!.width)
    .toBe(resized);
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect
    .poll(async () => (await reader.boundingBox())!.width)
    .toBe(resized);
  await page
    .getByRole("button", { name: "Open in Conversation", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Conversation", exact: true }),
  ).toBeVisible();
  await expect(handle).toHaveCount(0);
  await page.getByRole("button", { name: "Board", exact: true }).click();
  expect((await reader.boundingBox())!.width).toBe(resized);
  await page.screenshot({
    path: testInfo.outputPath("resized-note-reader.png"),
  });
  await handle.focus();
  await handle.press("Home");
  expect((await reader.boundingBox())!.width).toBe(320);
  await handle.press("End");
  expect(
    (await page.locator(".canvas").boundingBox())!.width,
  ).toBeGreaterThanOrEqual(239);
  await page.setViewportSize({ width: 900, height: 800 });
  await expect
    .poll(async () => {
      const panel = (await reader.boundingBox())!;
      const workspace = (await page.locator(".exploration").boundingBox())!;
      return panel.width < workspace.width && panel.x >= workspace.x;
    })
    .toBe(true);
  await expect(page.locator(".reader-response")).toHaveText(source!);
});

test("opening the side reader in Conversation keeps its exact version and passage", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(page.getByText("Saved locally", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const boards = JSON.parse(localStorage.getItem("inquiry.boards")!);
    const versions = boards[0].notes[0].versions;
    versions.push({
      ...versions[0],
      id: crypto.randomUUID(),
      basedOnVersionId: versions[0].id,
      text: "Newer version of the root response.",
    });
    localStorage.setItem("inquiry.boards", JSON.stringify(boards));
  });
  await page.reload();
  await page.getByRole("button", { name: "Fit View", exact: true }).click();
  await page.locator(".edge-label").first().click();
  const selection = () => page.evaluate(() => getSelection()?.toString());
  await expect.poll(selection).not.toBe("");
  const passage = await selection();
  const sourceText = await page.locator(".reader-response").textContent();
  await page
    .getByRole("button", { name: "Open in Conversation", exact: true })
    .click();
  const conversation = page.getByRole("region", {
    name: "Conversation",
    exact: true,
  });
  await expect(conversation.locator(".conversation-question")).toBeFocused();
  await expect(conversation.locator(".reader-response")).toHaveText(
    sourceText!,
  );
  await expect(
    conversation.locator(".conversation-reply-target"),
  ).toContainText("v1");
  const version = conversation.getByRole("combobox", {
    name: "Version for How do complex systems work?",
  });
  await expect(version.locator("option")).toHaveText(["v1", "v2"]);
  await expect.poll(selection).toBe(passage);
  await page.screenshot({
    path: testInfo.outputPath("note-in-conversation.png"),
  });
  await expect(
    page.getByRole("button", { name: "Explore this passage" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Explore this passage" }).click();
  await expect(
    page.getByRole("textbox", { name: "Your question" }),
  ).toHaveValue(/^What is /);
  await page.keyboard.press("Escape");
  await version.selectOption({ label: "v2" });
  await expect(
    conversation.locator(".conversation-reply-target"),
  ).toContainText("v2");
  await expect(
    conversation.getByRole("button", { name: "Follow up here" }),
  ).toHaveCount(0);
});
