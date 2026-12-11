import { useReactFlow } from "@xyflow/react";
import { useCallback, useRef } from "react";
import type { Board } from "../../core/model";
import type { VersionReference } from "../../core/version-path";
import {
  sameTurn,
  type ConversationEntry,
  type useConversation,
} from "../conversation/useConversation";
import type { useReader } from "../reader/useReader";
import type { WorkspaceMode } from "./WorkspaceNavigation";

export function useWorkspaceView({
  board,
  conversation,
  reader,
  mode,
  setMode,
}: {
  board: Board | undefined;
  conversation: ReturnType<typeof useConversation>;
  reader: ReturnType<typeof useReader>;
  mode: WorkspaceMode;
  setMode: (mode: WorkspaceMode) => void;
}) {
  const lastBoardLocation = useRef<VersionReference>(undefined);
  const conversationEntry = useRef<ConversationEntry>(undefined);
  const { setCenter } = useReactFlow();
  const openReader = reader.read;
  const read = useCallback(
    (id: string, versionId?: string) => {
      lastBoardLocation.current = undefined;
      openReader(id, versionId);
    },
    [openReader],
  );
  function locate(turn: VersionReference) {
    const note = board?.notes.find((entry) => entry.id === turn.noteId);
    if (!note) return;
    lastBoardLocation.current = turn;
    reader.read(turn.noteId, turn.versionId);
    reader.setReaderFocused(false);
    void setCenter(note.position.x + 150, note.position.y + 100, {
      zoom: 0.95,
    });
  }
  function changeMode(next: WorkspaceMode) {
    if (mode === next) return;
    if (next === "conversation" && reader.note && reader.version) {
      const turn = { noteId: reader.note.id, versionId: reader.version.id };
      if (!sameTurn(lastBoardLocation.current, turn))
        conversation.openPath(turn);
      lastBoardLocation.current = turn;
    }
    if (
      next === "explore" &&
      mode === "conversation" &&
      conversation.location
    ) {
      const { noteId, versionId } = conversation.location;
      if (reader.note?.id === noteId && reader.version?.id === versionId)
        reader.setReaderFocused(false);
      else locate(conversation.location);
    }
    setMode(next);
  }
  function follow(turn: VersionReference) {
    conversation.openPath(turn);
    setMode("conversation");
    lastBoardLocation.current = turn;
  }
  function openConversation(turn: VersionReference) {
    const highlight = reader.highlight ?? reader.anchor;
    conversationEntry.current = {
      turn,
      highlight:
        highlight?.sourceId === turn.noteId &&
        highlight.versionId === turn.versionId
          ? highlight
          : undefined,
    };
    follow(turn);
  }
  return {
    read,
    locate,
    changeMode,
    follow,
    openConversation,
    conversationEntry,
    reset: () => {
      lastBoardLocation.current = undefined;
      conversationEntry.current = undefined;
    },
  };
}
