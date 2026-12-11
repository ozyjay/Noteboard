import { _electron as electron, expect, test } from "@playwright/test";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  assessorIdentity,
  type AssessorSettings,
} from "../src/core/effort-review/task-assessment";
import type { Message } from "../src/core/model";

test("desktop assessment IPC uses the saved Ollama model and sends only the authored task", async () => {
  const data = mkdtempSync(join(tmpdir(), "noteboard-effort-assessment-"));
  const received: { model: string; messages: Message[] }[] = [];
  const server = createServer(async (request, response) => {
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/api/tags") {
      response.end(
        JSON.stringify({ models: [{ name: "desktop-classifier" }] }),
      );
      return;
    }
    if (request.url === "/api/show") {
      response.end(
        JSON.stringify({ model_info: { "test.context_length": 8192 } }),
      );
      return;
    }
    if (request.url === "/api/chat") {
      let input = "";
      for await (const chunk of request) input += chunk;
      received.push(JSON.parse(input));
      response.end(
        JSON.stringify({
          done: true,
          message: {
            content:
              '{"taskType":"verify","rationale":"An explicit check is requested."}',
          },
        }) + "\n",
      );
      return;
    }
    response.writeHead(404).end();
  });
  let app;
  try {
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Missing loopback address");
    const assessor: AssessorSettings = {
      provider: "ollama",
      model: "desktop-classifier",
      endpoint: `http://127.0.0.1:${address.port}`,
    };
    const env: Record<string, string> = {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] => entry[1] !== undefined,
        ),
      ),
      INQUIRY_DEV: "0",
      INQUIRY_DATA_DIR: data,
    };
    delete env.ELECTRON_RUN_AS_NODE;
    app = await electron.launch({
      args: [".", `--user-data-dir=${data}`],
      env,
    });
    const page = await app.firstWindow();
    await expect(page.locator(".note-card")).toHaveCount(3);
    await page.getByRole("button", { name: "Provider settings" }).click();
    await page
      .getByRole("combobox", { name: "Effort assessor", exact: true })
      .selectOption("ollama");
    await page
      .getByRole("textbox", { name: "Ollama assessor address" })
      .fill(assessor.endpoint);
    await page
      .getByRole("button", { name: "Discover assessor models" })
      .click();
    await expect(
      page.locator('datalist option[value="desktop-classifier"]'),
    ).toHaveCount(1);
    await page
      .getByRole("combobox", { name: "Assessor model", exact: true })
      .fill(assessor.model);
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(
      page.getByRole("dialog", { name: "Provider settings" }),
    ).toBeHidden();
    const assessment = await page.evaluate((identity) => {
      return window.inquiry!.assessTask!({
        id: crypto.randomUUID(),
        action: "revision",
        prompt: "Check this",
        assessorIdentity: identity,
      });
    }, assessorIdentity(assessor));
    expect(assessment).toEqual({
      provider: "ollama",
      model: "desktop-classifier",
      taskType: "verify",
      rationale: "An explicit check is requested.",
    });
    expect(received).toHaveLength(1);
    expect(received[0].model).toBe("desktop-classifier");
    expect(received[0].messages).toHaveLength(2);
    expect(JSON.parse(received[0].messages[1].content)).toEqual({
      action: "revision",
      prompt: "Check this",
    });
  } finally {
    await app?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(data, { recursive: true, force: true });
  }
});
