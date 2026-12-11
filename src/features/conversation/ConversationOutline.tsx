import { ArrowLeft, ArrowRight, Bookmark, Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import {
  response,
  versionPrompt,
  type Board,
  type Note,
  type ResponseVersion,
} from "../../core/model";
import type { VersionReference } from "../../core/version-path";
import { sameTurn, turnKey, type useConversation } from "./useConversation";

interface Props {
  board: Board;
  conversation: ReturnType<typeof useConversation>;
  jump: (turn: VersionReference) => void;
  disabled: boolean;
}

function turnLabel(note: Note, version: ResponseVersion) {
  return note.title ?? versionPrompt(note, version);
}

export function ConversationOutline({
  board,
  conversation,
  jump,
  disabled,
}: Props) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const term = useDeferredValue(query.trim().toLocaleLowerCase("en-AU"));
  const { path, endpoint, location } = conversation;
  const matches = useMemo(() => {
    if (!term) return [];
    return board.notes.flatMap((note) =>
      note.versions.flatMap((version, number) => {
        const prompt = versionPrompt(note, version);
        const text = [note.title, prompt, version.text]
          .filter(Boolean)
          .join("\n")
          .toLocaleLowerCase("en-AU");
        return text.includes(term) ? [{ note, version, number }] : [];
      }),
    );
  }, [board.notes, term]);
  const notes = useMemo(
    () => new Map(board.notes.map((note) => [note.id, note])),
    [board.notes],
  );
  const parent = board.edges.find(
    ({ target }) => target === location?.noteId,
  )?.source;
  const childrenOf = (id: string | undefined) => {
    const ids = new Set(
      board.edges
        .filter(({ source }) => source === id)
        .map(({ target }) => target),
    );
    return board.notes.filter(({ id }) => ids.has(id));
  };
  const siblings = childrenOf(parent);
  const position = siblings.findIndex(({ id }) => id === location?.noteId);
  const continuations = childrenOf(endpoint?.noteId);
  const openNote = (note: Note) =>
    jump({ noteId: note.id, versionId: response(note).id });
  return (
    <details className="conversation-outline" open>
      <summary>Conversation outline</summary>
      <div className="conversation-outline-body">
        <label className="conversation-search">
          <Search size={15} aria-hidden="true" />
          <input
            aria-label="Search this Board"
            placeholder="Search this Board"
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
          />
        </label>
        {term && (
          <section aria-label="Search results">
            <p role="status">
              {matches.length} {matches.length === 1 ? "version" : "versions"}{" "}
              found
            </p>
            <ul>
              {matches.slice(0, page * 40).map(({ note, version, number }) => {
                const turn = { noteId: note.id, versionId: version.id };
                return (
                  <li key={turnKey(turn)}>
                    <button
                      disabled={disabled}
                      onClick={() => jump(turn)}
                      title={turnLabel(note, version)}
                    >
                      <span>{turnLabel(note, version)}</span>{" "}
                      <small>v{number + 1}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
            {matches.length > page * 40 && (
              <button
                type="button"
                className="secondary"
                onClick={() => setPage(page + 1)}
              >
                Show more results
              </button>
            )}
          </section>
        )}
        <nav aria-label="Active conversation path">
          <h3>Active path</h3>
          <ol>
            {path.map(({ note, version }) => {
              const turn = { noteId: note.id, versionId: version.id };
              return (
                <li key={turnKey(turn)}>
                  <button
                    disabled={disabled}
                    aria-current={
                      sameTurn(location, turn) ? "location" : undefined
                    }
                    onClick={() => jump(turn)}
                    title={turnLabel(note, version)}
                  >
                    <span>{turnLabel(note, version)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        {siblings.length > 1 && (
          <div className="conversation-branches">
            <button
              type="button"
              className="secondary"
              disabled={disabled || position <= 0}
              onClick={() => openNote(siblings[position - 1])}
            >
              <ArrowLeft size={13} /> Previous branch
            </button>
            <button
              type="button"
              className="secondary"
              disabled={disabled || position >= siblings.length - 1}
              onClick={() => openNote(siblings[position + 1])}
            >
              Next branch <ArrowRight size={13} />
            </button>
          </div>
        )}
        {continuations.length > 0 && (
          <label>
            Open a continuation
            <select
              disabled={disabled}
              value=""
              onChange={(event) => {
                const note = notes.get(event.target.value);
                if (note) openNote(note);
              }}
            >
              <option value="">Choose a follow-up</option>
              {continuations.map((note) => (
                <option key={note.id} value={note.id}>
                  {turnLabel(note, response(note))}
                </option>
              ))}
            </select>
          </label>
        )}
        {!!board.bookmarks?.length && (
          <nav aria-label="Bookmarks">
            <h3>
              <Bookmark size={14} /> Bookmarks
            </h3>
            <ul>
              {board.bookmarks.map((turn) => {
                const note = notes.get(turn.noteId)!;
                const number = note.versions.findIndex(
                  ({ id }) => id === turn.versionId,
                );
                const label = turnLabel(note, note.versions[number]);
                return (
                  <li key={turnKey(turn)}>
                    <button
                      disabled={disabled}
                      title={label}
                      onClick={() => jump(turn)}
                    >
                      <span>{label}</span> <small>v{number + 1}</small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>
    </details>
  );
}
