import { useMemo, useRef, useState } from "react";
import { response, type Board, type Highlight } from "../../core/model";
import {
  pathIndex,
  resolveVersionPath,
  type VersionReference,
} from "../../core/version-path";

export interface ConversationEntry {
  turn: VersionReference;
  highlight?: Highlight;
}

export function sameTurn(a: VersionReference | undefined, b: VersionReference) {
  return a?.noteId === b.noteId && a.versionId === b.versionId;
}

export function turnKey(turn: VersionReference) {
  return JSON.stringify([turn.noteId, turn.versionId]);
}

export function useConversation(board: Board | undefined) {
  const [endpoints, setEndpoints] = useState<
    ReadonlyMap<string, VersionReference>
  >(() => new Map());
  const [locations, setLocations] = useState<
    ReadonlyMap<string, VersionReference>
  >(() => new Map());
  const positions = useRef(new Map<string, number>());
  const index = useMemo(() => board && pathIndex(board), [board]);
  const endpoint = useMemo(() => {
    if (!board || !index) return;
    const saved = endpoints.get(board.id);
    if (
      saved &&
      index.notes
        .get(saved.noteId)
        ?.versions.some((v) => v.id === saved.versionId)
    )
      return saved;
    let note = board.notes.find(({ id }) => !index.incoming.has(id));
    const children = new Map<string, string[]>();
    for (const edge of board.edges) {
      const ids = children.get(edge.source) ?? [];
      ids.push(edge.target);
      children.set(edge.source, ids);
    }
    while (note) {
      const ids = children.get(note.id);
      if (ids?.length !== 1)
        return { noteId: note.id, versionId: response(note).id };
      note = index.notes.get(ids[0]);
    }
  }, [board, index, endpoints]);
  const path = useMemo(
    () =>
      index && endpoint
        ? resolveVersionPath(index, endpoint.noteId, endpoint.versionId)
        : [],
    [index, endpoint],
  );
  const remembered = board && locations.get(board.id);
  const location =
    remembered &&
    path.some(({ note, version }) =>
      sameTurn(remembered, { noteId: note.id, versionId: version.id }),
    )
      ? remembered
      : endpoint;
  const scrollKey =
    board && endpoint
      ? JSON.stringify([board.id, endpoint.noteId, endpoint.versionId])
      : "";

  function openPath(turn: VersionReference) {
    if (!board) return;
    setEndpoints((current) => new Map(current).set(board.id, turn));
    setLocation(turn);
  }
  function setLocation(turn: VersionReference) {
    if (board) setLocations((current) => new Map(current).set(board.id, turn));
  }
  function rememberScroll(top: number) {
    positions.current.set(scrollKey, top);
  }
  return {
    endpoint,
    path,
    location,
    scrollKey,
    openPath,
    setLocation,
    rememberScroll,
    positions,
  };
}
