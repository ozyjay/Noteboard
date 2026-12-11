import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { Store } from "../electron/store";
import { buildContext, versionPath } from "../src/core/context";
import { deleteNote } from "../src/core/deletion";
import { assessEffort } from "../src/core/effort-review/assess";
import { exampleBoard } from "../src/core/example";
import { response, uid, validateBoard } from "../src/core/model";
import { appendNote, completedNote } from "../src/core/note-operations";

it("pins a native follow-up to the selected older version and preserves it through SQLite and JSON", () => {
  const board = exampleBoard();
  const root = board.notes[0];
  const original = response(root);
  const alternate = { ...original, id: uid(), text: "Newer root answer" };
  root.versions.push(alternate);
  const source = { noteId: root.id, versionId: original.id };
  const prompt = "Explain the earlier answer";
  const messages = buildContext(board, prompt, source);
  expect(messages.slice(1).map(({ content }) => content)).toEqual([
    root.prompt,
    original.text,
    prompt,
  ]);
  const follow = completedNote(
    board,
    prompt,
    source,
    [],
    "demo",
    { model: "synthetic-demo", text: "Follow-up answer" },
    messages,
  );
  const bookmark = { noteId: follow.id, versionId: response(follow).id };
  const saved = {
    ...appendNote(board, follow, source),
    bookmarks: [bookmark],
    effortReviewSuggestion: "required" as const,
  };
  expect(saved.edges.at(-1)).toMatchObject({
    kind: "native-continuation",
    sourceVersionId: original.id,
  });
  expect(
    versionPath(saved, follow.id, bookmark.versionId).map(
      ({ version }) => version.id,
    ),
  ).toEqual([original.id, bookmark.versionId]);
  const bad = structuredClone(saved);
  const child = bad.notes.at(-1)!.versions[0];
  if (child.origin !== "generated")
    throw new Error("Expected a generated version");
  child.ancestryVersions = { [root.id]: alternate.id };
  expect(() => validateBoard(bad)).toThrow(/follow-up ancestry/);
  expect(() => validateBoard({ ...saved, schemaVersion: 4 })).toThrow();
  const temp = mkdtempSync(join(tmpdir(), "noteboard-conversation-"));
  try {
    let store = new Store(join(temp, "conversation.sqlite"));
    store.save(saved);
    store.close();
    store = new Store(join(temp, "conversation.sqlite"));
    const [reopened] = store.list();
    store.close();
    expect(reopened).toEqual(JSON.parse(JSON.stringify(saved)));
    expect(deleteNote(reopened, follow.id).bookmarks).toEqual([]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

it("assesses changes in task, distinguishes unknown capability from no controls, and abstains on mixed work", () => {
  const model = {
    id: "account-model",
    name: "Account model",
    defaultReasoningEffort: "medium",
    reasoningEfforts: [
      { effort: "high" },
      { effort: "low" },
      { effort: "medium" },
    ],
  };
  const settings = { provider: "chatgpt" as const };
  const assess = (prompt: string) =>
    assessEffort(
      "required",
      settings,
      model,
      { action: "follow-up", prompt },
      [],
    );
  expect(assess("Explain the assumptions")).toMatchObject({
    status: "sufficient",
    recommended: "medium",
  });
  expect(assess("Formally verify the result")).toMatchObject({
    status: "insufficient",
    recommended: "high",
  });
  expect(assess("Document the result")).toMatchObject({
    status: "sufficient",
    recommended: "low",
  });
  expect(assess("Summarise the result and then audit the proof").status).toBe(
    "uncertain",
  );
  const task = { action: "root" as const, prompt: "Explain the result" };
  expect(assessEffort("required", settings, undefined, task, []).status).toBe(
    "uncertain",
  );
  expect(
    assessEffort(
      "required",
      settings,
      { ...model, reasoningEfforts: [] },
      task,
      [],
    ).status,
  ).toBe("inapplicable");
  expect(
    assessEffort(
      "required",
      { ...settings, provider: "ollama" },
      undefined,
      task,
      [],
    ).status,
  ).toBe("inapplicable");
});
