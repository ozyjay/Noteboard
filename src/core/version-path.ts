import type { Board, InquiryEdge, Note, ResponseVersion } from "./model";

export interface VersionReference {
  noteId: string;
  versionId: string;
}

export function edgeSourceVersion(edge: InquiryEdge, parent: Note): string {
  if (edge.kind === "native-continuation") return edge.sourceVersionId;
  return edge.highlight?.versionId ?? parent.versions[0].id;
}

export function pathIndex(board: Pick<Board, "notes" | "edges">) {
  return {
    notes: new Map(board.notes.map((note) => [note.id, note])),
    incoming: new Map(board.edges.map((edge) => [edge.target, edge])),
  };
}

type PathIndex = ReturnType<typeof pathIndex>;

export function ancestry(index: PathIndex, noteId: string): Note[] {
  const path: Note[] = [];
  const seen = new Set<string>();
  for (
    let id: string | undefined = noteId;
    id;
    id = index.incoming.get(id)?.source
  ) {
    if (seen.has(id)) throw new Error("Cycle in ancestry");
    seen.add(id);
    const note = index.notes.get(id);
    if (!note) throw new Error("Missing ancestral Note");
    path.push(note);
  }
  return path.reverse();
}

export function resolveVersionPath(
  index: PathIndex,
  noteId: string,
  versionId: string,
) {
  const path = ancestry(index, noteId);
  const hints = new Map([[noteId, versionId]]);
  const result: { note: Note; version: ResponseVersion }[] = [];
  for (let i = path.length - 1; i >= 0; i--) {
    const note = path[i];
    const version = note.versions.find((v) => v.id === hints.get(note.id));
    if (!version) throw new Error("Source response version is unavailable");
    result.push({ note, version });
    if (
      hints.size < path.length &&
      "ancestryVersions" in version &&
      version.ancestryVersions
    )
      for (const [id, pinned] of Object.entries(version.ancestryVersions))
        if (!hints.has(id)) hints.set(id, pinned);
    if (i) {
      const parent = path[i - 1];
      const edge = index.incoming.get(note.id)!;
      if (!hints.has(parent.id))
        hints.set(parent.id, edgeSourceVersion(edge, parent));
    }
  }
  return result.reverse();
}
