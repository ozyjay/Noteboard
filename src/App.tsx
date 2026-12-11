import { Compass } from "lucide-react";
import { useState } from "react";
import { bridge } from "./bridge";
import { errorText } from "./features/workspace/browser-actions";
import { newBoard, response } from "./core/model";
import { BoardDialogs } from "./features/boards/BoardDialogs";
import { BoardImports } from "./features/boards/BoardImports";
import { useBoardActions } from "./features/boards/useBoardActions";
import { useBoardFiles } from "./features/boards/useBoardFiles";
import { useBoardStore } from "./features/boards/useBoardStore";
import { BoardCanvas } from "./features/canvas/BoardCanvas";
import { useBoardCanvas } from "./features/canvas/useBoardCanvas";
import { useCanvasLayout } from "./features/canvas/useCanvasLayout";
import { NoteComposer } from "./features/composer/NoteComposer";
import { useNoteComposer } from "./features/composer/useNoteComposer";
import { ConversationWorkspace } from "./features/conversation/ConversationWorkspace";
import { useConversation } from "./features/conversation/useConversation";
import { useDialogFocus } from "./features/dialogues/useDialogFocus";
import { RetrospectiveEffort } from "./features/effort-review/EffortHistory";
import { ReviewPolicyDialog } from "./features/effort-review/ReviewPolicyDialog";
import { useEffortReview } from "./features/effort-review/useEffortReview";
import { useGeneration } from "./features/generation/useGeneration";
import { ArchivedSource } from "./features/reader/ArchivedSource";
import { ReaderPanel } from "./features/reader/ReaderPanel";
import { RevisionDialog } from "./features/reader/RevisionDialog";
import { useReader } from "./features/reader/useReader";
import { useReaderHighlight } from "./features/reader/useReaderHighlight";
import { useSourceNavigation } from "./features/reader/useSourceNavigation";
import { AppearanceSettings } from "./features/settings/AppearanceSettings";
import { ProviderSettings } from "./features/settings/ProviderSettings";
import { useAppearance } from "./features/settings/useAppearance";
import { useProviderSettings } from "./features/settings/useProviderSettings";
import { SynthesisDialog } from "./features/synthesis/SynthesisDialog";
import { SynthesisWorkspace } from "./features/synthesis/SynthesisWorkspace";
import { useSynthesis } from "./features/synthesis/useSynthesis";
import { WorkspaceHeader } from "./features/workspace/WorkspaceHeader";
import {
  WorkspaceNavigation,
  type WorkspaceMode,
} from "./features/workspace/WorkspaceNavigation";
import { WorkspaceSidebar } from "./features/workspace/WorkspaceSidebar";
import { useWorkspaceView } from "./features/workspace/useWorkspaceView";

