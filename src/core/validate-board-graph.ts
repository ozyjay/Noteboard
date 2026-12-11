import type { Board, Note } from "./model";
import type { EffortReviewRecord } from "./effort-review/records";
import { pathIndex, resolveVersionPath } from "./version-path";

function validateEffortRecord(
  review: EffortReviewRecord,
  provider: string,
  requested: unknown,
) {
  if (
    review.provider !== provider ||
    review.requested !== requested ||
    review.decision === "retrospective" ||
    (review.mode === "off") !== (review.decision === "off") ||
    (review.mode === "off") !== (review.status === "off") ||
    (review.decision === "apply" &&
      (!review.recommended || review.requested !== review.recommended)) ||
    (review.mode === "required" &&
      (review.status === "uncertain" ||
        (review.status === "insufficient" &&
          review.decision !== "keep" &&
          review.decision !== "apply")))
  )
    throw new Error("Invalid generation effort review");
}

export function validateBoardGraph(b: Board) {
  const noteById = new Map(b.notes.map((n) => [n.id, n]));
  const ids = new Set(noteById.keys());
  if (ids.size !== b.notes.length)
    throw new Error("Duplicate Note identifiers");
  if (
    new Set(b.edges.map((e) => e.id)).size !== b.edges.length ||
    new Set(b.artefacts.map((a) => a.id)).size !== b.artefacts.length
  )
    throw new Error("Duplicate record identifiers");
  const parents = new Map<string, string>();
  for (const e of b.edges) {
    if (
      !ids.has(e.source) ||
      !ids.has(e.target) ||
      e.source === e.target ||
      parents.has(e.target)
    )
      throw new Error("Each child must have one existing parent");
    parents.set(e.target, e.source);
    const n = noteById.get(e.source)!;
    if (e.kind === "native-continuation") {
      if (
        !n.versions.some((v) => v.id === e.sourceVersionId) ||
        noteById.get(e.target)!.versions[0].origin !== "generated"
      )
        throw new Error("Invalid follow-up source");
      continue;
    }
    if (e.kind === "continuation") {
      const target = noteById.get(e.target)!;
      const from = n.versions[0];
      const to = target.versions[0];
      if (
        from.origin !== "imported" ||
        to.origin !== "imported" ||
        from.provenance.conversationId !== to.provenance.conversationId ||
        from.provenance.responseMessageId !== e.sourceMessageId ||
        to.provenance.promptMessageId !== e.targetMessageId
      )
        throw new Error("Invalid imported continuation provenance");
    }
    const h = e.highlight;
    if (!h) continue;
    if (e.kind === "continuation" && h.versionId !== n.versions[0].id)
      throw new Error(
        "Retrospective Highlights must reference the original imported response",
      );
    const v = n.versions.find((v) => v.id === h.versionId);
    const surface = h.surface === "rendered" ? h.renderedText : v?.text;
    if (
      h.sourceId !== e.source ||
      !v ||
      !surface ||
      surface.slice(h.start, h.end) !== h.text
    )
      throw new Error("Invalid Highlight provenance");
  }
  const completed = new Set<string>();
  for (const id of ids) {
    const visited = new Set<string>();
    let current: string | undefined = id;
    while (current && !completed.has(current)) {
      if (visited.has(current)) throw new Error("Cycles are not allowed");
      visited.add(current);
      current = parents.get(current);
    }
    for (const id of visited) completed.add(id);
  }
  if (b.notes.length && b.notes.length - b.edges.length !== 1)
    throw new Error("A Board must contain one rooted tree");
  function validateVersions(note: Note, checkAncestry: boolean) {
    const seen = new Set<string>();
    const ancestors = new Set<string>();
    let parent = parents.get(note.id);
    while (parent) {
      ancestors.add(parent);
      parent = parents.get(parent);
    }
    for (const v of note.versions) {
      if (v.origin === "generated" && v.effortReview)
        validateEffortRecord(v.effortReview, v.provider, v.reasoningEffort);
      if (
        v.origin === "generated" &&
        v.webResearch?.citations.some(
          (citation) => citation.end > v.text.length,
        )
      )
        throw new Error("Invalid web citation range");
      if (seen.has(v.id))
        throw new Error("Duplicate response version identifiers");
      if (
        "basedOnVersionId" in v &&
        v.basedOnVersionId &&
        !seen.has(v.basedOnVersionId)
      )
        throw new Error("Invalid revision source");
      if (checkAncestry && "ancestryVersions" in v && v.ancestryVersions) {
        if (
          Object.keys(v.ancestryVersions).length !== ancestors.size ||
          Object.entries(v.ancestryVersions).some(
            ([id, version]) =>
              !ancestors.has(id) ||
              !noteById.get(id)?.versions.some((v) => v.id === version),
          )
        )
          throw new Error("Invalid ancestral response version");
      }
      seen.add(v.id);
    }
  }
  for (const note of b.notes) validateVersions(note, true);
  const index = pathIndex(b);
  for (const edge of b.edges) {
    if (edge.kind !== "native-continuation") continue;
    const path = resolveVersionPath(index, edge.source, edge.sourceVersionId);
    for (const version of noteById.get(edge.target)!.versions) {
      if (
        version.origin === "imported" ||
        !version.ancestryVersions ||
        path.some(
          ({ note, version: source }) =>
            version.ancestryVersions?.[note.id] !== source.id,
        )
      )
        throw new Error("Invalid follow-up ancestry");
    }
  }
  const bookmarkIds = new Set<string>();
  for (const bookmark of b.bookmarks ?? []) {
    const key = JSON.stringify([bookmark.noteId, bookmark.versionId]);
    if (
      bookmarkIds.has(key) ||
      !noteById
        .get(bookmark.noteId)
        ?.versions.some((v) => v.id === bookmark.versionId)
    )
      throw new Error("Invalid conversation bookmark");
    bookmarkIds.add(key);
  }
  const retrospectiveIds = new Set<string>();
  for (const entry of b.retrospectiveReviews ?? []) {
    const source = noteById
      .get(entry.noteId)
      ?.versions.find((v) => v.id === entry.versionId);
    if (
      retrospectiveIds.has(entry.id) ||
      !source ||
      (entry.basis === "recorded-request") !== (source.origin === "generated")
    )
      throw new Error("Invalid retrospective review source");
    retrospectiveIds.add(entry.id);
  }
  for (const a of b.artefacts) {
    for (const version of a.versions) {
      if (!version.effortReview) continue;
      if (version.kind !== "generated" || version.provider === "human")
        throw new Error("Invalid document effort review");
      validateEffortRecord(
        version.effortReview,
        version.provider,
        version.reasoningEffort,
      );
    }
    const archived = a.archivedSources ?? [];
    if (
      new Set(archived.map((n) => n.id)).size !== archived.length ||
      archived.some((n) => ids.has(n.id) || !a.noteIds.includes(n.id))
    )
      throw new Error("Invalid archived synthesis source");
    for (const note of archived) validateVersions(note, false);
    for (const id of a.noteIds) {
      const source = noteById.get(id) ?? archived.find((n) => n.id === id);
      if (
        !source ||
        !source.versions.some((v) => v.id === a.sourceVersions[id])
      )
        throw new Error("Invalid synthesis source");
    }
  }
}
