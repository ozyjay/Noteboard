import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import type { Board, Highlight, Settings } from "../../core/model";
import type { VersionReference } from "../../core/version-path";
import { RetrospectiveEffort } from "../effort-review/EffortHistory";
import type { EffortReview } from "../effort-review/useEffortReview";
import type { ReaderPanelProps } from "../reader/ReaderPanel";
import { ConversationOutline } from "./ConversationOutline";
import { ConversationTurn } from "./ConversationTurn";
import {
  sameTurn,
  turnKey,
  type ConversationEntry,
  type useConversation,
} from "./useConversation";

interface Props {
  board: Board;
  conversation: ReturnType<typeof useConversation>;
  entry: RefObject<ConversationEntry | undefined>;
  composer: ReactNode;
  busy: boolean;
  selected: string[];
  choose: (id: string) => void;
  locate: (turn: VersionReference) => void;
  branch: (highlight: Highlight) => void;
  goSource: (id: string) => void;
  setRevisionTarget: ReaderPanelProps["setRevisionTarget"];
  changeBoard: (update: (board: Board) => Board) => void;
  settings: Settings;
  effort: EffortReview;
}

export function ConversationWorkspace({
  board,
  conversation,
  entry,
  composer,
  busy,
  selected,
  choose,
  locate,
  branch,
  goSource,
  setRevisionTarget,
  changeBoard,
  settings,
  effort,
}: Props) {
  const {
    path,
    endpoint,
    scrollKey,
    positions,
    openPath,
    setLocation,
    rememberScroll,
  } = conversation;
  const transcript = useRef<HTMLDivElement>(null);
  const pendingJump = useRef<VersionReference>(null);
  const laidOutPath = useRef<string>(undefined);
  const entryHighlight = entry.current?.highlight;
  function scrollToTurn(turn: VersionReference) {
    const target = Array.from(
      transcript.current?.querySelectorAll<HTMLElement>("[data-turn]") ?? [],
    ).find((element) => element.dataset.turn === turnKey(turn));
    target?.scrollIntoView({ block: "start" });
    target?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (laidOutPath.current === scrollKey) return;
    laidOutPath.current = scrollKey;
    const turn = pendingJump.current ?? entry.current?.turn;
    pendingJump.current = null;
    entry.current = undefined;
    if (turn && sameTurn(endpoint, turn)) scrollToTurn(turn);
    else if (transcript.current) {
      transcript.current.scrollTop =
        positions.current.get(scrollKey) ?? transcript.current.scrollHeight;
    }
  }, [scrollKey, positions, entry]);
  function jump(turn: VersionReference) {
    if (
      path.some(({ note, version }) =>
        sameTurn(turn, { noteId: note.id, versionId: version.id }),
      )
    ) {
      setLocation(turn);
      scrollToTurn(turn);
    } else {
      pendingJump.current = turn;
      openPath(turn);
    }
  }
  function follow(turn: VersionReference) {
    openPath(turn);
    document
      .querySelector<HTMLTextAreaElement>(".conversation-composer textarea")
      ?.focus({ preventScroll: true });
  }
  function markReading(turn: VersionReference) {
    if (!sameTurn(conversation.location, turn)) setLocation(turn);
  }
  function bookmark(turn: VersionReference) {
    changeBoard((current) => {
      const existing = current.bookmarks ?? [];
      return {
        ...current,
        bookmarks: existing.some((id) => sameTurn(id, turn))
          ? existing.filter((id) => !sameTurn(id, turn))
          : [...existing, turn],
      };
    });
  }
  return (
    <section className="conversation-workspace" aria-label="Conversation">
      <ConversationOutline
        key={board.id}
        board={board}
        conversation={conversation}
        jump={jump}
        disabled={busy}
      />
      <div className="conversation-main">
        <div
          className="conversation-transcript"
          ref={transcript}
          onScroll={(event) => rememberScroll(event.currentTarget.scrollTop)}
        >
          {path.length === 0 && (
            <div className="conversation-empty">
              <h2>Start a conversation</h2>
              <p>Ask a question to create the first Note on this Board.</p>
            </div>
          )}
          {path.map(({ note, version }) => {
            const turn = { noteId: note.id, versionId: version.id };
            return (
              <ConversationTurn
                key={turnKey(turn)}
                {...{
                  note,
                  version,
                  busy,
                  jump,
                  follow,
                  locate,
                  bookmark,
                  choose,
                  branch,
                  goSource,
                  markReading,
                  setRevisionTarget,
                }}
                isReplyTarget={sameTurn(endpoint, turn)}
                entryHighlight={
                  entryHighlight?.sourceId === note.id &&
                  entryHighlight.versionId === version.id
                    ? entryHighlight
                    : undefined
                }
                checked={selected.includes(note.id)}
                bookmarked={
                  board.bookmarks?.some((entry) => sameTurn(entry, turn)) ??
                  false
                }
                retrospective={
                  sameTurn(conversation.location, turn) && (
                    <RetrospectiveEffort
                      {...{
                        board,
                        note,
                        version,
                        settings,
                        effort,
                        busy,
                        changeBoard,
                      }}
                    />
                  )
                }
              />
            );
          })}
        </div>
        {composer}
      </div>
    </section>
  );
}