export default function App() {
  const [error, setError] = useState("");
  const store = useBoardStore(setError);
  const appearanceSettings = useAppearance(
    store.settings,
    store.setSettings,
    setError,
  );
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [mode, setMode] = useState<WorkspaceMode>("explore");
  const [policyOpen, setPolicyOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const board = store.boards.find((b) => b.id === store.boardId);
  const conversation = useConversation(board);
  const reader = useReader(board, setMode);
  const {
    read,
    locate,
    changeMode,
    follow,
    openConversation,
    conversationEntry,
    reset: resetView,
  } = useWorkspaceView({ board, conversation, reader, mode, setMode });
  const effort = useEffortReview(
    store.settings,
    board,
    store.ready,
    store.effortPolicySaving,
    (next) => void store.saveBoardEffortMode(next),
  );
  const { busy, progress, generate, cancelGeneration } = useGeneration(
    effort,
    setError,
  );
  const providerSettings = useProviderSettings({
    setSettings: store.setSettings,
    setError,
  });
  const composerState = useNoteComposer({
    board,
    settings: store.settings,
    ready: store.ready,
    busy,
    inline: mode === "conversation",
    replyTarget: conversation.endpoint,
    effort,
    generate,
    changeBoard: store.changeBoard,
    setError,
    onCreated: (note) => {
      if (mode === "conversation")
        conversation.openPath({
          noteId: note.id,
          versionId: response(note).id,
        });
      else reader.openCreatedNote(note);
    },
  });
  const synthesis = useSynthesis({
    board,
    settings: store.settings,
    busy,
    selected,
    readerId:
      mode === "conversation" ? conversation.endpoint?.noteId : reader.readerId,
    generate,
    effort,
    changeBoard: store.changeBoard,
    setMode,
    setError,
  });
  const boardActions = useBoardActions({
    store,
    busy,
    preserveDraft: synthesis.preserveDraft,
    resetPanels,
    onDeletedNotes: (ids) => {
      setSelected((current) => current.filter((id) => !ids.has(id)));
      if (reader.readerId && ids.has(reader.readerId))
        reader.setReaderId(undefined);
      reader.setAnchor(undefined);
      reader.setHighlight(undefined);
      reader.setContinuationTarget("");
    },
  });
  const files = useBoardFiles({
    store,
    board,
    withDocumentDraft: synthesis.withDocumentDraft,
    preserveDraft: synthesis.preserveDraft,
    resetPanels,
    setError,
  });
  useReaderHighlight({
    ...reader,
    active: mode === "explore",
    composerOpen: !!composerState.modalComposer,
  });
  useDialogFocus(
    [
      !!composerState.modalComposer,
      providerSettings.providerOpen,
      synthesis.synthOpen,
      appearanceSettings.appearanceOpen,
      files.importOpen,
      !!boardActions.deleteTarget,
      !!reader.sourcePreview,
      !!reader.revisionTarget,
      boardActions.renameDraft !== undefined,
      policyOpen,
    ],
    [
      busy,
      providerSettings.accountBusy,
      appearanceSettings.appearanceSaving,
      files.importSaving,
      boardActions.deleting,
    ],
    () => {
      composerState.setModalComposer(null);
      providerSettings.setProviderOpen(false);
      synthesis.setSynthOpen(false);
      appearanceSettings.setAppearanceOpen(false);
      files.setImportOpen(false);
      boardActions.setDeleteTarget(undefined);
      reader.setSourcePreview(undefined);
      reader.setRevisionTarget(undefined);
      boardActions.setRenameDraft(undefined);
      setPolicyOpen(false);
    },
  );
  const layout = useCanvasLayout({
    board,
    appearanceKey: JSON.stringify(appearanceSettings.appearance),
    disabled:
      busy ||
      mode !== "explore" ||
      reader.readerFocused ||
      !!reader.sourcePreview ||
      boardActions.renameDraft !== undefined ||
      !!composerState.modalComposer ||
      policyOpen ||
      appearanceSettings.appearanceOpen ||
      providerSettings.providerOpen ||
      synthesis.synthOpen ||
      !!reader.revisionTarget ||
      !!boardActions.deleteTarget ||
      files.importOpen,
    changeBoard: store.changeBoard,
  });
  const { nodes, edges, trackDimensions, presentation } = useBoardCanvas({
    layout,
    board,
    boardId: store.boardId,
    ready: store.ready,
    readerId: reader.readerId,
    selected,
    appearance: appearanceSettings.appearance,
    read,
    choose,
    changeBoard: store.changeBoard,
    openEdgeSource: reader.openEdgeSource,
  });
  const goSource = useSourceNavigation({
    board,
    mode,
    artefact: synthesis.artefact,
    activeArtefact: synthesis.activeArtefact,
    read,
    setSourcePreview: reader.setSourcePreview,
    setError,
  });
  function choose(id: string) {
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
    );
  }
  function resetPanels() {
    reader.resetReader();
    composerState.resetComposer();
    resetView();
    setSelected([]);
    setMode("explore");
    synthesis.resetDocument();
  }
  function createBoard() {
    if (busy) return;
    synthesis.preserveDraft();
    const b = newBoard();
    store.setBoards((bs) => [b, ...bs]);
    store.setBoardId(b.id);
    resetPanels();
    if (mode === "conversation") setMode("conversation");
    else composerState.openComposer(undefined, true);
  }
  if (!store.ready)
    return (
      <main className="loading">
        <Compass size={36} />
        <p>{error || "Opening your workspace…"}</p>
      </main>
    );
  return (
    <div
      className={`app-shell ${reader.readerFocused && reader.note && mode === "explore" ? "focus-reading" : ""}`}
      data-layout-preview={layout.previewing || undefined}
    >
      <WorkspaceSidebar
        sidebarVisible={sidebarVisible}
        createBoard={createBoard}
        busy={busy}
        boards={store.boards}
        boardId={store.boardId}
        boardMenu={boardActions.boardMenu}
        deleting={boardActions.deleting}
        setBoardMenu={boardActions.setBoardMenu}
        board={board}
        openDocument={synthesis.openDocument}
        settings={store.settings}
        saveStatus={store.saveStatus}
        onSelectBoard={(id) => {
          synthesis.preserveDraft();
          store.setBoardId(id);
          resetPanels();
        }}
        onOpenProvider={() => providerSettings.openSettings(store.settings)}
      />
      <main className="workspace">
        <WorkspaceHeader
          sidebarVisible={sidebarVisible}
          onToggleSidebar={() => setSidebarVisible((v) => !v)}
          board={board}
          busy={busy}
          onResponseProfile={(responseProfile) =>
            store.changeBoard((b) => ({ ...b, responseProfile }))
          }
          profileDisabled={layout.locked}
          onOpenLogs={() =>
            void bridge
              .openDiagnosticLogs?.()
              .catch((error) => setError(errorText(error)))
          }
          importSaving={files.importSaving}
          onRename={() => board && boardActions.requestRename(board.id)}
          onConsolidate={synthesis.openConsolidation}
          onAppearance={appearanceSettings.openAppearance}
          onImportBoard={() => files.fileInput.current?.click()}
          onImportConversation={files.openConversationImport}
          onExportBoard={files.exportCurrentBoard}
          onDeleteBoard={() => boardActions.requestDelete()}
          onEffortPolicy={() => setPolicyOpen(true)}
        />
        <WorkspaceNavigation
          board={board}
          mode={mode}
          busy={busy}
          selectedCount={selected.length}
          error={error}
          onDismissError={() => setError("")}
          onMode={(next) => {
            if (next !== "synthesis") synthesis.preserveDraft();
            changeMode(next);
          }}
        />
        <div className="workspace-body">
          <div
            className={`exploration${mode === "explore" ? "" : " background-board"}`}
            inert={mode !== "explore"}
          >
            <BoardCanvas
              presentation={presentation}
              layout={layout}
              readerFocused={reader.readerFocused}
              nodes={nodes}
              edges={edges}
              trackDimensions={trackDimensions}
              read={read}
              changeBoard={store.changeBoard}
              openEdgeSource={reader.openEdgeSource}
              appearance={appearanceSettings.appearance}
              board={board}
              setPrompt={composerState.setPrompt}
              openComposer={composerState.openComposer}
            />
            {mode === "explore" && reader.note && (
              <ReaderPanel
                {...reader}
                read={read}
                board={board}
                busy={busy}
                onDeleteNote={() => boardActions.requestDelete(reader.note!.id)}
                changeBoard={store.changeBoard}
                appearance={appearanceSettings.appearance}
                goSource={goSource}
                branch={composerState.branch}
                note={reader.note!}
                onFollowUp={follow}
                onOpenConversation={openConversation}
                retrospective={
                  board &&
                  reader.version && (
                    <RetrospectiveEffort
                      key={JSON.stringify([reader.note.id, reader.version.id])}
                      board={board}
                      note={reader.note}
                      version={reader.version}
                      settings={store.settings}
                      effort={effort}
                      busy={busy}
                      changeBoard={store.changeBoard}
                    />
                  )
                }
              />
            )}
          </div>
          {mode === "conversation" && board && (
            <ConversationWorkspace
              entry={conversationEntry}
              {...{
                board,
                conversation,
                busy,
                selected,
                choose,
                locate,
                goSource,
                effort,
              }}
              branch={composerState.branch}
              setRevisionTarget={reader.setRevisionTarget}
              changeBoard={store.changeBoard}
              settings={store.settings}
              composer={
                composerState.inlineActive && (
                  <NoteComposer
                    {...composerState}
                    inline
                    busy={busy}
                    settings={store.settings}
                    board={board}
                    setError={setError}
                    error={error}
                    onCancel={cancelGeneration}
                    progress={composerState.submitting ? progress : undefined}
                    composer={composerState.composer!}
                  />
                )
              }
            />
          )}
          {mode === "synthesis" && (
            <SynthesisWorkspace
              {...synthesis}
              goSource={goSource}
              board={board}
              setSynthOpen={synthesis.setSynthOpen}
            />
          )}
        </div>
      </main>
      <BoardImports files={files} />
      <RevisionDialog
        board={board}
        settings={store.settings}
        busy={busy}
        generate={generate}
        effort={effort}
        onSaved={(turn) => {
          if (mode === "conversation") conversation.openPath(turn);
        }}
        onCancel={cancelGeneration}
        reader={reader}
        changeBoard={store.changeBoard}
        setError={setError}
      />
      {composerState.modalComposer && (
        <NoteComposer
          {...composerState}
          busy={busy}
          settings={store.settings}
          board={board}
          setError={setError}
          error={error}
          onCancel={cancelGeneration}
          progress={progress}
          composer={composerState.modalComposer}
        />
      )}
      {appearanceSettings.appearanceOpen && (
        <AppearanceSettings
          value={appearanceSettings.appearanceDraft}
          onChange={appearanceSettings.setAppearanceDraft}
          saving={appearanceSettings.appearanceSaving}
          error={error}
          onClose={() => appearanceSettings.setAppearanceOpen(false)}
          onSave={appearanceSettings.saveAppearance}
        />
      )}
      {providerSettings.providerOpen && (
        <ProviderSettings
          {...providerSettings}
          setError={setError}
          error={error}
        />
      )}
      <BoardDialogs actions={boardActions} setBoards={store.setBoards} />
      {reader.sourcePreview && (
        <ArchivedSource
          setSourcePreview={reader.setSourcePreview}
          sourcePreview={reader.sourcePreview}
          goSource={goSource}
        />
      )}
      {synthesis.synthOpen && (
        <SynthesisDialog
          {...synthesis}
          busy={busy}
          setSynthOpen={synthesis.setSynthOpen}
          board={board}
          selected={selected}
          readerId={
            mode === "conversation"
              ? conversation.endpoint?.noteId
              : reader.readerId
          }
          settings={store.settings}
          error={error}
          onCancel={cancelGeneration}
        />
      )}
      {policyOpen && board && (
        <ReviewPolicyDialog
          board={board}
          effort={effort}
          close={() => setPolicyOpen(false)}
        />
      )}
    </div>
  );
}
